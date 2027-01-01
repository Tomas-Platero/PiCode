/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The repository page, laid out like a desktop git client: actions on top; local changes, all commits,
 * branches, remotes, tags and stashes on the left; the unstaged and staged files with their diff and
 * the commit box, or the commit graph with each commit's detail. It can move to a window of its own.
 * The git work is the connector's (`extensions/picode/src/review-repo.ts`); this only draws and asks.
 */

import './media/picodeReview.css';
import { $, addDisposableListener, append, clearNode, Dimension, EventType } from '../../../../base/browser/dom.js';
import { RunOnceScheduler } from '../../../../base/common/async.js';
import { CancellationToken } from '../../../../base/common/cancellation.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { fromNow } from '../../../../base/common/date.js';
import { DisposableStore } from '../../../../base/common/lifecycle.js';
import { basename, joinPath } from '../../../../base/common/resources.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { URI } from '../../../../base/common/uri.js';
import { localize, localize2 } from '../../../../nls.js';
import { Action2, registerAction2 } from '../../../../platform/actions/common/actions.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IDialogService } from '../../../../platform/dialogs/common/dialogs.js';
import { IEditorOptions } from '../../../../platform/editor/common/editor.js';
import { IFileService } from '../../../../platform/files/common/files.js';
import { SyncDescriptor } from '../../../../platform/instantiation/common/descriptors.js';
import { IInstantiationService, ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { INotificationService } from '../../../../platform/notification/common/notification.js';
import { IOpenerService } from '../../../../platform/opener/common/opener.js';
import { IQuickInputService } from '../../../../platform/quickinput/common/quickInput.js';
import { Registry } from '../../../../platform/registry/common/platform.js';
import { IStorageService } from '../../../../platform/storage/common/storage.js';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry.js';
import { IThemeService } from '../../../../platform/theme/common/themeService.js';
import { IWorkspaceContextService } from '../../../../platform/workspace/common/workspace.js';
import { EditorPaneDescriptor, IEditorPaneRegistry } from '../../../browser/editor.js';
import { EditorPane } from '../../../browser/parts/editor/editorPane.js';
import { EditorExtensions, IEditorFactoryRegistry, IEditorOpenContext, IEditorSerializer, IUntypedEditorInput } from '../../../common/editor.js';
import { EditorInput } from '../../../common/editor/editorInput.js';
import { picodeActivityPages } from '../../../common/picodeActivityPages.js';
import { IEditorGroup } from '../../../services/editor/common/editorGroupsService.js';
import { IEditorService } from '../../../services/editor/common/editorService.js';
import { IHostService } from '../../../services/host/browser/host.js';
import { currentPicodeLayout } from './picodeLayoutStyle.js';
import { buildPicodeMascot } from './picodeMascot.js';
import './picodeActivityPageMode.js';
import './picodeDebug.js';
import { openPicodePage } from './picodePageBesideChat.js';
import { PicodeReviewPulls } from './picodeReviewPulls.js';

export const PICODE_SHOW_REVIEW_COMMAND_ID = 'picode.review.show';
const EDITOR_ID = 'workbench.editor.picodeReview';
export const PICODE_REVIEW_INPUT_ID = 'workbench.input.picodeReview';
const SCM_CONTAINER_ID = 'workbench.view.scm';
const GRAPH_COLORS = 8;
const LANE_WIDTH = 14;
const ROW_HEIGHT = 24;

type Status = 'added' | 'modified' | 'deleted' | 'renamed' | 'conflict';
type Side = 'unstaged' | 'staged';

interface IFile {
	readonly path: string;
	readonly from?: string;
	readonly status: Status;
	readonly untracked?: boolean;
}

interface IState {
	readonly root: string;
	readonly branch: string;
	readonly unstaged: readonly IFile[];
	readonly staged: readonly IFile[];
	readonly branches: readonly { readonly name: string; readonly current: boolean; readonly ahead: number; readonly behind: number }[];
	readonly remotes: readonly { readonly name: string; readonly branches: readonly string[] }[];
	readonly tags: readonly string[];
	readonly stashes: readonly { readonly ref: string; readonly message: string }[];
}

interface IDiff {
	readonly lines: readonly { readonly kind: 'context' | 'add' | 'del' | 'hunk'; readonly text: string; readonly before?: number; readonly after?: number }[];
	readonly binary: boolean;
	readonly truncated: boolean;
}

interface ICommit {
	readonly hash: string;
	readonly parents: readonly string[];
	readonly refs: readonly { readonly name: string; readonly kind: 'head' | 'branch' | 'remote' | 'tag' }[];
	readonly author: string;
	readonly email: string;
	readonly date: number;
	readonly subject: string;
}

interface IEdge { readonly from: number; readonly to: number; readonly color: number }
interface IGraphRow { readonly column: number; readonly color: number; readonly top: readonly IEdge[]; readonly bottom: readonly IEdge[] }
interface ILog { readonly commits: readonly ICommit[]; readonly rows: readonly IGraphRow[] }
interface ICommitDetail extends ICommit { readonly body: string; readonly committer: string; readonly files: readonly IFile[] }
interface IResult { readonly ok: boolean; readonly detail: string }

interface ITreeNode {
	readonly name: string;
	readonly folders: Map<string, ITreeNode>;
	readonly files: IFile[];
}

const LETTER: Record<Status, string> = { added: '+', modified: 'M', deleted: '−', renamed: 'R', conflict: '!' };

/** The one repository page: there is no file behind it. */
export class PicodeReviewInput extends EditorInput {
	readonly resource = URI.from({ scheme: 'picode-review', path: '/' });

	override get typeId(): string {
		return PICODE_REVIEW_INPUT_ID;
	}

	override matches(otherInput: EditorInput | IUntypedEditorInput): boolean {
		return super.matches(otherInput) || otherInput instanceof PicodeReviewInput;
	}

	override getName(): string {
		return localize('picode.review.title', "Changes");
	}

	override getIcon(): ThemeIcon {
		return Codicon.gitCompare;
	}

	override async resolve(): Promise<null> {
		return null;
	}
}

function icon(parent: HTMLElement, codicon: ThemeIcon): HTMLElement {
	return append(parent, $(`span${ThemeIcon.asCSSSelector(codicon)}`, { 'aria-hidden': 'true' }));
}

function initials(name: string): string {
	return name.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0].toUpperCase()).join('');
}

