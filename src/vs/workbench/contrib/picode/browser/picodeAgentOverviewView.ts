/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { picodeLayoutOf } from './picodeLayoutStyle.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { $, append, addDisposableListener, clearNode, EventType } from '../../../../base/browser/dom.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { Disposable, DisposableStore, MutableDisposable } from '../../../../base/common/lifecycle.js';
import { basename, dirname } from '../../../../base/common/resources.js';
import { URI } from '../../../../base/common/uri.js';
import { IEditorService } from '../../../services/editor/common/editorService.js';
import { IWorkbenchLayoutService, Parts } from '../../../services/layout/browser/layoutService.js';
import { CommandsRegistry } from '../../../../platform/commands/common/commands.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { localize } from '../../../../nls.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IInstantiationService } from '../../../../platform/instantiation/common/instantiation.js';
import { IStorageService, StorageScope, StorageTarget } from '../../../../platform/storage/common/storage.js';
import { IContextKey, IContextKeyService, RawContextKey } from '../../../../platform/contextkey/common/contextkey.js';
import { IPaneCompositePartService } from '../../../services/panecomposite/browser/panecomposite.js';
import { ViewContainerLocation } from '../../../common/views.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { PICODE_STATUS_CONTAINER_ID, sidebarSideColumn } from '../../../browser/parts/sidebar/sidebarSideColumn.js';
import { IWorkspaceContextService } from '../../../../platform/workspace/common/workspace.js';
import { IFileService } from '../../../../platform/files/common/files.js';
import { IHostService } from '../../../services/host/browser/host.js';
import { IWorkbenchEnvironmentService } from '../../../services/environment/common/environmentService.js';
import { IChatWidgetService } from '../../chat/browser/chat.js';
import { ILanguageModelsService } from '../../chat/common/languageModels.js';
import { ISCMService } from '../../scm/common/scm.js';
import { createServiceLogo, displayNameOf } from './picodeServiceLogo.js';
import { isConnectorWorking } from '../common/picodeStatusFacts.js';
import { IPicodeConnectorService } from './account/issues/picodeConnectorService.js';
import { connectedProApps } from './account/picodeConnectors.js';
import { IPicodeProEntitlement } from './account/picodeProEntitlement.js';
import { PicodeStatusIssues } from './account/issues/picodeStatusIssues.js';
import { IContextMenuService } from '../../../../platform/contextview/browser/contextView.js';
import { decorateStatusSectionTitle, isStatusSectionFolded, isStatusSectionHidden, onDidChangePicodeStatusSections, PicodeStatusSectionId, revealStatusSection, sectionLabels, showAllStatusSections } from './picodeStatusSections.js';
import { onDidChangePicodeAgentStatus, tasksAboveChat, TASKS_ABOVE_CHAT_SETTING } from './picodeAgentStatusPill.js';
import { skeletonLine, skeletonRows } from './picodeSkeleton.js';

/**
 * Which readings pi has answered since this window opened. Until one has, its section draws a
 * placeholder instead of nothing (or, worse, a made-up "nothing running"). A reading that never
 * answers stops being waited for after SKELETON_MAX_MS, so a broken pi never leaves it spinning.
 */
const WINDOW_OPENED_AT = Date.now();
const SKELETON_MAX_MS = 20_000;
const answered = new Set<string>();

function isLoading(kind: string): boolean {
	return !answered.has(kind) && Date.now() - WINDOW_OPENED_AT < SKELETON_MAX_MS;
}

/**
 * The Agent layout's status column, the first half of the review side bar once it is wide enough: where the agent works, how
 * full its context is, which MCPs it has, what changed and what is still running.
 *
 * Every row is read from what the editor already knows — the workspace, source control, the chat's
 * last answer, pi's own MCP list (`picode.setup.mcpServers`) and the jobs the connector pushes — and
 * nothing is guessed: a fact that is not there is left out rather than shown as a zero.
 */
const MCP_SERVERS_COMMAND = 'picode.setup.mcpServers';
const DIFF_STAT_COMMAND = 'picode.git.diffStat';
/** Opens the agent's latest step list in full (`extensions/picode/src/plan-mode-ui.ts`). */
const OPEN_PLAN_STEPS_COMMAND = 'picode.plan.openSteps';
const TASKS_DATA_COMMAND = 'picode.tasks.data';
const TASKS_TRANSCRIPT_COMMAND = 'picode.tasks.openTranscript';

/** How often the panel re-reads what has no event of its own (context use, pi's connectors). */
const REFRESH_MS = 4000;

/** The same, with the window in the background: still current, at a fraction of the work. */
const BACKGROUND_REFRESH_MS = 30_000;

/** The line count follows file changes; this is only the safety net for a change no event told of. */
const DIFF_SAFETY_MS = 60_000;

interface IConnector {
	readonly name: string;
	readonly on?: boolean;
	readonly signIn?: 'ok' | 'needed' | 'unknown';
	/** On, but it did not answer the chat. */
	readonly failing?: boolean;
	readonly origin?: string;
	readonly internal?: boolean;
	/** Set for the Pro apps, whose name and logo are not read from `name`. */
	readonly title?: string;
}

/**
 * pi's MCPs as last read, shared by every status panel of this window: a panel that opens (the
 * column, or the tab after it) shows them at once instead of waiting for pi to answer again, and
 * until pi first answers the section is left out rather than shown as empty.
 */
let knownConnectors: readonly IConnector[] | undefined;

/** One row of the connector's task board (`picode.tasks.data`). */
interface ITaskRow {
	readonly title: string;
	readonly detail: string;
	readonly icon: string;
	readonly agentId?: string;
	readonly outputFile?: string;
	readonly tooltip?: string;
}

/** The agent's own task list: `progress` is `2/5`, each row is one step of its plan. */
interface ITaskTodos {
	readonly progress: string;
	readonly rows: readonly { readonly title: string; readonly status: string; readonly icon: string; readonly detail?: string; readonly working?: boolean }[];
}

interface ITaskBoard {
	/** `Nothing running` or `2 running`. */
	readonly summary?: string;
	readonly running: readonly ITaskRow[];
	readonly finished: readonly ITaskRow[];
	readonly todos?: ITaskTodos;
}

/** The task board as last read, and the chat it was read for (`undefined` until the first answer). */
let knownTasks: ITaskBoard | undefined;
let knownTasksChat: string | undefined;

/** The Finished fold survives the panel being hidden and shown again: it belongs to the window. */
let showFinishedTasks = false;

/** What the connector's Memory block shows (`picode.memory.summary`). */
interface IMemorySummary {
	readonly state: 'loading' | 'unavailable' | 'ready';
	readonly retried?: boolean;
	readonly heading?: string;
	readonly detail?: string;
	readonly projects?: readonly { readonly name: string; readonly memories: number; readonly open?: boolean; readonly moreLabel?: string; readonly emptyLabel?: string; readonly rows?: readonly { readonly id: number; readonly title: string; readonly when: string; readonly icon: string }[] }[];
	readonly search?: { readonly query: string; readonly total: number; readonly capped?: boolean; readonly emptyLabel?: string; readonly moreLabel?: string; readonly rows: readonly { readonly id: number; readonly title: string; readonly project: string; readonly when: string; readonly icon: string }[] };
	readonly newerEngine?: string;
	readonly filter?: { readonly label: string; readonly detail?: string; readonly clearLabel?: string };
}

