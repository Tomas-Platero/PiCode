/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { $, addDisposableListener, append, clearNode, EventType } from '../../../../base/browser/dom.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { IntervalTimer } from '../../../../base/common/async.js';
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
import { ChatSessionStatus } from '../../chat/common/chatSessionsService.js';
import { isListedSession } from './picodeAgentSearch.js';
import { addDraft, inboxSessions, type IDraft, readDrafts, readSeen } from './picodeInboxData.js';

const SEEN_KEY = 'picode.sessions.seen';
const DRAFTS_KEY = 'picode.sessions.drafts';
/** Which of the two sections are folded in this window: a fold is how the column is set up now. */
const FOLDED_KEY = 'picode.sessions.inboxFolded';
const INBOX_LIMIT = 50;

type InboxSectionId = 'attention' | 'drafts';

function lastActivity(session: IAgentSession): number {
	return session.timing.lastRequestEnded ?? session.timing.lastRequestStarted ?? session.timing.created;
}

/**
 * The Agent layout's *Inbox*: what the menu's row of that name shows in place of the conversations.
 * Two sections, from VS Code 1.147's Inbox and Drafts:
 *
 * - **Needs attention**: the sessions waiting on you (a question, still working, or an answer not
 *   read yet), newest first. The eye marks one seen; it comes back when something new happens.
 * - **Drafts**: what you wrote in a chat and left without sending — a new one or a conversation you
 *   were already in. The text is kept while you type and saved when you leave the chat or close the
 *   window; opening a draft brings that chat back with the text ready to send.
 *
 * Each section hides itself when it has nothing to show, and folds away to its title and its count.
 */
export class PicodeAgentInbox extends Disposable {

	private readonly _onDidChange = this._register(new Emitter<void>());
	/** What it holds changed. */
	readonly onDidChange = this._onDidChange.event;

	/** How many sessions wait for the person: the number the menu's row carries. */
	waitingCount = 0;

	private readonly empty: HTMLElement;

	private readonly inbox: HTMLElement;
	private readonly inboxList: HTMLElement;
	private readonly inboxCount: HTMLElement;
	private readonly drafts: HTMLElement;
	private readonly draftsList: HTMLElement;
	private readonly draftsCount: HTMLElement;
	private readonly folded: Record<InboxSectionId, boolean>;
	private readonly chevrons: Partial<Record<InboxSectionId, HTMLElement>> = {};
	private readonly rows = this._register(new DisposableStore());
	/** The times on screen, which grow old while nothing else changes. */
	private times: { readonly element: HTMLElement; readonly at: number }[] = [];
	/** What each chat holds right now, by chat: saved as a draft when you leave it or close the window. */
	private readonly typing = new Map<string, string>();
	private readonly widgetListeners = this._register(new DisposableMap<IChatWidget>());
	/** The row each new chat writes in the sessions list, by chat: its resource is not the row's. */
	private readonly conversations = new Map<string, string>();
	/** Persists `typing` to storage a moment after it stops changing, so a closed window keeps it. */
	private typingTimer: ReturnType<typeof setTimeout> | undefined;

	constructor(
		container: HTMLElement,
		@IAgentSessionsService private readonly agentSessionsService: IAgentSessionsService,
		@IChatWidgetService private readonly chatWidgetService: IChatWidgetService,
		@IStorageService private readonly storageService: IStorageService,
		@ICommandService private readonly commandService: ICommandService,
		@IInstantiationService private readonly instantiationService: IInstantiationService,
	) {
		super();
		this.folded = this.readFolded();
		const section = (id: InboxSectionId, title: string): { element: HTMLElement; list: HTMLElement; count: HTMLElement } => {
			const element = append(container, $(`.picode-projects.picode-inbox.${id}`));
			const header = append(element, $('.picode-projects-header'));
			const toggle = append(header, $('button.picode-projects-toggle', { type: 'button' }));
			const chevron = append(toggle, $('span.picode-projects-chevron'));
			append(toggle, $('span.picode-projects-title')).textContent = title;
			const count = append(toggle, $('span.picode-projects-count'));
			const list = append(element, $('.picode-inbox-list'));
			this.chevrons[id] = chevron;
			this._register(addDisposableListener(toggle, EventType.CLICK, () => this.toggleFolded(id)));
			return { element, list, count };
		};
		({ element: this.inbox, list: this.inboxList, count: this.inboxCount } = section('attention', localize('picodeInboxTitle', "Needs attention")));
		({ element: this.drafts, list: this.draftsList, count: this.draftsCount } = section('drafts', localize('picodeDraftsTitle', "Drafts")));
		this.empty = append(container, $('.picode-inbox-empty'));
		append(this.empty, $(`span${ThemeIcon.asCSSSelector(Codicon.passFilled)}`));
		append(this.empty, $('span')).textContent = localize('picode.sessions.inboxEmpty', "You're all caught up");
		this.paintFolded();

		this._register(this.agentSessionsService.model.onDidChangeSessions(() => this.render()));
		this._register(this.storageService.onDidChangeValue(StorageScope.PROFILE, DRAFTS_KEY, this._store)(() => this.render()));
		for (const widget of this.chatWidgetService.getAllWidgets()) {
			this.watch(widget);
		}
		this._register(this.chatWidgetService.onDidAddWidget(widget => this.watch(widget)));
		this._register(this.chatWidgetService.onDidChangeFocusedSession(() => this.render()));
		this.render();
		this._register(new IntervalTimer()).cancelAndSet(() => this.refreshTimes(), 30_000);
	}

