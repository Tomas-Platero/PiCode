/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { $, addDisposableListener, append, clearNode, EventType, getWindow } from '../../../../base/browser/dom.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { Event } from '../../../../base/common/event.js';
import { Disposable, DisposableStore } from '../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { localize } from '../../../../nls.js';
import { getChatSessionArchiveActionPresentation, getChatSessionArchiveActionWording } from '../../../../platform/chat/common/sessionArchiveActions.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { IInstantiationService } from '../../../../platform/instantiation/common/instantiation.js';
import { IWorkspaceContextService, IWorkspaceFolder } from '../../../../platform/workspace/common/workspace.js';
import { IWorkbenchLayoutService } from '../../../services/layout/browser/layoutService.js';
import { ACTION_ID_NEW_CHAT } from '../../chat/browser/actions/chatActions.js';
import { AGENT_SESSION_DELETE_ACTION_ID, AGENT_SESSION_RENAME_ACTION_ID } from '../../chat/browser/agentSessions/agentSessions.js';
import { PI_TRANSCRIPT_SESSION_PROVIDER } from '../../chat/browser/agentSessions/agentSessionsFilter.js';
import { IAgentSession, isAgentHostAgentSessionItem, isLocalAgentSessionItem } from '../../chat/browser/agentSessions/agentSessionsModel.js';
import { openSession } from '../../chat/browser/agentSessions/agentSessionsOpener.js';
import { IAgentSessionsService } from '../../chat/browser/agentSessions/agentSessionsService.js';
import { sessionDateFromNow } from '../../chat/browser/agentSessions/agentSessionsViewer.js';
import { ChatSessionStatus } from '../../chat/common/chatSessionsService.js';
import { lastActivity, listOpenSessions } from './picodeAgentSearch.js';
import { showPicodeChatHistoryPopover } from './picodeChatHistoryPopover.js';
import { sessionBelongsToWorkspace } from './picodeSessionProject.js';
import { skeletonRows } from './picodeSkeleton.js';

/** The setting that says how PiCode is laid out (`picodeLayoutStyle.ts`). */
const LAYOUT_SETTING = 'picode.appearance.layout';

/** How many of this project's conversations the greeting shows before the way to the rest. */
const RECENT_LIMIT = 4;

/** How many placeholder rows hold the place while the conversations are still being listed. */
const SKELETON_ROWS = 3;

/** Opens the folder picker, as the sessions column's empty state does. */
const OPEN_FOLDER_COMMAND = 'workbench.action.files.openFolder';

interface IRecentEmptyAction {
	readonly icon: ThemeIcon;
	readonly label: string;
	run(): void;
}

/**
 * The recent conversations of this project, under PiCode's greeting (Editor layout only): the last
 * few, with their icon, title and how long ago they moved, a quiet menu on each for rename and
 * forget, and a link to the whole list in the History window. Only conversations that belong to
 * this workspace are listed, and one that cannot be placed in a project is never hidden. With no
 * folder open, or nothing recent, the block says so and offers the way to start.
 */
export class PicodeRecentSessions extends Disposable {

	readonly element: HTMLElement;

	private readonly list: HTMLElement;
	private readonly viewAll: HTMLButtonElement;
	private readonly rowDisposables = this._register(new DisposableStore());

	private menu: HTMLElement | undefined;
	private menuAnchor: HTMLElement | undefined;
	private menuRow: HTMLElement | undefined;
	private readonly menuDisposables = this._register(new DisposableStore());

