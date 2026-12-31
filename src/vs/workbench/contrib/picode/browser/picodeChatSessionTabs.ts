/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import './media/picodeChatTabs.css';
import { $, addDisposableListener, append, clearNode, EventType, getWindow, setVisibility } from '../../../../base/browser/dom.js';
import { StandardKeyboardEvent } from '../../../../base/browser/keyboardEvent.js';
import { disposableTimeout } from '../../../../base/common/async.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { Disposable, DisposableStore, IDisposable, MutableDisposable } from '../../../../base/common/lifecycle.js';
import { KeyCode } from '../../../../base/common/keyCodes.js';
import { autorun } from '../../../../base/common/observable.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { URI } from '../../../../base/common/uri.js';
import { localize } from '../../../../nls.js';
import { CommandsRegistry } from '../../../../platform/commands/common/commands.js';
import { IInstantiationService } from '../../../../platform/instantiation/common/instantiation.js';
import { IStorageService, StorageScope, StorageTarget } from '../../../../platform/storage/common/storage.js';
import { IAgentSessionsService } from '../../chat/browser/agentSessions/agentSessionsService.js';
import { IChatService } from '../../chat/common/chatService/chatService.js';
import { registerPicodeChatOpenTabs, showPicodeSearch } from './picodeAgentSearch.js';
import { PicodeChatDrafts } from './picodeChatDrafts.js';

/** The most tabs the working set keeps; the oldest is dropped past it. */
const MAX_TABS = 20;

export interface IPicodeChatSessionTabsDelegate {
	/** Starts a brand new empty draft in this pane and returns the identity it was given. */
	newDraft(): Promise<URI | undefined> | URI | undefined;
	/** Opens, or brings to the front, a conversation or draft in this pane. */
	openSession(resource: URI): Promise<unknown> | void;
	/** Lets go of a closed tab: a draft's model and its remembered words, when the pane holds them. */
	closeSession(resource: URI): void;
}

/**
 * The Editor layout's conversation tabs, right under the chat pane's header: the conversations
 * open in this window as tabs (truncated title, a close mark, the one in front clearly picked),
 * a compact + to start another, the strip scrolling sideways smoothly when there are many, and
 * History at the right corner for the whole list. The Agent layout has its own sessions column,
 * so the pane keeps this hidden there.
 *
 * The working set is the conversations this window opened and not closed yet: remembered per
 * window (workspace storage), with the chat in front always among them.
 */
/** The title the light model wrote for a chat that is open (`light-model.ts` in the connector). */
CommandsRegistry.registerCommand('picode.chat.setTitle', (accessor, chat: unknown, title: unknown) => {
	if (typeof chat === 'string' && typeof title === 'string') {
		accessor.get(IChatService).setChatSessionTitle(URI.parse(chat), title);
	}
});

export class PicodeChatSessionTabs extends Disposable {

	private static readonly STORAGE_KEY = 'picode.chat.sessionTabs';

	private readonly element: HTMLElement;
	private readonly scroller: HTMLElement;
	private readonly strip: HTMLElement;

	/** Resources open as tabs, in the order they opened. */
	private readonly keys: string[] = [];
	/** Tabs started by a `+` (or restored with remembered words): closing one asks before losing them. */
	private readonly draftKeys = new Set<string>();
	/** The last title each tab was known by, so a tab keeps its name while its model is not loaded. */
	private readonly knownLabels = new Map<string, string>();
	/** Tabs that the sessions list has actually named; only those can be dropped when they leave it. */
	private readonly listedKeys = new Set<string>();
	/** The resource of the conversation in front. */
	private activeKey: string | undefined;
	private visible = false;

	private readonly renderDisposables = this._register(new DisposableStore());
	private readonly modelDisposables = this._register(new DisposableStore());