function graphSvg(parent: HTMLElement, row: IGraphRow, width: number): void {
	const make = (tag: string, attributes: Record<string, string | number>) => {
		const element = parent.ownerDocument.createElementNS('http://www.w3.org/2000/svg', tag);
		for (const [key, value] of Object.entries(attributes)) {
			element.setAttribute(key, String(value));
		}
		return element;
	};
	const x = (lane: number) => lane * LANE_WIDTH + LANE_WIDTH / 2;
	const middle = ROW_HEIGHT / 2;
	const svg = make('svg', { width: width * LANE_WIDTH, height: ROW_HEIGHT, 'aria-hidden': 'true' });
	const line = (edge: IEdge, y1: number, y2: number) => {
		const [a, b] = [x(edge.from), x(edge.to)];
		const d = a === b ? `M${a} ${y1}V${y2}` : `M${a} ${y1}C${a} ${(y1 + y2) / 2} ${b} ${(y1 + y2) / 2} ${b} ${y2}`;
		svg.appendChild(make('path', { d, class: `picode-graph-${edge.color % GRAPH_COLORS}` }));
	};
	row.top.forEach(edge => line(edge, 0, middle));
	row.bottom.forEach(edge => line(edge, middle, ROW_HEIGHT));
	svg.appendChild(make('circle', { cx: x(row.column), cy: middle, r: 4, class: `picode-graph-node picode-graph-${row.color % GRAPH_COLORS}` }));
	parent.appendChild(svg);
}

class PicodeReviewEditor extends EditorPane {
	private root!: HTMLElement;
	private content: HTMLElement | undefined;
	private state: IState | undefined;
	private log: ILog | undefined;
	private loaded = false;
	private folder: URI | undefined;
	private view: 'changes' | 'commits' | 'pulls' = 'changes';
	private pulls: PicodeReviewPulls | undefined;
	private selected: { side: Side; path: string } | undefined;
	private commitHash: string | undefined;
	private subject = '';
	private description = '';
	private amend = false;
	private busy: string | undefined;
	private readonly closed = new Set<string>();
	private generation = 0;
	private lastDrawn = '';
	private readonly visibleStore = this._register(new DisposableStore());
	private readonly drawStore = this._register(new DisposableStore());
	private readonly contentStore = this._register(new DisposableStore());
	private readonly diffStore = this._register(new DisposableStore());

	constructor(
		group: IEditorGroup,
		@ITelemetryService telemetryService: ITelemetryService,
		@IThemeService themeService: IThemeService,
		@IStorageService storageService: IStorageService,
		@ICommandService private readonly commandService: ICommandService,
		@IDialogService private readonly dialogService: IDialogService,
		@IFileService private readonly fileService: IFileService,
		@INotificationService private readonly notificationService: INotificationService,
		@IOpenerService private readonly openerService: IOpenerService,
		@IQuickInputService private readonly quickInputService: IQuickInputService,
		@IEditorService private readonly editorService: IEditorService,
		@IHostService private readonly hostService: IHostService,
		@IWorkspaceContextService private readonly contextService: IWorkspaceContextService,
		@IInstantiationService private readonly instantiationService: IInstantiationService,
	) {
		super(EDITOR_ID, group, telemetryService, themeService, storageService);
	}

	protected createEditor(parent: HTMLElement): void {
		this.root = append(parent, $('.picode-review', { tabindex: '-1' }));
	}

	override async setInput(input: EditorInput, options: IEditorOptions | undefined, context: IEditorOpenContext, token: CancellationToken): Promise<void> {
		await super.setInput(input, options, context, token);
		this.lastDrawn = '';
		void this.refresh();
	}

