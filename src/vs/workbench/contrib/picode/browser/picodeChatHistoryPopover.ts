/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import './media/picodeChatTabs.css';
import { $, addDisposableListener, append, clearNode, EventType, getWindow } from '../../../../base/browser/dom.js';
import { StandardKeyboardEvent } from '../../../../base/browser/keyboardEvent.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { KeyCode } from '../../../../base/common/keyCodes.js';
import { DisposableStore, IDisposable, toDisposable } from '../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { localize } from '../../../../nls.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IInstantiationService } from '../../../../platform/instantiation/common/instantiation.js';
import { IWorkbenchLayoutService } from '../../../services/layout/browser/layoutService.js';
import { ACTION_ID_NEW_CHAT } from '../../chat/browser/actions/chatActions.js';
import { AgentSessionsSorting } from '../../chat/browser/agentSessions/agentSessionsFilter.js';
import { IAgentSession } from '../../chat/browser/agentSessions/agentSessionsModel.js';
import { openSession } from '../../chat/browser/agentSessions/agentSessionsOpener.js';
import { IAgentSessionsService } from '../../chat/browser/agentSessions/agentSessionsService.js';
import { groupAgentSessionsByDate, sessionDateFromNow } from '../../chat/browser/agentSessions/agentSessionsViewer.js';
import { ChatSessionStatus } from '../../chat/common/chatSessionsService.js';
import { lastActivity, listOpenSessions } from './picodeAgentSearch.js';

/** The resources open as tabs in a window, so the History window can mark them. */
const openTabsByWindow = new Map<number, () => ReadonlySet<string>>();

/** Remembers which sessions are on screen as tabs in this window. Disposed with the tab bar. */
export function registerPicodeChatOpenTabs(windowId: number, provider: () => ReadonlySet<string>): IDisposable {
	openTabsByWindow.set(windowId, provider);
	return toDisposable(() => {
		if (openTabsByWindow.get(windowId) === provider) {
			openTabsByWindow.delete(windowId);
		}
	});
}

/** The one History window open per window, with what opened it so a second click closes it. */
const popoversByWindow = new Map<number, { readonly anchor: HTMLElement; readonly dispose: () => void }>();

/** Where the History window lands relative to what opened it. */
export type PicodeChatHistoryPlacement =
	/** Under the button, right-aligned to it. */
	| 'below'
	/** At the chat panel's top right corner. */
	| 'chatTopRight';

/**
 * The Editor layout's History: a window floating over the chat (under the History button, or at the
 * chat's top right), with a search box, the conversations grouped by date, a dot on the ones already
 * open as tabs, and a button for a new session. Picking one opens its tab and closes the window.
 */
