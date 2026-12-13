/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { $, addDisposableListener, append, clearNode, EventType } from '../../../../base/browser/dom.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { fromNow } from '../../../../base/common/date.js';
import { Emitter } from '../../../../base/common/event.js';
import { Disposable, DisposableMap, DisposableStore } from '../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { generateUuid } from '../../../../base/common/uuid.js';
import { URI } from '../../../../base/common/uri.js';
import { localize } from '../../../../nls.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IInstantiationService } from '../../../../platform/instantiation/common/instantiation.js';
import { IStorageService, StorageScope, StorageTarget } from '../../../../platform/storage/common/storage.js';
import { ACTION_ID_NEW_CHAT } from '../../chat/browser/actions/chatActions.js';
import { IAgentSession } from '../../chat/browser/agentSessions/agentSessionsModel.js';
import { openSession } from '../../chat/browser/agentSessions/agentSessionsOpener.js';
import { IAgentSessionsService } from '../../chat/browser/agentSessions/agentSessionsService.js';
import { IChatWidget, IChatWidgetService } from '../../chat/browser/chat.js';
import { IChatService } from '../../chat/common/chatService/chatService.js';
import { ChatSessionStatus } from '../../chat/common/chatSessionsService.js';
import { isListedSession } from './picodeAgentSearch.js';
import { addDraft, inboxSessions, type IDraft, readDrafts, readSeen } from './picodeInboxData.js';

const SEEN_KEY = 'picode.sessions.seen';
const DRAFTS_KEY = 'picode.sessions.drafts';
const INBOX_LIMIT = 6;

function lastActivity(session: IAgentSession): number {
	return session.timing.lastRequestEnded ?? session.timing.lastRequestStarted ?? session.timing.created;
}

/**
 * Two sections at the top of the Agent layout's sessions column, from VS Code 1.147's Inbox and
 * Drafts:
 *
 * - **Needs attention**: the sessions waiting on you (a question, still working, or an answer not
 *   read yet), newest first. The eye marks one seen; it comes back when something new happens.
 * - **Drafts**: what you wrote in a new chat and left without sending. Leaving such a chat keeps the
 *   text here; opening a draft starts a new chat with it, ready to send.
 *
 * Each section hides itself when it has nothing to show.
 */
export class PicodeAgentInbox extends Disposable {

	private readonly _onDidChangeHeight = this._register(new Emitter<void>());
	readonly onDidChangeHeight = this._onDidChangeHeight.event;

	private readonly inbox: HTMLElement;
	private readonly inboxList: HTMLElement;
	private readonly inboxCount: HTMLElement;
	private readonly drafts: HTMLElement;
	private readonly draftsList: HTMLElement;
	private readonly draftsCount: HTMLElement;
	private readonly rows = this._register(new DisposableStore());
	/** What each new chat holds right now, by chat: saved as a draft when you leave it. */
	private readonly typing = new Map<string, string>();
	private readonly widgetListeners = this._register(new DisposableMap<IChatWidget>());
	/** The row each new chat writes in the sessions list, by chat: its resource is not the row's. */
	private readonly conversations = new Map<string, string>();

