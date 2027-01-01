/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { $, append, addDisposableListener, clearNode, EventType } from '../../../../base/browser/dom.js';
import { skeletonLine, skeletonRows } from './picodeSkeleton.js';
import { IAgentSessionsService } from '../../chat/browser/agentSessions/agentSessionsService.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { extUriIgnorePathCase } from '../../../../base/common/resources.js';
import { URI } from '../../../../base/common/uri.js';
import { localize, localize2 } from '../../../../nls.js';
import { MenuWorkbenchToolBar } from '../../../../platform/actions/browser/toolbar.js';
import { MenuId } from '../../../../platform/actions/common/actions.js';
import { CommandsRegistry, ICommandService } from '../../../../platform/commands/common/commands.js';
import { DisposableStore } from '../../../../base/common/lifecycle.js';
import { Emitter, Event } from '../../../../base/common/event.js';
import { IChatWidgetService } from '../../chat/browser/chat.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { ContextKeyExpr, IContextKeyService } from '../../../../platform/contextkey/common/contextkey.js';
import { IContextMenuService } from '../../../../platform/contextview/browser/contextView.js';
import { SyncDescriptor } from '../../../../platform/instantiation/common/descriptors.js';
import { IHoverService } from '../../../../platform/hover/browser/hover.js';
import { IInstantiationService } from '../../../../platform/instantiation/common/instantiation.js';
import { IKeybindingService } from '../../../../platform/keybinding/common/keybinding.js';
import { IOpenerService } from '../../../../platform/opener/common/opener.js';
import { Registry } from '../../../../platform/registry/common/platform.js';
import { IThemeService } from '../../../../platform/theme/common/themeService.js';
import { HoverPosition } from '../../../../base/browser/ui/hover/hoverWidget.js';
import { IViewPaneOptions, ViewPane } from '../../../browser/parts/views/viewPane.js';
import { ViewPaneContainer } from '../../../browser/parts/views/viewPaneContainer.js';
import { Extensions as ViewExtensions, IViewContainersRegistry, IViewDescriptorService, IViewsRegistry, ViewContainerLocation } from '../../../common/views.js';
import { ACTION_ID_NEW_CHAT } from '../../chat/browser/actions/chatActions.js';
import { AgentSessionsControl } from '../../chat/browser/agentSessions/agentSessionsControl.js';
import { AgentSessionsFilter, AgentSessionsGrouping } from '../../chat/browser/agentSessions/agentSessionsFilter.js';
import { IAgentSession } from '../../chat/browser/agentSessions/agentSessionsModel.js';
import { IAgentSessionsFilter } from '../../chat/browser/agentSessions/agentSessionsViewer.js';
import { PICODE_LAYOUT_SETTING } from './picodeLayoutStyle.js';
import { isListedSession, PICODE_AGENT_SEARCH_COMMAND_ID, PICODE_AGENT_SEARCH_ICON, PICODE_CUSTOMIZATION_COMMAND_ID, PICODE_CUSTOMIZATION_ICON } from './picodeAgentSearch.js';
import { PICODE_SHOW_ARTIFACTS_COMMAND_ID } from './picodeArtifacts.js';
import { PICODE_REVIEW_INPUT_ID, PICODE_SHOW_REVIEW_COMMAND_ID } from './picodeReview.js';
import { PICODE_SHOW_CONNECTORS_COMMAND_ID } from './picodeConnectors.js';
import { PICODE_SHOW_EXTENSIONS_COMMAND_ID } from './picodeExtensions.js';
import { PICODE_CONTROL_PANEL_INPUT_ID, PICODE_SHOW_CONTROL_PANEL_COMMAND_ID } from './picodeControlPanel.js';
import { PICODE_SHOW_MEMORY_COMMAND_ID } from './picodeMemory.js';
import { PICODE_ARTIFACTS_INPUT_ID } from './picodeArtifactsInput.js';
import { PICODE_CONNECTORS_INPUT_ID } from './picodeConnectorsInput.js';
import { PICODE_EXTENSIONS_INPUT_ID } from './picodeExtensionsInput.js';
import { PICODE_MEMORY_INPUT_ID } from './picodeMemoryInput.js';
import { IEditorService } from '../../../services/editor/common/editorService.js';
import { FONT } from '../../../../base/common/font.js';
import { PicodeAgentInbox } from './picodeAgentInbox.js';
import { IPicodeProjectRef, PicodeAgentProjects } from './picodeAgentProjects.js';
import { setupSessionBranchHover } from './picodeSessionBranchHover.js';
import { IPicodeConnectorService } from './account/issues/picodeConnectorService.js';
import { IAuthenticationService } from '../../../services/authentication/common/authentication.js';
import { PICODE_AUTH_PROVIDER_ID, PICODE_EMAIL_STORAGE_KEY, PICODE_PLAN_STORAGE_KEY } from './picodeAccountProvider.js';
import { GlobalCompositeBar } from '../../../browser/parts/globalCompositeBar.js';
import { IColorTheme } from '../../../../platform/theme/common/themeService.js';
import { badgeBackground, badgeForeground, foreground } from '../../../../platform/theme/common/colorRegistry.js';
import { IStorageService, StorageScope, StorageTarget } from '../../../../platform/storage/common/storage.js';
import { IWorkspaceContextService, IWorkspaceFolder } from '../../../../platform/workspace/common/workspace.js';

