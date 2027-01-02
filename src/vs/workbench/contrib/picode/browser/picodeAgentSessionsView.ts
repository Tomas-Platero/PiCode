/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { $, append, addDisposableListener, clearNode, EventType, isHTMLElement } from '../../../../base/browser/dom.js';
import { skeletonLine, skeletonRows } from './picodeSkeleton.js';
import { IAgentSessionsService } from '../../chat/browser/agentSessions/agentSessionsService.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { basename, dirname, extUriIgnorePathCase } from '../../../../base/common/resources.js';
import { URI } from '../../../../base/common/uri.js';
import { localize, localize2 } from '../../../../nls.js';
import { MenuWorkbenchToolBar } from '../../../../platform/actions/browser/toolbar.js';
import { MenuId } from '../../../../platform/actions/common/actions.js';
import { CommandsRegistry, ICommandService } from '../../../../platform/commands/common/commands.js';
import { DisposableStore, IDisposable, MutableDisposable, toDisposable } from '../../../../base/common/lifecycle.js';
import { Emitter, Event } from '../../../../base/common/event.js';
import { ChatViewId, IChatWidget, IChatWidgetService, isIChatViewViewContext } from '../../chat/browser/chat.js';
import { ChatAgentLocation } from '../../chat/common/constants.js';
import { PicodeSessionMark } from './picodeSessionMark.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { ContextKeyExpr, IContextKeyService } from '../../../../platform/contextkey/common/contextkey.js';
import { IContextMenuService, IContextViewService } from '../../../../platform/contextview/browser/contextView.js';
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
import { IAgentSession, IAgentSessionSection } from '../../chat/browser/agentSessions/agentSessionsModel.js';
import { IAgentSessionProjectCards, IAgentSessionsFilter } from '../../chat/browser/agentSessions/agentSessionsViewer.js';
import { PICODE_LAYOUT_SETTING } from './picodeLayoutStyle.js';
import { PICODE_AGENT_SEARCH_COMMAND_ID, PICODE_AGENT_SEARCH_ICON, PICODE_CUSTOMIZATION_COMMAND_ID, PICODE_CUSTOMIZATION_ICON } from './picodeAgentSearch.js';
import { PICODE_SHOW_ARTIFACTS_COMMAND_ID } from './picodeArtifacts.js';
import { PICODE_REVIEW_INPUT_ID, PICODE_SHOW_REVIEW_COMMAND_ID } from './picodeReview.js';
import { PICODE_SHOW_CONNECTORS_COMMAND_ID } from './picodeConnectors.js';
import { PICODE_SHOW_STORE_COMMAND_ID } from './picodeStore.js';
import { PICODE_CONTROL_PANEL_INPUT_ID, PICODE_SHOW_CONTROL_PANEL_COMMAND_ID } from './picodeControlPanel.js';
import { PICODE_SHOW_MEMORY_COMMAND_ID } from './picodeMemory.js';
import { PICODE_ARTIFACTS_INPUT_ID } from './picodeArtifactsInput.js';
import { PICODE_CONNECTORS_INPUT_ID } from './picodeConnectorsInput.js';
import { PICODE_STORE_INPUT_ID } from './picodeStoreInput.js';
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
import { IStorageService, StorageScope } from '../../../../platform/storage/common/storage.js';
import { IWorkspaceContextService, IWorkspaceFolder } from '../../../../platform/workspace/common/workspace.js';

/**
 * Which project a conversation belongs to: the folder the row reports working in, snapped to the
 * workspace folder that holds it. One that says nothing, or ran somewhere that is not open, answers
 * `undefined`: with a single project open it is that one's, and with several it goes under "Other".
 */