	constructor(
		container: HTMLElement,
		@IAgentSessionsService private readonly agentSessionsService: IAgentSessionsService,
		@IWorkspaceContextService private readonly workspaceService: IWorkspaceContextService,
		@IConfigurationService private readonly configurationService: IConfigurationService,
		@IInstantiationService private readonly instantiationService: IInstantiationService,
		@ICommandService private readonly commandService: ICommandService,
		@IWorkbenchLayoutService private readonly layoutService: IWorkbenchLayoutService,
	) {
		super();

		this.element = append(container, $('.picode-recent-sessions'));
		append(this.element, $('.picode-recent-sessions-title')).textContent = localize('picode.chat.recent.title', "Recent sessions in this project");
		this.list = append(this.element, $('.picode-recent-sessions-list'));
		this.viewAll = append(this.element, $('button.picode-recent-sessions-view-all', { type: 'button' }));

		this._register(addDisposableListener(this.viewAll, EventType.CLICK, () => {
			this.closeMenu();
			showPicodeChatHistoryPopover(this.instantiationService, this.viewAll, 'chatTopRight');
		}));

		this._register(this.agentSessionsService.model.onDidChangeSessions(() => this.update()));
		this._register(this.workspaceService.onDidChangeWorkspaceFolders(() => this.update()));
		this._register(Event.filter(this.configurationService.onDidChangeConfiguration, e => e.affectsConfiguration(LAYOUT_SETTING))(() => this.update()));
		// A click anywhere else closes a row's little menu.
		this._register(addDisposableListener(getWindow(this.element).document, EventType.MOUSE_DOWN, (e: MouseEvent) => {
			const target = e.target as Node | null;
			if (this.menu && target && !this.menu.contains(target) && !this.menuAnchor?.contains(target)) {
				this.closeMenu();
			}
		}, true));

		this.update();
	}

	/** Whether this editor layout is the one with tabs above the chat (not the Agent column). */
	private isEditorLayout(): boolean {
		return this.configurationService.getValue<string>(LAYOUT_SETTING) !== 'agent';
	}

	private update(): void {
		this.closeMenu();
		this.rowDisposables.clear();
		clearNode(this.list);

		if (!this.isEditorLayout()) {
			this.element.hidden = true;
			return;
		}
		this.element.hidden = false;

		const folders = this.workspaceService.getWorkspace().folders;
		if (folders.length === 0) {
			this.viewAll.hidden = true;
			this.renderEmpty(localize('picode.chat.recent.noFolder', "Open a folder to see its sessions here"), [
				{ icon: Codicon.folder, label: localize('picode.sessions.openFolder', "Open a folder"), run: () => void this.commandService.executeCommand(OPEN_FOLDER_COMMAND) },
				{ icon: Codicon.add, label: localize('picode.sessions.new', "New session"), run: () => void this.commandService.executeCommand(ACTION_ID_NEW_CHAT) },
			]);
			return;
		}

		if (!this.agentSessionsService.model.resolved) {
			// The list is still loading: hold its rows' places instead of flashing an empty state.
			this.viewAll.hidden = true;
			const skeleton = skeletonRows(this.list, SKELETON_ROWS, 'icon-line');
			skeleton.classList.add('picode-recent-sessions-skeleton');
			return;
		}

		const sessions = listOpenSessions(this.agentSessionsService)
			.filter(session => this.isInWorkspace(session, folders));

		if (sessions.length === 0) {
			this.viewAll.hidden = true;
			this.renderEmpty(localize('picode.chat.recent.empty', "No recent sessions in this workspace"), [
				{ icon: Codicon.add, label: localize('picode.sessions.new', "New session"), run: () => void this.commandService.executeCommand(ACTION_ID_NEW_CHAT) },
			]);
			return;
		}

		this.viewAll.hidden = false;
		for (const session of sessions.slice(0, RECENT_LIMIT)) {
			this.list.appendChild(this.renderRow(session));
		}
		this.viewAll.textContent = localize('picode.chat.recent.viewAll', "See all sessions ({0})", sessions.length) + ' →';
	}

	private isInWorkspace(session: IAgentSession, folders: readonly IWorkspaceFolder[]): boolean {
		return sessionBelongsToWorkspace(session, folders);
	}

	/** A quiet line saying what is missing, with the buttons that fix it. */
	private renderEmpty(message: string, actions: readonly IRecentEmptyAction[]): void {
		const empty = append(this.list, $('.picode-recent-sessions-empty'));
		append(empty, $('span.picode-recent-sessions-empty-text')).textContent = message;
		const actionRow = append(empty, $('.picode-recent-sessions-empty-actions'));
		for (const action of actions) {
			const button = append(actionRow, $('button.picode-recent-sessions-empty-action', { type: 'button' }));
			button.appendChild($(`span${ThemeIcon.asCSSSelector(action.icon)}`));
			append(button, $('span')).textContent = action.label;
			this.rowDisposables.add(addDisposableListener(button, EventType.CLICK, () => {
				this.closeMenu();
				action.run();
			}));
		}
	}