	constructor(
		container: HTMLElement,
		private readonly delegate: IPicodeChatSessionTabsDelegate,
		private readonly drafts: PicodeChatDrafts,
		@IAgentSessionsService private readonly agentSessionsService: IAgentSessionsService,
		@IChatService private readonly chatService: IChatService,
		@IInstantiationService private readonly instantiationService: IInstantiationService,
		@IStorageService private readonly storageService: IStorageService,
	) {
		super();

		this.element = append(container, $('.picode-chat-tabs'));
		this.scroller = append(this.element, $('.picode-chat-tabs-scroller', {
			role: 'tablist',
			'aria-label': localize('picode.chat.tabs.listLabel', "Open sessions"),
		}));
		this.strip = append(this.scroller, $('.picode-chat-tabs-strip'));

		const history = localize('picode.chat.tabs.history', "History");
		const historyButton = append(this.element, $('button.picode-chat-tabs-history', { type: 'button', title: history }));
		historyButton.setAttribute('aria-label', history);
		historyButton.appendChild($(`span${ThemeIcon.asCSSSelector(Codicon.history)}`));
		append(historyButton, $('span')).textContent = history;
		this._register(addDisposableListener(historyButton, EventType.CLICK, () => {
			this.instantiationService.invokeFunction(showPicodeSearch, 'sessions');
		}));

		// A wheel over the tabs scrolls them sideways, as tab strips do elsewhere.
		this._register(addDisposableListener(this.scroller, EventType.WHEEL, (e: WheelEvent) => {
			if (e.deltaY === 0 || this.scroller.scrollWidth <= this.scroller.clientWidth) {
				return;
			}
			e.preventDefault();
			this.scroller.scrollLeft += e.deltaY;
		}, { passive: false }));

		this.load();

		this._register(this.agentSessionsService.model.onDidChangeSessions(() => {
			this.prune();
			this.render();
		}));

		// A title arrives as the conversation starts or is renamed: keep its tab's label in step.
		this._register(autorun(reader => {
			const models = [...this.chatService.chatModels.read(reader)];
			this.modelDisposables.clear();
			for (const model of models) {
				this.modelDisposables.add(model.onDidChange(e => {
					if (e.kind === 'setCustomTitle' || e.kind === 'addRequest') {
						this.render();
					}
				}));
			}
		}));

		this._register(registerPicodeChatOpenTabs(getWindow(this.element).vscodeWindowId, () => new Set(this.keys)));

		setVisibility(false, this.element);
		this.render();
	}

	/** Whether the bar is on screen (the Editor layout only). */
	isVisible(): boolean {
		return this.visible;
	}

	/** The height the bar takes from the chat below it; zero while hidden. */
	getHeight(): number {
		return this.visible ? this.element.offsetHeight : 0;
	}

	setVisible(visible: boolean): void {
		if (this.visible === visible) {
			return;
		}
		this.visible = visible;
		setVisibility(visible, this.element);
		if (visible) {
			this.render();
		}
	}

	/** The conversation this pane now shows: it joins the working set and its tab is picked. */
	setActiveSession(resource: URI | undefined): void {
		const key = resource?.toString();
		this.activeKey = key;
		if (key !== undefined) {
			this.addKey(key);
			if (this.drafts.has(key)) {
				this.draftKeys.add(key);
			}
		}
		this.prune();
		this.persist();
		this.render();
	}

	/** The first tab nobody has used yet: no title, nothing sent and nothing written. */
	unused(): URI | undefined {
		return this.keys.map(key => URI.parse(key)).find(resource => {
			const model = this.chatService.getSession(resource);
			return this.labelFor(resource).placeholder && !this.drafts.has(resource)
				&& !model?.getRequests().length && !model?.inputModel.state.get()?.inputText.trim();
		});
	}

	/** A tab that starts as a new draft: from now on closing it asks before its words are lost. */
	markDraft(resource: URI): void {
		const key = resource.toString();
		if (this.draftKeys.has(key)) {
			return;
		}
		this.draftKeys.add(key);
		this.persist();
		this.render();
	}