/**
 * Which project a conversation belongs to, when its provider says so: the folder the row reports
 * working in, snapped to the workspace folder that holds it.
 *
 * pi's own transcripts (`pi:/…`) publish no folder of their own, so they answer `undefined` here and
 * stay in the list whatever project is picked — a conversation is never hidden by a guess.
 */
function projectOfSession(session: IAgentSession, folders: readonly IWorkspaceFolder[]): string | undefined {
	const metadata = session.metadata;
	const raw = typeof metadata?.workingDirectoryPath === 'string' ? metadata.workingDirectoryPath
		: typeof metadata?.repositoryPath === 'string' ? metadata.repositoryPath
			: typeof metadata?.worktreePath === 'string' ? metadata.worktreePath
				: undefined;
	if (!raw) {
		return undefined;
	}
	const candidate = URI.file(raw);
	let best: { uri: string; length: number } | undefined;
	// Paths are compared the way the disk writes them: `C:\Proj` and `c:\proj` are the same folder.
	for (const folder of folders) {
		if (extUriIgnorePathCase.isEqualOrParent(candidate, folder.uri) && (best === undefined || folder.uri.path.length > best.length)) {
			best = { uri: folder.uri.toString(), length: folder.uri.path.length };
		}
	}
	return best?.uri;
}

/**
 * The Agent layout's left column: new session, search, the workspace's projects, and every
 * session by date.
 *
 * The same list the chat shows beside itself in the Editor layout (`AgentSessionsControl`), given a
 * column of its own so the chat can take the centre. It only exists in the Agent layout; in the
 * Editor layout the chat keeps its own list and this view stays hidden. Conversations keep the
 * column's room: the drafts and the projects under them fold away to a line.
 */
export const PICODE_SESSIONS_CONTAINER_ID = 'workbench.view.picodeSessions';
export const PICODE_SESSIONS_VIEW_ID = 'workbench.view.picodeSessions.list';
/** Whether the pages under "More" are in sight. */
const MORE_OPEN_KEY = 'picode.sessions.moreOpen';
/** From this width on, the menu and the conversations stand side by side; under it, one over the other. */
const TWO_COLUMNS_WIDTH = 360;

class PicodeAgentSessionsView extends ViewPane {

	private control: AgentSessionsControl | undefined;

	constructor(
		options: IViewPaneOptions,
		@IKeybindingService keybindingService: IKeybindingService,
		@IContextMenuService contextMenuService: IContextMenuService,
		@IConfigurationService configurationService: IConfigurationService,
		@IContextKeyService contextKeyService: IContextKeyService,
		@IViewDescriptorService viewDescriptorService: IViewDescriptorService,
		@IInstantiationService instantiationService: IInstantiationService,
		@IOpenerService openerService: IOpenerService,
		@IThemeService themeService: IThemeService,
		@IHoverService hoverService: IHoverService,
		@ICommandService private readonly commandService: ICommandService,
		@IAuthenticationService private readonly authenticationService: IAuthenticationService,
		@IStorageService private readonly storageService: IStorageService,
		@IWorkspaceContextService private readonly workspaceService: IWorkspaceContextService,
		@IPicodeConnectorService private readonly connectorService: IPicodeConnectorService,
		@IAgentSessionsService private readonly agentSessionsService: IAgentSessionsService,
		@IEditorService private readonly editorService: IEditorService,
	) {
		super(options, keybindingService, contextMenuService, configurationService, contextKeyService, viewDescriptorService, instantiationService, openerService, themeService, hoverService);
	}