	private renderRow(session: IAgentSession): HTMLElement {
		const row = $('.picode-recent-session');

		const openButton = append(row, $('button.picode-recent-session-open', { type: 'button' }));
		openButton.title = session.label;
		const icon = session.status === ChatSessionStatus.InProgress ? Codicon.loading : Codicon.commentDiscussion;
		append(openButton, $(`span.picode-recent-session-icon${ThemeIcon.asCSSSelector(icon)}`));
		append(openButton, $('span.picode-recent-session-title')).textContent = session.label;
		const detail = sessionDateFromNow(lastActivity(session), true);
		if (detail) {
			append(openButton, $('span.picode-recent-session-date')).textContent = detail;
		}
		this.rowDisposables.add(addDisposableListener(openButton, EventType.CLICK, () => {
			this.closeMenu();
			void this.instantiationService.invokeFunction(openSession, session);
		}));

		const moreLabel = localize('picode.chat.sessions.more', "More actions");
		const more = append(row, $('button.picode-recent-session-more', { type: 'button', title: moreLabel }));
		more.setAttribute('aria-label', moreLabel);
		more.appendChild($(`span${ThemeIcon.asCSSSelector(Codicon.ellipsis)}`));
		this.rowDisposables.add(addDisposableListener(more, EventType.CLICK, () => {
			if (this.menuAnchor === more) {
				this.closeMenu();
			} else {
				this.showMenu(session, row, more);
			}
		}));

		return row;
	}

	private showMenu(session: IAgentSession, row: HTMLElement, anchor: HTMLElement): void {
		this.closeMenu();

		const win = getWindow(anchor);
		const menu = this.menu = append(this.layoutService.activeContainer, $('.picode-chat-session-menu', { role: 'menu' }));
		this.menuAnchor = anchor;
		this.menuRow = row;
		row.classList.add('menu-open');

		const position = () => {
			const rect = anchor.getBoundingClientRect();
			menu.style.top = `${Math.round(rect.bottom + 2)}px`;
			menu.style.right = `${Math.max(8, Math.round(win.innerWidth - rect.right))}px`;
		};
		position();
		this.menuDisposables.add(addDisposableListener(win, EventType.RESIZE, position));

		const item = (icon: ThemeIcon, label: string, run: () => Promise<unknown> | void) => {
			const button = append(menu, $('button.picode-chat-session-menu-item', { type: 'button', role: 'menuitem' }));
			button.appendChild($(`span${ThemeIcon.asCSSSelector(icon)}`));
			append(button, $('span')).textContent = label;
			this.menuDisposables.add(addDisposableListener(button, EventType.CLICK, () => {
				this.closeMenu();
				void run();
			}));
		};

		const renameLabel = localize('picode.chat.sessions.rename', "Rename…");
		if (session.providerType === PI_TRANSCRIPT_SESSION_PROVIDER) {
			// pi's conversations are named by the connector that owns their transcripts.
			item(Codicon.edit, renameLabel, () => this.commandService.executeCommand('picode.session.rename', session.resource.toString()));
		} else {
			item(Codicon.edit, renameLabel, () => this.commandService.executeCommand(AGENT_SESSION_RENAME_ACTION_ID, session));
		}

		if (isLocalAgentSessionItem(session) || isAgentHostAgentSessionItem(session)) {
			item(Codicon.trash, localize('picode.chat.sessions.delete', "Delete…"), () =>
				this.commandService.executeCommand(AGENT_SESSION_DELETE_ACTION_ID, session));
		} else {
			// The editor cannot delete pi's transcript: archiving is how a conversation leaves the list.
			const wording = getChatSessionArchiveActionWording(this.configurationService);
			const archive = getChatSessionArchiveActionPresentation(wording).archive;
			item(archive.icon, archive.title.value, () => this.commandService.executeCommand('agentSession.archive', session));
		}

		menu.querySelector<HTMLButtonElement>('button')?.focus();
	}

	private closeMenu(): void {
		this.menuDisposables.clear();
		this.menu?.remove();
		this.menu = undefined;
		this.menuRow?.classList.remove('menu-open');
		this.menuRow = undefined;
		this.menuAnchor = undefined;
	}
}