const MEMORY_SUMMARY_COMMAND = 'picode.memory.summary';
const MEMORY_SEARCH_COMMAND = 'picode.memory.search';
const MEMORY_CLEAR_SEARCH_COMMAND = 'picode.memory.clearSearch';
const MEMORY_OPEN_COMMAND = 'picode.memory.open';
const MEMORY_TOGGLE_PROJECT_COMMAND = 'picode.memory.toggleProject';
const MEMORY_SHOW_MORE_COMMAND = 'picode.memory.showMoreInColumn';
const MEMORY_CLEAR_FILTER_COMMAND = 'picode.memory.clearFilter';
const MEMORY_CHECK_COMMAND = 'picode.memory.check';
const MEMORY_UPDATE_COMMAND = 'picode.memory.updateEngine';

/** Whether memory is on (the connector sets it). */
const MEMORY_ENABLED_CONTEXT = 'picode.memory.enabled';

/** Where a chat's context goes, as the connector estimates it (`context-breakdown.ts`). */
type ContextPartId = 'messages' | 'project' | 'instructions' | 'pi' | 'skills' | 'other' | 'tools' | 'mcp';

interface IContextBreakdown {
	readonly window: number;
	readonly used: number;
	readonly exact: boolean;
	readonly parts: readonly { readonly id: ContextPartId; readonly tokens: number }[];
	readonly reserve: number;
	readonly free: number;
	readonly untilCompaction: number;
}

const CONTEXT_BREAKDOWN_COMMAND = 'picode.context.breakdown';
const CONTEXT_COMPACT_COMMAND = 'picode.context.compact';

/** The focused chat's context as last read, shared like the MCPs. */
let knownContext: IContextBreakdown | undefined;

function contextPartLabel(id: ContextPartId): string {
	switch (id) {
		case 'messages': return localize('picode.overview.contextMessages', "Messages");
		case 'project': return localize('picode.overview.contextProject', "Project instructions");
		case 'instructions': return localize('picode.overview.contextYourInstructions', "Your instructions");
		case 'pi': return localize('picode.overview.contextPi', "PiCode instructions");
		case 'skills': return localize('picode.overview.contextSkills', "Skills");
		case 'other': return localize('picode.overview.contextOther', "Other instructions");
		case 'tools': return localize('picode.overview.contextTools', "PiCode tools");
		case 'mcp': return localize('picode.overview.contextMcp', "MCP tools");
	}
}

/** 573,912 as 573.9k, 1,000,000 as 1M. */
function compactTokens(tokens: number): string {
	if (tokens >= 1_000_000) {
		return `${Number((tokens / 1_000_000).toFixed(1))}M`;
	}
	if (tokens >= 1_000) {
		return `${Number((tokens / 1_000).toFixed(1))}k`;
	}
	return String(Math.round(tokens));
}

/** The memory summary as last read, shared like the MCPs. */
let knownMemory: IMemorySummary | undefined;

/** The folder's `+N −M` as last read, shared the same way. */
let knownDiff: { readonly added: number; readonly removed: number } | undefined;
/** The active chat's own branch copy (a session on its own branch): its branch and changes replace the window's. */
let knownWorktree: { readonly folder: string; readonly branch: string | undefined; readonly files: number; readonly added: number; readonly removed: number } | undefined;

/**
 * Both, kept with the workspace between starts: the panel paints what was last seen while pi starts
 * up (a few seconds), and pi's first answer replaces it.
 */
const LAST_SEEN_KEY = 'picode.status.lastSeen';

/** Opens every uncommitted change in one tab and narrows the review side bar to make room for it. */
const OPEN_CHANGES_COMMAND = 'picode.status.openChanges';

export class PicodeAgentOverview extends Disposable {

	private readonly root: HTMLElement;
	private readonly issuesHost: HTMLElement;
	private readonly renderDisposables = this._register(new DisposableStore());
	/** Whether the changed files under Changes are listed. */
	private showChangedFiles = false;
	private timer: ReturnType<typeof setInterval> | undefined;
	/** The readings still waiting for an answer: a slow one is not asked again on top of itself. */
	private readonly reading = new Set<string>();
	/** Files changed since the line count was read. */
	private diffStale = true;
	private diffReadAt = 0;
	/** What the column last drew, so a reading that changed nothing leaves it (and its hover) alone. */
	private painted: string | undefined;

	/**
	 * `only` draws one section on its own, for a view of the Editor layout that shows just that part
	 * of Status: same drawing, so both layouts look alike. The view brings its own title and fold, so
	 * the section draws no heading and ignores Status's hide and fold choices.
	 */
	constructor(
		parent: HTMLElement,
		private readonly only: 'context' | undefined,
		@ICommandService private readonly commandService: ICommandService,
		@IWorkspaceContextService private readonly workspaceService: IWorkspaceContextService,
		@IWorkbenchEnvironmentService private readonly environmentService: IWorkbenchEnvironmentService,
		@ISCMService private readonly scmService: ISCMService,
		@IChatWidgetService private readonly chatWidgetService: IChatWidgetService,
		@ILanguageModelsService private readonly languageModelsService: ILanguageModelsService,
		@IStorageService private readonly storageService: IStorageService,
		@IContextKeyService private readonly contextKeyService: IContextKeyService,
		@IHostService private readonly hostService: IHostService,
		@IContextMenuService private readonly contextMenuService: IContextMenuService,
		@IFileService fileService: IFileService,
		@IInstantiationService instantiationService: IInstantiationService,
		@IConfigurationService private readonly configurationService: IConfigurationService,
		@IPicodeConnectorService private readonly connectorService: IPicodeConnectorService,
		@IPicodeProEntitlement private readonly entitlement: IPicodeProEntitlement,
	) {
		super();
		this._register(configurationService.onDidChangeConfiguration(e => {
			if (e.affectsConfiguration('picode.appearance.layout')) {
				this.publish();
			}
			if (e.affectsConfiguration(TASKS_ABOVE_CHAT_SETTING)) {
				// Back in Status: make sure the section is not hidden from when it was drawn elsewhere.
				if (!tasksAboveChat(this.configurationService)) {
					revealStatusSection(this.storageService, 'tasks');
				}
				this.paint();
				void this.readTasks();
			}
		}));
		if (knownConnectors === undefined) {
			try {
				const saved = JSON.parse(this.storageService.get(LAST_SEEN_KEY, StorageScope.WORKSPACE) ?? 'null');
				knownConnectors = Array.isArray(saved?.connectors) ? saved.connectors : undefined;
				knownDiff ??= saved?.diff ?? undefined;
				knownMemory ??= saved?.memory?.state === 'ready' ? saved.memory : undefined;
			} catch {
				// A damaged record: wait for pi, as on a first start.
			}
		}
		this.root = append(parent, $('.picode-overview'));
		// The issue panels draw and refresh themselves; the column only puts their host back after each repaint.
		this.issuesHost = $('.picode-overview-issues');
		this._register(instantiationService.createInstance(PicodeStatusIssues, this.issuesHost, true));

		this._register(this.workspaceService.onDidChangeWorkspaceFolders(() => {
			this.diffStale = true;
			this.paint();
		}));
		this._register(fileService.onDidFilesChange(event => {
			const folder = this.workspaceService.getWorkspace().folders[0];
			if (folder && event.affects(folder.uri)) {
				this.diffStale = true;
			}
		}));
		this._register(this.hostService.onDidChangeFocus(() => this.setLive(true)));
		this._register(this.scmService.onDidAddRepository(() => this.paint()));
		this._register(this.scmService.onDidRemoveRepository(() => this.paint()));
		this._register(this.chatWidgetService.onDidChangeFocusedSession(() => {
			this.paint();
			// Another chat in front: its context, its branch and its tasks, not the previous one's.
			void this.read('context', () => this.readContext());
			void this.read('worktree', () => this.readWorktree());
			void this.readTasks();
		}));
		// What the agent is doing changed: the plan and the tasks say so without waiting for the next reading.
		this._register(onDidChangePicodeAgentStatus(() => {
			if (this.tasksInStatus()) {
				this.paint();
				void this.readTasks();
			}
		}));
		// A section hidden, shown, folded or unfolded, here or in the other Status of the window.
		this._register(onDidChangePicodeStatusSections(() => this.paint()));
		// What the editor already knows is painted now; pi's MCPs join when it answers.
		this.paint();
		this.setLive(true);
		// A reading pi never answers stops showing its placeholder once the wait runs out.
		const wait = SKELETON_MAX_MS - (Date.now() - WINDOW_OPENED_AT);
		if (wait > 0) {
			const timer = setTimeout(() => this.paint(), wait + 50);
			this._register({ dispose: () => clearTimeout(timer) });
		}
	}