	constructor(
		container: HTMLElement,
		@IAgentSessionsService private readonly agentSessionsService: IAgentSessionsService,
		@IChatWidgetService private readonly chatWidgetService: IChatWidgetService,
		@IChatService private readonly chatService: IChatService,
		@IStorageService private readonly storageService: IStorageService,
		@ICommandService private readonly commandService: ICommandService,
		@IInstantiationService private readonly instantiationService: IInstantiationService,
	) {
		super();
		const section = (title: string, icon: ThemeIcon): { element: HTMLElement; list: HTMLElement; count: HTMLElement } => {
			const element = append(container, $('.picode-projects.picode-inbox'));
			const header = append(element, $('.picode-projects-header'));
			const label = append(header, $('.picode-projects-toggle.static'));
			append(label, $(`span.picode-inbox-heading-icon${ThemeIcon.asCSSSelector(icon)}`));
			append(label, $('span.picode-projects-title')).textContent = title;
			const count = append(label, $('span.picode-projects-count'));
			const list = append(element, $('.picode-inbox-list'));
			return { element, list, count };
		};
		({ element: this.inbox, list: this.inboxList, count: this.inboxCount } = section(localize('picodeInboxTitle', "Needs attention"), Codicon.bell));
		({ element: this.drafts, list: this.draftsList, count: this.draftsCount } = section(localize('picodeDraftsTitle', "Drafts"), Codicon.edit));

		this._register(this.agentSessionsService.model.onDidChangeSessions(() => this.render()));
		this._register(this.storageService.onDidChangeValue(StorageScope.PROFILE, DRAFTS_KEY, this._store)(() => this.render()));
		for (const widget of this.chatWidgetService.getAllWidgets()) {
			this.watch(widget);
		}
		this._register(this.chatWidgetService.onDidAddWidget(widget => this.watch(widget)));
		this._register(this.chatWidgetService.onDidChangeFocusedSession(() => this.render()));
		this.render();
	}

	/** Remembers what a new, empty chat holds, and keeps it as a draft when the chat is left. */
	private watch(widget: IChatWidget): void {
		if (this.widgetListeners.has(widget)) {
			return;
		}
		const store = new DisposableStore();
		const isEmptyChat = (resource: string | undefined) => !!resource && !this.chatService.getSession(widget.viewModel!.sessionResource)?.getRequests().length;
		store.add(widget.inputEditor.onDidChangeModelContent(() => {
			const resource = widget.viewModel?.sessionResource.toString();
			if (resource && isEmptyChat(resource)) {
				this.typing.set(resource, widget.getInput());
			}
		}));
		store.add(widget.onDidAcceptInput(() => {
			const resource = widget.viewModel?.sessionResource.toString();
			if (resource) {
				this.typing.delete(resource);
			}
		}));
		store.add(widget.onDidChangeViewModel(() => this.render()));
		store.add(widget.onDidChangeViewModel(e => {
			const previous = e.previousSessionResource?.toString();
			const text = previous ? this.typing.get(previous) : undefined;
			if (previous && text?.trim()) {
				this.typing.delete(previous);
				this.saveDrafts(addDraft(this.readDrafts(), { id: generateUuid(), chat: previous, text, savedAt: Date.now() }));
			}
		}));
		this.widgetListeners.set(widget, store);
	}

	/** The sessions open in a chat you can see: the one you are in never asks for your attention. */
	private openSessions(): Set<string> {
		const open = new Set<string>();
		for (const widget of this.chatWidgetService.getAllWidgets()) {
			const resource = widget.viewModel?.sessionResource.toString();
			if (resource && widget.visible) {
				open.add(resource);
				const conversation = this.conversations.get(resource);
				if (conversation) {
					open.add(conversation);
				} else {
					void this.learnConversation(resource);
				}
			}
		}
		return open;
	}

	/** Asks which conversation a chat writes; a chat that has sent nothing has none yet. */
	private async learnConversation(chat: string): Promise<void> {
		const id = await this.commandService.executeCommand<string | undefined>('picode.agent.conversationOf', chat).catch(() => undefined);
		if (id && !this.conversations.has(chat) && !this._store.isDisposed) {
			this.conversations.set(chat, URI.from({ scheme: 'pi', path: `/${id}` }).toString());
			this.render();
		}
	}

	private readDrafts(): IDraft[] {
		return readDrafts(this.storageService.get(DRAFTS_KEY, StorageScope.PROFILE));
	}

	private saveDrafts(drafts: readonly IDraft[]): void {
		this.storageService.store(DRAFTS_KEY, JSON.stringify(drafts), StorageScope.PROFILE, StorageTarget.USER);
	}