	protected override renderBody(parent: HTMLElement): void {
		super.renderBody(parent);
		const root = append(parent, $('.picode-sessions'));
		// The menu and the conversations: two columns, or one when there is no room (`layoutBody`).
		const columns = append(root, $('.picode-sessions-columns'));
		const menu = append(columns, $('.picode-sessions-menu'));
		const conversations = append(columns, $('.picode-sessions-conversations'));

		// The top: a new session as the column's one button, then rows of text, never bare icons.
		const actions = append(menu, $('.picode-sessions-actions'));
		const createNewChat = () => this.commandService.executeCommand(ACTION_ID_NEW_CHAT);
		const row = (parent: HTMLElement, icon: ThemeIcon, label: string, run: () => unknown, shortcutOf?: string) => {
			const button = append(parent, $('button.picode-sessions-row', { type: 'button' }));
			append(button, $(`span${ThemeIcon.asCSSSelector(icon)}`));
			append(button, $('span.label')).textContent = label;
			if (shortcutOf !== undefined) {
				const keys = append(button, $('span.picode-sessions-keys'));
				const paintKeys = () => { keys.textContent = this.keybindingService.lookupKeybinding(shortcutOf)?.getLabel() ?? ''; };
				paintKeys();
				this._register(this.keybindingService.onDidUpdateKeybindings(paintKeys));
			}
			this._register(addDisposableListener(button, EventType.CLICK, () => void run()));
			return button;
		};
		// Whether a new session works in a worktree is chosen under the chat, with its "Worktree" box.
		row(actions, Codicon.add, localize('picode.sessions.new', "New session"), createNewChat, ACTION_ID_NEW_CHAT).classList.add('primary');
		row(actions, PICODE_AGENT_SEARCH_ICON, localize('picode.sessions.search', "Search"), () => this.commandService.executeCommand(PICODE_AGENT_SEARCH_COMMAND_ID), PICODE_AGENT_SEARCH_COMMAND_ID);

		// The pages. The row of the one on screen is marked, the way the open conversation is.
		const pages = append(menu, $('.picode-sessions-pages'));
		const pageRows = new Map<string, HTMLElement>();
		const page = (parent: HTMLElement, icon: ThemeIcon, label: string, command: string, inputId: string) =>
			pageRows.set(inputId, row(parent, icon, label, () => this.commandService.executeCommand(command)));
		page(pages, Codicon.gitCompare, localize('picode.review.title', "Changes"), PICODE_SHOW_REVIEW_COMMAND_ID, PICODE_REVIEW_INPUT_ID);
		page(pages, Codicon.library, localize('picode.sessions.artifacts', "Artifacts"), PICODE_SHOW_ARTIFACTS_COMMAND_ID, PICODE_ARTIFACTS_INPUT_ID);
		page(pages, Codicon.plug, localize('picode.sessions.connectors', "Connectors"), PICODE_SHOW_CONNECTORS_COMMAND_ID, PICODE_CONNECTORS_INPUT_ID);
		row(pages, PICODE_CUSTOMIZATION_ICON, localize('picode.sessions.customization', "Customization"), () => this.commandService.executeCommand(PICODE_CUSTOMIZATION_COMMAND_ID, 'chatAgent'));
		// What is opened now and then folds under "More"; a page that is on screen stays in sight.
		const moreToggle = row(pages, Codicon.ellipsis, localize('picode.sessions.more', "More"), () => {
			this.storageService.store(MORE_OPEN_KEY, !more.classList.contains('open'), StorageScope.PROFILE, StorageTarget.USER);
			paintMore();
		});
		const moreChevron = append(moreToggle, $('span'));
		const more = append(pages, $('.picode-sessions-more'));
		page(more, Codicon.extensions, localize('picode.sessions.extensions', "Extensions"), PICODE_SHOW_EXTENSIONS_COMMAND_ID, PICODE_EXTENSIONS_INPUT_ID);
		page(more, Codicon.database, localize('picode.sessions.memory', "Memory"), PICODE_SHOW_MEMORY_COMMAND_ID, PICODE_MEMORY_INPUT_ID);
		page(more, Codicon.dashboard, localize('picode.sessions.controlPanel', "Control panel"), PICODE_SHOW_CONTROL_PANEL_COMMAND_ID, PICODE_CONTROL_PANEL_INPUT_ID);
		const paintMore = () => {
			const open = this.storageService.getBoolean(MORE_OPEN_KEY, StorageScope.PROFILE, false);
			more.classList.toggle('open', open);
			moreToggle.setAttribute('aria-expanded', String(open));
			moreChevron.className = `picode-sessions-more-chevron ${ThemeIcon.asClassName(open ? Codicon.chevronDown : Codicon.chevronRight)}`;
		};
		paintMore();
		const paintPage = () => {
			const shown = new Set(this.editorService.visibleEditors.map(editor => editor.typeId));
			for (const [inputId, element] of pageRows) {
				const active = shown.has(inputId);
				element.classList.toggle('active', active);
				element.setAttribute('aria-current', active ? 'page' : 'false');
			}
		};
		paintPage();
		this._register(this.editorService.onDidVisibleEditorsChange(paintPage));

		// The projects close the menu, since picking one narrows the conversations; what waits for the
		// person and the drafts open the conversations. Both are compact and fold to a line.
		const inboxHost = append(conversations, $('.picode-sessions-inbox'));
		const inbox = this._register(this.instantiationService.createInstance(PicodeAgentInbox, inboxHost));
		const projectsHost = append(menu, $('.picode-sessions-projects'));
		const projects = this._register(this.instantiationService.createInstance(PicodeAgentProjects, projectsHost));

		// Then the conversations: their heading with its tools, the project the list is narrowed to,
		// and the list itself, which takes whatever the column has left and scrolls on its own.
		const toolbarRow = append(conversations, $('.picode-sessions-toolbar-row'));
		append(toolbarRow, $('span.picode-sessions-heading')).textContent = localize('picode.sessions.conversations', "Conversations");
		const toolbarContainer = append(toolbarRow, $('.picode-sessions-toolbar'));
		const toolbar = this._register(this.instantiationService.createInstance(MenuWorkbenchToolBar, toolbarContainer, MenuId.AgentSessionsToolbar, {
			menuOptions: { shouldForwardArgs: true }
		}));

		// No filter menu of its own: the chat view already owns the one menu id those actions use,
		// and two owners would register the same commands twice.
		let selectedProject: IPicodeProjectRef | undefined;
		const projectFilterChanged = this._register(new Emitter<void>());
		const baseFilter = this._register(this.instantiationService.createInstance(AgentSessionsFilter, {
			groupResults: () => AgentSessionsGrouping.Date,
		}));
		// The chat's own filter, plus the one project picked in Projects. Only a conversation the
		// provider places in another folder is left out: one with no folder of its own (pi's own
		// transcripts) stays, so the filter never hides what it cannot place.
		const filter: IAgentSessionsFilter = {
			onDidChange: Event.any(baseFilter.onDidChange, projectFilterChanged.event),
			exclude: session => {
				if (baseFilter.exclude(session)) {
					return true;
				}
				if (selectedProject === undefined || !isListedSession(session)) {
					return false;
				}
				const folder = projectOfSession(session, this.workspaceService.getWorkspace().folders);
				return folder !== undefined && folder !== selectedProject.uri;
			},
			getExcludes: () => baseFilter.getExcludes(),
			isDefault: () => baseFilter.isDefault() && selectedProject === undefined,
			// The list's own "Reset Filter" puts every conversation back, the project one included.
			reset: () => {
				baseFilter.reset();
				projects.select(undefined);
			},
			limitResults: () => baseFilter.limitResults?.(),
			groupResults: () => baseFilter.groupResults?.(),
			sortResults: () => baseFilter.sortResults?.(),
			notifyResults: count => baseFilter.notifyResults?.(count),
		};

		const filterRow = append(conversations, $('.picode-sessions-filter'));
		filterRow.style.display = 'none';

		const listContainer = append(conversations, $('.picode-sessions-list'));

		/** The chip of the project the list is narrowed to, with the click that shows them all again. */
		const filterRowDisposables = this._register(new DisposableStore());
		let paintedFilter: string | undefined;
		const paintFilter = () => {
			if (selectedProject === undefined) {
				if (paintedFilter !== undefined) {
					paintedFilter = undefined;
					filterRowDisposables.clear();
					clearNode(filterRow);
					filterRow.style.display = 'none';
				}
				return;
			}
			const project = selectedProject;
			const sessions = this.agentSessionsService.model.sessions.filter(isListedSession);
			// Whether every conversation is placed in a project: pi's own transcripts are not, and they stay
			// listed, so a picked project never hides a conversation the list cannot place.
			const allPlaced = sessions.length > 0 && sessions.every(session => projectOfSession(session, this.workspaceService.getWorkspace().folders) !== undefined);
			const key = JSON.stringify([project.uri, project.label, project.color, project.icon.id, allPlaced]);
			if (key === paintedFilter) {
				return;
			}
			paintedFilter = key;
			filterRowDisposables.clear();
			clearNode(filterRow);
			const chip = append(filterRow, $('button.picode-sessions-filter-chip', { type: 'button' }));
			chip.classList.toggle('partial', !allPlaced);
			chip.title = allPlaced
				? localize('picode.sessions.projectFilter', "Conversations in {0}. Click to show all projects.", project.label)
				: localize('picode.sessions.projectFilterUnavailable', "Conversations that aren't linked to a project stay listed. Click to show all projects.");
			chip.setAttribute('aria-label', chip.title);
			const icon = append(chip, $(`span.picode-sessions-filter-icon${ThemeIcon.asCSSSelector(project.icon)}`));
			if (project.color) {
				icon.style.color = project.color;
			}
			append(chip, $('span.picode-sessions-filter-name')).textContent = project.label;
			// The way out says what it does, not just an icon: showing every project again is a click away.
			const clear = append(chip, $('span.picode-sessions-filter-clear'));
			append(clear, $(`span${ThemeIcon.asCSSSelector(Codicon.close)}`));
			append(clear, $('span.picode-sessions-filter-clear-label')).textContent = localize('picode.sessions.filterShowAll', "Show all");
			filterRowDisposables.add(addDisposableListener(chip, EventType.CLICK, () => projects.select(undefined)));
			filterRow.style.display = '';
		};
		this._register(projects.onDidSelectProject(project => {
			selectedProject = project;
			paintFilter();
			projectFilterChanged.fire();
			this.relayout();
		}));
		this._register(this.workspaceService.onDidChangeWorkspaceFolders(() => paintFilter()));
		this._register(this.agentSessionsService.model.onDidChangeSessions(() => paintFilter()));
		selectedProject = projects.selectedProject;
		paintFilter();

		const control = this.control = this._register(this.instantiationService.createInstance(AgentSessionsControl, listContainer, {
			source: 'picodeAgentSessions',
			filter,
			overrideStyles: this.getLocationBasedColors().listOverrideStyles,
			createNewChat,
			// One line per conversation: its name, and its age at the end.
			get itemHeight() { return FONT.sidebarSize34; },
			hideSectionCount: true,
			shortAge: true,
			getHoverPosition: () => HoverPosition.RIGHT,
			trackActiveEditorSession: () => true,
			// The branch a conversation worked on, and its pull requests (`picodeSessionBranchHover.ts`).
			badgeHover: (session, target) => setupSessionBranchHover(session, target, this.hoverService, this.connectorService, this.openerService),
		}));
		toolbar.context = control;
		this._register(this.onDidChangeBodyVisibility(visible => control.setVisible(visible)));
		this._register(inbox.onDidChangeHeight(() => this.relayout()));
		this._register(projects.onDidChangeHeight(() => this.relayout()));
		// Any block above the list changing height (a project folder unfolding, a filter chip showing up,
		// a draft landing) re-lays the list out, so its room never comes from a stale reading.
		const aboveList = new ResizeObserver(() => this.relayout());
		for (const host of [pages, inboxHost, projectsHost, toolbarRow, filterRow]) {
			aboveList.observe(host);
		}
		this._register({ dispose: () => aboveList.disconnect() });

		// Until the first listing arrives the list would be a blank column: hold the rows' places.
		// A listing that never comes stops being waited for, so an empty profile shows its empty list.
		const model = this.agentSessionsService.model;
		const loadingRows = skeletonRows(listContainer, 6, 'line');
		loadingRows.classList.add('picode-sessions-skeleton');
		const settle = () => {
			if (model.resolved || model.sessions.length > 0) {
				loadingRows.remove();
			}
		};
		settle();
		this._register(model.onDidChangeSessions(settle));
		const giveUp = setTimeout(() => loadingRows.remove(), 20_000);
		this._register({ dispose: () => clearTimeout(giveUp) });

		// Who is signed in, and the settings, at the foot of the column: the workbench's own Accounts
		// (avatar, sign-in and its menu) and Manage buttons, the same ones the icon bar carries, with
		// the account's name and plan between them.
		const footer = append(root, $('.picode-sessions-footer'));
		const globalBar = this._register(this.instantiationService.createInstance(GlobalCompositeBar,
			() => [],
			(theme: IColorTheme) => ({
				activeForegroundColor: theme.getColor(foreground),
				inactiveForegroundColor: theme.getColor(foreground),
				badgeBackground: theme.getColor(badgeBackground),
				badgeForeground: theme.getColor(badgeForeground),
			}),
			{ position: () => HoverPosition.ABOVE },
		));
		globalBar.create(footer);
		const identity = append(footer, $('.picode-sessions-identity'));
		const name = append(identity, $('span.picode-sessions-account-name'));
		const plan = append(identity, $('span.picode-sessions-plan'));
		// The name opens the Account window: plan, cloud sync and the Pro features.
		identity.style.cursor = 'pointer';
		identity.setAttribute('role', 'button');
		identity.tabIndex = 0;
		identity.title = localize('picode.sessions.openAccount', "Open your account");
		this._register(addDisposableListener(identity, EventType.CLICK, () => this.commandService.executeCommand('picode.account.open')));
		this._register(addDisposableListener(identity, EventType.KEY_DOWN, (e: KeyboardEvent) => {
			if (e.key === 'Enter' || e.key === ' ') {
				e.preventDefault();
				void this.commandService.executeCommand('picode.account.open');
			}
		}));

		const render = (label: string | undefined) => {
			identity.classList.remove('loading');
			clearNode(name);
			name.textContent = label ?? localize('picode.sessions.signedOut', "Not signed in");
			const tier = label ? this.storageService.get(PICODE_PLAN_STORAGE_KEY, StorageScope.APPLICATION) : undefined;
			plan.textContent = tier ? tier.charAt(0).toUpperCase() + tier.slice(1) : '';
			plan.style.display = tier ? '' : 'none';
		};
		const showAccount = async () => {
			// The account provider registers, and restores its session, after this column can first
			// paint, and asking it before then can wait a long time: the email it kept from the last
			// sign-in (erased on sign-out) is painted at once, and its own answer replaces it.
			const remembered = this.storageService.get(PICODE_EMAIL_STORAGE_KEY, StorageScope.APPLICATION) || undefined;
			if (remembered === undefined && !accountAnswered) {
				// A first start has no email to show yet, and "Not signed in" would be wrong for someone who is.
				showAccountPlaceholder();
			} else {
				render(remembered);
			}
			try {
				const sessions = await this.authenticationService.getSessions(PICODE_AUTH_PROVIDER_ID);
				accountAnswered = true;
				render(sessions[0]?.account.label ?? remembered);
			} catch {
				// Not registered yet: the remembered email stays, and the registration asks again.
			}
		};
		let accountAnswered = false;
		const showAccountPlaceholder = () => {
			identity.classList.add('loading');
			clearNode(name);
			skeletonLine(name, '70%');
			plan.textContent = '';
			plan.style.display = 'none';
		};
		// A provider that never answers stops being waited for.
		const accountGiveUp = setTimeout(() => {
			if (!accountAnswered) {
				accountAnswered = true;
				void showAccount();
			}
		}, 15_000);
		this._register({ dispose: () => clearTimeout(accountGiveUp) });
		this._register(this.authenticationService.onDidChangeSessions(e => {
			if (e.providerId === PICODE_AUTH_PROVIDER_ID) {
				void showAccount();
			}
		}));
		this._register(this.authenticationService.onDidRegisterAuthenticationProvider(e => {
			if (e.id === PICODE_AUTH_PROVIDER_ID) {
				void showAccount();
			}
		}));
		this._register(this.storageService.onDidChangeValue(StorageScope.APPLICATION, PICODE_PLAN_STORAGE_KEY, this._store)(() => void showAccount()));
		void showAccount();
	}