	private setLive(live: boolean): void {
		if (this.timer !== undefined) {
			clearInterval(this.timer);
			this.timer = undefined;
		}
		if (live) {
			this.refresh();
			this.timer = setInterval(() => this.refresh(), this.hostService.hasFocus ? REFRESH_MS : BACKGROUND_REFRESH_MS);
		}
	}

	private disposed = false;

	override dispose(): void {
		this.disposed = true;
		this.setLive(false);
		super.dispose();
	}

	private refresh(): void {
		if (this.only === 'context') {
			void this.read('context', () => this.readContext());
			return;
		}
		void this.read('connectors', async () => {
			const servers = await this.commandService.executeCommand<readonly IConnector[]>(MCP_SERVERS_COMMAND);
			knownConnectors = Array.isArray(servers) ? servers : [];
		});
		void this.read('memory', () => this.readMemory());
		if (this.tasksInStatus() && !isStatusSectionHidden(this.storageService, 'tasks')) {
			void this.readTasks();
		}
		if (!isStatusSectionHidden(this.storageService, 'context')) {
			void this.read('context', () => this.readContext());
		}
		void this.read('worktree', () => this.readWorktree());
		// Only counted where it is drawn: with no changed file the column shows no lines at all.
		if (knownWorktree === undefined && this.changedFiles() > 0 && (this.diffStale || Date.now() - this.diffReadAt > DIFF_SAFETY_MS)) {
			void this.read('diff', async () => {
				this.diffStale = false;
				this.diffReadAt = Date.now();
				const folder = this.workspaceService.getWorkspace().folders[0];
				knownDiff = folder ? await this.commandService.executeCommand<{ added: number; removed: number }>(DIFF_STAT_COMMAND, folder.uri.fsPath) : undefined;
			});
		}
		// Nothing to read for these, but the tick is what notices them.
		this.publish();
	}

	/** Whether the plan, the agents and the commands are drawn here (Status) instead of above the chat box. */
	private tasksInStatus(): boolean {
		return !tasksAboveChat(this.configurationService);
	}

	/** The focused chat's task board, when the reading belongs to that same chat. */
	private tasksBoard(): ITaskBoard | undefined {
		return knownTasksChat === this.focusedChatKey() ? knownTasks : undefined;
	}

	private readTasks(): Promise<void> {
		if (this.only || !this.tasksInStatus()) {
			return Promise.resolve();
		}
		const chat = this.focusedChatKey();
		return this.read('tasks', async () => {
			const board = await this.commandService.executeCommand<ITaskBoard>(TASKS_DATA_COMMAND, chat);
			if (chat === this.focusedChatKey()) {
				knownTasks = board;
				knownTasksChat = chat;
			}
		});
	}

	/** One reading at a time per kind. pi not answering yet is no fault: what it said last stands. */
	private async read(kind: string, work: () => Promise<void>): Promise<void> {
		if (this.reading.has(kind)) {
			return;
		}
		this.reading.add(kind);
		try {
			await work();
			answered.add(kind);
		} catch {
			// See above.
		} finally {
			this.reading.delete(kind);
		}
		this.publish();
	}

	private async readMemory(): Promise<void> {
		const memory = await this.commandService.executeCommand<IMemorySummary>(MEMORY_SUMMARY_COMMAND);
		// While the engine wakes, what it said last stands; its first answer replaces it.
		if (memory && (memory.state === 'ready' || knownMemory === undefined)) {
			knownMemory = memory;
		}
	}

	/** Keeps what was read for the next start, and draws it if it differs from what is on screen. */
	private publish(): void {
		if (this.disposed) {
			return;
		}
		const lastSeen = JSON.stringify({ connectors: knownConnectors, diff: knownDiff, memory: knownMemory?.state === 'ready' ? { ...knownMemory, search: undefined } : undefined });
		if (lastSeen !== this.storageService.get(LAST_SEEN_KEY, StorageScope.WORKSPACE)) {
			this.storageService.store(LAST_SEEN_KEY, lastSeen, StorageScope.WORKSPACE, StorageTarget.MACHINE);
		}
		if (this.fingerprint() !== this.painted) {
			this.paint();
		}
	}

	/** Everything `paint` draws from, apart from the folds, which repaint by themselves. */
	private fingerprint(): string {
		return JSON.stringify([
			knownConnectors, connectedProApps(this.connectorService, this.entitlement).length, knownDiff, knownWorktree, knownTasks, knownTasksChat, knownMemory, knownContext, answered.size,
			this.changedFiles(), this.currentBranch(), this.contextUsage(),
			this.workspaceService.getWorkspace().folders[0]?.uri.toString(),
			this.contextKeyService.getContextKeyValue<boolean>(MEMORY_ENABLED_CONTEXT),
			this.tasksInStatus(),
		]);
	}

	private paint(): void {
		// A refresh still waiting for pi can answer after the column was closed.
		if (this.disposed) {
			return;
		}
		this.painted = this.fingerprint();
		this.renderDisposables.clear();
		clearNode(this.root);
		if (this.only === 'context') {
			this.renderContext(this.root);
			if (!this.root.firstChild) {
				this.row(this.section(this.root, undefined), Codicon.commentDiscussion, localize('picode.overview.contextEmpty', "Start a chat to see its context"));
			}
			return;
		}
		const shownSections = sectionLabels().filter(([id]) => id !== 'tasks' || this.tasksInStatus());
		if (shownSections.every(([id]) => isStatusSectionHidden(this.storageService, id))) {
			const row = this.row(this.section(this.root, undefined), Codicon.eyeClosed, localize('picode.overview.allHidden', "All sections are hidden"));
			this.action(row, localize('picode.overview.showSections', "Show"), () => showAllStatusSections(this.storageService));
			return;
		}
		this.renderEnvironment(this.root);
		this.renderContext(this.root);
		this.renderConnectors(this.root);
		this.renderChanges(this.root);
		this.renderTasks(this.root);
		this.root.appendChild(this.issuesHost);
		this.renderMemory(this.root);
	}

	/** A row that does something when clicked (its buttons keep their own clicks). */
	private clickable(row: HTMLElement, run: () => void, title?: string): void {
		row.classList.add('clickable');
		if (title) {
			row.title = title;
		}
		this.renderDisposables.add(addDisposableListener(row, EventType.CLICK, e => {
			if (!(e.target instanceof HTMLElement && e.target.closest('button'))) {
				run();
			}
		}));
	}

	/** Runs one of memory's commands and shows its effect at once, without waiting on anything else. */
	private async runMemoryCommand(command: string, ...args: unknown[]): Promise<void> {
		await this.commandService.executeCommand(command, ...args);
		try {
			await this.readMemory();
		} catch {
			// Not answering: the row that says so comes with the next reading.
		}
		this.publish();
	}

	private section(parent: HTMLElement, title: string | undefined): HTMLElement {
		const section = append(parent, $('.picode-overview-section'));
		if (title) {
			append(section, $('.picode-overview-title')).textContent = title;
		}
		return section;
	}