	private render(): void {
		this.rows.clear();
		clearNode(this.inboxList);
		clearNode(this.draftsList);

		const seen = readSeen(this.storageService.get(SEEN_KEY, StorageScope.PROFILE));
		const sessions = this.agentSessionsService.model.sessions.filter(isListedSession);
		const byId = new Map(sessions.map(session => [session.resource.toString(), session]));
		const waiting = inboxSessions(sessions.map(session => ({
			id: session.resource.toString(),
			attention: session.status === ChatSessionStatus.NeedsInput || session.status === ChatSessionStatus.InProgress || !session.isRead(),
			lastActivity: lastActivity(session),
		})), seen, this.openSessions());
		this.inbox.classList.toggle('hidden', waiting.length === 0);
		this.inboxCount.textContent = String(waiting.length);
		for (const item of waiting.slice(0, INBOX_LIMIT)) {
			const session = byId.get(item.id)!;
			const icon = session.status === ChatSessionStatus.NeedsInput ? Codicon.question : session.status === ChatSessionStatus.InProgress ? Codicon.loading : Codicon.circleFilled;
			const row = this.row(this.inboxList, icon, session.label, fromNow(item.lastActivity, true), () => void this.instantiationService.invokeFunction(openSession, session));
			row.classList.toggle('waiting', session.status === ChatSessionStatus.NeedsInput);
			this.rowAction(row, Codicon.eye, localize('picodeInboxSeen', "Mark as seen"), () => {
				const marks = readSeen(this.storageService.get(SEEN_KEY, StorageScope.PROFILE));
				marks[item.id] = item.lastActivity;
				this.storageService.store(SEEN_KEY, JSON.stringify(marks), StorageScope.PROFILE, StorageTarget.USER);
				this.render();
			});
		}

		const drafts = this.readDrafts();
		this.drafts.classList.toggle('hidden', drafts.length === 0);
		this.draftsCount.textContent = String(drafts.length);
		for (const draft of drafts) {
			const row = this.row(this.draftsList, Codicon.note, draft.text.replace(/\s+/g, ' '), fromNow(draft.savedAt, true), () => void this.openDraft(draft));
			this.rowAction(row, Codicon.trash, localize('picodeDraftDelete', "Delete draft"), () => this.saveDrafts(this.readDrafts().filter(existing => existing.id !== draft.id)));
		}
		this._onDidChangeHeight.fire();
	}

	private row(list: HTMLElement, icon: ThemeIcon, label: string, detail: string, open: () => void): HTMLElement {
		const row = append(list, $('.picode-inbox-row', { role: 'button', tabindex: '0', title: label }));
		append(row, $(`span.picode-inbox-row-icon${ThemeIcon.asCSSSelector(icon)}`));
		append(row, $('span.picode-inbox-row-label')).textContent = label;
		append(row, $('span.picode-inbox-row-detail')).textContent = detail;
		this.rows.add(addDisposableListener(row, EventType.CLICK, open));
		this.rows.add(addDisposableListener(row, EventType.KEY_DOWN, (e: KeyboardEvent) => {
			if (e.key === 'Enter') {
				open();
			}
		}));
		return row;
	}

	private rowAction(row: HTMLElement, icon: ThemeIcon, label: string, run: () => void): void {
		const button = append(row, $(`button.picode-inbox-row-action${ThemeIcon.asCSSSelector(icon)}`, { type: 'button', title: label, 'aria-label': label }));
		this.rows.add(addDisposableListener(button, EventType.CLICK, e => {
			e.stopPropagation();
			run();
		}));
	}

	/** A new chat with the draft's text in the input, ready to send; the draft leaves the list. */
	private async openDraft(draft: IDraft): Promise<void> {
		await this.commandService.executeCommand(ACTION_ID_NEW_CHAT);
		const widget = this.chatWidgetService.lastFocusedWidget;
		widget?.setInput(draft.text);
		widget?.focusInput();
		this.saveDrafts(this.readDrafts().filter(existing => existing.id !== draft.id));
	}
}