	protected override setEditorVisible(visible: boolean): void {
		super.setEditorVisible(visible);
		this.visibleStore.clear();
		if (!visible) {
			return;
		}
		// Whatever changes the files (the agent, a terminal, another editor) shows up on its own.
		const later = this.visibleStore.add(new RunOnceScheduler(() => void this.refresh(), 700));
		this.visibleStore.add(this.fileService.onDidFilesChange(() => later.schedule()));
		this.visibleStore.add(this.hostService.onDidChangeFocus(focused => focused && later.schedule()));
		this.visibleStore.add(this.contextService.onDidChangeWorkspaceFolders(() => later.schedule()));
		later.schedule();
	}

	override layout(_dimension: Dimension): void {
		// The page fills its container through CSS.
	}

	override focus(): void {
		super.focus();
		this.root?.focus();
	}

	private folders(): readonly URI[] {
		return this.contextService.getWorkspace().folders.map(folder => folder.uri).filter(uri => uri.scheme === 'file');
	}

	private async refresh(): Promise<void> {
		const generation = ++this.generation;
		const folders = this.folders();
		if (!folders.some(folder => folder.toString() === this.folder?.toString())) {
			this.folder = folders[0];
		}
		const state = this.folder ? await this.commandService.executeCommand<IState | undefined>('picode.review.repo', this.folder.fsPath) : undefined;
		const log = state && this.view === 'commits' ? await this.commandService.executeCommand<ILog>('picode.review.log', state.root) : undefined;
		if (generation !== this.generation) {
			return;
		}
		this.state = state ?? undefined;
		this.log = log ?? this.log;
		this.loaded = true;
		this.keepSelection();
		// Redraw only on a real change, so the message being typed keeps its caret.
		const drawn = JSON.stringify([this.state, this.view === 'commits' ? this.log : undefined, this.folder?.toString(), this.view]);
		if (drawn !== this.lastDrawn) {
			this.lastDrawn = drawn;
			this.draw();
		} else if (this.view === 'changes') {
			void this.drawFileDiff();
		}
	}

	private keepSelection(): void {
		const state = this.state;
		if (!state) {
			this.selected = undefined;
			return;
		}
		const still = this.selected && state[this.selected.side].some(file => file.path === this.selected!.path);
		if (!still) {
			const side: Side = state.unstaged.length ? 'unstaged' : 'staged';
			const first = state[side][0];
			this.selected = first ? { side, path: first.path } : undefined;
		}
		if (this.log && !this.log.commits.some(commit => commit.hash === this.commitHash)) {
			this.commitHash = this.log.commits[0]?.hash;
		}
	}

	private redraw(): void {
		this.lastDrawn = '';
		void this.refresh();
	}

	private button(store: DisposableStore, parent: HTMLElement, className: string, label: string | undefined, run: () => unknown, codicon?: ThemeIcon): HTMLButtonElement {
		const button = append(parent, $<HTMLButtonElement>(`button.${className}`, { type: 'button' }));
		if (codicon) {
			icon(button, codicon);
		}
		if (label !== undefined) {
			append(button, $('span')).textContent = label;
		}
		store.add(addDisposableListener(button, EventType.CLICK, () => void run()));
		return button;
	}

	private draw(): void {
		if (!this.root) {
			return;
		}
		this.drawStore.clear();
		this.contentStore.clear();
		this.diffStore.clear();
		clearNode(this.root);
		this.content = undefined;
		const state = this.state;
		if (!state) {
			const empty = append(this.root, $('.picode-review-empty'));
			empty.appendChild(buildPicodeMascot('repo'));
			append(empty, $('p')).textContent = !this.loaded ? localize('picode.review.loading', "Reading the changes…")
				: this.folder ? localize('picode.review.noRepository', "This folder has no version history yet.")
					: localize('picode.review.noFolder', "Open a folder to see its changes.");
			if (this.loaded && this.folder) {
				this.button(this.drawStore, empty, 'picode-review-secondary', localize('picode.review.init', "Initialize Repository"), async () => {
					await this.commandService.executeCommand('git.init');
					await this.refresh();
				});
			}
			return;
		}
		this.drawToolbar(state);
		const body = append(this.root, $('.picode-review-columns'));
		this.drawSidebar(append(body, $('.picode-review-nav')), state);
		this.content = append(body, $('.picode-review-content'));
		if (this.view === 'pulls') {
			void this.pullsView().render(this.content, this.folder!);
		} else if (this.view === 'changes') {
			this.drawChanges(this.content, state);
		} else {
			this.drawCommits(this.content);
		}
	}

	private pullsView(): PicodeReviewPulls {
		this.pulls ??= this._register(this.instantiationService.createInstance(PicodeReviewPulls,
			async () => {
				// In a window of its own the page can stay: the chat is not behind it.
				if (this.input && this.editorService.activeEditor === this.input) {
					await this.group.closeEditor(this.input);
				}
			},
			() => this.draw()));
		return this.pulls;
	}