	/**
	 * A section with its title, its arrow and its right-click menu, or nothing when the person hid
	 * it. `open` says whether its content is drawn: folded, only the title shows.
	 */
	private titledSection(parent: HTMLElement, id: PicodeStatusSectionId, title: string): { readonly section: HTMLElement; readonly heading: HTMLElement; readonly open: boolean } | undefined {
		if (this.only === id) {
			// The view around it has the title, the fold and the menu.
			return { section: append(parent, $('.picode-overview-section')), heading: $('.picode-overview-title'), open: true };
		}
		if (isStatusSectionHidden(this.storageService, id)) {
			return undefined;
		}
		const section = append(parent, $('.picode-overview-section'));
		const heading = append(section, $('.picode-overview-title'));
		append(heading, $('span.picode-overview-title-label')).textContent = title;
		decorateStatusSectionTitle(heading, id, this.renderDisposables, this.contextMenuService, this.storageService);
		return { section, heading, open: !isStatusSectionFolded(this.storageService, id) };
	}

	private changedFiles(): number {
		if (knownWorktree !== undefined) {
			return knownWorktree.files;
		}
		let files = 0;
		for (const repository of this.scmService.repositories) {
			for (const group of repository.provider.groups) {
				files += group.resources.length;
			}
		}
		return files;
	}

	private row(parent: HTMLElement, icon: ThemeIcon, label: string, detail?: string): HTMLElement {
		const row = append(parent, $('.picode-overview-row'));
		append(row, $(`span.picode-overview-icon${ThemeIcon.asCSSSelector(icon)}`));
		const text = append(row, $('span.picode-overview-label'));
		text.textContent = label;
		if (detail) {
			append(text, $('span.picode-overview-detail')).textContent = ` · ${detail}`;
		}
		return row;
	}

	private action(row: HTMLElement, label: string, run: () => void, compact = false): void {
		const button = append(row, $(`button.picode-overview-action${compact ? '.compact' : ''}`, { type: 'button' }));
		button.textContent = label;
		this.renderDisposables.add(addDisposableListener(button, EventType.CLICK, run));
	}

	/** A sober empty block: a muted mark and a line saying what there is (or is not), like a row. */
	private empty(parent: HTMLElement, icon: ThemeIcon, label: string, detail?: string): HTMLElement {
		const block = append(parent, $('.picode-overview-empty'));
		append(block, $(`span.picode-overview-empty-icon${ThemeIcon.asCSSSelector(icon)}`));
		const text = append(block, $('span.picode-overview-empty-text'));
		text.textContent = label;
		if (detail) {
			append(block, $('span.picode-overview-empty-detail')).textContent = detail;
		}
		return block;
	}

	private renderEnvironment(parent: HTMLElement): void {
		const titled = this.titledSection(parent, 'environment', localize('picode.overview.environment', "Environment"));
		if (!titled) {
			return;
		}
		const section = titled.section;
		const remote = this.environmentService.remoteAuthority;
		this.row(section, remote ? Codicon.remote : Codicon.vm, remote ? remote : localize('picode.overview.thisComputer', "This computer"));

		const folder = this.workspaceService.getWorkspace().folders[0];
		// In Agent the Projects list already names the folders; only a session's own copy is news here.
		const listed = picodeLayoutOf(this.configurationService) === 'agent';
		const copy = knownWorktree ? URI.file(knownWorktree.folder) : undefined;
		const shown = copy ?? (listed ? undefined : folder?.uri);
		if (shown) {
			// The folder's parent says which "PiCode-Website" this is, without the whole path.
			const name = !copy && folder ? folder.name : basename(shown);
			const parent = basename(dirname(shown));
			this.row(section, Codicon.folder, name, parent && parent !== name ? parent : undefined);
		} else if (!folder) {
			const row = this.row(section, Codicon.folder, localize('picode.overview.noFolder', "No folder open"));
			this.action(row, localize('picode.overview.openFolder', "Open"), () => void this.commandService.executeCommand('workbench.action.files.openFolder'));
		}

		const branch = this.currentBranch();
		if (branch) {
			this.row(section, Codicon.gitBranch, branch);
		} else if (folder && isLoading('worktree')) {
			// The branch arrives with pi's first answer: hold its place so the sections below do not drop.
			this.skeleton(section, 1);
		}
	}

	/** Placeholder rows in the shape of this column's rows. */
	private skeleton(section: HTMLElement, count: number): void {
		skeletonRows(section, count, 'icon-line').classList.add('picode-overview-skeleton');
	}

	private currentBranch(): string | undefined {
		if (knownWorktree?.branch !== undefined) {
			return knownWorktree.branch;
		}
		for (const repository of this.scmService.repositories) {
			const name = repository.provider.historyProvider.get()?.historyItemRef.get()?.name;
			if (name) {
				return name;
			}
		}
		return undefined;
	}

	private renderContext(parent: HTMLElement): void {
		const breakdown = knownContext;
		if (breakdown && breakdown.window > 0) {
			this.renderContextBreakdown(parent, breakdown);
			return;
		}
		const usage = this.contextUsage();
		if (usage === undefined) {
			return;
		}
		const titled = this.titledSection(parent, 'context', localize('picode.overview.context', "Context"));
		if (!titled?.open) {
			return;
		}
		const section = titled.section;
		const row = append(section, $('.picode-overview-row.picode-overview-meter-row'));
		append(row, $('span.picode-overview-label')).textContent = localize('picode.overview.contextUsed', "Used by this conversation");
		append(row, $('span.picode-overview-value')).textContent = `${usage}%`;
		const meter = append(section, $('.picode-overview-meter'));
		append(meter, $('.picode-overview-meter-fill')).style.width = `${Math.min(100, usage)}%`;
	}