	/** Writes again how long ago each row was, without touching the rows themselves. */
	refreshTimes(): void {
		for (const { element, at } of this.times) {
			element.textContent = fromNow(at);
		}
	}

	/** Remembers what every chat holds, and keeps it as a draft when the chat is left or the window closes. */
	private watch(widget: IChatWidget): void {
		if (this.widgetListeners.has(widget)) {
			return;
		}
		const store = new DisposableStore();
		store.add(widget.inputEditor.onDidChangeModelContent(() => {
			const resource = widget.viewModel?.sessionResource.toString();
			if (resource) {
				this.typing.set(resource, widget.getInput());
				this.persistTypingSoon();
			}
		}));
		store.add(widget.onDidAcceptInput(() => {
			const resource = widget.viewModel?.sessionResource.toString();
			if (resource) {
				this.typing.delete(resource);
				this.saveDrafts(this.readDrafts().filter(existing => existing.chat !== resource));
			}
		}));
		store.add(widget.onDidChangeViewModel(() => this.render()));
		store.add(widget.onDidChangeViewModel(e => {
			const previous = e.previousSessionResource?.toString();
			if (previous) {
				const text = this.typing.get(previous);
				if (text?.trim()) {
					this.saveDrafts(addDraft(this.readDrafts(), { id: generateUuid(), chat: previous, text, savedAt: Date.now() }));
				}
				this.typing.delete(previous);
			}
			// A session opened again brings its unsent text back into the input.
			this.restoreDraft(widget);
		}));
		this.widgetListeners.set(widget, store);
		// A chat the window reopened still carries the text it held when it closed.
		this.restoreDraft(widget);
	}

	/** Puts a chat's unsent text back into its input, from the draft saved for it. */
	private restoreDraft(widget: IChatWidget): void {
		const current = widget.viewModel?.sessionResource.toString();
		if (current === undefined) {
			return;
		}
		const draft = this.readDrafts().find(existing => existing.chat === current);
		if (draft !== undefined && widget.getInput() !== draft.text) {
			widget.setInput(draft.text);
			this.typing.set(current, draft.text);
		}
	}