	// -- Toolbar ---------------------------------------------------------------------------------

	private async act(state: IState, name: string, action: object): Promise<boolean> {
		if (this.busy) {
			return false;
		}
		this.busy = name;
		this.root.classList.add('busy');
		const result = await this.commandService.executeCommand<IResult>('picode.review.action', state.root, action);
		this.busy = undefined;
		this.root.classList.remove('busy');
		if (result && !result.ok) {
			this.notificationService.warn(localize('picode.review.commitFailed', "That didn’t work: {0}", result.detail));
		}
		this.lastDrawn = '';
		await this.refresh();
		return !!result?.ok;
	}

	private drawToolbar(state: IState): void {
		const bar = append(this.root, $('.picode-review-toolbar'));
		const current = state.branches.find(branch => branch.current);
		const tool = (label: string, codicon: ThemeIcon, run: () => unknown, count?: number) => {
			const button = this.button(this.drawStore, bar, 'picode-review-tool', label, run, codicon);
			if (count) {
				append(button, $('span.picode-review-count')).textContent = String(count);
			}
			return button;
		};
		tool(localize('picode.review.fetch', "Fetch"), Codicon.sync, () => this.act(state, 'fetch', { kind: 'fetch' }));
		tool(localize('picode.review.pull', "Pull"), Codicon.arrowDown, () => this.act(state, 'pull', { kind: 'pull' }), current?.behind);
		tool(localize('picode.review.push', "Push"), Codicon.arrowUp, () => this.act(state, 'push', { kind: 'push' }), current?.ahead);
		tool(localize('picode.review.stash', "Stash"), Codicon.archive, () => this.act(state, 'stash', { kind: 'stash' }))
			.disabled = state.unstaged.length + state.staged.length === 0;
		tool(localize('picode.review.branch', "Branch"), Codicon.gitBranch, async () => {
			const name = await this.quickInputService.input({ prompt: localize('picode.review.branchName', "Name of the new branch") });
			if (name?.trim()) {
				await this.act(state, 'branch', { kind: 'branch', name: name.trim() });
			}
		});

		const where = append(bar, $('.picode-review-where'));
		const folders = this.folders();
		if (folders.length > 1) {
			const select = append(where, $<HTMLSelectElement>('select', { 'aria-label': localize('picode.review.folder', "Folder") }));
			for (const folder of folders) {
				const option = append(select, $<HTMLOptionElement>('option', { value: folder.toString() }));
				option.textContent = basename(folder);
				option.selected = folder.toString() === this.folder?.toString();
			}
			this.drawStore.add(addDisposableListener(select, EventType.CHANGE, () => {
				this.folder = URI.parse(select.value);
				this.selected = undefined;
				this.log = undefined;
				this.redraw();
			}));
		} else {
			append(where, $('strong')).textContent = this.folder ? basename(this.folder) : '';
		}
		const branch = append(where, $('span'));
		icon(branch, Codicon.gitBranch);
		append(branch, $('span')).textContent = state.branch || localize('picode.review.detached', "No branch");

		tool(localize('picode.review.pullRequest', "Pull Request"), Codicon.gitPullRequest, () => this.pullRequest(state));
		tool(localize('picode.review.newWindow', "New Window"), Codicon.multipleWindows, async () => {
			await this.editorService.openEditor(this.input!, { pinned: true }, this.group.id);
			await this.commandService.executeCommand('workbench.action.moveEditorToNewWindow');
		});
	}

	private async pullRequest(state: IState): Promise<void> {
		const url = await this.commandService.executeCommand<string | undefined>('picode.review.pullRequestUrl', state.root, state.branch);
		if (!url) {
			this.notificationService.info(localize('picode.review.prNotHere', "Switch to a branch of a GitHub project, other than the main one, to create a pull request."));
			return;
		}
		if (await this.act(state, 'push', { kind: 'push' })) {
			await this.openerService.open(URI.parse(url), { openExternal: true });
		}
	}

	// -- Side list -------------------------------------------------------------------------------