	/** The draft got its first message: from now on it is a conversation like any other. */
	commitDraft(resource: URI): void {
		const key = resource.toString();
		this.draftKeys.delete(key);
		this.drafts.delete(key);
		this.persist();
		this.render();
	}

	/** What the open drafts hold changed (words typed or cleared): remember the working set again. */
	draftsChanged(): void {
		this.persist();
	}

	/**
	 * A conversation that receives its own identity (`pi:/<id>`) takes its tab with it, instead of
	 * leaving the empty placeholder tab behind and adding a second one.
	 */
	swapSession(from: URI, to: URI): void {
		const fromKey = from.toString();
		const toKey = to.toString();
		const index = this.keys.indexOf(fromKey);
		if (index < 0) {
			return;
		}
		if (this.keys.includes(toKey)) {
			this.keys.splice(index, 1);
		} else {
			this.keys[index] = toKey;
		}
		this.draftKeys.delete(fromKey);
		this.drafts.delete(fromKey);
		const carried = this.knownLabels.get(fromKey) ?? this.knownLabels.get(toKey);
		this.knownLabels.delete(fromKey);
		if (carried !== undefined) {
			this.knownLabels.set(toKey, carried);
		}
		if (this.listedKeys.has(fromKey)) {
			this.listedKeys.delete(fromKey);
			this.listedKeys.add(toKey);
		}
		if (this.activeKey === fromKey) {
			this.activeKey = toKey;
		}
		this.persist();
		this.render();
	}

	private addKey(key: string): void {
		if (this.keys.includes(key)) {
			return;
		}
		this.keys.push(key);
		while (this.keys.length > MAX_TABS) {
			const oldest = this.keys.findIndex(existing => existing !== this.activeKey);
			if (oldest < 0) {
				break;
			}
			const [dropped] = this.keys.splice(oldest, 1);
			this.knownLabels.delete(dropped);
			this.listedKeys.delete(dropped);
			// A draft past the cap goes the same way as a closed one: its model and words are let go.
			if (this.draftKeys.has(dropped) || this.drafts.has(dropped)) {
				this.forgetDraft(dropped);
			}
		}
	}

	private forgetDraft(key: string): void {
		this.draftKeys.delete(key);
		this.drafts.delete(key);
		const resource = parseResource(key);
		if (resource) {
			this.delegate.closeSession(resource);
		}
	}

	/**
	 * Drops tabs whose conversation is gone: only tabs the sessions list had named and that have
	 * left it (deleted). A conversation the list never saw (no folder open, or a session from
	 * another window) stays in its tab: not knowing it is not the same as it not existing.
	 */
	private prune(): void {
		const model = this.agentSessionsService.model;
		if (!model.resolved) {
			return;
		}
		for (let index = this.keys.length - 1; index >= 0; index--) {
			const key = this.keys[index];
			if (key === this.activeKey || this.draftKeys.has(key)) {
				continue;
			}
			const resource = parseResource(key);
			if (!resource) {
				this.keys.splice(index, 1);
				this.knownLabels.delete(key);
				this.listedKeys.delete(key);
				continue;
			}
			const session = model.getSession(resource);
			if (session) {
				this.listedKeys.add(key);
				if (session.label) {
					this.knownLabels.set(key, session.label);
				}
				continue;
			}
			if (this.listedKeys.has(key) && !this.chatService.getSession(resource)) {
				this.keys.splice(index, 1);
				this.knownLabels.delete(key);
				this.listedKeys.delete(key);
			}
		}
	}

	private load(): void {
		const raw = this.storageService.get(PicodeChatSessionTabs.STORAGE_KEY, StorageScope.WORKSPACE);
		if (!raw) {
			return;
		}
		try {
			const parsed: unknown = JSON.parse(raw);
			if (Array.isArray(parsed)) {
				for (const entry of parsed) {
					if (typeof entry === 'string') {
						if (this.drafts.has(entry)) {
							this.draftKeys.add(entry);
						}
						if (!this.keys.includes(entry)) {
							this.keys.push(entry);
						}
					}
				}
			}
		} catch {
			// A broken remembered value simply means no remembered tabs.
		}
	}