function projectOfSession(session: IAgentSession, folders: readonly IWorkspaceFolder[]): string | undefined {
	if (folders.length === 1) {
		return folders[0].uri.toString();
	}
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
 * The Agent layout's left column: the menu, and beside it the panel with every session, each under
 * the card of its project.
 *
 * The same list the chat shows beside itself in the Editor layout (`AgentSessionsControl`), given a
 * column of its own so the chat can take the centre. It only exists in the Agent layout; in the
 * Editor layout the chat keeps its own list and this view stays hidden. The menu's *Inbox* shows what
 * waits for the person and the drafts in that same panel.
 */
export const PICODE_SESSIONS_CONTAINER_ID = 'workbench.view.picodeSessions';
export const PICODE_SESSIONS_VIEW_ID = 'workbench.view.picodeSessions.list';
/** How many sessions a project's card shows before "More", when several projects are open. */
const PROJECT_SESSIONS_LIMIT = 6;
/** From this width on, the menu and the conversations stand side by side; under it, one over the other. */
const TWO_COLUMNS_WIDTH = 360;
const MARK_ALL_READ_COMMAND_ID = 'workbench.action.chat.markAllAgentSessionsRead';
/** The connector's "New Session on a Branch…" (`session-branch-commands.ts`). */
const NEW_SESSION_ON_BRANCH_COMMAND_ID = 'picode.session.newOnBranch';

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
		@IContextViewService private readonly contextViewService: IContextViewService,
		@IChatWidgetService private readonly chatWidgetService: IChatWidgetService,
	) {
		super(options, keybindingService, contextMenuService, configurationService, contextKeyService, viewDescriptorService, instantiationService, openerService, themeService, hoverService);
	}

	protected override renderBody(parent: HTMLElement): void {
		super.renderBody(parent);
		const root = append(parent, $('.picode-sessions'));
		// The menu and the sessions' panel: two columns, or one when there is no room (`layoutBody`).
		const columns = append(root, $('.picode-sessions-columns'));
		const menu = append(columns, $('.picode-sessions-menu'));
		const conversations = append(columns, $('.picode-sessions-conversations'));

		// The top of the menu: whose this is, and the search window.
		const brand = append(menu, $('.picode-sessions-brand'));
		append(brand, $('span.picode-sessions-mark', { 'aria-hidden': 'true' }));
		append(brand, $('span.picode-sessions-brand-name')).textContent = 'PiCode';
		const iconButton = (parent: HTMLElement, icon: ThemeIcon, label: string, run: () => unknown, shortcutOf?: string) => {
			const button = append(parent, $(`button.picode-sessions-icon-button${ThemeIcon.asCSSSelector(icon)}`, { type: 'button' }));
			const paintTitle = () => {
				const keys = shortcutOf === undefined ? undefined : this.keybindingService.lookupKeybinding(shortcutOf)?.getLabel();
				button.title = keys ? `${label} (${keys})` : label;
			};
			paintTitle();
			button.setAttribute('aria-label', label);
			this._register(this.keybindingService.onDidUpdateKeybindings(paintTitle));
			this._register(addDisposableListener(button, EventType.CLICK, () => void run()));
			return button;
		};
		iconButton(brand, PICODE_AGENT_SEARCH_ICON, localize('picode.sessions.search', "Search"), () => this.commandService.executeCommand(PICODE_AGENT_SEARCH_COMMAND_ID), PICODE_AGENT_SEARCH_COMMAND_ID);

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

		// What the panel shows: the sessions, or what waits for the person.
		const views = append(menu, $('.picode-sessions-pages.views'));
		const sessionsRow = row(views, Codicon.commentDiscussion, localize('picode.sessions.view', "Sessions"), () => showInbox(false));
		const inboxRow = row(views, Codicon.inbox, localize('picode.sessions.inbox', "Inbox"), () => showInbox(true));
		const inboxCount = append(inboxRow, $('span.picode-sessions-row-count'));

		// The pages. The row of the one on screen is marked, the way the open conversation is.
		const pages = append(menu, $('.picode-sessions-pages'));
		const pageRows = new Map<string, HTMLElement>();
		const page = (parent: HTMLElement, icon: ThemeIcon, label: string, command: string, inputId: string) => {
			pageRows.set(inputId, row(parent, icon, label, () => this.commandService.executeCommand(command)));
			return { icon, label, command, inputId };
		};
		page(pages, Codicon.gitCompare, localize('picode.review.title', "Changes"), PICODE_SHOW_REVIEW_COMMAND_ID, PICODE_REVIEW_INPUT_ID);
		page(pages, Codicon.library, localize('picode.sessions.artifacts', "Library"), PICODE_SHOW_ARTIFACTS_COMMAND_ID, PICODE_ARTIFACTS_INPUT_ID);
		page(pages, Codicon.plug, localize('picode.sessions.connectors', "Connectors"), PICODE_SHOW_CONNECTORS_COMMAND_ID, PICODE_CONNECTORS_INPUT_ID);
		row(pages, PICODE_CUSTOMIZATION_ICON, localize('picode.sessions.customization', "Customization"), () => this.commandService.executeCommand(PICODE_CUSTOMIZATION_COMMAND_ID, 'chatAgent'));
		// What is opened now and then: rows of their own beside the panel, and a menu under "More" when
		// everything shares one column. The row is marked while one of its pages is on screen.
		const moreRow = row(pages, Codicon.ellipsis, localize('picode.sessions.more', "More"), () => this.showMenu(moreRow, (item, menu) => {
			for (const { icon, label, command, inputId } of morePages) {
				item(element => append(element, $(`span${ThemeIcon.asCSSSelector(icon)}`)), label, undefined, () => this.commandService.executeCommand(command));
				menu.lastElementChild?.classList.toggle('active', pageRows.get(inputId)?.classList.contains('active'));
			}
		}));
		moreRow.classList.add('more');
		moreRow.setAttribute('aria-haspopup', 'menu');
		append(moreRow, $(`span.picode-sessions-more-chevron${ThemeIcon.asCSSSelector(Codicon.chevronDown)}`));
		const more = append(pages, $('.picode-sessions-more'));
		const morePages = [
			page(more, Codicon.extensions, localize('picode.sessions.store', "Store"), PICODE_SHOW_STORE_COMMAND_ID, PICODE_STORE_INPUT_ID),
			page(more, Codicon.database, localize('picode.sessions.memory', "Memory"), PICODE_SHOW_MEMORY_COMMAND_ID, PICODE_MEMORY_INPUT_ID),
			page(more, Codicon.dashboard, localize('picode.sessions.controlPanel', "Control panel"), PICODE_SHOW_CONTROL_PANEL_COMMAND_ID, PICODE_CONTROL_PANEL_INPUT_ID),
		];
		const paintPage = () => {
			const shown = new Set(this.editorService.visibleEditors.map(editor => editor.typeId));
			for (const [inputId, element] of pageRows) {
				const active = shown.has(inputId);
				element.classList.toggle('active', active);
				element.setAttribute('aria-current', active ? 'page' : 'false');
			}
			moreRow.classList.toggle('active', morePages.some(({ inputId }) => shown.has(inputId)));
		};
		paintPage();
		this._register(this.editorService.onDidVisibleEditorsChange(paintPage));

		// The panel: its title with the list's tools, the button for a new session, and what it shows.
		const heading = append(conversations, $('.picode-sessions-toolbar-row'));
		const title = append(heading, $('h2.picode-sessions-heading'));
		const tools = append(heading, $('.picode-sessions-tools'));
		iconButton(tools, Codicon.checkAll, localize('picode.sessions.markAllRead', "Mark all as read"), () => this.commandService.executeCommand(MARK_ALL_READ_COMMAND_ID));
		const toolbarContainer = append(tools, $('.picode-sessions-toolbar'));
		const toolbar = this._register(this.instantiationService.createInstance(MenuWorkbenchToolBar, toolbarContainer, MenuId.AgentSessionsToolbar, {
			menuOptions: { shouldForwardArgs: true }
		}));

		const projects = this._register(this.instantiationService.createInstance(PicodeAgentProjects, conversations));

		// A new session: the button starts it in the first project, its arrow asks in which one.
		const newSession = append(conversations, $('.picode-sessions-new'));
		// Whether a new session works in a worktree is chosen under the chat, with its "Worktree" box.
		row(newSession, Codicon.add, localize('picode.sessions.new', "New session"), createNewChat, ACTION_ID_NEW_CHAT).classList.add('primary');
		const newIn = append(newSession, $('button.picode-sessions-new-in', { type: 'button', 'aria-haspopup': 'menu' }));
		newIn.title = localize('picode.sessions.newWhere', "Choose where the new session starts");
		newIn.setAttribute('aria-label', newIn.title);
		const newInTile = append(newIn, $('span.picode-sessions-new-tile'));
		append(newIn, $(`span${ThemeIcon.asCSSSelector(Codicon.chevronDown)}`));
		this._register(addDisposableListener(newIn, EventType.CLICK, () => this.showNewSessionMenu(newSession, projects)));
		const paintNewIn = () => {
			newInTile.replaceChildren();
			const first = projects.projects.at(0);
			if (first) {
				projects.renderTile(newInTile, first);
			}
		};
		paintNewIn();

		const inboxHost = append(conversations, $('.picode-sessions-inbox'));
		const inbox = this._register(this.instantiationService.createInstance(PicodeAgentInbox, inboxHost));
		const paintInboxCount = () => {
			inboxCount.textContent = inbox.waitingCount > 99 ? '99+' : inbox.waitingCount > 0 ? String(inbox.waitingCount) : '';
		};
		paintInboxCount();
		this._register(inbox.onDidChange(paintInboxCount));

		const listContainer = append(conversations, $('.picode-sessions-list'));

		const showInbox = (show: boolean) => {
			conversations.classList.toggle('inbox', show);
			inbox.refreshTimes();
			title.textContent = show ? localize('picode.sessions.inbox', "Inbox") : localize('picode.sessions.view', "Sessions");
			for (const [element, shown] of [[sessionsRow, !show], [inboxRow, show]] as const) {
				element.classList.toggle('shown', shown);
				element.setAttribute('aria-pressed', String(shown));
			}
			this.relayout();
		};
		showInbox(false);

		// No filter menu of its own: the chat view already owns the one menu id those actions use,
		// and two owners would register the same commands twice.
		const projectsChanged = this._register(new Emitter<void>());
		const baseFilter = this._register(this.instantiationService.createInstance(AgentSessionsFilter, {
			groupResults: () => AgentSessionsGrouping.Repository,
		}));
		const filter: IAgentSessionsFilter = {
			onDidChange: Event.any(baseFilter.onDidChange, projectsChanged.event),
			exclude: session => baseFilter.exclude(session),
			// One project shows all its sessions; with several, each card its last ones and the way to the rest.
			getExcludes: () => ({ ...baseFilter.getExcludes(), repositoryGroupCapped: projects.projects.length > 1 }),
			isDefault: () => baseFilter.isDefault(),
			reset: () => baseFilter.reset(),
			limitResults: () => baseFilter.limitResults?.(),
			groupResults: () => baseFilter.groupResults?.(),
			sortResults: () => baseFilter.sortResults?.(),
			notifyResults: count => baseFilter.notifyResults?.(count),
		};
		this._register(projects.onDidChange(() => {
			paintNewIn();
			projectsChanged.fire();
		}));

		const projectCards: IAgentSessionProjectCards = {
			get height() { return FONT.sidebarSize54; },
			labels: () => projects.projects.map(project => project.label),
			labelOf: session => {
				const uri = projectOfSession(session, this.workspaceService.getWorkspace().folders);
				return uri === undefined ? undefined : projects.projects.find(project => project.uri.toString() === uri)?.label;
			},
			render: (container, section) => this.renderProjectCard(container, section, projects),
			menuActions: (section, anchor) => {
				const project = projects.projects.find(candidate => candidate.label === section.label);
				return project === undefined ? [] : projects.actionsFor(project, anchor);
			},
		};

		const control = this.control = this._register(this.instantiationService.createInstance(AgentSessionsControl, listContainer, {
			source: 'picodeAgentSessions',
			filter,
			overrideStyles: this.getLocationBasedColors().listOverrideStyles,
			createNewChat,
			// One line per conversation: its name, and its age at the end.
			get itemHeight() { return FONT.sidebarSize34; },
			hideSectionCount: true,
			projectCards,
			repositoryGroupLimit: PROJECT_SESSIONS_LIMIT,
			shortAge: true,
			getHoverPosition: () => HoverPosition.RIGHT,
			trackActiveEditorSession: () => true,
			// The branch a conversation worked on, and its pull requests (`picodeSessionBranchHover.ts`).
			badgeHover: (session, target) => setupSessionBranchHover(session, target, this.hoverService, this.connectorService, this.openerService),
		}));
		toolbar.context = control;
		this._register(this.onDidChangeBodyVisibility(visible => control.setVisible(visible)));
		// Any block above the list changing height re-lays the list out, so its room never comes from a
		// stale reading.
		const aboveList = new ResizeObserver(() => this.relayout());
		for (const host of [brand, pages, heading, newSession]) {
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

		// The row of the chat in front is the one marked, however that chat was opened.
		const inPanel = (widget: IChatWidget) => isIChatViewViewContext(widget.viewContext) && widget.viewContext.viewId === ChatViewId;
		const chat = () => this.chatWidgetService.getWidgetsByLocations(ChatAgentLocation.Chat).find(inPanel);
		const mark = this._register(this.instantiationService.createInstance(PicodeSessionMark, control, listContainer, () => chat()?.viewModel?.sessionResource));
		const chatChanges = this._register(new MutableDisposable());
		const followChat = (widget: IChatWidget | undefined) => {
			if (widget) {
				chatChanges.value = widget.onDidChangeViewModel(() => mark.chatChanged());
				mark.chatChanged();
			}
		};
		followChat(chat());
		this._register(this.chatWidgetService.onDidAddWidget(widget => followChat(inPanel(widget) ? widget : undefined)));
		this._register(model.onDidChangeSessions(() => mark.rowsChanged()));
		const giveUp = setTimeout(() => loadingRows.remove(), 20_000);
		this._register({ dispose: () => clearTimeout(giveUp) });

		// Who is signed in, and the settings, at the foot of the menu: the workbench's own Accounts
		// (avatar, sign-in and its menu) and Manage buttons, the same ones the icon bar carries, with
		// the account's name and plan between them.
		const footer = append(menu, $('.picode-sessions-footer'));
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

	/** A project's card: its tile, its name, how many sessions it holds, and a new one a click away. */
	private renderProjectCard(container: HTMLElement, section: IAgentSessionSection, projects: PicodeAgentProjects): IDisposable {
		const store = new DisposableStore();
		const project = projects.projects.find(candidate => candidate.label === section.label);
		const total = section.sessions.length;
		container.classList.toggle('empty', total === 0);
		container.classList.toggle('tinted', !!project?.tint);
		container.style.setProperty('--picode-project-tint', project?.tint ?? '');
		if (project) {
			projects.renderTile(container, project);
		} else {
			append(container, $(`span.picode-project-tile.other${ThemeIcon.asCSSSelector(Codicon.commentDiscussion)}`, { 'aria-hidden': 'true' }));
		}
		const words = append(container, $('.picode-session-card-words'));
		append(words, $('.picode-session-card-name')).textContent = section.label;
		append(words, $('.picode-session-card-detail')).textContent = total === 0 ? localize('picode.sessions.cardEmpty', "No sessions yet")
			: total === 1 ? localize('picode.sessions.cardOne', "1 session")
				: localize('picode.sessions.cardCount', "{0} sessions", total);
		if (project) {
			// The card folds on a click: these are the buttons' alone.
			const onClick = (element: HTMLElement, label: string, run: () => void) => {
				element.title = label;
				element.setAttribute('aria-label', label);
				for (const type of [EventType.MOUSE_DOWN, EventType.MOUSE_UP, EventType.POINTER_DOWN, EventType.DBLCLICK]) {
					store.add(addDisposableListener(element, type, e => e.stopPropagation()));
				}
				store.add(addDisposableListener(element, EventType.CLICK, e => {
					e.preventDefault();
					e.stopPropagation();
					run();
				}));
			};
			const button = (icon: ThemeIcon) => append(container, $(`button.picode-sessions-icon-button${ThemeIcon.asCSSSelector(icon)}`, { type: 'button', tabIndex: -1 }));
			onClick(button(Codicon.edit), localize('picode.sessions.projectCustomizeTitle', "Customize project"), () => projects.customize(project, container));
			onClick(button(Codicon.add), localize('picode.sessions.newInProject', "New session in {0}", project.label), () => void this.newSessionIn(project));
		}
		append(container, $(`span.picode-session-card-chevron${ThemeIcon.asCSSSelector(Codicon.chevronDown)}`));
		return store;
	}

	private newSessionIn(project: IPicodeProjectRef): Promise<unknown> {
		return this.commandService.executeCommand('picode.agent.newChatInProject', project.uri.fsPath);
	}

	/** Under the "New session" button: the projects it can start in, a branch of its own, and a new project. */
	private showNewSessionMenu(anchor: HTMLElement, projects: PicodeAgentProjects): void {
		this.showMenu(anchor, (item, menu) => {
			const icon = (codicon: ThemeIcon) => (element: HTMLElement) => { append(element, $(`span${ThemeIcon.asCSSSelector(codicon)}`)); };
			if (projects.projects.length > 0) {
				append(menu, $('.picode-new-session-title')).textContent = localize('picode.sessions.newIn', "New session in");
				for (const project of projects.projects) {
					item(element => projects.renderTile(element, project), project.label, basename(dirname(project.uri)), () => this.newSessionIn(project));
				}
				append(menu, $('.picode-new-session-separator'));
				item(icon(Codicon.gitBranch), localize('picode.sessions.newOnBranch', "On a branch…"), undefined, () => this.commandService.executeCommand(NEW_SESSION_ON_BRANCH_COMMAND_ID));
				item(icon(Codicon.newFolder), localize('picode.sessions.addProjectShort', "Add Project…"), undefined, () => projects.add());
			} else {
				item(icon(Codicon.folderOpened), localize('picode.sessions.openFolder', "Open a folder"), undefined, () => projects.add());
			}
		});
	}

	/** The button whose menu is open. */
	private menuAnchor: HTMLElement | undefined;

	/** A menu under one of the column's buttons, as wide as it. Picking something, Escape, its button again or going anywhere else closes it. */
	private showMenu(anchor: HTMLElement, fill: (item: (paint: (element: HTMLElement) => void, label: string, detail: string | undefined, run: () => unknown) => void, menu: HTMLElement) => void): void {
		if (this.menuAnchor === anchor) {
			this.contextViewService.hideContextView();
			return;
		}
		this.contextViewService.showContextView({
			getAnchor: () => anchor,
			onHide: () => {
				if (this.menuAnchor === anchor) {
					this.menuAnchor = undefined;
				}
			},
			render: container => {
				const store = new DisposableStore();
				const menu = append(container, $('.picode-new-session-menu', { role: 'menu' }));
				menu.style.width = `${Math.max(220, anchor.getBoundingClientRect().width)}px`;
				const item = (paint: (element: HTMLElement) => void, label: string, detail: string | undefined, run: () => unknown) => {
					const element = append(menu, $('button.picode-new-session-item', { type: 'button', role: 'menuitem' }));
					paint(element);
					append(element, $('span.label')).textContent = label;
					if (detail) {
						append(element, $('span.detail')).textContent = detail;
					}
					store.add(addDisposableListener(element, EventType.CLICK, () => {
						this.contextViewService.hideContextView();
						void run();
					}));
				};
				fill(item, menu);
				const items = Array.from(menu.getElementsByTagName('button'));
				store.add(addDisposableListener(menu, EventType.KEY_DOWN, (e: KeyboardEvent) => {
					const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
					if (step !== 0) {
						e.preventDefault();
						const at = items.findIndex(element => element === menu.ownerDocument.activeElement);
						items[(at + step + items.length) % items.length].focus();
					} else if (e.key === 'Escape') {
						e.preventDefault();
						this.contextViewService.hideContextView();
					}
				}));
				// A press on the button is left to the button: closing here too would have it open the menu again.
				store.add(addDisposableListener(menu.ownerDocument, EventType.POINTER_DOWN, (e: PointerEvent) => {
					const target = e.target as Node;
					if (!menu.contains(target) && !anchor.contains(target)) {
						this.contextViewService.hideContextView();
					}
				}, true));
				store.add(addDisposableListener(menu, EventType.FOCUS_OUT, (e: FocusEvent) => {
					if (isHTMLElement(e.relatedTarget) && !menu.contains(e.relatedTarget) && !anchor.contains(e.relatedTarget)) {
						this.contextViewService.hideContextView();
					}
				}));
				const focus = setTimeout(() => items[0].focus(), 0);
				store.add(toDisposable(() => clearTimeout(focus)));
				return store;
			},
		});
		this.menuAnchor = anchor;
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
			for (const child of Array.from(root.querySelectorAll('.picode-sessions-columns > * > *'))) {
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

/** "New session in…": a new chat that works in that project, whatever project is first in the workspace. */
CommandsRegistry.registerCommand('picode.agent.newChatInProject', async (accessor, folder: unknown) => {
	const commandService = accessor.get(ICommandService);
	const chatWidgetService = accessor.get(IChatWidgetService);
	await commandService.executeCommand(ACTION_ID_NEW_CHAT);
	const resource = chatWidgetService.lastFocusedWidget?.viewModel?.sessionResource;
	if (resource && typeof folder === 'string') {
		await commandService.executeCommand('picode.session.bindFolder', resource.toString(), folder);
	}
});
