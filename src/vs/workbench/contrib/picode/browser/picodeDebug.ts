/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The debug page: with nothing running, a card for each thing that can be started; while debugging,
 * the controls, where the program is, its code, the values and a console. The debugging itself is
 * the workbench's (`IDebugService`); this only draws and asks.
 */

import './media/picodeDebug.css';
import { $, addDisposableListener, append, clearNode, Dimension, EventType, getWindow } from '../../../../base/browser/dom.js';
import { mainWindow } from '../../../../base/browser/window.js';
import { RunOnceScheduler } from '../../../../base/common/async.js';
import { CancellationToken } from '../../../../base/common/cancellation.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { DisposableStore, MutableDisposable, IReference } from '../../../../base/common/lifecycle.js';
import { isWindows } from '../../../../base/common/platform.js';
import { basename, joinPath } from '../../../../base/common/resources.js';
import Severity from '../../../../base/common/severity.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { URI } from '../../../../base/common/uri.js';
import { CodeEditorWidget } from '../../../../editor/browser/widget/codeEditor/codeEditorWidget.js';
import { IResolvedTextEditorModel, ITextModelService } from '../../../../editor/common/services/resolverService.js';
import { localize, localize2 } from '../../../../nls.js';
import { Action2, registerAction2 } from '../../../../platform/actions/common/actions.js';
import { CommandsRegistry, ICommandService } from '../../../../platform/commands/common/commands.js';
import { IEditorOptions } from '../../../../platform/editor/common/editor.js';
import { IFileService } from '../../../../platform/files/common/files.js';
import { SyncDescriptor } from '../../../../platform/instantiation/common/descriptors.js';
import { IInstantiationService, ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { IKeybindingService } from '../../../../platform/keybinding/common/keybinding.js';
import { Registry } from '../../../../platform/registry/common/platform.js';
import { IStorageService } from '../../../../platform/storage/common/storage.js';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry.js';
import { IThemeService } from '../../../../platform/theme/common/themeService.js';
import { IWorkspaceContextService } from '../../../../platform/workspace/common/workspace.js';
import { EditorPaneDescriptor, IEditorPaneRegistry } from '../../../browser/editor.js';
import { EditorPane } from '../../../browser/parts/editor/editorPane.js';
import { EditorExtensions, EditorsOrder, IEditorFactoryRegistry, IEditorOpenContext, IEditorSerializer, IUntypedEditorInput } from '../../../common/editor.js';
import { EditorInput } from '../../../common/editor/editorInput.js';
import { picodeActivityPages } from '../../../common/picodeActivityPages.js';
import { IEditorGroup } from '../../../services/editor/common/editorGroupsService.js';
import { IEditorService } from '../../../services/editor/common/editorService.js';
import { IViewsService } from '../../../services/views/common/viewsService.js';
import { IChatWidgetService } from '../../chat/browser/chat.js';
import { openPicodeChatDraft } from './picodeChatDraft.js';
import { IBreakpoint, IConfig, IDebugService, IDebugSession, IExpression, IScope, IStackFrame, isFrameDeemphasized, State, VIEWLET_ID as DEBUG_VIEWLET_ID } from '../../debug/common/debug.js';
import { Variable } from '../../debug/common/debugModel.js';
import { buildOutputPrompt, buildPausePrompt } from './picodeDebugPrompt.js';
import { currentPicodeLayout, picodeLayoutOf } from './picodeLayoutStyle.js';
import { buildPicodeMascot } from './picodeMascot.js';
import { openPicodePage } from './picodePageBesideChat.js';

export const PICODE_SHOW_DEBUG_COMMAND_ID = 'picode.debug.show';
const EDITOR_ID = 'workbench.editor.picodeDebug';
const INPUT_ID = 'workbench.input.picodeDebug';

class PicodeDebugInput extends EditorInput {
	readonly resource = URI.from({ scheme: 'picode-debug', path: '/debug' });
	override get typeId(): string { return INPUT_ID; }
	override get editorId(): string { return EDITOR_ID; }
	override getName(): string { return localize('picode.debug.title', "Debug"); }
	override getIcon(): ThemeIcon { return Codicon.debugAlt; }
	override matches(other: EditorInput | IUntypedEditorInput): boolean { return other instanceof PicodeDebugInput; }
}

interface ITarget {
	readonly name: string;
	readonly detail: string;
	readonly icon: ThemeIcon;
	start(): Promise<unknown>;
}

interface ISessionView {
	readonly toolbar: HTMLElement;
	readonly stack: HTMLElement;
	readonly breakpoints: HTMLElement;
	readonly code: HTMLElement;
	readonly waiting: HTMLElement;
	readonly editorHost: HTMLElement;
	readonly editor: CodeEditorWidget;
	readonly threads: HTMLElement;
	readonly helper: HTMLElement;
	readonly console: HTMLElement;
	readonly values: HTMLElement;
	readonly watches: HTMLElement;
}

function rootOf(session: IDebugSession): IDebugSession {
	let root = session;
	while (root.parentSession) {
		root = root.parentSession;
	}
	return root;
}

/** The error the program stopped on, as the runtime words it; undefined when it stopped for another reason. */
async function pauseError(frame: IStackFrame): Promise<string | undefined> {
	if (frame.thread.stoppedDetails?.reason !== 'exception') {
		return undefined;
	}
	const info = await frame.thread.exceptionInfo.catch(() => undefined);
	const said = [info?.id, info?.description].filter(Boolean);
	// "TypeError" and "TypeError: Cannot read…" say the same twice.
	if (said.length === 2 && said[1]!.startsWith(said[0]!)) {
		said.shift();
	}
	return said.join(': ') || frame.thread.stoppedDetails.text || frame.thread.stoppedDetails.description;
}

/** The chat request about where the program stopped: the error, the calls and the values of that moment. */
async function pausePrompt(kind: 'explain' | 'fix', frame: IStackFrame): Promise<string> {
	const scope = (await frame.getScopes()).find(candidate => !candidate.expensive);
	const values = (await scope?.getChildren() ?? []).map(child => ({ name: child.name, value: child.value }));
	return buildPausePrompt(kind, {
		file: frame.source.uri.fsPath,
		line: frame.range.startLineNumber,
		error: await pauseError(frame),
		stack: frame.thread.getCallStack().map(item => `${item.name} (${item.source.name}:${item.range.startLineNumber})`),
		values,
	});
}

/** Asked by the editor's own error box, so the same request is one click away while reading the file. */
export const PICODE_DEBUG_ASK_COMMAND = 'picode.debug.askAboutPause';
CommandsRegistry.registerCommand(PICODE_DEBUG_ASK_COMMAND, async (accessor, kind: 'explain' | 'fix') => {
	const frame = accessor.get(IDebugService).getViewModel().focusedStackFrame;
	const commandService = accessor.get(ICommandService);
	const chatWidgetService = accessor.get(IChatWidgetService);
	const viewsService = accessor.get(IViewsService);
	if (frame) {
		await openPicodeChatDraft(commandService, chatWidgetService, viewsService, await pausePrompt(kind === 'explain' ? 'explain' : 'fix', frame));
	}
});

class PicodeDebugEditor extends EditorPane {
	private root!: HTMLElement;
	private view: ISessionView | undefined;
	private generation = 0;
	/** The run that just ended: the page stays on it, as a debugger does, until the person starts again or closes it. */
	private finished: { readonly name: string; readonly output: readonly string[]; readonly start: () => unknown } | undefined;
	/** What is open (or, for a scope that starts open, closed) in the values tree, by the path of names that leads to it. */
	private readonly expanded = new Set<string>();
	private readonly code = this._register(new MutableDisposable<IReference<IResolvedTextEditorModel>>());
	/** The frame the code view last moved to, so a redraw does not undo the person's scrolling. */
	private shownFrame: string | undefined;
	private showLibraryFrames = false;
	private editingValue = false;
	private readonly typed: string[] = [];
	private readonly viewStore = this._register(new DisposableStore());
	private readonly drawStore = this._register(new DisposableStore());
	private readonly refresh = this._register(new RunOnceScheduler(() => void this.draw(), 60));

	constructor(
		group: IEditorGroup,
		@ITelemetryService telemetryService: ITelemetryService,
		@IThemeService themeService: IThemeService,
		@IStorageService storageService: IStorageService,
		@IDebugService private readonly debugService: IDebugService,
		@IWorkspaceContextService private readonly contextService: IWorkspaceContextService,
		@IFileService private readonly fileService: IFileService,
		@IEditorService private readonly editorService: IEditorService,
		@ITextModelService private readonly textModelService: ITextModelService,
		@ICommandService private readonly commandService: ICommandService,
		@IInstantiationService private readonly instantiationService: IInstantiationService,
		@IKeybindingService private readonly keybindingService: IKeybindingService,
		@IChatWidgetService private readonly chatWidgetService: IChatWidgetService,
		@IViewsService private readonly viewsService: IViewsService,
	) {
		super(EDITOR_ID, group, telemetryService, themeService, storageService);
		const soon = () => this.refresh.schedule();
		const watchConsole = (session: IDebugSession) => this._register(session.onDidChangeReplElements(soon));
		debugService.getModel().getSessions().forEach(watchConsole);
		this._register(debugService.onDidNewSession(session => {
			watchConsole(session);
			this.finished = undefined;
			soon();
		}));
		this._register(debugService.onDidEndSession(({ session, restart }) => {
			const output = session.getReplElements().flatMap(element => element.toString().split('\n')).filter(line => line.trim());
			// A run is several sessions ending one after another: the one with most to show stays.
			if (!restart && output.length >= (this.finished?.output.length ?? 0)) {
				const root = rootOf(session);
				const launch = this.debugService.getConfigurationManager().getLaunch(root.root?.uri);
				this.finished = { name: root.configuration.name, output, start: () => this.debugService.startDebugging(launch, root.unresolvedConfiguration ?? root.configuration) };
			}
			soon();
		}));
		this._register(debugService.onDidChangeState(soon));
		this._register(debugService.getViewModel().onDidFocusStackFrame(soon));
		this._register(debugService.getViewModel().onDidFocusSession(soon));
		this._register(debugService.getModel().onDidChangeCallStack(soon));
		this._register(debugService.getModel().onDidChangeBreakpoints(soon));
		this._register(debugService.getModel().onDidChangeWatchExpressions(soon));
		this._register(debugService.getConfigurationManager().onDidSelectConfiguration(soon));
	}

	protected override createEditor(parent: HTMLElement): void {
		this.root = append(parent, $('.picode-debug'));
		this.root.tabIndex = -1;
	}

	override async setInput(input: EditorInput, options: IEditorOptions | undefined, context: IEditorOpenContext, token: CancellationToken): Promise<void> {
		await super.setInput(input, options, context, token);
		await this.draw();
	}

	override layout(dimension: Dimension): void {
		this.root.style.height = `${dimension.height}px`;
		this.root.style.width = `${dimension.width}px`;
	}

	override focus(): void {
		super.focus();
		this.root.focus();
	}

	private session(): IDebugSession | undefined {
		return this.debugService.getViewModel().focusedSession ?? this.debugService.getModel().getSessions()[0];
	}

	private async draw(): Promise<void> {
		const generation = ++this.generation;
		const session = this.session();
		if (this.debugService.state === State.Inactive || !session) {
			if (this.finished) {
				await this.drawEnded(this.finished, generation);
				return;
			}
			this.view = undefined;
			await this.drawIdle(generation);
		} else {
			await this.drawSession(session, generation);
		}
	}

	private button(store: DisposableStore, parent: HTMLElement, className: string, label: string, run: () => unknown, icon?: ThemeIcon): HTMLButtonElement {
		const button = append(parent, $(`button.${className}`)) as HTMLButtonElement;
		if (icon) {
			append(button, $(`span${ThemeIcon.asCSSSelector(icon)}`, { 'aria-hidden': 'true' }));
		}
		if (label) {
			append(button, $('span')).textContent = label;
		}
		store.add(addDisposableListener(button, EventType.CLICK, () => void run()));
		return button;
	}

	/** Moves the page to a window of its own, so it can float beside the program being debugged. Not offered once it already is one. */
	private floatButton(into: HTMLElement): void {
		if (getWindow(this.root) !== mainWindow) {
			return;
		}
		const button = this.button(this.drawStore, into, 'picode-debug-tool picode-debug-float', localize('picode.debug.newWindow', "New Window"), async () => {
			await this.editorService.openEditor(this.input!, { pinned: true }, this.group.id);
			await this.commandService.executeCommand('workbench.action.moveEditorToNewWindow');
		}, Codicon.multipleWindows);
		button.title = localize('picode.debug.newWindowTip', "Open this page in its own window");
	}

	// --- Nothing running

	private async targets(): Promise<ITarget[]> {
		const targets: ITarget[] = [];
		const declared = (): boolean => targets.length > 0;
		const launches = this.debugService.getConfigurationManager().getLaunches();
		for (const launch of launches) {
			if (launch.hidden) {
				continue;
			}
			for (const name of launch.getConfigurationNames()) {
				targets.push({ name, detail: launch.name, icon: Codicon.debugAlt, start: () => this.debugService.startDebugging(launch, name) });
			}
		}
		const folder = this.contextService.getWorkspace().folders[0];
		if (!folder) {
			return targets;
		}
		const launch = launches.find(item => item.workspace?.uri.toString() === folder.uri.toString());
		const start = (config: IConfig) => () => this.debugService.startDebugging(launch, config);
		if (declared()) {
			return targets;
		}
		try {
			const manifest = JSON.parse((await this.fileService.readFile(joinPath(folder.uri, 'package.json'))).value.toString());
			for (const script of ['dev', 'start', 'test']) {
				if (typeof manifest?.scripts?.[script] === 'string') {
					const command = `npm run ${script}`;
					targets.push({ name: command, detail: String(manifest.scripts[script]).slice(0, 60), icon: script === 'test' ? Codicon.beaker : Codicon.server, start: start({ type: 'node-terminal', request: 'launch', name: command, command, cwd: folder.uri.fsPath } as IConfig) });
				}
			}
			const packages = { ...manifest?.dependencies, ...manifest?.devDependencies };
			const port = packages['next'] ? 3000 : packages['vite'] ? 5173 : undefined;
			if (port) {
				const url = `http://localhost:${port}`;
				const name = localize('picode.debug.web', "The website");
				targets.push({ name, detail: localize('picode.debug.webDetail', "With your server already running, at {0}", url), icon: Codicon.globe, start: start({ type: isWindows ? 'pwa-msedge' : 'pwa-chrome', request: 'launch', name, url, webRoot: folder.uri.fsPath } as IConfig) });
			}
		} catch {
			// No package.json: only what the configuration offers.
		}
		if (declared()) {
			return targets;
		}
		const file = this.editorService.getEditors(EditorsOrder.MOST_RECENTLY_ACTIVE).map(({ editor }) => editor.resource).find(resource => resource?.scheme === 'file' && /\.(c|m)?(j|t)s$/.test(resource.path));
		if (file) {
			targets.push({ name: localize('picode.debug.file', "This file"), detail: basename(file), icon: Codicon.file, start: start({ type: 'pwa-node', request: 'launch', name: basename(file), program: file.fsPath } as IConfig) });
		}
		return targets;
	}

	private async drawIdle(generation: number): Promise<void> {
		const targets = await this.targets();
		if (generation !== this.generation) {
			return;
		}
		this.drawStore.clear();
		this.viewStore.clear();
		clearNode(this.root);
		const idle = append(this.root, $('.picode-debug-idle'));
		append(idle, buildPicodeMascot('debugging'));
		append(idle, $('h2')).textContent = localize('picode.debug.heading', "What do you want to debug?");
		append(idle, $('p')).textContent = targets.length
			? localize('picode.debug.hint', "Set a breakpoint next to a line, then start.")
			: localize('picode.debug.empty', "Nothing to start yet. Add a debug configuration or open a file.");
		const cards = append(idle, $('.picode-debug-cards'));
		for (const target of targets) {
			const card = this.button(this.drawStore, cards, 'picode-debug-card', '', () => target.start(), target.icon);
			const text = append(card, $('span.picode-debug-cardtext'));
			append(text, $('strong')).textContent = target.name;
			append(text, $('small')).textContent = target.detail;
		}
		if (this.debugService.getModel().getBreakpoints().length) {
			const list = append(idle, $('.picode-debug-result'));
			this.drawBreakpoints(list, undefined);
		}
		const actions = append(idle, $('.picode-debug-actions'));
		this.button(this.drawStore, actions, 'picode-debug-plain', localize('picode.debug.configure', "Edit configuration"), () => this.commandService.executeCommand('workbench.action.debug.configure'), Codicon.gear);
		this.button(this.drawStore, actions, 'picode-debug-primary', localize('picode.debug.find', "Have PiCode find the bug"), () => this.ask('Help me find a bug in this project. What I see is: '), Codicon.sparkle);		this.floatButton(actions);
	}

	/** Written in a new chat but NOT sent: the person reads it and decides. */
	private async ask(query: string): Promise<void> {
		await openPicodeChatDraft(this.commandService, this.chatWidgetService, this.viewsService, query);
	}

	private iconButton(store: DisposableStore, parent: HTMLElement, icon: ThemeIcon, label: string, run: () => unknown): HTMLButtonElement {
		const button = this.button(store, parent, 'picode-debug-icon', '', run, icon);
		button.title = label;
		button.setAttribute('aria-label', label);
		return button;
	}

	/** The header and every breakpoint, the same list whether the program runs or not. */
	private drawBreakpoints(into: HTMLElement, reveal: ((breakpoint: IBreakpoint) => unknown) | undefined): void {
		const model = this.debugService.getModel();
		const all = model.getBreakpoints();
		const head = append(into, $('.picode-debug-sectionhead'));
		append(head, $('h4')).textContent = localize('picode.debug.breakpoints', "Breakpoints");
		if (all.length) {
			const some = all.some(breakpoint => breakpoint.enabled);
			this.iconButton(this.drawStore, head, some ? Codicon.circleSlash : Codicon.circleFilled, localize('picode.debug.toggleAll', "Turn all on or off"), () => this.debugService.enableOrDisableBreakpoints(!some));
			this.iconButton(this.drawStore, head, Codicon.clearAll, localize('picode.debug.removeAll', "Remove all"), () => this.debugService.removeBreakpoints());
		}
		// A running program has its own copy of these filters; that copy is what it stops on.
		const exceptions = model.getExceptionBreakpointsForSession(this.session()?.getId());
		if (exceptions.length) {
			// Uncaught errors are the ones a person means; caught ones would stop inside every library.
			const meant = exceptions.filter(item => !/^(all|caught)/i.test(item.filter));
			const target = meant.length ? meant : exceptions;
			const row = append(into, $('.picode-debug-breakpoint.errors'));
			const box = append(row, $('input', { type: 'checkbox' })) as HTMLInputElement;
			const label = localize('picode.debug.onError', "Stop when there is an error");
			// On when the program stops on any error at all, caught ones included.
			box.checked = exceptions.some(item => item.enabled);
			box.setAttribute('aria-label', label);
			append(row, $('span')).textContent = label;
			this.drawStore.add(addDisposableListener(box, EventType.CHANGE, async () => {
				for (const item of exceptions) {
					await this.debugService.enableOrDisableBreakpoints(box.checked && target.includes(item), item);
				}
			}));
		}
		for (const breakpoint of all) {
			const row = append(into, $('.picode-debug-breakpoint'));
			const box = append(row, $('input', { type: 'checkbox' })) as HTMLInputElement;
			box.checked = breakpoint.enabled;
			this.drawStore.add(addDisposableListener(box, EventType.CHANGE, () => this.debugService.enableOrDisableBreakpoints(box.checked, breakpoint)));
			if ('lineNumber' in breakpoint) {
				const line = breakpoint as IBreakpoint;
				const label = `${basename(line.uri)} : ${line.lineNumber}`;
				box.setAttribute('aria-label', label);
				const open = reveal ?? (() => this.editorService.openEditor({ resource: line.uri, options: { selection: { startLineNumber: line.lineNumber, startColumn: 1 } } }));
				const name = this.button(this.drawStore, row, 'picode-debug-row', '', () => open(line));
				append(name, $('span')).textContent = label;
				const extra = line.condition ?? line.hitCondition ?? line.logMessage;
				if (extra) {
					append(name, $('small')).textContent = extra;
				}
				this.iconButton(this.drawStore, row, Codicon.close, localize('picode.debug.removeWatch', "Remove"), () => this.debugService.removeBreakpoints(line.getId()));
			}
		}
	}

	// --- Debugging

	/** Built once per debugging run, so what is being typed survives each redraw. */
	private buildSessionView(): ISessionView {
		this.drawStore.clear();
		this.viewStore.clear();
		this.shownFrame = undefined;
		this.editingValue = false;
		clearNode(this.root);
		const toolbar = append(this.root, $('.picode-debug-toolbar'));
		const columns = append(this.root, $('.picode-debug-columns'));
		const side = append(columns, $('.picode-debug-side'));
		const threads = append(side, $('div'));
		append(side, $('h4')).textContent = localize('picode.debug.where', "Where you are");
		const stack = append(side, $('div'));
		const breakpoints = append(side, $('div'));
		const middle = append(columns, $('.picode-debug-middle'));
		const code = append(middle, $('.picode-debug-code'));
		const waiting = append(code, $('.picode-debug-waiting'));
		append(waiting, buildPicodeMascot('debugging')).classList.add('running');
		append(waiting, $('p')).textContent = localize('picode.debug.waiting', "Your program is running. It stops here at the next breakpoint.");
		// A real editor: colours, values on hover and beside the lines, and breakpoints in the margin.
		const editorHost = append(code, $('.picode-debug-editor'));
		const editor = this.viewStore.add(this.instantiationService.createInstance(CodeEditorWidget, editorHost, {
			readOnly: true,
			glyphMargin: true,
			automaticLayout: true,
			minimap: { enabled: false },
			scrollBeyondLastLine: false,
			fixedOverflowWidgets: true,
		}, {}));
		const helper = append(middle, $('div'));
		const bottom = append(middle, $('.picode-debug-console'));
		const head = append(bottom, $('.picode-debug-sectionhead'));
		append(head, $('h4')).textContent = localize('picode.debug.console', "Console");
		this.iconButton(this.viewStore, head, Codicon.clearAll, localize('picode.debug.clear', "Clear console"), () => this.session()?.removeReplExpressions());
		const output = append(bottom, $('.picode-debug-output'));
		this.textBox(bottom, localize('picode.debug.evaluate', "Type an expression and press Enter"), async text => {
			await this.session()?.addReplExpression(this.debugService.getViewModel().focusedStackFrame, text);
		}, this.typed);
		const right = append(columns, $('.picode-debug-side.right'));
		append(right, $('h4')).textContent = localize('picode.debug.values', "Values now");
		const watches = append(right, $('div'));
		const values = append(right, $('div'));
		this.textBox(right, localize('picode.debug.addWatch', "Watch an expression"), async text => this.debugService.addWatchExpression(text));
		return { toolbar, threads, stack, breakpoints, code, waiting, editorHost, editor, helper, console: output, values, watches };
	}

	private textBox(parent: HTMLElement, placeholder: string, submit: (text: string) => Promise<unknown>, history?: string[]): void {
		const input = append(parent, $('input.picode-debug-input', { type: 'text', placeholder, 'aria-label': placeholder })) as HTMLInputElement;
		let back = 0;
		this.viewStore.add(addDisposableListener(input, EventType.KEY_DOWN, (event: KeyboardEvent) => {
			// Arrow up and down walk through what was typed before.
			if (history && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
				event.preventDefault();
				back = Math.max(0, Math.min(history.length, back + (event.key === 'ArrowUp' ? 1 : -1)));
				input.value = back ? history[history.length - back] : '';
				return;
			}
			const text = input.value.trim();
			if (event.key === 'Enter' && text) {
				input.value = '';
				history?.push(text);
				back = 0;
				void submit(text);
			}
		}));
	}

	private async drawSession(session: IDebugSession, generation: number): Promise<void> {
		const view = this.view ??= this.buildSessionView();
		const viewModel = this.debugService.getViewModel();
		const thread = viewModel.focusedThread ?? session.getAllThreads()[0];
		const paused = this.debugService.state === State.Stopped;
		const frame = paused ? viewModel.focusedStackFrame ?? thread?.getCallStack()[0] : undefined;
		this.drawStore.clear();

		this.drawToolbar(view.toolbar, session, paused);
		this.drawThreads(view.threads);

		clearNode(view.stack);
		const stack = paused ? thread?.getCallStack() ?? [] : [];
		// The runtime's own frames are noise until asked for.
		const isLibrary = (item: IStackFrame) => isFrameDeemphasized(item) || item.source.name.startsWith('<node_internals>');
		const library = stack.filter(isLibrary).length;
		for (const item of stack) {
			if (!this.showLibraryFrames && isLibrary(item) && item.getId() !== frame?.getId()) {
				continue;
			}
			const row = this.button(this.drawStore, view.stack, 'picode-debug-row', '', () => this.debugService.focusStackFrame(item, item.thread, item.thread.session, { explicit: true }));
			row.classList.toggle('on', item.getId() === frame?.getId());
			row.classList.toggle('library', isLibrary(item));
			append(row, $('span')).textContent = item.name;
			append(row, $('small')).textContent = `${item.source.name.split(/[\\/]/).pop()} : ${item.range.startLineNumber}`;
			row.title = `${item.source.name} : ${item.range.startLineNumber}`;
		}
		if (library) {
			this.button(this.drawStore, view.stack, 'picode-debug-more', this.showLibraryFrames ? localize('picode.debug.hideLibrary', "Hide library calls") : localize('picode.debug.showLibrary', "Show {0} library calls", library), () => {
				this.showLibraryFrames = !this.showLibraryFrames;
				this.refresh.schedule();
			});
		}

		clearNode(view.breakpoints);
		this.drawBreakpoints(view.breakpoints, breakpoint => {
			if (frame && breakpoint.uri.toString() === frame.source.uri.toString()) {
				view.editor.revealLineInCenter(breakpoint.lineNumber);
			} else {
				return this.editorService.openEditor({ resource: breakpoint.uri, options: { selection: { startLineNumber: breakpoint.lineNumber, startColumn: 1 } } });
			}
			return undefined;
		});

		this.drawConsole(view.console, session);
		await this.drawCode(view, frame, generation);
		if (this.editingValue) {
			return;
		}
		await this.drawValues(view.values, frame, generation);

		for (const watch of this.debugService.getModel().getWatchExpressions()) {
			if (frame) {
				await watch.evaluate(session, frame, 'watch');
			}
		}
		if (generation !== this.generation) {
			return;
		}
		clearNode(view.watches);
		for (const watch of this.debugService.getModel().getWatchExpressions()) {
			const row = this.valueRow(view.watches, watch.name, paused ? watch.value : '—', 0);
			row.classList.add('watched');
			this.iconButton(this.drawStore, row, Codicon.close, localize('picode.debug.removeWatch', "Remove"), () => this.debugService.removeWatchExpressions(watch.getId()));
		}
	}

	/** The same view after the program finished: its console, its code and its breakpoints, the controls swapped for starting again. */
	private async drawEnded(finished: NonNullable<PicodeDebugEditor['finished']>, generation: number): Promise<void> {
		const view = this.view ??= this.buildSessionView();
		if (generation !== this.generation) {
			return;
		}
		this.drawStore.clear();
		this.editingValue = false;
		clearNode(view.toolbar);
		this.button(this.drawStore, view.toolbar, 'picode-debug-go', localize('picode.debug.startAgain', "Start again"), () => finished.start(), Codicon.debugRestart);
		this.button(this.drawStore, view.toolbar, 'picode-debug-tool', localize('picode.debug.dismiss', "Close"), () => {
			this.finished = undefined;
			this.refresh.schedule();
		}, Codicon.close);
		this.floatButton(view.toolbar);
		for (const node of [view.threads, view.stack, view.values, view.watches, view.breakpoints, view.helper, view.console]) {
			clearNode(node);
		}
		this.drawBreakpoints(view.breakpoints, undefined);
		view.waiting.style.display = 'none';
		view.editorHost.style.display = view.editor.hasModel() ? '' : 'none';
		this.shownFrame = undefined;

		const box = append(view.helper, $('.picode-debug-helper'));
		append(box, buildPicodeMascot('debugging'));
		const said = append(box, $('span.picode-debug-said'));
		append(said, $('strong')).textContent = localize('picode.debug.ended', "{0} has finished.", finished.name);
		this.button(this.drawStore, box, 'picode-debug-plain', localize('picode.debug.explain', "Explain it"), () => this.ask(buildOutputPrompt(finished.name, finished.output)), Codicon.sparkle);

		for (const line of finished.output.slice(-200)) {
			append(view.console, $('div')).textContent = line;
		}
		view.console.scrollTop = view.console.scrollHeight;
	}

	/** Which part of the program to look at, when there is more than one. */
	private drawThreads(into: HTMLElement): void {
		clearNode(into);
		const threads = this.debugService.getModel().getSessions().flatMap(session => session.getAllThreads());
		if (threads.length < 2) {
			return;
		}
		append(into, $('h4')).textContent = localize('picode.debug.threads', "Running");
		const focused = this.debugService.getViewModel().focusedThread;
		for (const thread of threads) {
			const row = this.button(this.drawStore, into, 'picode-debug-row', '', () => this.debugService.focusStackFrame(undefined, thread, thread.session, { explicit: true }));
			row.classList.toggle('on', thread.getId() === focused?.getId());
			append(row, $('span')).textContent = thread.name;
			append(row, $('small')).textContent = thread.session.getLabel();
		}
	}

	private drawToolbar(into: HTMLElement, session: IDebugSession, paused: boolean): void {
		clearNode(into);
		const root = rootOf(session);
		const thread = () => this.debugService.getViewModel().focusedThread ?? session.getAllThreads()[0];
		const tool = (label: string, icon: ThemeIcon, command: string, run: () => unknown, className = 'picode-debug-tool') => {
			const button = this.button(this.drawStore, into, className, label, run, icon);
			const keys = this.keybindingService.lookupKeybinding(command)?.getLabel();
			button.title = keys ? `${label} (${keys})` : label;
			return button;
		};
		if (paused) {
			tool(localize('picode.debug.continue', "Continue"), Codicon.debugContinue, 'workbench.action.debug.continue', () => thread()?.continue(), 'picode-debug-go');
		} else {
			tool(localize('picode.debug.pause', "Pause"), Codicon.debugPause, 'workbench.action.debug.pause', () => thread()?.pause());
		}
		tool(localize('picode.debug.over', "Step"), Codicon.debugStepOver, 'workbench.action.debug.stepOver', () => thread()?.next()).disabled = !paused;
		tool(localize('picode.debug.into', "Step into"), Codicon.debugStepInto, 'workbench.action.debug.stepInto', () => thread()?.stepIn()).disabled = !paused;
		tool(localize('picode.debug.out', "Step out"), Codicon.debugStepOut, 'workbench.action.debug.stepOut', () => thread()?.stepOut()).disabled = !paused;
		tool(localize('picode.debug.restart', "Restart"), Codicon.debugRestart, 'workbench.action.debug.restart', () => this.debugService.restartSession(root));
		const attached = root.configuration.request === 'attach';
		tool(attached ? localize('picode.debug.disconnect', "Disconnect") : localize('picode.debug.stop', "Stop"), attached ? Codicon.debugDisconnect : Codicon.debugStop, 'workbench.action.debug.stop', () => this.debugService.stopSession(root), 'picode-debug-stop');
		this.floatButton(into);
	}

	private async drawCode(view: ISessionView, frame: IStackFrame | undefined, generation: number): Promise<void> {
		clearNode(view.helper);
		view.waiting.style.display = frame ? 'none' : '';
		view.editorHost.style.display = frame ? '' : 'none';
		if (!frame) {
			this.shownFrame = undefined;
			return;
		}
		const key = `${frame.getId()}`;
		if (key !== this.shownFrame) {
			try {
				const reference = await this.textModelService.createModelReference(frame.source.uri);
				if (generation !== this.generation) {
					reference.dispose();
					return;
				}
				view.editor.setModel(reference.object.textEditorModel);
				this.code.value = reference;
				view.editor.setPosition({ lineNumber: frame.range.startLineNumber, column: 1 });
				view.editor.revealLineInCenter(frame.range.startLineNumber);
				this.shownFrame = key;
			} catch {
				// Code that cannot be read (inside a runtime) leaves only its name.
				view.editor.setModel(null);
			}
		}

		const box = append(view.helper, $('.picode-debug-helper'));
		append(box, buildPicodeMascot('debugging')).classList.add('found');
		const line = frame.range.startLineNumber;
		const error = await pauseError(frame);
		if (generation !== this.generation) {
			return;
		}
		box.classList.toggle('failed', !!error);
		const said = append(box, $('span.picode-debug-said'));
		append(said, $('strong')).textContent = error ?? localize('picode.debug.stoppedAt', "Stopped in {0}, line {1}.", frame.name, line);
		append(said, $('small')).textContent = frame.source.name;
		const ask = async (kind: 'explain' | 'fix') => this.ask(await pausePrompt(kind, frame));
		this.button(this.drawStore, box, 'picode-debug-primary', localize('picode.debug.fix', "Fix it"), () => ask('fix'));
		this.button(this.drawStore, box, 'picode-debug-plain', localize('picode.debug.explain', "Explain it"), () => ask('explain'));
		this.iconButton(this.drawStore, box, Codicon.goToFile, localize('picode.debug.openFile', "Open file"), () => this.editorService.openEditor({ resource: frame.source.uri, options: { selection: { startLineNumber: line, startColumn: 1 } } }));
	}

	private drawConsole(into: HTMLElement, session: IDebugSession): void {
		clearNode(into);
		// A child session hands out the run's whole console, its parent's lines included.
		for (const element of session.getReplElements().slice(-200)) {
			const row = append(into, $('div'));
			row.textContent = element.toString();
			const severity = (element as { severity?: Severity }).severity;
			row.classList.toggle('error', severity === Severity.Error);
			row.classList.toggle('warning', severity === Severity.Warning);
		}
		into.scrollTop = into.scrollHeight;
	}

	private valueRow(into: HTMLElement, name: string, value: string, depth: number): HTMLElement {
		const row = append(into, $('.picode-debug-value'));
		row.style.paddingLeft = `${8 + depth * 14}px`;
		append(row, $('span')).textContent = name;
		append(row, $('b')).textContent = value;
		row.title = `${name} = ${value}`;
		return row;
	}

	private expander(row: HTMLElement, key: string, open: boolean): void {
		row.classList.add('parent');
		row.tabIndex = 0;
		row.setAttribute('role', 'button');
		row.setAttribute('aria-expanded', String(open));
		const toggle = () => {
			if (!this.expanded.delete(key)) {
				this.expanded.add(key);
			}
			this.refresh.schedule();
		};
		this.drawStore.add(addDisposableListener(row, EventType.CLICK, toggle));
		this.drawStore.add(addDisposableListener(row, EventType.KEY_DOWN, (event: KeyboardEvent) => {
			if (event.key === 'Enter') {
				toggle();
			}
		}));
	}

	/** Changes a value in the running program; Escape or leaving the box keeps it as it was. */
	private editValue(row: HTMLElement, variable: Variable, frame: IStackFrame): void {
		this.editingValue = true;
		const input = $('input.picode-debug-input', { type: 'text' }) as HTMLInputElement;
		input.value = variable.value;
		input.setAttribute('aria-label', variable.name);
		// eslint-disable-next-line no-restricted-syntax
		row.querySelector('b')?.replaceWith(input);
		input.select();
		const done = () => {
			this.editingValue = false;
			this.refresh.schedule();
		};
		this.drawStore.add(addDisposableListener(input, EventType.CLICK, event => event.stopPropagation()));
		this.drawStore.add(addDisposableListener(input, EventType.BLUR, done));
		this.drawStore.add(addDisposableListener(input, EventType.KEY_DOWN, async (event: KeyboardEvent) => {
			event.stopPropagation();
			if (event.key === 'Enter') {
				await variable.setVariable(input.value, frame);
				done();
			} else if (event.key === 'Escape') {
				done();
			}
		}));
	}

	private async drawValues(into: HTMLElement, frame: IStackFrame | undefined, generation: number): Promise<void> {
		const rows = $('div');
		const canSet = !!frame?.thread.session.capabilities.supportsSetVariable;
		const add = async (items: IExpression[], path: string, depth: number): Promise<void> => {
			for (const item of items.slice(0, 100)) {
				const key = `${path}/${item.name}`;
				const row = this.valueRow(rows, item.name, item.value, depth);
				this.iconButton(this.drawStore, row, Codicon.eye, localize('picode.debug.watchThis', "Watch this value"), () => this.debugService.addWatchExpression(item.name));
				if (canSet && item instanceof Variable) {
					this.iconButton(this.drawStore, row, Codicon.edit, localize('picode.debug.change', "Change value"), () => this.editValue(row, item, frame!));
				}
				// eslint-disable-next-line no-restricted-syntax
				for (const button of row.querySelectorAll('button')) {
					this.drawStore.add(addDisposableListener(button, EventType.CLICK, event => event.stopPropagation()));
				}
				if (!item.hasChildren) {
					continue;
				}
				const open = this.expanded.has(key);
				this.expander(row, key, open);
				if (open) {
					await add(await item.getChildren(), key, depth + 1);
				}
			}
		};
		const scopes: IScope[] = frame ? await frame.getScopes() : [];
		for (const scope of scopes) {
			// Cheap groups start open and costly ones closed; a click turns either over.
			const key = `scope/${scope.name}`;
			const open = scope.expensive === this.expanded.has(key);
			const head = append(rows, $('.picode-debug-value.scope'));
			append(head, $('span')).textContent = scope.name;
			this.expander(head, key, open);
			if (open) {
				await add(await scope.getChildren(), scope.name, 1);
			}
		}
		if (generation === this.generation) {
			clearNode(into);
			into.append(...rows.childNodes);
		}
	}
}

Registry.as<IEditorPaneRegistry>(EditorExtensions.EditorPane).registerEditorPane(
	EditorPaneDescriptor.create(PicodeDebugEditor, EDITOR_ID, localize('picode.debug.title', "Debug")),
	[new SyncDescriptor(PicodeDebugInput)]
);

class PicodeDebugInputSerializer implements IEditorSerializer {
	canSerialize(editorInput: EditorInput): boolean {
		// In the Agent layout a page takes the chat's place and is not a tab to bring back.
		return editorInput instanceof PicodeDebugInput && currentPicodeLayout() !== 'agent';
	}
	serialize(): string {
		return '{}';
	}
	deserialize(): PicodeDebugInput {
		return new PicodeDebugInput();
	}
}
Registry.as<IEditorFactoryRegistry>(EditorExtensions.EditorFactory).registerEditorSerializer(INPUT_ID, PicodeDebugInputSerializer);

registerAction2(class extends Action2 {
	constructor() {
		super({
			id: PICODE_SHOW_DEBUG_COMMAND_ID,
			title: localize2('picode.debug.command', "Open Debug Page"),
			category: localize2('picode.category', "PiCode"),
			icon: Codicon.debugAlt,
			f1: true,
		});
	}
	run(accessor: ServicesAccessor): Promise<void> {
		return openPicodePage(accessor, PicodeDebugInput, () => new PicodeDebugInput());
	}
});

// The Editor layout's Run and Debug icon opens this page; VS Code's own view stays behind its shortcut.
picodeActivityPages.set(DEBUG_VIEWLET_ID, {
	commandId: PICODE_SHOW_DEBUG_COMMAND_ID,
	applies: configurationService => picodeLayoutOf(configurationService) === 'editor',
	shows: editor => editor instanceof PicodeDebugInput,
});