	private persist(): void {
		// An empty draft is not worth bringing back next time; one with words is, text and all.
		const kept = this.keys.filter(key => !this.draftKeys.has(key) || this.drafts.has(key));
		this.storageService.store(PicodeChatSessionTabs.STORAGE_KEY, JSON.stringify(kept), StorageScope.WORKSPACE, StorageTarget.MACHINE);
	}

	/** What a tab calls its conversation: the session's title, else the chat's, else a new one's name. */
	private labelFor(resource: URI): { label: string; placeholder: boolean } {
		const key = resource.toString();
		const session = this.agentSessionsService.model.getSession(resource);
		const title = session?.label || this.chatService.getSession(resource)?.title;
		if (title) {
			this.knownLabels.set(key, title);
			if (session?.label) {
				this.listedKeys.add(key);
			}
			return { label: title, placeholder: false };
		}
		const remembered = this.knownLabels.get(key);
		if (remembered) {
			return { label: remembered, placeholder: false };
		}
		// A conversation that has not been named yet: the same label every new chat starts with,
		// drawn compactly so it never reads as a giant tab next to the named ones.
		return { label: localize('picode.sessions.new', "New session"), placeholder: true };
	}

	private render(): void {
		this.renderDisposables.clear();
		const scrollLeft = this.scroller.scrollLeft;
		clearNode(this.strip);

		for (const key of this.keys) {
			const resource = parseResource(key);
			if (resource) {
				this.strip.appendChild(this.renderTab(key, resource));
			}
		}

		const newLabel = localize('picode.sessions.new', "New session");
		const add = append(this.strip, $('button.picode-chat-tabs-new', { type: 'button', title: newLabel }));
		add.setAttribute('aria-label', newLabel);
		add.appendChild($(`span${ThemeIcon.asCSSSelector(Codicon.add)}`));
		this.renderDisposables.add(addDisposableListener(add, EventType.CLICK, () => void this.startDraft()));

		this.scroller.scrollLeft = scrollLeft;
		this.revealActive();
	}

	private renderTab(key: string, resource: URI): HTMLElement {
		const active = key === this.activeKey;
		const { label, placeholder } = this.labelFor(resource);

		const tab = $('.picode-chat-tab');
		tab.classList.toggle('active', active);
		tab.classList.toggle('placeholder', placeholder);
		tab.setAttribute('role', 'tab');
		tab.setAttribute('aria-selected', String(active));
		tab.tabIndex = 0;
		tab.title = label;
		append(tab, $(`span.picode-chat-tab-icon${ThemeIcon.asCSSSelector(Codicon.commentDiscussion)}`));
		append(tab, $('span.picode-chat-tab-title')).textContent = label;

		const closeLabel = localize('picode.chat.tabs.close', "Close tab");
		const discardLabel = localize('picode.chat.tabs.discard', "Click again to discard this draft");
		const close = append(tab, $('button.picode-chat-tab-close', { type: 'button', title: closeLabel }));
		close.setAttribute('aria-label', closeLabel);
		close.appendChild($(`span${ThemeIcon.asCSSSelector(Codicon.close)}`));

		// A draft with words in it never closes on the first click: the first one arms the close
		// mark (it warns in its colour and its title) and the second one throws the words away.
		// Arming stops by itself: a stray click that stops being confirmed is not a throw-away.
		let armed = false;
		const disarm = this.renderDisposables.add(new MutableDisposable<IDisposable>());
		const paintClose = (on: boolean) => {
			armed = on;
			if (!on) {
				disarm.clear();
			}
			close.classList.toggle('confirm', on);
			const text = on ? discardLabel : closeLabel;
			close.title = text;
			close.setAttribute('aria-label', text);
		};
		const closeOrArm = () => {
			if (!this.drafts.has(key)) {
				this.closeTab(key);
				return;
			}
			if (!armed) {
				paintClose(true);
				disarm.value = disposableTimeout(() => paintClose(false), 4_000);
				return;
			}
			this.closeTab(key);
		};

		this.renderDisposables.add(addDisposableListener(tab, EventType.CLICK, (e: MouseEvent) => {
			if (close.contains(e.target as Node | null)) {
				return;
			}
			this.activate(key, resource);
		}));
		this.renderDisposables.add(addDisposableListener(tab, EventType.KEY_DOWN, (e: KeyboardEvent) => {
			const event = new StandardKeyboardEvent(e);
			if (event.equals(KeyCode.Enter) || event.equals(KeyCode.Space)) {
				event.preventDefault();
				event.stopPropagation();
				this.activate(key, resource);
			}
		}));
		this.renderDisposables.add(addDisposableListener(close, EventType.CLICK, (e: MouseEvent) => {
			e.stopPropagation();
			closeOrArm();
		}));
		this.renderDisposables.add(addDisposableListener(close, EventType.BLUR, () => paintClose(false)));
		// The wheel button closes the tab like the X does (a draft with words still asks first). Its press
		// is stopped too, so the page does not start to scroll.
		this.renderDisposables.add(addDisposableListener(tab, EventType.MOUSE_DOWN, (e: MouseEvent) => {
			if (e.button === 1) {
				e.preventDefault();
			}
		}));
		this.renderDisposables.add(addDisposableListener(tab, EventType.AUXCLICK, (e: MouseEvent) => {
			if (e.button !== 1) {
				return;
			}
			e.preventDefault();
			e.stopPropagation();
			closeOrArm();
		}));

		return tab;
	}