	/** Saves every chat's unsent text a moment after it stops changing, so closing the window keeps it. */
	private persistTypingSoon(): void {
		if (this.typingTimer !== undefined) {
			return;
		}
		this.typingTimer = setTimeout(() => {
			this.typingTimer = undefined;
			let drafts = this.readDrafts();
			for (const [chat, text] of this.typing) {
				const existing = drafts.find(draft => draft.chat === chat);
				drafts = addDraft(drafts, { id: existing?.id ?? generateUuid(), chat, text, savedAt: Date.now() });
			}
			this.saveDrafts(drafts);
		}, 500);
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

	private readFolded(): Record<InboxSectionId, boolean> {
		try {
			const stored = JSON.parse(this.storageService.get(FOLDED_KEY, StorageScope.WORKSPACE) ?? '{}');
			return { attention: stored?.attention === true, drafts: stored?.drafts === true };
		} catch {
			return { attention: false, drafts: false };
		}
	}

	/** A section folds away to its title and its count (which never hides), like the Status sections do. */
	private toggleFolded(id: InboxSectionId): void {
		this.folded[id] = !this.folded[id];
		this.storageService.store(FOLDED_KEY, JSON.stringify(this.folded), StorageScope.WORKSPACE, StorageTarget.MACHINE);
		this.paintFolded();
	}

	private paintFolded(): void {
		for (const [id, element] of [['attention', this.inbox], ['drafts', this.drafts]] as const) {
			const folded = this.folded[id];
			element.classList.toggle('folded', folded);
			const chevron = this.chevrons[id];
			if (chevron) {
				chevron.className = `picode-projects-chevron ${ThemeIcon.asClassName(folded ? Codicon.chevronRight : Codicon.chevronDown)}`;
			}
			element.querySelector('.picode-projects-toggle')?.setAttribute('aria-expanded', String(!folded));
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
		this.times = [];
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
			const row = this.row(this.inboxList, icon, session.label, item.lastActivity, () => void this.instantiationService.invokeFunction(openSession, session));
			row.classList.toggle('waiting', session.status === ChatSessionStatus.NeedsInput);
			row.classList.toggle('unread', icon === Codicon.circleFilled);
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
			const row = this.row(this.draftsList, Codicon.note, draft.text.replace(/\s+/g, ' '), draft.savedAt, () => void this.openDraft(draft));
			this.deleteAction(row, draft);
		}
		this.empty.classList.toggle('hidden', waiting.length + drafts.length > 0);
		this.waitingCount = waiting.length;
		this._onDidChange.fire();
	}

	/**
	 * The bin of a draft, which never deletes on the first click: the first one arms it (the bin says
	 * so, in its colour and its title) and the second one removes the draft. Arming stops by itself,
	 * because a stray click that stops being confirmed is not a deletion.
	 */
	private deleteAction(row: HTMLElement, draft: IDraft): void {
		const label = localize('picodeDraftDelete', "Delete draft");
		const confirm = localize('picodeDraftDeleteConfirm', "Click again to delete this draft");
		const button = append(row, $(`button.picode-inbox-row-action${ThemeIcon.asCSSSelector(Codicon.trash)}`, { type: 'button', title: label, 'aria-label': label }));
		let armed = false;
		let disarm: ReturnType<typeof setTimeout> | undefined;
		const paint = (on: boolean) => {
			armed = on;
			button.classList.toggle('confirm', on);
			button.title = on ? confirm : label;
			button.setAttribute('aria-label', on ? confirm : label);
		};
		this.rows.add(addDisposableListener(button, EventType.CLICK, e => {
			e.stopPropagation();
			if (!armed) {
				paint(true);
				disarm = setTimeout(() => paint(false), 4_000);
				return;
			}
			if (disarm !== undefined) {
				clearTimeout(disarm);
			}
			this.saveDrafts(this.readDrafts().filter(existing => existing.id !== draft.id));
		}));
		this.rows.add(addDisposableListener(button, EventType.BLUR, () => paint(false)));
		this.rows.add({ dispose: () => { if (disarm !== undefined) { clearTimeout(disarm); } } });
	}

	private row(list: HTMLElement, icon: ThemeIcon, label: string, at: number, open: () => void): HTMLElement {
		const row = append(list, $('.picode-inbox-row', { role: 'button', tabindex: '0', title: label }));
		append(row, $(`span.picode-inbox-row-icon${ThemeIcon.asCSSSelector(icon)}`));
		append(row, $('span.picode-inbox-row-label')).textContent = label;
		const time = append(row, $('span.picode-inbox-row-detail'));
		time.textContent = fromNow(at);
		this.times.push({ element: time, at });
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

	/** A new chat with the draft's text in the input, or the session the draft belongs to; the draft leaves the list. */
	private async openDraft(draft: IDraft): Promise<void> {
		const existing = this.agentSessionsService.model.sessions.find(session => session.resource.toString() === draft.chat);
		if (existing) {
			await this.instantiationService.invokeFunction(openSession, existing);
		}
		else {
			await this.commandService.executeCommand(ACTION_ID_NEW_CHAT);
		}
		const widget = this.chatWidgetService.lastFocusedWidget;
		widget?.setInput(draft.text);
		this.saveDrafts(this.readDrafts().filter(existingDraft => existingDraft.id !== draft.id));
		widget?.focusInput();
	}
}