	/**
	 * Where the focused chat's context goes, as Claude Code shows it: the share used over the window,
	 * a bar with one colour per part, one row per part, and the room left before pi compacts with a
	 * button to compact now. The parts are estimates (marked «~»); the total is pi's when it has one.
	 * Folded, only the share and the bar stay.
	 */
	private renderContextBreakdown(parent: HTMLElement, breakdown: IContextBreakdown): void {
		const titled = this.titledSection(parent, 'context', localize('picode.overview.context', "Context"));
		if (!titled) {
			return;
		}
		const { section, open } = titled;
		const percent = (tokens: number) => breakdown.window > 0 ? (tokens / breakdown.window) * 100 : 0;
		const share = (tokens: number) => `${percent(tokens).toFixed(1)}%`;
		const head = append(section, $('.picode-overview-row.picode-overview-meter-row'));
		append(head, $('span.picode-overview-label')).textContent = localize('picode.overview.contextPercent', "{0}% used", Math.round(percent(breakdown.used)));
		append(head, $('span.picode-overview-value')).textContent = `${breakdown.exact ? '' : '~'}${compactTokens(breakdown.used)} / ${compactTokens(breakdown.window)}`;
		const bar = append(section, $('.picode-overview-meter.picode-overview-context-bar'));
		for (const part of breakdown.parts) {
			const piece = append(bar, $(`.picode-overview-context-piece.${part.id}`));
			piece.style.width = `${percent(part.tokens)}%`;
		}
		const reservePiece = append(bar, $('.picode-overview-context-piece.reserve'));
		reservePiece.style.width = `${percent(breakdown.reserve)}%`;
		if (!open) {
			return;
		}
		const line = (css: string, label: string, tokens: number, estimated: boolean) => {
			const row = append(section, $('.picode-overview-row.picode-overview-context-row'));
			append(row, $(`span.picode-overview-context-swatch.${css}`));
			append(row, $('span.picode-overview-label')).textContent = label;
			append(row, $('span.picode-overview-value')).textContent = `${estimated ? '~' : ''}${compactTokens(tokens)}`;
			append(row, $('span.picode-overview-context-share')).textContent = share(tokens);
			return row;
		};
		for (const part of breakdown.parts) {
			// The messages are exact when pi gave the total: they are what the other parts leave.
			const row = line(part.id, contextPartLabel(part.id), part.tokens, !(part.id === 'messages' && breakdown.exact));
			if (part.id === 'instructions') {
				// The owner's own text: one click away from where it is written (docs/INSTRUCCIONES.md).
				row.classList.add('picode-overview-context-link');
				row.tabIndex = 0;
				row.setAttribute('role', 'button');
				row.title = localize('picode.overview.contextEditInstructions', "Edit your instructions");
				const open = () => void this.commandService.executeCommand('picode.instructions.open');
				this.renderDisposables.add(addDisposableListener(row, EventType.CLICK, open));
				this.renderDisposables.add(addDisposableListener(row, EventType.KEY_DOWN, event => {
					if (event.key === 'Enter' || event.key === ' ') {
						event.preventDefault();
						open();
					}
				}));
			}
		}
		if (breakdown.reserve > 0) {
			line('reserve', localize('picode.overview.contextReserve', "Kept for compacting"), breakdown.reserve, false);
		}
		const free = append(section, $('.picode-overview-row.picode-overview-context-row'));
		append(free, $('span.picode-overview-context-swatch.free'));
		append(free, $('span.picode-overview-label')).textContent = localize('picode.overview.contextFree', "Room before compacting");
		append(free, $('span.picode-overview-value')).textContent = compactTokens(breakdown.untilCompaction);
		append(free, $('span.picode-overview-context-share')).textContent = share(breakdown.untilCompaction);
		// Only the button: a sentence beside it said the same thing, got cut off and looked clickable.
		const compact = append(section, $('.picode-overview-row'));
		this.action(compact, localize('picode.overview.contextCompact', "Compact session"), () => void this.compactContext());
		compact.lastElementChild?.setAttribute('title', localize('picode.overview.contextCompactHint', "Summarise the conversation to free room"));
	}

	private async compactContext(): Promise<void> {
		await this.commandService.executeCommand(CONTEXT_COMPACT_COMMAND, this.focusedChatKey());
		void this.read('context', () => this.readContext());
	}

	/** The chat the person last looked at, as the connector keys its conversations. */
	private focusedChatKey(): string | undefined {
		return this.chatWidgetService.lastFocusedWidget?.viewModel?.model.sessionResource.toString();
	}

	/** The branch copy of the chat in front, if it works in one (a session on its own branch). */
	private async readWorktree(): Promise<void> {
		knownWorktree = await this.commandService.executeCommand<typeof knownWorktree>('picode.git.activeWorktree', this.focusedChatKey()) ?? undefined;
		this.publish();
	}

	private async readContext(): Promise<void> {
		knownContext = await this.commandService.executeCommand<IContextBreakdown>(CONTEXT_BREAKDOWN_COMMAND, this.focusedChatKey()) ?? undefined;
	}

	/** How full the focused chat's context is, from its last answer; undefined when unknown. */
	private contextUsage(): number | undefined {
		const model = this.chatWidgetService.lastFocusedWidget?.viewModel?.model;
		const last = model?.getRequests().at(-1);
		const usage = last?.response?.usage;
		const modelId = last?.modelId;
		if (!usage || !modelId) {
			return undefined;
		}
		const window = this.languageModelsService.lookupLanguageModel(modelId)?.maxInputTokens;
		if (!window) {
			return undefined;
		}
		return Math.round(((usage.promptTokens + usage.completionTokens) / window) * 100);
	}

	private renderConnectors(parent: HTMLElement): void {
		if (knownConnectors === undefined) {
			if (isLoading('connectors')) {
				// pi has not listed its MCPs yet: the title and a few rows, so the column does not shift when they land.
				const loading = this.titledSection(parent, 'connectors', localize('picode.connectors.title', "Connectors"));
				if (loading?.open) {
					this.skeleton(loading.section, 4);
				}
			}
			return;
		}
		const connectors: readonly IConnector[] = [
			// PiCode's own servers (the memory) are not a connection the person made.
			...knownConnectors.filter(connector => connector.internal !== true),
			...connectedProApps(this.connectorService, this.entitlement).map(app => ({ name: app.serviceId, title: app.label, on: true, signIn: 'ok' as const, origin: 'app' })),
		];
		const titled = this.titledSection(parent, 'connectors', localize('picode.connectors.title', "Connectors"));
		if (!titled) {
			return;
		}
		const { section, heading, open } = titled;
		const openConnectors = () => void this.commandService.executeCommand('picode.connectors.show');
		if (connectors.length === 0) {
			if (open) {
				const row = this.row(section, Codicon.plug, localize('picode.overview.nothingConnected', "Nothing connected yet"));
				this.action(row, localize('picode.overview.addConnector', "Add"), openConnectors);
			}
			return;
		}
		// The title says how the list stands without unfolding it: 9 of 11 connected.
		const connected = connectors.filter(isConnectorWorking).length;
		append(heading, $('span.picode-overview-value')).textContent = localize('picode.overview.connectorsConnected', "{0} of {1} connected", connected, connectors.length);
		// The ones that ask for something (sign in, off) keep their row and their button; folded, they are
		// all that shows, so nothing that needs the person is ever behind the fold.
		const needsYou = connectors.filter(connector => connector.signIn === 'needed' || connector.on === false);
		const failing = connectors.filter(connector => connector.failing && !needsYou.includes(connector));
		// Folded, several that fail are one line: the title already says how many work.
		const summed = !open && failing.length > 1;
		if (needsYou.length + failing.length > 0) {
			// One compact block with an even rhythm: the same row height and the same mark size as the
			// chips below it, so the two read as one list.
			const rows = append(section, $('.picode-overview-connector-rows'));
			if (summed) {
				const row = append(rows, $('.picode-overview-row'));
				append(row, $('span.picode-overview-label')).textContent = localize('picode.overview.connectorsFailing', "{0} aren't working", failing.length);
				this.action(row, localize('picode.overview.viewConnectors', "View"), openConnectors, true);
			}
			for (const connector of summed ? needsYou : [...needsYou, ...failing]) {
				// The same mark the chat settings' MCP list shows: the service's own logo, or its initials.
				const row = append(rows, $('.picode-overview-row'));
				append(row, $('span.picode-overview-logo')).appendChild(createServiceLogo(connector.name));
				append(row, $('span.picode-overview-label')).textContent = (connector.title ?? displayNameOf(connector.name));
				if (connector.signIn === 'needed') {
					row.classList.add('attention');
					this.action(row, localize('picode.overview.signIn', "Sign in"), connector.origin === 'app' ? openConnectors : () => void this.commandService.executeCommand('picode.mcp.signInServer', connector.name), true);
				} else if (connector.on !== false) {
					append(row, $('span.picode-overview-value')).textContent = localize('picode.connectors.stateFailing', "Not working");
				} else {
					append(row, $('span.picode-overview-value')).textContent = localize('picode.overview.off', "Off");
				}
			}
		}
		if (!open) {
			return;
		}
		const resting = connectors.filter(isConnectorWorking);
		if (resting.length === 0) {
			return;
		}
		// Unfolded, the rest is a compact grid of chips: eleven servers take three lines, not eleven.
		const chips = append(section, $('.picode-overview-chips'));
		for (const connector of resting) {
			const chip = append(chips, $('button.picode-overview-chip', { type: 'button' }));
			chip.title = localize('picodeWhatsNew.openConnectors', "Open Connectors");
			chip.setAttribute('aria-label', `${(connector.title ?? displayNameOf(connector.name))} — ${chip.title}`);
			append(chip, $('span.picode-overview-logo')).appendChild(createServiceLogo(connector.name));
			append(chip, $('span.picode-overview-chip-name')).textContent = (connector.title ?? displayNameOf(connector.name));
			// Every chip is a connected server (the ones asking for something keep their own row).
			append(chip, $('span.picode-overview-chip-dot', { 'aria-hidden': 'true' }));
			this.renderDisposables.add(addDisposableListener(chip, EventType.CLICK, openConnectors));
		}
	}