	private activate(key: string, resource: URI): void {
		this.activeKey = key;
		if (this.drafts.has(key)) {
			this.draftKeys.add(key);
		}
		this.persist();
		this.render();
		void this.delegate.openSession(resource);
	}

	/** A `+` (or closing the last tab): another draft tab, never replacing the ones already open. */
	private async startDraft(): Promise<void> {
		const resource = await this.delegate.newDraft();
		if (!resource) {
			return;
		}
		const key = resource.toString();
		this.draftKeys.add(key);
		this.addKey(key);
		this.activeKey = key;
		this.persist();
		this.render();
	}

	private closeTab(key: string): void {
		const index = this.keys.indexOf(key);
		if (index < 0) {
			return;
		}
		this.keys.splice(index, 1);
		this.knownLabels.delete(key);
		this.listedKeys.delete(key);
		if (this.draftKeys.has(key) || this.drafts.has(key)) {
			this.forgetDraft(key);
		}
		this.persist();
		if (this.activeKey !== key) {
			this.render();
			return;
		}
		this.activeKey = undefined;
		// What sat next to it takes its place; closing the last tab leaves a new conversation.
		const neighbour = this.keys[Math.min(index, this.keys.length - 1)];
		const neighbourResource = neighbour !== undefined ? parseResource(neighbour) : undefined;
		this.render();
		if (neighbourResource) {
			void this.delegate.openSession(neighbourResource);
		} else {
			void this.startDraft();
		}
	}

	/** Keeps the tab in front inside the strip, scrolling to it when it sits past either end. */
	private revealActive(): void {
		if (!this.visible) {
			return;
		}
		const active = this.strip.querySelector<HTMLElement>('.picode-chat-tab.active');
		if (!active) {
			return;
		}
		const tabRect = active.getBoundingClientRect();
		const scrollerRect = this.scroller.getBoundingClientRect();
		if (tabRect.width === 0 || scrollerRect.width === 0) {
			return;
		}
		if (tabRect.left < scrollerRect.left) {
			this.scroller.scrollLeft -= (scrollerRect.left - tabRect.left) + 8;
		} else if (tabRect.right > scrollerRect.right) {
			this.scroller.scrollLeft += (tabRect.right - scrollerRect.right) + 8;
		}
	}
}

function parseResource(key: string): URI | undefined {
	try {
		return URI.parse(key);
	} catch {
		return undefined;
	}
}