export function showPicodeChatHistoryPopover(instantiationService: IInstantiationService, anchor: HTMLElement, placement: PicodeChatHistoryPlacement = 'below'): void {
	instantiationService.invokeFunction(accessor => {
		const agentSessionsService = accessor.get(IAgentSessionsService);
		const layoutService = accessor.get(IWorkbenchLayoutService);
		const commandService = accessor.get(ICommandService);

		const win = getWindow(anchor);
		const windowId = win.vscodeWindowId;

		// The same button a second time closes what it opened.
		const existing = popoversByWindow.get(windowId);
		if (existing?.anchor === anchor) {
			existing.dispose();
			return;
		}
		existing?.dispose();

		const disposables = new DisposableStore();
		const close = () => disposables.dispose();

		const popover = append(layoutService.activeContainer, $('.picode-chat-history', {
			role: 'dialog',
			'aria-label': localize('picode.chat.tabs.history', "History"),
		}));

		const position = () => {
			const rect = anchor.getBoundingClientRect();
			let top: number;
			let right: number;
			if (placement === 'chatTopRight') {
				const pane = anchor.closest('.chat-viewpane') as HTMLElement | null;
				const base = (pane ?? anchor).getBoundingClientRect();
				top = base.top + 40;
				right = win.innerWidth - base.right + 8;
			} else {
				top = rect.bottom + 4;
				right = win.innerWidth - rect.right;
			}
			popover.style.top = `${Math.max(8, Math.round(top))}px`;
			popover.style.right = `${Math.max(8, Math.round(right))}px`;
		};

		const entry: { readonly anchor: HTMLElement; readonly dispose: () => void } = { anchor, dispose: close };
		popoversByWindow.set(windowId, entry);
		disposables.add(toDisposable(() => {
			popover.remove();
			if (popoversByWindow.get(windowId) === entry) {
				popoversByWindow.delete(windowId);
			}
		}));

		// Header: the search box and the way out.
		const header = append(popover, $('.picode-chat-history-header'));
		append(header, $(`span.picode-chat-history-search-icon${ThemeIcon.asCSSSelector(Codicon.search)}`));
		const search = append(header, $('input.picode-chat-history-search', {
			type: 'text',
			spellcheck: 'false',
			placeholder: localize('picode.agent.search.placeholder', "Search your sessions"),
		})) as HTMLInputElement;
		search.setAttribute('aria-label', localize('picode.agent.search.placeholder', "Search your sessions"));
		const closeButton = append(header, $('button.picode-chat-history-close', { type: 'button', title: localize('picode.agent.search.close', "Close") }));
		closeButton.setAttribute('aria-label', localize('picode.agent.search.close', "Close"));
		closeButton.appendChild($(`span${ThemeIcon.asCSSSelector(Codicon.close)}`));

		const list = append(popover, $('.picode-chat-history-list', { role: 'listbox' }));
		const newButton = append(popover, $('button.picode-chat-history-new', { type: 'button' }));
		newButton.appendChild($(`span${ThemeIcon.asCSSSelector(Codicon.add)}`));
		append(newButton, $('span')).textContent = localize('picode.sessions.new', "New session");

		let shown: IAgentSession[] = [];
		let active = 0;
		const rowDisposables = new DisposableStore();
		disposables.add(rowDisposables);

		/** Everything a session can be found by: its title, and its description when it has one. */
		const textOf = (session: IAgentSession): string => {
			const parts = [session.label];
			if (typeof session.description === 'string') {
				parts.push(session.description);
			}
			if (typeof session.tooltip === 'string') {
				parts.push(session.tooltip);
			}
			return parts.join(' ').toLowerCase();
		};

		const open = (session: IAgentSession) => {
			close();
			void instantiationService.invokeFunction(openSession, session);
		};

		const render = () => {
			rowDisposables.clear();
			clearNode(list);

			const query = search.value.trim().toLowerCase();
			const openTabs = openTabsByWindow.get(windowId)?.() ?? new Set<string>();
			const rows: Array<{ session: IAgentSession; element: HTMLElement }> = [];

			for (const section of groupAgentSessionsByDate(listOpenSessions(agentSessionsService), AgentSessionsSorting.Updated).values()) {
				const matching = section.sessions.filter(session => query === '' || textOf(session).includes(query));
				if (matching.length === 0) {
					continue;
				}
				append(list, $('.picode-chat-history-section')).textContent = section.label;
				for (const session of matching) {
					const row = append(list, $('button.picode-chat-history-row', { type: 'button', role: 'option' }));
					const icon = session.status === ChatSessionStatus.InProgress ? Codicon.loading : Codicon.commentDiscussion;
					append(row, $(`span.picode-chat-history-row-icon${ThemeIcon.asCSSSelector(icon)}`));
					append(row, $('span.picode-chat-history-row-label')).textContent = session.label;
					const detail = sessionDateFromNow(lastActivity(session), true);
					if (detail) {
						append(row, $('span.picode-chat-history-row-detail')).textContent = detail;
					}
					if (openTabs.has(session.resource.toString())) {
						const label = localize('picode.chat.history.openInTab', "Already open in a tab");
						const dot = append(row, $('span.picode-chat-history-row-open'));
						dot.title = label;
						dot.setAttribute('aria-label', label);
					}
					rows.push({ session, element: row });
				}
			}

			shown = rows.map(row => row.session);
			if (rows.length === 0) {
				// Nothing to list at all reads differently from a search that found nothing.
				const message = query === ''
					? localize('picode.chat.history.empty', "No sessions yet")
					: localize('picode.agent.search.none', "No sessions match");
				append(list, $('.picode-chat-history-empty')).textContent = message;
				return;
			}

			active = Math.min(active, shown.length - 1);
			rows.forEach((row, index) => {
				row.element.classList.toggle('active', index === active);
				rowDisposables.add(addDisposableListener(row.element, EventType.CLICK, () => open(row.session)));
				rowDisposables.add(addDisposableListener(row.element, EventType.MOUSE_MOVE, () => {
					if (active !== index) {
						active = index;
						rows.forEach((other, i) => other.element.classList.toggle('active', i === active));
					}
				}));
			});
		};

		disposables.add(addDisposableListener(search, EventType.INPUT, () => {
			active = 0;
			render();
		}));
		disposables.add(addDisposableListener(popover, EventType.KEY_DOWN, (e: KeyboardEvent) => {
			const event = new StandardKeyboardEvent(e);
			if (event.equals(KeyCode.Escape)) {
				event.preventDefault();
				event.stopPropagation();
				close();
			} else if (event.equals(KeyCode.DownArrow) && shown.length > 0) {
				event.preventDefault();
				active = (active + 1) % shown.length;
				render();
			} else if (event.equals(KeyCode.UpArrow) && shown.length > 0) {
				event.preventDefault();
				active = (active - 1 + shown.length) % shown.length;
				render();
			} else if (event.equals(KeyCode.Enter) && shown[active]) {
				event.preventDefault();
				open(shown[active]);
			}
		}));
		disposables.add(addDisposableListener(closeButton, EventType.CLICK, () => close()));
		disposables.add(addDisposableListener(newButton, EventType.CLICK, () => {
			close();
			void commandService.executeCommand(ACTION_ID_NEW_CHAT);
		}));
		// A click anywhere else closes it, as a popover does.
		disposables.add(addDisposableListener(win.document, EventType.MOUSE_DOWN, e => {
			const target = e.target as Node | null;
			if (target && !popover.contains(target) && !anchor.contains(target)) {
				close();
			}
		}, true));
		disposables.add(addDisposableListener(win, EventType.RESIZE, () => position()));
		// A rename, a delete or a new conversation while it is open moves the list with it.
		disposables.add(agentSessionsService.model.onDidChangeSessions(() => render()));

		position();
		render();
		search.focus();
	});
}