	private renderChanges(parent: HTMLElement): void {
		const files = this.changedFiles();
		// Its title is always there, with nothing changed too: the section keeps its place in the column.
		const titled = this.titledSection(parent, 'changes', localize('picode.overview.changes', "Changes"));
		if (!titled) {
			return;
		}
		const filesLabel = files === 0
			? localize('picode.overview.noChanges', "Nothing changed")
			: files === 1 ? localize('picode.overview.oneChange', "1 file changed") : localize('picode.overview.manyChanges', "{0} files changed", files);
		if (!titled.open) {
			// Folded, the title still says how many files changed.
			if (files > 0) {
				append(titled.heading, $('span.picode-overview-value')).textContent = String(files);
			}
			return;
		}
		const section = titled.section;
		if (files === 0) {
			this.empty(section, Codicon.diff, filesLabel);
			return;
		}
		let row: HTMLElement;
		if (knownWorktree !== undefined) {
			// A session on its own branch: its copy's lines, without Review (the editor's Source Control shows the window's folder).
			row = this.row(section, Codicon.diff, `+${knownWorktree.added.toLocaleString()} −${knownWorktree.removed.toLocaleString()}`);
			row.title = filesLabel;
			return;
		}
		if (files > 0 && knownDiff && (knownDiff.added > 0 || knownDiff.removed > 0)) {
			// Lines added and removed, as Claude Code shows them; the file count stays as the hover.
			row = append(section, $('.picode-overview-row'));
			append(row, $(`span.picode-overview-icon${ThemeIcon.asCSSSelector(Codicon.diff)}`));
			const label = append(row, $('span.picode-overview-label'));
			append(label, $('span.picode-overview-added')).textContent = `+${knownDiff.added.toLocaleString()}`;
			append(label, $('span.picode-overview-removed')).textContent = `−${knownDiff.removed.toLocaleString()}`;
			row.title = localize('picode.overview.openChanges', "{0}: open the changes", filesLabel);
			row.classList.add('clickable');
			this.renderDisposables.add(addDisposableListener(row, EventType.CLICK, e => {
				if (!(e.target instanceof HTMLElement && e.target.closest('button'))) {
					void this.commandService.executeCommand(OPEN_CHANGES_COMMAND);
				}
			}));
		} else if (files > 0 && knownDiff === undefined && isLoading('diff')) {
			// The line count is still being read: its bars hold the place of "+N −M".
			row = append(section, $('.picode-overview-row'));
			append(row, $(`span.picode-overview-icon${ThemeIcon.asCSSSelector(Codicon.diff)}`));
			const bars = append(row, $('span.picode-overview-label.picode-skeleton-bars'));
			skeletonLine(bars, '36px');
			skeletonLine(bars, '36px');
			bars.setAttribute('aria-hidden', 'true');
		} else {
			row = this.row(section, Codicon.diff, filesLabel);
		}
		if (files > 0) {
			this.action(row, localize('picode.overview.review', "Review"), () => void this.commandService.executeCommand(OPEN_CHANGES_COMMAND));
			// The list of files folds out of the same row, so the count and Review stay where they are.
			const listLabel = this.showChangedFiles
				? localize('picode.overview.changedFilesHide', "Hide the changed files")
				: localize('picode.overview.changedFilesShow', "Show the changed files");
			const toggle = append(row, $(`button.picode-overview-icon-action${ThemeIcon.asCSSSelector(this.showChangedFiles ? Codicon.chevronDown : Codicon.chevronRight)}`, { type: 'button' }));
			toggle.title = listLabel;
			toggle.setAttribute('aria-label', listLabel);
			toggle.setAttribute('aria-expanded', String(this.showChangedFiles));
			this.renderDisposables.add(addDisposableListener(toggle, EventType.CLICK, () => {
				this.showChangedFiles = !this.showChangedFiles;
				this.paint();
			}));
			if (this.showChangedFiles) {
				this.renderChangedFiles(section);
			}
		}
	}

	/** Every uncommitted file, once each, as the review shows them: the same file staged and changed again is one row. */
	private changedFileUris(): readonly URI[] {
		const seen = new Set<string>();
		const files: URI[] = [];
		for (const repository of this.scmService.repositories) {
			for (const group of repository.provider.groups) {
				for (const resource of group.resources) {
					const uri = resource.sourceUri;
					if (!seen.has(uri.toString())) {
						seen.add(uri.toString());
						files.push(uri);
					}
				}
			}
		}
		return files;
	}

	/** The changed files, one compact line each: its name and the folder it sits in, and a click opens it. */
	private renderChangedFiles(section: HTMLElement): void {
		const list = append(section, $('.picode-overview-files'));
		for (const uri of this.changedFileUris()) {
			const row = append(list, $('.picode-overview-file', { role: 'button', tabIndex: 0 }));
			append(row, $(`span.picode-overview-file-icon${ThemeIcon.asCSSSelector(Codicon.file)}`));
			append(row, $('span.picode-overview-file-name')).textContent = basename(uri);
			append(row, $('span.picode-overview-file-dir')).textContent = basename(dirname(uri));
			const open = () => void this.commandService.executeCommand('vscode.open', uri);
			this.renderDisposables.add(addDisposableListener(row, EventType.CLICK, open));
			this.renderDisposables.add(addDisposableListener(row, EventType.KEY_DOWN, event => {
				if (event.key === 'Enter' || event.key === ' ') {
					event.preventDefault();
					open();
				}
			}));
		}
	}

	/** The same block as the connector's Tasks view: the plan, what is running, and what finished. */
	private renderTasks(parent: HTMLElement): void {
		if (!this.tasksInStatus()) {
			return;
		}
		const titled = this.titledSection(parent, 'tasks', localize('picode.overview.tasks', "Tasks"));
		if (!titled) {
			return;
		}
		const section = titled.section;
		const board = this.tasksBoard();
		const running = board?.running ?? [];
		if (!titled.open) {
			// Folded, the title still says whether something runs.
			if (running.length > 0) {
				append(titled.heading, $('span.picode-overview-value')).textContent = String(running.length);
			}
			return;
		}
		const finished = board?.finished ?? [];
		const todos = board?.todos;
		if (board === undefined && (isLoading('tasks') || this.reading.has('tasks'))) {
			// pi has not answered yet: "Nothing running" would be a guess.
			this.skeleton(section, 1);
			return;
		}
		if (running.length === 0 && finished.length === 0 && todos === undefined) {
			// Nothing running, nothing finished and no plan: a quiet empty block, not a dark row.
			this.empty(section, Codicon.dashboard, board?.summary ?? localize('picode.overview.idle', "Nothing running"));
			return;
		}
		if (todos) {
			const plan = this.row(section, Codicon.checklist, localize('picode.overview.plan', "Plan"));
			append(plan, $('span.picode-overview-value')).textContent = localize('picode.overview.planSteps', "{0} steps", todos.progress);
			// The plan opens as a document, and the step in hand says what is happening right now: the
			// whole list of steps would be the column's tallest block on every turn.
			const openPlan = () => void this.commandService.executeCommand(OPEN_PLAN_STEPS_COMMAND);
			plan.title = localize('picode.overview.planOpen', "Read the whole plan");
			this.clickable(plan, openPlan);
			const current = todos.rows.find(step => step.working)
				?? todos.rows.find(step => step.status === 'in_progress')
				?? todos.rows.find(step => step.status === 'blocked')
				?? todos.rows.find(step => step.status !== 'done' && step.status !== 'dropped');
			if (current) {
				const row = this.row(section, ThemeIcon.fromId(current.icon), current.title, current.detail);
				row.classList.add('nested', `todo-${current.status}`);
				row.title = current.detail ? `${current.title}\n${current.detail}` : current.title;
				this.clickable(row, openPlan);
				if (current.working) {
					row.classList.add('running');
				}
			}
		}
		// Running work is listed straight away; a row opens its live output or its agent transcript.
		for (const task of running) {
			this.taskRow(section, task);
		}
		if (finished.length > 0) {
			const row = this.foldRow(section, showFinishedTasks, Codicon.history, localize('picode.overview.finished', "Finished"), () => showFinishedTasks = !showFinishedTasks);
			append(row, $('span.picode-overview-value')).textContent = String(finished.length);
			if (showFinishedTasks) {
				for (const task of finished) {
					this.taskRow(section, task).classList.add('nested');
				}
			}
		}
	}