	private drawSidebar(nav: HTMLElement, state: IState): void {
		const list = append(nav, $('.picode-review-navlist'));
		const view = (id: 'changes' | 'commits' | 'pulls', label: string, codicon: ThemeIcon, count?: number) => {
			const button = this.button(this.drawStore, list, 'picode-review-item', label, () => {
				this.view = id;
				this.redraw();
			}, codicon);
			button.classList.toggle('selected', this.view === id);
			if (count) {
				append(button, $('span.picode-review-count')).textContent = String(count);
			}
		};
		view('changes', localize('picode.review.localChanges', "Local Changes"), Codicon.diff, new Set([...state.unstaged, ...state.staged].map(file => file.path)).size);
		view('commits', localize('picode.review.allCommits', "All Commits"), Codicon.history);
		view('pulls', localize('picode.pulls.title', "Pull Requests"), Codicon.gitPullRequest, this.pulls?.count);

		const section = (id: string, title: string, fill: (into: HTMLElement) => void) => {
			const head = this.button(this.drawStore, list, 'picode-review-section', title, () => {
				if (!this.closed.delete(id)) {
					this.closed.add(id);
				}
				this.draw();
			}, this.closed.has(id) ? Codicon.chevronRight : Codicon.chevronDown);
			head.setAttribute('aria-expanded', String(!this.closed.has(id)));
			if (!this.closed.has(id)) {
				fill(append(list, $('.picode-review-group')));
			}
		};
		const item = (into: HTMLElement, label: string, codicon: ThemeIcon, run: (() => unknown) | undefined, title: string) => {
			const button = this.button(this.drawStore, into, 'picode-review-item', label, run ?? (() => { }), codicon);
			button.title = title;
			return button;
		};
		const switchTo = localize('picode.review.switchBranch', "Switch Branch");
		section('branches', localize('picode.review.branches', "Branches"), into => {
			for (const branch of state.branches) {
				const row = item(into, branch.name, branch.current ? Codicon.check : Codicon.gitBranch, branch.current ? undefined : () => this.act(state, 'checkout', { kind: 'checkout', name: branch.name }), branch.current ? branch.name : switchTo);
				row.classList.toggle('current', branch.current);
				const drift = `${branch.ahead ? `↑${branch.ahead} ` : ''}${branch.behind ? `↓${branch.behind}` : ''}`.trim();
				if (drift) {
					append(row, $('span.picode-review-drift')).textContent = drift;
				}
			}
		});
		section('remotes', localize('picode.review.remotes', "Remotes"), into => {
			for (const remote of state.remotes) {
				append(into, $('.picode-review-remote')).textContent = remote.name;
				for (const branch of remote.branches) {
					const local = state.branches.some(known => known.name === branch);
					item(into, branch, Codicon.cloud, () => this.act(state, 'checkout', local ? { kind: 'checkout', name: branch } : { kind: 'checkout', name: `${remote.name}/${branch}`, remote: true }), switchTo);
				}
			}
		});
		section('tags', localize('picode.review.tags', "Tags"), into => {
			for (const tag of state.tags) {
				item(into, tag, Codicon.tag, undefined, tag);
			}
		});
		section('stashes', localize('picode.review.stashes', "Stashes"), into => {
			for (const stash of state.stashes) {
				item(into, stash.message, Codicon.archive, async () => {
					const { confirmed } = await this.dialogService.confirm({ message: localize('picode.review.popConfirm', "Bring back these stashed changes?"), detail: stash.message, primaryButton: localize('picode.review.pop', "Pop Stash") });
					if (confirmed) {
						await this.act(state, 'pop', { kind: 'pop', ref: stash.ref });
					}
				}, localize('picode.review.pop', "Pop Stash"));
			}
		});
		append(nav, $('.picode-review-mascot')).appendChild(buildPicodeMascot('repo'));
	}

	// -- Local changes ---------------------------------------------------------------------------

	private drawChanges(content: HTMLElement, state: IState): void {
		content.classList.add('changes');
		const lists = append(content, $('.picode-review-lists'));
		this.drawFileList(lists, state, 'unstaged');
		this.drawFileList(lists, state, 'staged');
		const right = append(content, $('.picode-review-right'));
		append(right, $('.picode-review-diff'));
		this.drawCommitBox(right, state);
		void this.drawFileDiff();
	}

