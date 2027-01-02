/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { getActiveElement, isHTMLElement } from '../../../../base/browser/dom.js';
import { mainWindow } from '../../../../base/browser/window.js';
import './media/picodeAgentLayout.css';
import './media/picodeChatParts.css';
import { localize, localize2 } from '../../../../nls.js';
import { Disposable, MutableDisposable } from '../../../../base/common/lifecycle.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { registerIcon } from '../../../../platform/theme/common/iconRegistry.js';
import { disposableTimeout, DeferredPromise, Throttler, timeout } from '../../../../base/common/async.js';
import { onUnexpectedError } from '../../../../base/common/errors.js';
import { Action2, MenuId, registerAction2 } from '../../../../platform/actions/common/actions.js';
import { ContextKeyExpr } from '../../../../platform/contextkey/common/contextkey.js';
import { IsAuxiliaryWindowContext } from '../../../common/contextkeys.js';
import { ConfigurationTarget, IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { Extensions as ConfigurationExtensions, IConfigurationRegistry } from '../../../../platform/configuration/common/configurationRegistry.js';
import { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { Registry } from '../../../../platform/registry/common/platform.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { IWorkbenchLayoutService, LayoutSettings, Parts, Position, positionFromString, positionToString } from '../../../services/layout/browser/layoutService.js';
import { IPaneCompositePartService } from '../../../services/panecomposite/browser/panecomposite.js';
import { IEditorService } from '../../../services/editor/common/editorService.js';
import { IViewDescriptorService, ViewContainerLocation } from '../../../common/views.js';
import { IStorageService, StorageScope, StorageTarget } from '../../../../platform/storage/common/storage.js';
import { sidebarSideColumn } from '../../../browser/parts/sidebar/sidebarSideColumn.js';
import { IWorkspaceContextService } from '../../../../platform/workspace/common/workspace.js';

/**
 * How PiCode is laid out: **Agent** (the chat is the work) or **Editor** (the code is the work).
 *
 * Agent is not a second window, unlike VS Code's Agents Window: it is the same workbench with its
 * columns moved, the way the desktop agents arrange them — the chat on the left with its sessions
 * list beside it, a review side bar on the right (files, changes, search) with its views as tabs on
 * top, no icon bar and no status bar, and the workbench's own floating-panel look
 * (`workbench.experimental.modernUI`). The editor only takes space while a file is open.
 *
 * It is built from the workbench's own settings (side bar on the right puts the secondary side bar,
 * where the chat lives, on the left), so every part keeps working as VS Code wrote it.
 *
 * Each window has its own layout: the choice, those settings and the moved views live in this
 * window only (memory settings and views placed for the window), and the choice is kept per
 * workspace. The user setting only says which layout a window with no choice of its own starts in:
 * the last one picked anywhere, or the setup window's (`onboarding-settings.ts`).
 */
export const PICODE_LAYOUT_SETTING = 'picode.appearance.layout';

export type PicodeLayout = 'agent' | 'editor';

/**
 * The layout this window ended up in, for the pieces that cannot ask a service — the serializers
 * that decide what survives a restart. `undefined` until the layout contribution has read it.
 */
let currentWindowLayout: PicodeLayout | undefined;

export function currentPicodeLayout(): PicodeLayout | undefined {
	return currentWindowLayout;
}

const PICODE_AGENT_LAYOUT_CLASS = 'picode-agent';
const startupLayoutReady = new DeferredPromise<void>();
export const picodeStartupLayoutReady = startupLayoutReady.p;

/** The workbench settings the Agent layout sets, and the value each takes there. */
const AGENT_SETTINGS: ReadonlyArray<readonly [string, unknown]> = [
	[LayoutSettings.MODERN_UI, true],
	['workbench.sideBar.location', 'right'],
	[LayoutSettings.ACTIVITY_BAR_LOCATION, 'top'],
	['workbench.statusBar.visible', false],
];

/**
 * The value an Agent setting takes back when the window returns to the Editor layout. The status bar
 * is always shown in the Editor layout, so it returns as on rather than to the person's own value.
 * A setting not listed here returns to the person's own value (`undefined` clears this window's value).
 */
const EDITOR_SETTINGS: Readonly<Record<string, unknown>> = {
	'workbench.statusBar.visible': true,
};

/** Where the values those settings had before the Agent layout are kept (per machine). */
const SAVED_SETTINGS_KEY = 'picode.layout.editorSettings';

/**
 * Where each view goes in the Agent layout, and where it returns in the Editor one.
 *
 * The chat moves to the bottom panel, which the Agent layout docks on the left between the sessions
 * column (secondary side bar) and the editor; the panel's other views (terminal, problems, output,
 * debug console) become tabs of the review side bar on the right.
 */
const CHAT_CONTAINER_ID = 'workbench.panel.chat';
const REVIEW_TABS_FROM_PANEL = ['terminal', 'workbench.panel.markers', 'workbench.panel.output', 'workbench.panel.repl'];
const SESSIONS_CONTAINER_ID = 'workbench.view.picodeSessions';
const EXPLORER_CONTAINER_ID = 'workbench.view.explorer';
const STATUS_CONTAINER_ID = 'workbench.view.picodeStatus';

/** Where the side bar keeps its tabs' order (the activity bar's record, which the side bar shares). */
const PINNED_TABS_KEY = 'workbench.activity.pinnedViewlets2';

/** The review bar's tabs, in the order the Agent layout puts them. */
const REVIEW_TAB_ORDER = [
	'workbench.view.picodeStatus',
	'workbench.view.explorer',
	'workbench.view.search',
	'workbench.view.scm',
	'terminal',
	'workbench.panel.markers',
	'workbench.panel.output',
	'workbench.panel.repl',
	'workbench.view.debug',
];

/** Tabs the Agent layout keeps off the review bar's row: the panel's own (problems, output, debug console) and the classic Extensions view (the Extensions page has its own entry in the sessions column). */
const SELDOM_USED_TABS = ['workbench.panel.markers', 'workbench.panel.output', 'workbench.panel.repl', 'workbench.view.extensions'];

/** Whether those tabs already left the row once. Bumped when the set changes, so the trim re-applies once. */
const TABS_TRIMMED_KEY = 'picode.layout.reviewTabsTrimmed2';

/** This workspace's own layout, so each window keeps the one it was given. */
const WINDOW_LAYOUT_KEY = 'picode.layout.window';

/** Where the panel's position before the Agent layout is kept. */
const SAVED_PANEL_POSITION_KEY = 'picode.layout.editorPanelPosition';

/** Whether the bottom panel was open in the Editor layout: the Agent layout uses it for the chat and always shows it. */
const SAVED_PANEL_VISIBLE_KEY = 'picode.layout.editorPanelVisible';

/** The sessions column's width when the Agent layout starts: the menu and the conversations side by side. */
const AGENT_SESSIONS_WIDTH = 460;

/** The review side bar's width when the Agent layout is first arranged: one column, with only Status in it. */
const AGENT_REVIEW_WIDTH = 320;

/** Under this the review bar cuts its texts: a start that finds it narrower gives it its own width back. */
const AGENT_REVIEW_LEAST_WIDTH = 240;

/** Under this the sessions column cuts its titles and its button, so a start widens it too. */
const AGENT_SESSIONS_LEAST_WIDTH = 240;

/** Set once the sessions column had the room its two columns need: windows arranged before had one. */
const SESSIONS_WIDENED_KEY = 'picode.layout.agentSessionsWidened';

/** Set once a workspace's Agent columns are arranged: later starts keep what the user left. */
export const AGENT_ARRANGED_KEY = 'picode.layout.agentArranged';

/** The narrowest the files and the chat columns are left when the Editor layout comes back. */
const EDITOR_SIDEBAR_WIDTH = 240;
const EDITOR_CHAT_WIDTH = 340;

/** The chat's share of what the review side bar leaves, while a file is open beside it. */
const AGENT_CHAT_SHARE_WITH_EDITOR = 0.5;

Registry.as<IConfigurationRegistry>(ConfigurationExtensions.Configuration).registerConfiguration({
	id: 'picode',
	title: 'PiCode',
	properties: {
		'picode.appearance.agentStartView': {
			type: 'string',
			enum: ['status', 'files', 'search', 'changes', 'terminal'],
			default: 'status',
			description: localize('picodeAgentStartViewDescription', "Choose the first review tab when Agent layout opens."),
		},
		[PICODE_LAYOUT_SETTING]: {
			type: 'string',
			enum: ['agent', 'editor'],
			enumDescriptions: [
				localize('picode.appearance.layout.agent', "The chat in the centre with your sessions beside it, and files, changes and search on the right."),
				localize('picode.appearance.layout.editor', "The code in the centre, the chat on the side: the classic editor layout."),
			],
			default: 'editor',
			markdownDescription: localize('picode.appearance.layout', "How PiCode is laid out. You can switch any time; nothing is lost."),
		},
	},
});

export function picodeLayoutOf(configurationService: IConfigurationService): PicodeLayout {
	return configurationService.getValue<string>(PICODE_LAYOUT_SETTING) === 'agent' ? 'agent' : 'editor';
}

/** How many of PiCode's own writes of the Agent settings are under way. */
let ownSettingWrites = 0;

/** The Agent layout's workbench settings, for this window only (or given back to the user's own values). */
async function applyAgentSettings(configurationService: IConfigurationService, on: boolean): Promise<void> {
	// Each write fires its change event at once, while the others are still to come: those events are
	// PiCode's own and must not be read as the window losing its settings (that restored them in the
	// middle of a switch, which wrote again, and so on until the stack overflowed).
	ownSettingWrites++;
	try {
		await Promise.all(AGENT_SETTINGS.map(([key, value]) => configurationService.updateValue(key, on ? value : EDITOR_SETTINGS[key], ConfigurationTarget.MEMORY)));
	} finally {
		ownSettingWrites--;
	}
}

/**
 * Puts this window in a layout: only this window changes. The workspace remembers it, and the user
 * setting follows so the next new window starts in the layout picked last.
 */
export async function setPicodeWindowLayout(configurationService: IConfigurationService, storageService: IStorageService, layout: PicodeLayout): Promise<void> {
	storageService.store(WINDOW_LAYOUT_KEY, layout, StorageScope.WORKSPACE, StorageTarget.MACHINE);
	await configurationService.updateValue(PICODE_LAYOUT_SETTING, layout, ConfigurationTarget.MEMORY);
	if (picodeLayoutOfUser(configurationService) !== layout) {
		await configurationService.updateValue(PICODE_LAYOUT_SETTING, layout === 'editor' ? undefined : layout, ConfigurationTarget.USER);
	}
}

function picodeLayoutOfUser(configurationService: IConfigurationService): PicodeLayout {
	return configurationService.inspect<string>(PICODE_LAYOUT_SETTING).userValue === 'agent' ? 'agent' : 'editor';
}

/**
 * Before the workbench is drawn: this window's layout is fixed in memory, so a change made in
 * another window (which writes the user setting) never moves this one, and the Agent settings are
 * in place before the parts are created.
 */
class PicodeWindowLayoutContribution implements IWorkbenchContribution {

	static readonly ID = 'workbench.contrib.picodeWindowLayout';

	constructor(
		@IConfigurationService configurationService: IConfigurationService,
		@IStorageService storageService: IStorageService,
	) {
		const stored = storageService.get(WINDOW_LAYOUT_KEY, StorageScope.WORKSPACE);
		const layout: PicodeLayout = stored === 'agent' || stored === 'editor' ? stored : picodeLayoutOf(configurationService);
		// Memory writes apply at once; the promises only settle the change events.
		void configurationService.updateValue(PICODE_LAYOUT_SETTING, layout, ConfigurationTarget.MEMORY);
		void applyAgentSettings(configurationService, layout === 'agent');
		void this.giveBackSharedSettings(configurationService, storageService).catch(onUnexpectedError);
	}

	/**
	 * Earlier versions wrote the Agent settings into the user's settings, shared by every window,
	 * and kept the values they replaced. Those go back once; the Agent ones now live in memory.
	 */
	private async giveBackSharedSettings(configurationService: IConfigurationService, storageService: IStorageService): Promise<void> {
		const raw = storageService.get(SAVED_SETTINGS_KEY, StorageScope.APPLICATION);
		if (raw === undefined) {
			return;
		}
		storageService.remove(SAVED_SETTINGS_KEY, StorageScope.APPLICATION);
		let saved: Record<string, unknown> = {};
		try {
			saved = JSON.parse(raw);
		} catch {
			// A damaged record gives the defaults back, which is the classic layout.
		}
		for (const [key] of AGENT_SETTINGS) {
			await configurationService.updateValue(key, saved[key], ConfigurationTarget.USER);
		}
	}
}

registerWorkbenchContribution2(PicodeWindowLayoutContribution.ID, PicodeWindowLayoutContribution, WorkbenchPhase.BlockStartup);

class PicodeLayoutContribution extends Disposable implements IWorkbenchContribution {

	static readonly ID = 'workbench.contrib.picodeLayout';

	/** Whether this window moved its own columns for the Agent layout (and must move them back). */
	private arranged = false;

	constructor(
		@IConfigurationService private readonly configurationService: IConfigurationService,
		@IWorkbenchLayoutService private readonly layoutService: IWorkbenchLayoutService,
		@IStorageService private readonly storageService: IStorageService,
		@IEditorService private readonly editorService: IEditorService,
		@IViewDescriptorService private readonly viewDescriptorService: IViewDescriptorService,
		@IPaneCompositePartService private readonly paneCompositeService: IPaneCompositePartService,
		@IWorkspaceContextService private readonly workspaceService: IWorkspaceContextService,
	) {
		super();
		const layout = this.windowLayout = picodeLayoutOf(this.configurationService);
		currentWindowLayout = layout;
		void this.layoutChanges.queue(() => this.applyLayout(layout)).then(() => startupLayoutReady.complete());

		this._register(this.configurationService.onDidChangeConfiguration(e => {
			if (e.affectsConfiguration(PICODE_LAYOUT_SETTING)) {
				const next = picodeLayoutOf(this.configurationService);
				// A choice (`setPicodeWindowLayout`) is stored for this workspace before it is applied. A
				// different value with no choice behind it is the window's own setting being dropped, which
				// happens when the window moves to another workspace without reloading: keep this window's.
				if (next !== this.windowLayout && this.storageService.get(WINDOW_LAYOUT_KEY, StorageScope.WORKSPACE) !== next) {
					this.restoreWindowSettings().catch(onUnexpectedError);
					return;
				}
				this.windowLayout = next;
				currentWindowLayout = next;
				void this.layoutChanges.queue(() => this.switchLayout(next));
			} else if (ownSettingWrites === 0 && this.windowLayout === 'agent' && AGENT_SETTINGS.some(([key]) => e.affectsConfiguration(key)) && !this.agentSettingsInPlace()) {
				this.restoreWindowSettings().catch(onUnexpectedError);
			}
		}));
		// The last folder leaving (or a first one arriving) moves the window to another workspace without
		// reloading it: the configuration is read again, and the Agent settings must be put back.
		this._register(this.paneCompositeService.onDidPaneCompositeOpen(({ composite, viewContainerLocation }) => {
			if (viewContainerLocation === ViewContainerLocation.Sidebar) {
				this.noteReview(composite.getId());
			}
		}));
		this._register(this.workspaceService.onDidChangeWorkspaceFolders(() => this.restoreSoon()));
		this._register(this.workspaceService.onDidChangeWorkbenchState(() => this.restoreSoon()));
		this._register(this.layoutService.onDidAddContainer(({ container }) => {
			container.classList.toggle(PICODE_AGENT_LAYOUT_CLASS, picodeLayoutOf(this.configurationService) === 'agent');
		}));
		// The editor comes back by taking room from the side columns: their widths are noted before.
		this._register(this.editorService.onWillOpenEditor(() => {
			if (picodeLayoutOf(this.configurationService) === 'agent' && !this.layoutService.isVisible(Parts.EDITOR_PART, mainWindow)) {
				this.sidesBefore = this.sideWidths();
			}
		}));
		// In the Agent layout the editor gives its room back to the chat when the last file closes;
		// the workbench already brings it back when one opens, and the columns are sized again.
		this._register(this.editorService.onDidVisibleEditorsChange(() => {
			if (picodeLayoutOf(this.configurationService) !== 'agent') {
				return;
			}
			if (this.editorService.visibleEditors.length === 0) {
				this.hideEditorArea();
			} else {
				// Once the workbench has brought the editor back: the chat and the file share the room.
				void timeout(0).then(() => {
					const before = this.sidesBefore;
					this.sidesBefore = undefined;
					this.sizeColumns(before);
				});
			}
		}));
	}

	private readonly layoutChanges = this._register(new Throttler());

	/** The layout this window is in: what it keeps when its configuration is read again. */
	private windowLayout: PicodeLayout;

	private agentSettingsInPlace(): boolean {
		return AGENT_SETTINGS.every(([key, value]) => this.configurationService.getValue(key) === value);
	}

	/**
	 * Puts this window's layout settings back where they were. A window that changes workspace without
	 * reloading reads its configuration again and loses what was set in memory: its columns were then
	 * left half arranged (the icon bar and the status bar back, Status on the left) with the Agent class
	 * still on. Writing a value that is already there changes nothing, so this is safe to call any time.
	 */
	private async restoreWindowSettings(): Promise<void> {
		const layout = this.windowLayout;
		// The new workspace has no choice of its own yet: this window's layout is the one it keeps.
		this.storageService.store(WINDOW_LAYOUT_KEY, layout, StorageScope.WORKSPACE, StorageTarget.MACHINE);
		if (picodeLayoutOf(this.configurationService) !== layout) {
			await this.configurationService.updateValue(PICODE_LAYOUT_SETTING, layout, ConfigurationTarget.MEMORY);
		}
		if (layout === 'agent' && !this.agentSettingsInPlace()) {
			await applyAgentSettings(this.configurationService, true);
		}
		// The settings can be right while the grid is not: it keeps the arrangement it had in the old
		// workspace. Going out of the Agent settings and back in moves every part the way the layout switch does.
		if (layout === 'agent' && !this.agentGridIntact()) {
			await applyAgentSettings(this.configurationService, false);
			await applyAgentSettings(this.configurationService, true);
		}
	}

	/** Whether the Agent columns are where the settings put them: the review bar right of the sessions, and no status bar. */
	private agentGridIntact(): boolean {
		const container = this.layoutService.mainContainer;
		const sideBar = container.querySelector<HTMLElement>('.part.sidebar');
		const auxiliaryBar = container.querySelector<HTMLElement>('.part.auxiliarybar');
		const statusBar = container.querySelector<HTMLElement>('.part.statusbar');
		if (statusBar && statusBar.offsetHeight > 0) {
			return false;
		}
		// A column the person closed has no width: nothing to compare then.
		if (sideBar && auxiliaryBar && sideBar.offsetWidth > 0 && auxiliaryBar.offsetWidth > 0) {
			return sideBar.getBoundingClientRect().left > auxiliaryBar.getBoundingClientRect().left;
		}
		return true;
	}

	/** Right after a workspace change, and once more when the configuration has settled. */
	private restoreSoon(): void {
		// The review bar falls back to the files on the way: it goes back to what it was showing.
		this.reviewBefore ??= this.reviewShown;
		for (const delay of [0, 1500]) {
			void timeout(delay).then(() => this.restoreWindowSettings()).then(() => this.restoreReview()).catch(onUnexpectedError);
		}
		this.reviewSettled.value = disposableTimeout(() => this.reviewBefore = undefined, 2500);
	}

	/** The view the review bar stayed on: one it only passes through while the window is rearranged does not count. */
	private reviewShown: string | undefined;
	private readonly reviewNoted = this._register(new MutableDisposable());

	private noteReview(id: string): void {
		this.reviewNoted.value = disposableTimeout(() => this.reviewShown = id, 1000);
	}

	/** What the review bar showed when the window's workspace changed, until that change settles. */
	private reviewBefore: string | undefined;
	private readonly reviewSettled = this._register(new MutableDisposable());

	private async restoreReview(): Promise<void> {
		const showing = this.paneCompositeService.getActivePaneComposite(ViewContainerLocation.Sidebar)?.getId();
		if (this.windowLayout === 'agent' && this.reviewBefore !== undefined && showing === EXPLORER_CONTAINER_ID && this.reviewBefore !== showing) {
			await this.paneCompositeService.openPaneComposite(this.reviewBefore, ViewContainerLocation.Sidebar);
		}
	}

	private async switchLayout(layout: PicodeLayout): Promise<void> {
		const container = this.layoutService.mainContainer;
		const document = container.ownerDocument;
		if (container.classList.contains(PICODE_AGENT_LAYOUT_CLASS) === (layout === 'agent')) {
			return;
		}
		if (!document.startViewTransition || document.hidden || container.classList.contains('monaco-reduce-motion') ||
			document.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches) {
			return this.applyLayout(layout);
		}

		// Chromium keeps the old frame on screen throughout the asynchronous rearrangement.
		// The root snapshots then blend as a pair, including areas where panels exchanged places.
		const transition = document.startViewTransition(() => this.applyLayout(layout));
		await transition.finished;
	}

	private applyLayout(layout: PicodeLayout): Promise<void> {
		currentWindowLayout = layout;
		this.applyClass(layout);
		return (layout === 'agent' ? this.enterAgent() : this.leaveAgent()).catch(onUnexpectedError);
	}

	private applyClass(layout: PicodeLayout): void {
		for (const container of this.layoutService.containers) {
			container.classList.toggle(PICODE_AGENT_LAYOUT_CLASS, layout === 'agent');
		}
	}

	private async enterAgent(): Promise<void> {
		const startViews: Record<string, string> = { status: STATUS_CONTAINER_ID, files: EXPLORER_CONTAINER_ID, search: 'workbench.view.search', changes: 'workbench.view.scm', terminal: 'terminal' };
		const startView = startViews[this.configurationService.getValue<string>('picode.appearance.agentStartView')] ?? STATUS_CONTAINER_ID;
		// This window's only: the user's own values stay as they are for the other windows.
		await applyAgentSettings(this.configurationService, true);

		// The panel's position belongs to each window (it is kept per workspace), so each keeps its own.
		if (this.storageService.get(SAVED_PANEL_POSITION_KEY, StorageScope.WORKSPACE) === undefined && this.layoutService.getPanelPosition() !== Position.LEFT) {
			this.storageService.store(SAVED_PANEL_POSITION_KEY, positionToString(this.layoutService.getPanelPosition()), StorageScope.WORKSPACE, StorageTarget.MACHINE);
		}

		// Read only while the panel is still the Editor layout's: once the chat lives in it, it is always open.
		const chatContainer = this.viewDescriptorService.getViewContainerById(CHAT_CONTAINER_ID);
		if (this.storageService.get(SAVED_PANEL_VISIBLE_KEY, StorageScope.WORKSPACE) === undefined && chatContainer !== null && this.viewDescriptorService.getViewContainerLocation(chatContainer) !== ViewContainerLocation.Panel) {
			this.storageService.store(SAVED_PANEL_VISIBLE_KEY, this.layoutService.isVisible(Parts.PANEL_PART), StorageScope.WORKSPACE, StorageTarget.MACHINE);
		}

		// The columns' sizes and the bar's open view are set the first time only: after that the
		// workbench restores what the user left, and a start never undoes it.
		const firstTime = this.storageService.get(AGENT_ARRANGED_KEY, StorageScope.WORKSPACE) === undefined;
		this.arranged = true;
		this.layoutService.setAuxiliaryBarMaximized(false);
		this.placeForWindow(CHAT_CONTAINER_ID, ViewContainerLocation.Panel);
		for (const id of REVIEW_TABS_FROM_PANEL) {
			this.placeForWindow(id, ViewContainerLocation.Sidebar);
		}
		this.placeForWindow(SESSIONS_CONTAINER_ID, ViewContainerLocation.AuxiliaryBar);
		this.layoutService.setPanelPosition(Position.LEFT);
		this.layoutService.setPartHidden(false, Parts.AUXILIARYBAR_PART);
		this.layoutService.setPartHidden(false, Parts.SIDEBAR_PART);
		this.layoutService.setPartHidden(false, Parts.PANEL_PART);
		if (this.editorService.visibleEditors.length === 0) {
			this.hideEditorArea();
		}
		await Promise.all([
			this.openLayoutPane(SESSIONS_CONTAINER_ID, ViewContainerLocation.AuxiliaryBar),
			this.openLayoutPane(CHAT_CONTAINER_ID, ViewContainerLocation.Panel),
		]);
		// The seldom-used tabs leave the row on every start until the mark is set, so a tab the
		// person pinned back by hand stays — and a later change to that set applies once more.
		this.trimReviewTabs();
		if (!firstTime) {
			// Every start opens on Status, not on whichever tab the bar was left on (the workbench
			// restores that one, usually the file explorer). A wide bar already shows Status as its column.
			await timeout(0);
			if (startView !== STATUS_CONTAINER_ID || !sidebarSideColumn.visible) {
				await this.openLayoutPane(startView, ViewContainerLocation.Sidebar);
			}
			const sides = this.sideWidths();
			const review = this.layoutService.isVisible(Parts.SIDEBAR_PART) && sides.review < AGENT_REVIEW_LEAST_WIDTH ? AGENT_REVIEW_WIDTH : sides.review;
			const widen = sides.sessions < AGENT_SESSIONS_LEAST_WIDTH || !this.storageService.getBoolean(SESSIONS_WIDENED_KEY, StorageScope.WORKSPACE, false);
			const sessions = widen ? Math.max(sides.sessions, this.startingSessionsWidth()) : sides.sessions;
			if (review !== sides.review || sessions !== sides.sessions) {
				this.sizeColumns({ sessions, review });
			}
			this.storageService.store(SESSIONS_WIDENED_KEY, true, StorageScope.WORKSPACE, StorageTarget.MACHINE);
			return;
		}
		// After the settings above have moved the parts: sizes are only meaningful in the new grid.
		await timeout(0);
		const { width } = this.layoutService.mainContainerDimension;
		this.sizeColumns({ sessions: this.startingSessionsWidth(), review: Math.min(AGENT_REVIEW_WIDTH, Math.round(width * 0.33)) });
		this.orderReviewTabs();
		// The bar starts with Status alone; once it is laid out narrow, Status is a tab to open.
		await timeout(0);
		const status = await this.openLayoutPane(startView, ViewContainerLocation.Sidebar);
		if (!status) {
			await this.openLayoutPane(EXPLORER_CONTAINER_ID, ViewContainerLocation.Sidebar);
		}
		this.storageService.store(AGENT_ARRANGED_KEY, true, StorageScope.WORKSPACE, StorageTarget.MACHINE);
		this.storageService.store(SESSIONS_WIDENED_KEY, true, StorageScope.WORKSPACE, StorageTarget.MACHINE);
	}

	private startingSessionsWidth(): number {
		return Math.min(AGENT_SESSIONS_WIDTH, Math.round(this.layoutService.mainContainerDimension.width * 0.29));
	}

	/**
	 * The review bar's tabs in a working order: status, files, search, source control, then the
	 * terminal and what the panel brought, then debugging. Any other tab keeps its place after
	 * those. The bar keeps its order in the same record the user's own drags write to (and listens
	 * to it), so this rewrites that record.
	 */
	private orderReviewTabs(): void {
		let items: { id: string; pinned?: boolean }[];
		try {
			items = JSON.parse(this.storageService.get(PINNED_TABS_KEY, StorageScope.PROFILE, '[]'));
		} catch {
			return;
		}
		if (!Array.isArray(items) || items.length === 0) {
			return;
		}
		const rank = (id: string) => {
			const index = REVIEW_TAB_ORDER.indexOf(id);
			return index === -1 ? REVIEW_TAB_ORDER.length : index;
		};
		const ordered = items.map((item, index) => ({ item, index })).sort((a, b) => rank(a.item.id) - rank(b.item.id) || a.index - b.index).map(({ item }) => item);
		if (ordered.some((item, index) => item !== items[index])) {
			this.storageService.store(PINNED_TABS_KEY, JSON.stringify(ordered), StorageScope.PROFILE, StorageTarget.USER);
		}
	}

	/**
	 * The tabs the Agent layout keeps off the review bar's row (the panel's own and the classic
	 * Extensions view) leave it once, on any start until the mark is set — so a tab the person
	 * pinned back by hand stays.
	 */
	private trimReviewTabs(): void {
		if (this.storageService.getBoolean(TABS_TRIMMED_KEY, StorageScope.PROFILE, false)) {
			return;
		}
		let items: { id: string; pinned?: boolean }[];
		try {
			items = JSON.parse(this.storageService.get(PINNED_TABS_KEY, StorageScope.PROFILE, '[]'));
		} catch {
			return;
		}
		if (!Array.isArray(items) || items.length === 0) {
			return;
		}
		const updated = items.map(item => SELDOM_USED_TABS.includes(item.id) ? { ...item, pinned: false } : item);
		if (updated.some((item, index) => item !== items[index])) {
			this.storageService.store(PINNED_TABS_KEY, JSON.stringify(updated), StorageScope.PROFILE, StorageTarget.USER);
		}
		this.storageService.store(TABS_TRIMMED_KEY, true, StorageScope.PROFILE, StorageTarget.USER);
	}

	/** The side columns' widths when the editor was about to come back. */
	private sidesBefore: { readonly sessions: number; readonly review: number } | undefined;

	private sideWidths(): { readonly sessions: number; readonly review: number } {
		return { sessions: this.layoutService.getSize(Parts.AUXILIARYBAR_PART).width, review: this.layoutService.getSize(Parts.SIDEBAR_PART).width };
	}

	/**
	 * The chat takes what the side columns leave, or half of it beside a file. The side columns get
	 * `sides`: their starting widths when the Agent layout starts, and otherwise the ones they had,
	 * so a file opening or closing never undoes a width set by hand or by PiCode itself (the review
	 * bar narrows for the changes tab).
	 */
	private sizeColumns({ sessions, review } = this.sideWidths()): void {
		const { width } = this.layoutService.mainContainerDimension;
		const rest = width - sessions - review;
		const chat = this.editorService.visibleEditors.length === 0 ? rest : Math.round(rest * AGENT_CHAT_SHARE_WITH_EDITOR);
		// The chat first and the side columns last: resizing a part takes room from its neighbours,
		// and the side columns are the ones whose widths must stick.
		this.layoutService.setSize(Parts.PANEL_PART, { width: chat, height: this.layoutService.getSize(Parts.PANEL_PART).height });
		this.layoutService.setSize(Parts.AUXILIARYBAR_PART, { width: sessions, height: this.layoutService.getSize(Parts.AUXILIARYBAR_PART).height });
		this.layoutService.setSize(Parts.SIDEBAR_PART, { width: review, height: this.layoutService.getSize(Parts.SIDEBAR_PART).height });
	}

	private async leaveAgent(): Promise<void> {
		// Let go of the keyboard first: every part that changes place gives the focus back to where it
		// was, and a terminal used in Agent that gets it opens the panel in the Editor layout.
		const chatBefore = this.viewDescriptorService.getViewContainerById(CHAT_CONTAINER_ID);
		const focused = getActiveElement();
		if (chatBefore !== null && this.viewDescriptorService.getViewContainerLocation(chatBefore) === ViewContainerLocation.Panel && isHTMLElement(focused)) {
			focused.blur();
		}
		await applyAgentSettings(this.configurationService, false);

		// The columns: when this window moved them, or the chat still lives in the bottom panel (the
		// Agent layout's mark, left behind by an earlier start or by a version that shared it).
		const chat = this.viewDescriptorService.getViewContainerById(CHAT_CONTAINER_ID);
		const rearranged = chat !== null && this.viewDescriptorService.getViewContainerLocation(chat) === ViewContainerLocation.Panel;
		const panelPosition = this.storageService.get(SAVED_PANEL_POSITION_KEY, StorageScope.WORKSPACE);
		if (!rearranged && !this.arranged && panelPosition === undefined) {
			return;
		}
		this.arranged = false;
		// Closed unless the person had it open: the Agent layout's chat is no reason to show the terminal.
		const panelWasOpen = this.storageService.getBoolean(SAVED_PANEL_VISIBLE_KEY, StorageScope.WORKSPACE, false);
		this.storageService.remove(SAVED_PANEL_VISIBLE_KEY, StorageScope.WORKSPACE);
		this.storageService.remove(SAVED_PANEL_POSITION_KEY, StorageScope.WORKSPACE);
		this.storageService.remove(AGENT_ARRANGED_KEY, StorageScope.WORKSPACE);
		// A view that is on screen when it moves is opened where it lands: put the explorer in front
		// first, or a terminal used in Agent would bring the panel up in the Editor layout.
		await this.openLayoutPane(EXPLORER_CONTAINER_ID, ViewContainerLocation.Sidebar);
		// The editor first: while it is hidden the chat's panel counts as maximized, and hiding or
		// moving it then would have the terminal come up over the whole window the next time.
		this.layoutService.setPartHidden(false, Parts.EDITOR_PART);
		// Moving the panel shows it, so it moves first. A closed panel then closes before the views
		// move: a terminal that shows there for a moment asks to be revealed, and that request lands
		// later and opens the panel again.
		this.layoutService.setPanelPosition(positionFromString(panelPosition ?? 'bottom'));
		this.layoutService.setPartHidden(!panelWasOpen, Parts.PANEL_PART);
		for (const id of [CHAT_CONTAINER_ID, SESSIONS_CONTAINER_ID, ...REVIEW_TABS_FROM_PANEL]) {
			this.placeForWindow(id, undefined);
		}
		// Places an earlier version left in the shared record go back for every window.
		this.moveContainer(CHAT_CONTAINER_ID, ViewContainerLocation.AuxiliaryBar);
		for (const id of REVIEW_TABS_FROM_PANEL) {
			this.moveContainer(id, ViewContainerLocation.Panel);
		}
		this.layoutService.setPartHidden(false, Parts.AUXILIARYBAR_PART);
		await this.openLayoutPane(CHAT_CONTAINER_ID, ViewContainerLocation.AuxiliaryBar);
		// Both columns come out of the Agent grid with whatever room was left there, which can be too
		// little to read the chat in. A wider one is the person's own and stays.
		await timeout(0);
		for (const [part, least] of [[Parts.SIDEBAR_PART, EDITOR_SIDEBAR_WIDTH], [Parts.AUXILIARYBAR_PART, EDITOR_CHAT_WIDTH]] as const) {
			const { width, height } = this.layoutService.getSize(part);
			if (this.layoutService.isVisible(part) && width < least) {
				this.layoutService.setSize(part, { width: least, height });
			}
		}
	}

	private async openLayoutPane(id: string, location: ViewContainerLocation) {
		const registered = this.paneCompositeService.getPaneComposite(id, location) !== undefined;
		const opening = this.paneCompositeService.openPaneComposite(id, location);
		if (!registered) {
			// Unregistered panes may wait for the extension host; keep the layout usable meanwhile.
			void opening.catch(onUnexpectedError);
			return undefined;
		}
		return opening;
	}

	/** With no file open the centre is the chat's: the editor steps aside. */
	private hideEditorArea(): void {
		const sides = this.sideWidths();
		this.layoutService.setPartHidden(true, Parts.EDITOR_PART);
		this.sizeColumns(sides);
	}

	/** Moves a view for this window only; `undefined` gives back the place every window shares. */
	private placeForWindow(id: string, location: ViewContainerLocation | undefined): void {
		const container = this.viewDescriptorService.getViewContainerById(id);
		if (container) {
			this.viewDescriptorService.setWindowViewContainerLocation(container, location);
		}
	}

	private moveContainer(id: string, location: ViewContainerLocation): void {
		const container = this.viewDescriptorService.getViewContainerById(id);
		if (container && this.viewDescriptorService.getViewContainerLocation(container) !== location) {
			this.viewDescriptorService.moveViewContainerToLocation(container, location, undefined, 'picode.layout');
		}
	}
}

// AfterRestored: moving the columns needs the restored layout underneath it.
registerWorkbenchContribution2(PicodeLayoutContribution.ID, PicodeLayoutContribution, WorkbenchPhase.AfterRestored);

/** The two halves of the layout switch at the right of the title bar. */
const AGENT_LAYOUT_ICON = registerIcon('picode-layout-agent', Codicon.robot, localize('picode.layoutAgentIcon', "Icon of the Agent layout in the layout switch."));
const EDITOR_LAYOUT_ICON = registerIcon('picode-layout-editor', Codicon.code, localize('picode.layoutEditorIcon', "Icon of the Editor layout in the layout switch."));

/** Switches between the two layouts; from the Command Palette, since the title bar has the switch. */
registerAction2(class SwitchLayoutAction extends Action2 {
	constructor() {
		super({
			id: 'picode.appearance.switchLayout',
			title: localize2('picode.appearance.switchLayout', "Switch Layout (Agent / Editor)"),
			category: localize2('picode.category', "PiCode"),
			f1: true,
			icon: Codicon.robot,
		});
	}

	async run(accessor: ServicesAccessor): Promise<void> {
		const configurationService = accessor.get(IConfigurationService);
		const next: PicodeLayout = picodeLayoutOf(configurationService) === 'agent' ? 'editor' : 'agent';
		await setPicodeWindowLayout(configurationService, accessor.get(IStorageService), next);
	}
});

/**
 * The layout switch: two buttons side by side at the right of the title bar, drawn as one pill
 * (`picodeAgentLayout.css`), with the layout in use lit. Both are always there, so it is clear
 * which layout is on and where the other click goes.
 */
for (const [layout, id, title, icon, order] of [
	['agent', 'picode.appearance.useAgentLayout', localize2('picode.appearance.useAgentLayout', "Agent Layout"), AGENT_LAYOUT_ICON, -1.1],
	['editor', 'picode.appearance.useEditorLayout', localize2('picode.appearance.useEditorLayout', "Editor Layout"), EDITOR_LAYOUT_ICON, -1],
] as const) {
	registerAction2(class extends Action2 {
		constructor() {
			super({
				id,
				title,
				category: localize2('picode.category', "PiCode"),
				f1: false,
				icon,
				toggled: ContextKeyExpr.equals(`config.${PICODE_LAYOUT_SETTING}`, layout),
				menu: {
					id: MenuId.LayoutControlMenu,
					group: 'navigation',
					order,
					when: IsAuxiliaryWindowContext.negate(),
				},
			});
		}

		async run(accessor: ServicesAccessor): Promise<void> {
			const configurationService = accessor.get(IConfigurationService);
			if (picodeLayoutOf(configurationService) !== layout) {
				await setPicodeWindowLayout(configurationService, accessor.get(IStorageService), layout);
			}
		}
	});
}

/**
 * "Reset Layout": every part where VS Code puts it, as if the Agent layout had never been used.
 *
 * It does not depend on what the Agent layout remembers: whatever the settings and the views hold
 * — from this version or an earlier one — the settings it sets are cleared, the chat goes back to
 * the side, the terminal and the other panel views to the bottom, and every part is shown.
 */
registerAction2(class ResetLayoutAction extends Action2 {
	constructor() {
		super({
			id: 'picode.appearance.resetLayout',
			title: localize2('picode.appearance.resetLayout', "Reset Layout to Default"),
			category: localize2('picode.category', "PiCode"),
			f1: true,
		});
	}

	async run(accessor: ServicesAccessor): Promise<void> {
		const configurationService = accessor.get(IConfigurationService);
		const layoutService = accessor.get(IWorkbenchLayoutService);
		const viewDescriptorService = accessor.get(IViewDescriptorService);
		const paneCompositeService = accessor.get(IPaneCompositePartService);
		const storageService = accessor.get(IStorageService);

		// Editor first, so the Agent arrangement does not start again while this runs.
		await setPicodeWindowLayout(configurationService, storageService, 'editor');
		await applyAgentSettings(configurationService, false);
		for (const [key] of AGENT_SETTINGS) {
			await configurationService.updateValue(key, undefined, ConfigurationTarget.USER);
		}
		storageService.remove(SAVED_SETTINGS_KEY, StorageScope.APPLICATION);
		storageService.remove(SAVED_PANEL_POSITION_KEY, StorageScope.WORKSPACE);

		const place = (id: string, location: ViewContainerLocation) => {
			const container = viewDescriptorService.getViewContainerById(id);
			if (container) {
				viewDescriptorService.setWindowViewContainerLocation(container, undefined);
			}
			if (container && viewDescriptorService.getViewContainerLocation(container) !== location) {
				viewDescriptorService.moveViewContainerToLocation(container, location, undefined, 'picode.layout');
			}
		};
		place(CHAT_CONTAINER_ID, ViewContainerLocation.AuxiliaryBar);
		for (const id of REVIEW_TABS_FROM_PANEL) {
			place(id, ViewContainerLocation.Panel);
		}

		layoutService.setAuxiliaryBarMaximized(false);
		layoutService.setPanelPosition(Position.BOTTOM);
		for (const part of [Parts.ACTIVITYBAR_PART, Parts.SIDEBAR_PART, Parts.EDITOR_PART, Parts.PANEL_PART, Parts.AUXILIARYBAR_PART, Parts.STATUSBAR_PART]) {
			layoutService.setPartHidden(false, part);
		}
		void paneCompositeService.openPaneComposite(CHAT_CONTAINER_ID, ViewContainerLocation.AuxiliaryBar);
	}
});