	/** A row with the arrow that opens and closes what is under it. */
	private foldRow(parent: HTMLElement, open: boolean, icon: ThemeIcon, label: string, toggle: () => void): HTMLElement {
		const row = this.row(parent, icon, label);
		row.prepend($(`span.picode-overview-twistie${ThemeIcon.asCSSSelector(open ? Codicon.chevronDown : Codicon.chevronRight)}`));
		this.clickable(row, () => {
			toggle();
			this.paint();
		});
		return row;
	}

	private taskRow(parent: HTMLElement, task: ITaskRow): HTMLElement {
		const row = this.row(parent, ThemeIcon.fromId(task.icon), task.title);
		append(row, $('span.picode-overview-value')).textContent = task.detail;
		if (task.agentId) {
			const title = task.tooltip ?? localize('picode.overview.openAgent', "Follow what this agent does");
			this.clickable(row, () => void this.commandService.executeCommand(TASKS_TRANSCRIPT_COMMAND, task.agentId), title);
		} else if (task.outputFile) {
			const output = URI.file(task.outputFile);
			const title = task.tooltip ?? localize('picode.overview.openOutput', "Open live output");
			this.clickable(row, () => void this.commandService.executeCommand('vscode.open', output), title);
		} else if (task.tooltip) {
			row.title = task.tooltip;
		}
		return row;
	}

	/** "Show N more" under a list of memories: a project's, or the search's without one. */
	private moreRow(parent: HTMLElement, label: string, project?: string): void {
		const row = this.row(parent, Codicon.ellipsis, label);
		row.classList.add('nested');
		this.clickable(row, () => void this.runMemoryCommand(MEMORY_SHOW_MORE_COMMAND, project));
	}

	/** What memory holds for the open folders, its search and its check: the connector's Memory block. */
	private renderMemory(parent: HTMLElement): void {
		if (this.contextKeyService.getContextKeyValue<boolean>(MEMORY_ENABLED_CONTEXT) !== true) {
			return;
		}
		const memory = knownMemory;
		const titled = this.titledSection(parent, 'memory', localize('picode.overview.memory', "Memory"));
		if (!titled?.open) {
			return;
		}
		const section = titled.section;
		if (memory === undefined && isLoading('memory')) {
			this.skeleton(section, 2);
			return;
		}
		if (memory === undefined || memory.state === 'loading') {
			this.row(section, Codicon.loading, localize('picode.overview.memoryStarting', "Memory is starting…")).classList.add('running');
			return;
		}
		if (memory.state === 'unavailable') {
			const row = this.row(section, Codicon.warning, localize('picode.overview.memoryDown', "Memory is not answering"));
			row.classList.add('attention');
			this.action(row, localize('picode.overview.memoryCheck', "Check"), () => void this.runMemoryCommand(MEMORY_CHECK_COMMAND));
			return;
		}
		// No memories saved yet: a plain line says so, instead of a database mark with no words next
		// to it. The heading the connector sends is that same sentence, when it sends one.
		const projects = memory.projects ?? [];
		const total = projects.reduce((sum, project) => sum + project.memories, 0);
		const saved = memory.search !== undefined || total > 0 || projects.some(project => (project.rows?.length ?? 0) > 0);
		if (!saved) {
			const block = this.empty(section, Codicon.database, memory.heading || localize('picode.memory.empty', "No memories here yet."), memory.detail);
			if (memory.newerEngine) {
				this.action(block, localize('picode.overview.memoryUpdate', "Update"), () => void this.runMemoryCommand(MEMORY_UPDATE_COMMAND), true);
			}
		} else {
			const heading = this.row(section, Codicon.database, memory.heading ?? '', memory.detail);
			if (memory.newerEngine) {
				this.action(heading, localize('picode.overview.memoryUpdate', "Update"), () => void this.runMemoryCommand(MEMORY_UPDATE_COMMAND));
			}
		}
		if (memory.search && saved) {
			const results = this.row(section, Codicon.search, localize('picode.overview.memoryResults', "“{0}”", memory.search.query));
			append(results, $('span.picode-overview-value')).textContent = `${memory.search.total}${memory.search.capped ? '+' : ''}`;
			this.action(results, localize('picode.overview.memoryClear', "Clear"), () => void this.runMemoryCommand(MEMORY_CLEAR_SEARCH_COMMAND));
			for (const hit of memory.search.rows) {
				const row = this.row(section, ThemeIcon.fromId(hit.icon), hit.title, hit.when || undefined);
				row.classList.add('nested');
				this.clickable(row, () => void this.commandService.executeCommand(MEMORY_OPEN_COMMAND, { id: hit.id }), hit.project);
			}
			if (memory.search.emptyLabel) {
				this.row(section, Codicon.circleSlash, memory.search.emptyLabel).classList.add('nested');
			}
			if (memory.search.moreLabel) {
				this.moreRow(section, memory.search.moreLabel);
			}
		} else if (saved) {
			for (const project of projects) {
				const row = this.row(section, project.open ? Codicon.folderOpened : Codicon.folder, project.name);
				// With one project the heading already says how many memories there are.
				if (projects.length > 1) {
					append(row, $('span.picode-overview-value')).textContent = String(project.memories);
				}
				this.clickable(row, () => void this.runMemoryCommand(MEMORY_TOGGLE_PROJECT_COMMAND, project.name));
				for (const hit of project.open ? project.rows ?? [] : []) {
					const memoryRow = this.row(section, ThemeIcon.fromId(hit.icon), hit.title, hit.when || undefined);
					memoryRow.classList.add('nested');
					this.clickable(memoryRow, () => void this.commandService.executeCommand(MEMORY_OPEN_COMMAND, { id: hit.id }));
				}
				if (project.open && project.emptyLabel) {
					this.row(section, Codicon.circleSlash, project.emptyLabel).classList.add('nested');
				}
				if (project.open && project.moreLabel) {
					this.moreRow(section, project.moreLabel, project.name);
				}
			}
		}
		// One shortcut to search, one chip when a filter is on: two rows that opened the same kind of
		// question read as two different things. A filter is set from the Memory page itself.
		if (memory.filter?.clearLabel) {
			const filter = this.row(section, Codicon.filter, memory.filter.detail ?? memory.filter.label);
			this.action(filter, memory.filter.clearLabel, () => void this.runMemoryCommand(MEMORY_CLEAR_FILTER_COMMAND));
		}
		const search = this.row(section, Codicon.search, localize('picode.overview.memorySearch', "Search memories…"));
		this.clickable(search, () => void this.runMemoryCommand(MEMORY_SEARCH_COMMAND));
		const check = this.row(section, Codicon.pulse, localize('picode.overview.memoryCheckRow', "Check memory"));
		this.clickable(check, () => void this.commandService.executeCommand(MEMORY_CHECK_COMMAND));
	}
}