	private lastSize: { height: number; width: number } | undefined;

	private relayout(): void {
		if (this.lastSize) {
			this.layoutBody(this.lastSize.height, this.lastSize.width);
		}
	}

	protected override layoutBody(height: number, width: number): void {
		super.layoutBody(height, width);
		this.lastSize = { height, width };
		const root = this.element.querySelector('.picode-sessions');
		const list = root?.querySelector<HTMLElement>('.picode-sessions-list');
		if (!root || !list) {
			return;
		}
		root.classList.toggle('two-columns', width >= TWO_COLUMNS_WIDTH);
		// The column's flex layout already gave the list whatever the blocks above it leave, so its own
		// box is the room to fill: nothing gets counted twice and the order of those blocks is free.
		const box = list.getBoundingClientRect();
		let room = box.height;
		if (room === 0) {
			// Not laid out yet: fall back to the column's height minus everything else in it.
			let reserved = 0;
			for (const child of Array.from(root.querySelectorAll('.picode-sessions-columns > * > *, .picode-sessions-footer'))) {
				if (child !== list) {
					reserved += (child as HTMLElement).getBoundingClientRect().height;
				}
			}
			room = Math.max(0, height - reserved);
		}
		this.control?.layout(Math.max(0, room), box.width || width);
	}

	override focus(): void {
		super.focus();
		this.control?.focus();
	}
}