	private drawFileList(lists: HTMLElement, state: IState, side: Side): void {
		const files = state[side];
		const box = append(lists, $('.picode-review-list'));
		const head = append(box, $('.picode-review-listhead'));
		append(head, $('strong')).textContent = side === 'unstaged' ? localize('picode.review.unstaged', "Unstaged") : localize('picode.review.staged', "Staged");
		const move = (paths: readonly string[]) => this.act(state, 'stage', { kind: side === 'unstaged' ? 'stage' : 'unstage', paths });
		const mine = this.selected?.side === side ? this.selected.path : undefined;
		const all = this.button(this.drawStore, head, 'picode-review-secondary', side === 'unstaged' ? localize('picode.review.stageAll', "Stage All") : localize('picode.review.unstageAll', "Unstage All"),
			() => move(files.flatMap(file => file.from ? [file.from, file.path] : [file.path])));
		all.disabled = files.length === 0;
		if (mine) {
			const file = files.find(known => known.path === mine)!;
			this.button(this.drawStore, head, 'picode-review-secondary', side === 'unstaged' ? localize('picode.review.stageOne', "Stage") : localize('picode.review.unstageOne', "Unstage"),
				() => move(file.from ? [file.from, file.path] : [file.path]));
		}
		const tree = append(box, $('.picode-review-tree'));
		if (files.length === 0) {
			append(tree, $('.picode-review-note')).textContent = side === 'unstaged'
				? localize('picode.review.noUnstaged', "Nothing left to stage.")
				: localize('picode.review.noStaged', "Stage the files you want in the next commit.");
		}
		const root: ITreeNode = { name: '', folders: new Map(), files: [] };
		for (const file of files) {
			const parts = file.path.split('/');
			let node = root;
			for (const part of parts.slice(0, -1)) {
				let next = node.folders.get(part);
				if (!next) {
					next = { name: part, folders: new Map(), files: [] };
					node.folders.set(part, next);
				}
				node = next;
			}
			node.files.push(file);
		}
		const draw = (node: ITreeNode, depth: number, prefix: string) => {
			for (let folder of node.folders.values()) {
				// A folder with nothing but one folder reads as one line.
				let name = folder.name;
				while (folder.files.length === 0 && folder.folders.size === 1) {
					folder = folder.folders.values().next().value!;
					name = `${name}/${folder.name}`;
				}
				const key = `${side}:${prefix}${name}`;
				const open = !this.closed.has(key);
				const row = this.button(this.drawStore, tree, 'picode-review-folder', name, () => {
					if (!this.closed.delete(key)) {
						this.closed.add(key);
					}
					this.draw();
				}, open ? Codicon.chevronDown : Codicon.chevronRight);
				row.style.paddingLeft = `${depth * 14 + 4}px`;
				row.setAttribute('aria-expanded', String(open));
				if (open) {
					draw(folder, depth + 1, `${prefix}${name}/`);
				}
			}
			for (const file of node.files) {
				const row = this.button(this.drawStore, tree, 'picode-review-file', undefined, () => {
					const again = this.selected?.side === side && this.selected.path === file.path;
					if (!again) {
						this.selected = { side, path: file.path };
						this.draw();
					}
				});
				row.style.paddingLeft = `${depth * 14 + 18}px`;
				row.classList.toggle('selected', mine === file.path);
				row.title = file.from ? `${file.from} → ${file.path}` : file.path;
				append(row, $(`span.picode-review-letter.${file.status}`)).textContent = LETTER[file.status];
				append(row, $('span.picode-review-base')).textContent = file.path.slice(file.path.lastIndexOf('/') + 1);
				this.drawStore.add(addDisposableListener(row, EventType.DBLCLICK, () => void move(file.from ? [file.from, file.path] : [file.path])));
			}
		};
		draw(root, 0, '');
	}