/** The review bar's width while the changes are open: one column, Status as its tab. */
const CHANGES_REVIEW_WIDTH = 320;

const EXPLORER_CONTAINER_ID = 'workbench.view.explorer';

/** Whether the review side bar shows Status as its own column; its tab steps aside meanwhile. */
export const PICODE_STATUS_COLUMN_SHOWN = new RawContextKey<boolean>('picodeStatusColumnShown', false);

/**
 * Fills the side bar's status column while it shows, and stops reading once it hides. Status is
 * either the column (wide bar) or a tab of the bar (narrow bar), never both: the context key hides
 * the tab while the column is there.
 */
class PicodeSidebarStatusContribution extends Disposable implements IWorkbenchContribution {

	static readonly ID = 'workbench.contrib.picodeSidebarStatus';

	private readonly overview = this._register(new MutableDisposable<PicodeAgentOverview>());
	private shownIn: HTMLElement | undefined;
	private readonly columnShown: IContextKey<boolean>;

	/** The changes tab opened last, and the review bar's width before it narrowed for it. */
	private changesTab: URI | undefined;
	private widthBeforeChanges: number | undefined;

	/** Status was the bar's open tab when the column took over; narrowing again brings it back. */
	private statusSteppedAside = false;

	constructor(
		@IInstantiationService private readonly instantiationService: IInstantiationService,
		@IContextKeyService contextKeyService: IContextKeyService,
		@IPaneCompositePartService private readonly paneCompositeService: IPaneCompositePartService,
		@IEditorService private readonly editorService: IEditorService,
		@ISCMService private readonly scmService: ISCMService,
		@ICommandService private readonly commandService: ICommandService,
		@IWorkbenchLayoutService private readonly layoutService: IWorkbenchLayoutService,
	) {
		super();
		this._register(CommandsRegistry.registerCommand(OPEN_CHANGES_COMMAND, () => this.openChanges()));
		// Closing the changes gives the review bar back the width it had, unless it was resized meanwhile.
		this._register(this.editorService.onDidCloseEditor(({ editor }) => {
			if (this.changesTab && editor.resource?.toString() === this.changesTab.toString() && this.editorService.findEditors(this.changesTab).length === 0) {
				this.changesTab = undefined;
				const width = this.widthBeforeChanges;
				this.widthBeforeChanges = undefined;
				if (width !== undefined && Math.abs(this.layoutService.getSize(Parts.SIDEBAR_PART).width - CHANGES_REVIEW_WIDTH) <= 2) {
					this.layoutService.setSize(Parts.SIDEBAR_PART, { width, height: this.layoutService.getSize(Parts.SIDEBAR_PART).height });
				}
			}
		}));
		this.columnShown = PICODE_STATUS_COLUMN_SHOWN.bindTo(contextKeyService);
		this._register(sidebarSideColumn.onDidChange(() => this.update()));
		// The bar restores its last view after this starts: a Status tab reopened beside the column gives way too.
		this._register(this.paneCompositeService.onDidPaneCompositeOpen(({ composite, viewContainerLocation }) => {
			if (viewContainerLocation !== ViewContainerLocation.Sidebar) {
				return;
			}
			if (composite.getId() === PICODE_STATUS_CONTAINER_ID) {
				this.leaveStatusTab();
			} else if (composite.getId() !== EXPLORER_CONTAINER_ID && sidebarSideColumn.visible) {
				// Another tab picked by hand while the bar is wide: that is the one to keep when it narrows.
				this.statusSteppedAside = false;
			}
		}));
		this.update();
	}

	private leaveStatusTab(): void {
		if (sidebarSideColumn.visible && this.paneCompositeService.getActivePaneComposite(ViewContainerLocation.Sidebar)?.getId() === PICODE_STATUS_CONTAINER_ID) {
			this.statusSteppedAside = true;
			void this.paneCompositeService.openPaneComposite(EXPLORER_CONTAINER_ID, ViewContainerLocation.Sidebar);
		}
	}

	/** The bar narrowed again: the Status tab that stepped aside for the column comes back. */
	private returnToStatusTab(): void {
		if (!this.statusSteppedAside || sidebarSideColumn.visible) {
			return;
		}
		this.statusSteppedAside = false;
		// After the context key has shown the tab again.
		setTimeout(() => void this.paneCompositeService.openPaneComposite(PICODE_STATUS_CONTAINER_ID, ViewContainerLocation.Sidebar), 0);
	}

	/**
	 * Every uncommitted file in one tab, each with its diff, the way Claude Code lists changes. A
	 * file both staged and changed again shows once, as it is now on disk. The review bar narrows to
	 * a single column so the diff gets the room, with Status as its open tab; the tab is a snapshot,
	 * and opening it again replaces the previous one.
	 */
	private async openChanges(): Promise<void> {
		const byFile = new Map<string, { originalUri: URI | undefined; modifiedUri: URI | undefined }>();
		for (const repository of this.scmService.repositories) {
			for (const group of repository.provider.groups) {
				for (const resource of group.resources) {
					byFile.set(resource.sourceUri.toString(), { originalUri: resource.multiDiffEditorOriginalUri, modifiedUri: resource.multiDiffEditorModifiedUri });
				}
			}
		}
		if (byFile.size === 0) {
			return;
		}
		const previous = this.changesTab;
		// Pressed again while the changes are open: close them instead of refreshing.
		if (previous && this.editorService.findEditors(previous).length > 0) {
			await this.editorService.closeEditors(this.editorService.findEditors(previous));
			return;
		}
		this.changesTab = URI.parse(`multi-diff-editor:picode-changes-${Date.now()}`);
		if (previous) {
			await this.editorService.closeEditors(this.editorService.findEditors(previous));
		}
		await this.commandService.executeCommand('_workbench.openMultiDiffEditor', {
			title: localize('picode.overview.changesTitle', "Changes"),
			multiDiffSourceUri: this.changesTab,
			resources: [...byFile.values()],
		});

		const { width, height } = this.layoutService.getSize(Parts.SIDEBAR_PART);
		if (width > CHANGES_REVIEW_WIDTH) {
			this.widthBeforeChanges = width;
			this.layoutService.setSize(Parts.SIDEBAR_PART, { width: CHANGES_REVIEW_WIDTH, height });
		}
		// Narrow now (once the bar has laid out again), the bar has Status back as a tab: open it, so what changed stays in view.
		await new Promise(resolve => setTimeout(resolve, 0));
		await this.paneCompositeService.openPaneComposite(PICODE_STATUS_CONTAINER_ID, ViewContainerLocation.Sidebar);
	}

	private update(): void {
		const { element, visible } = sidebarSideColumn;
		this.columnShown.set(visible && !!element);
		// The Status tab was the open one: the column takes over, and the bar shows the files beside it;
		// narrower again, the Status tab comes back.
		this.leaveStatusTab();
		this.returnToStatusTab();
		if (!visible || !element) {
			this.overview.clear();
			this.shownIn = undefined;
			return;
		}
		if (this.shownIn !== element || !this.overview.value) {
			this.overview.clear();
			element.textContent = '';
			this.overview.value = this.instantiationService.createInstance(PicodeAgentOverview, element, undefined);
			this.shownIn = element;
		}
	}
}

// BlockRestore: the column is filled as the window first draws, not seconds after.
registerWorkbenchContribution2(PicodeSidebarStatusContribution.ID, PicodeSidebarStatusContribution, WorkbenchPhase.BlockRestore);