const container = Registry.as<IViewContainersRegistry>(ViewExtensions.ViewContainersRegistry).registerViewContainer({
	id: PICODE_SESSIONS_CONTAINER_ID,
	title: localize2('picode.sessions.container', "Sessions"),
	icon: Codicon.commentDiscussion,
	ctorDescriptor: new SyncDescriptor(ViewPaneContainer, [PICODE_SESSIONS_CONTAINER_ID, { mergeViewWithContainerWhenSingleView: true }]),
	storageId: PICODE_SESSIONS_CONTAINER_ID,
	hideIfEmpty: true,
	order: 0,
}, ViewContainerLocation.AuxiliaryBar, { doNotRegisterOpenCommand: true });

Registry.as<IViewsRegistry>(ViewExtensions.ViewsRegistry).registerViews([{
	id: PICODE_SESSIONS_VIEW_ID,
	name: localize2('picode.sessions.view', "Sessions"),
	containerIcon: Codicon.commentDiscussion,
	ctorDescriptor: new SyncDescriptor(PicodeAgentSessionsView),
	canToggleVisibility: false,
	canMoveView: false,
	// Only the Agent layout has a sessions column; the Editor layout keeps the list inside the chat.
	when: ContextKeyExpr.equals(`config.${PICODE_LAYOUT_SETTING}`, 'agent'),
}], container);

/**
 * "New Session on a Branch…", the editor's half: open a new chat and tell the connector which chat it
 * is, so that chat (and only it) works in the branch's worktree and is listed under the branch at once.
 */
CommandsRegistry.registerCommand('picode.agent.newChatOnWorktree', async (accessor, folder: unknown, branch: unknown, name: unknown) => {
	const commandService = accessor.get(ICommandService);
	const chatWidgetService = accessor.get(IChatWidgetService);
	if (typeof folder !== 'string' || typeof branch !== 'string') {
		return;
	}
	await commandService.executeCommand(ACTION_ID_NEW_CHAT);
	const resource = chatWidgetService.lastFocusedWidget?.viewModel?.sessionResource;
	if (resource) {
		await commandService.executeCommand('picode.session.bindWorktree', resource.toString(), folder, branch, typeof name === 'string' ? name : undefined);
	}
});