	private drawCommitBox(right: HTMLElement, state: IState): void {
		const box = append(right, $('.picode-review-commitbox'));
		const subject = append(box, $<HTMLInputElement>('input.picode-review-subjectinput', { type: 'text', placeholder: localize('picode.review.subject', "Commit subject"), 'aria-label': localize('picode.review.subject', "Commit subject") }));
		subject.value = this.subject;
		const description = append(box, $<HTMLTextAreaElement>('textarea', { rows: '3', placeholder: localize('picode.review.description', "Description"), 'aria-label': localize('picode.review.description', "Description") }));
		description.value = this.description;
		const foot = append(box, $('.picode-review-commitfoot'));
		const label = append(foot, $('label'));
		const amend = append(label, $<HTMLInputElement>('input', { type: 'checkbox' }));
		amend.checked = this.amend;
		append(label, $('span')).textContent = localize('picode.review.amend', "Amend");
		const write = this.button(this.drawStore, foot, 'picode-review-write', localize('picode.review.write', "Write the message for me"), async () => {
			write.disabled = true;
			write.classList.add('working');
			const written = await this.commandService.executeCommand<string | undefined>('picode.review.message', state.root);
			write.classList.remove('working');
			if (written) {
				this.subject = written.split('\n')[0];
				subject.value = this.subject;
			}
			update();
		}, Codicon.sparkle);
		const commit = this.button(this.drawStore, foot, 'picode-review-primary', localize('picode.review.commitOnly', "Commit"), async () => {
			const done = await this.act(state, 'commit', { kind: 'commit', subject: this.subject, description: this.description, amend: this.amend });
			if (done) {
				this.subject = this.description = '';
				this.amend = false;
				this.redraw();
			}
		});
		const conflicts = state.unstaged.some(file => file.status === 'conflict');
		if (conflicts) {
			append(box, $('.picode-review-note.warning')).textContent = localize('picode.review.conflicts', "Some files have merge conflicts. Resolve them before committing.");
		}
		const update = () => {
			commit.disabled = conflicts || !this.subject.trim() || (state.staged.length === 0 && !this.amend);
			write.disabled = state.staged.length === 0 || write.classList.contains('working');
		};
		this.drawStore.add(addDisposableListener(subject, EventType.INPUT, () => { this.subject = subject.value; update(); }));
		this.drawStore.add(addDisposableListener(description, EventType.INPUT, () => { this.description = description.value; update(); }));
		this.drawStore.add(addDisposableListener(amend, EventType.CHANGE, () => { this.amend = amend.checked; update(); }));
		this.drawStore.add(addDisposableListener(box, EventType.KEY_DOWN, event => {
			if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !commit.disabled) {
				commit.click();
			}
		}));
		update();
	}

	private drawDiffLines(into: HTMLElement, diff: IDiff): void {
		const code = append(into, $('.picode-review-code'));
		for (const line of diff.lines) {
			const element = append(code, $(`div.picode-review-codeline.kind-${line.kind}`));
			if (line.kind !== 'hunk') {
				append(element, $('span.picode-review-number')).textContent = line.before === undefined ? '' : String(line.before);
				append(element, $('span.picode-review-number')).textContent = line.after === undefined ? '' : String(line.after);
				append(element, $('span.picode-review-sign', { 'aria-hidden': 'true' })).textContent = line.kind === 'add' ? '+' : line.kind === 'del' ? '−' : '';
			}
			append(element, $('span')).textContent = line.text || ' ';
		}
		if (diff.binary) {
			append(code, $('.picode-review-note')).textContent = localize('picode.review.binary', "This file can’t be shown as text.");
		} else if (diff.truncated) {
			append(code, $('.picode-review-note')).textContent = localize('picode.review.truncated', "The rest is too long to show here. Open the file to see it.");
		}
	}

	private async drawFileDiff(): Promise<void> {
		// eslint-disable-next-line no-restricted-syntax
		const into = this.root.querySelector<HTMLElement>('.picode-review-diff');
		const state = this.state;
		const selected = this.selected;
		if (!into || !state) {
			return;
		}
		const file = selected ? state[selected.side].find(known => known.path === selected.path) : undefined;
		const diff = file ? await this.commandService.executeCommand<IDiff>('picode.review.fileDiff', state.root, file, selected!.side) : undefined;
		if (!into.isConnected || selected !== this.selected) {
			return;
		}
		const key = JSON.stringify([file, diff, selected?.side]);
		if (into.dataset.drawn === key) {
			return;
		}
		into.dataset.drawn = key;
		this.diffStore.clear();
		clearNode(into);
		if (!file || !diff) {
			const empty = append(into, $('.picode-review-empty'));
			empty.appendChild(buildPicodeMascot('repo'));
			append(empty, $('p')).textContent = localize('picode.review.clean', "No changes. Everything is committed.");
			return;
		}
		const bar = append(into, $('.picode-review-diffbar'));
		append(bar, $('span.picode-review-path')).textContent = file.path;
		if (file.status !== 'deleted') {
			const uri = joinPath(URI.file(state.root), ...file.path.split('/'));
			this.button(this.diffStore, bar, 'picode-review-secondary', localize('picode.review.open', "Open File"), () => this.editorService.openEditor({ resource: uri, options: { pinned: true } }), Codicon.goToFile);
		}
		if (selected!.side === 'unstaged' && file.status !== 'conflict') {
			this.button(this.diffStore, bar, 'picode-review-secondary', localize('picode.review.discard', "Discard Changes"), () => this.discard(state.root, file), Codicon.discard);
		}
		this.drawDiffLines(into, diff);
	}

	private async discard(root: string, file: IFile): Promise<void> {
		const { confirmed } = await this.dialogService.confirm({
			type: 'warning',
			message: localize('picode.review.discardConfirm', "Discard the changes in {0}?", file.path),
			detail: file.untracked
				? localize('picode.review.discardNew', "This file is new, so it is moved to the Recycle Bin.")
				: localize('picode.review.discardDetail', "Changes you haven’t staged are lost. This can’t be undone."),
			primaryButton: localize('picode.review.discard', "Discard Changes"),
		});
		if (!confirmed) {
			return;
		}
		const result = await this.commandService.executeCommand<IResult>('picode.review.discard', root, file);
		if (result && !result.ok) {
			this.notificationService.warn(localize('picode.review.commitFailed', "That didn’t work: {0}", result.detail));
		}
		await this.refresh();
	}

	// -- All commits -----------------------------------------------------------------------------

	private drawCommits(content: HTMLElement): void {
		content.classList.add('commits');
		const log = this.log;
		const graph = append(content, $('.picode-review-graph'));
		const detail = append(content, $('.picode-review-detail'));
		if (!log?.commits.length) {
			append(graph, $('.picode-review-note')).textContent = log ? localize('picode.review.noHistory', "No commits yet.") : localize('picode.review.loading', "Reading the changes…");
			return;
		}
		const width = Math.min(12, 1 + Math.max(...log.rows.flatMap(row => [row.column, ...row.top.map(edge => edge.from), ...row.bottom.map(edge => edge.to)])));
		const rows: HTMLElement[] = [];
		for (const [index, commit] of log.commits.entries()) {
			const row = this.button(this.drawStore, graph, 'picode-review-row', undefined, () => {
				this.commitHash = commit.hash;
				rows.forEach(other => other.classList.toggle('selected', other === row));
				void this.drawDetail(detail);
			});
			rows.push(row);
			row.classList.toggle('selected', commit.hash === this.commitHash);
			graphSvg(append(row, $('span.picode-review-lanes')), log.rows[index], width);
			const title = append(row, $('span.picode-review-title'));
			for (const ref of commit.refs) {
				const badge = append(title, $(`span.picode-review-ref.${ref.kind}`));
				icon(badge, ref.kind === 'head' ? Codicon.check : ref.kind === 'remote' ? Codicon.cloud : ref.kind === 'tag' ? Codicon.tag : Codicon.gitBranch);
				append(badge, $('span')).textContent = ref.name;
			}
			append(title, $('span')).textContent = commit.subject;
			const author = append(row, $('span.picode-review-author'));
			append(author, $(`span.picode-review-avatar.picode-graph-${log.rows[index].color % GRAPH_COLORS}`, { 'aria-hidden': 'true' })).textContent = initials(commit.author);
			append(author, $('span')).textContent = commit.author;
			append(row, $('span.picode-review-hash')).textContent = commit.hash.slice(0, 7);
			const date = append(row, $('span.picode-review-date'));
			date.textContent = fromNow(commit.date * 1000, true);
			date.title = new Date(commit.date * 1000).toLocaleString();
		}
		void this.drawDetail(detail);
	}

	private async drawDetail(into: HTMLElement): Promise<void> {
		const state = this.state;
		const hash = this.commitHash;
		if (!state || !hash) {
			return;
		}
		const commit = await this.commandService.executeCommand<ICommitDetail | undefined>('picode.review.detail', state.root, hash);
		if (!into.isConnected || hash !== this.commitHash || !commit) {
			return;
		}
		this.diffStore.clear();
		clearNode(into);
		const head = append(into, $('.picode-review-detailhead'));
		append(head, $('span.picode-review-avatar.big', { 'aria-hidden': 'true' })).textContent = initials(commit.author);
		const who = append(head, $('.picode-review-who'));
		append(who, $('strong')).textContent = commit.author;
		append(who, $('span')).textContent = `${commit.email} · ${new Date(commit.date * 1000).toLocaleString()}`;
		const ids = append(head, $('.picode-review-who'));
		append(ids, $('span')).textContent = `SHA ${commit.hash}`;
		if (commit.parents.length) {
			append(ids, $('span')).textContent = localize('picode.review.parents', "Parents: {0}", commit.parents.map(parent => parent.slice(0, 7)).join(', '));
		}
		append(into, $('h3')).textContent = commit.subject;
		if (commit.body) {
			append(into, $('pre')).textContent = commit.body;
		}
		for (const file of commit.files) {
			const block = append(into, $('.picode-review-detailfile'));
			const row = this.button(this.diffStore, block, 'picode-review-file', undefined, async () => {
				// eslint-disable-next-line no-restricted-syntax
				const shown = block.querySelector('.picode-review-code');
				if (shown) {
					shown.remove();
				} else {
					const diff = await this.commandService.executeCommand<IDiff>('picode.review.commitDiff', state.root, commit.hash, file.path, file.from);
					if (diff && block.isConnected) {
						this.drawDiffLines(block, diff);
					}
				}
				row.setAttribute('aria-expanded', String(!shown));
			}, Codicon.chevronRight);
			row.setAttribute('aria-expanded', 'false');
			append(row, $(`span.picode-review-letter.${file.status}`)).textContent = LETTER[file.status];
			append(row, $('span.picode-review-base')).textContent = file.path;
		}
	}
}

Registry.as<IEditorPaneRegistry>(EditorExtensions.EditorPane).registerEditorPane(
	EditorPaneDescriptor.create(PicodeReviewEditor, EDITOR_ID, localize('picode.review.title', "Changes")),
	[new SyncDescriptor(PicodeReviewInput)]
);

class PicodeReviewInputSerializer implements IEditorSerializer {
	canSerialize(editorInput: EditorInput): boolean {
		// In the Agent layout a page takes the chat's place and is not a tab to bring back.
		return editorInput instanceof PicodeReviewInput && currentPicodeLayout() !== 'agent';
	}
	serialize(): string {
		return '{}';
	}
	deserialize(): PicodeReviewInput {
		return new PicodeReviewInput();
	}
}
Registry.as<IEditorFactoryRegistry>(EditorExtensions.EditorFactory).registerEditorSerializer(PICODE_REVIEW_INPUT_ID, PicodeReviewInputSerializer);

registerAction2(class extends Action2 {
	constructor() {
		super({
			id: PICODE_SHOW_REVIEW_COMMAND_ID,
			title: localize2('picode.review.command', "Review Changes"),
			category: localize2('picode.category', "PiCode"),
			icon: Codicon.gitCompare,
			f1: true,
		});
	}
	run(accessor: ServicesAccessor): Promise<void> {
		return openPicodePage(accessor, PicodeReviewInput, () => new PicodeReviewInput());
	}
});

// The Source Control icon opens this page; VS Code's own view stays behind its shortcut and command.
picodeActivityPages.set(SCM_CONTAINER_ID, {
	commandId: PICODE_SHOW_REVIEW_COMMAND_ID,
	applies: () => true,
	shows: editor => editor instanceof PicodeReviewInput,
});
