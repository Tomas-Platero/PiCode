/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { VIEWLET_ID as SEARCH_VIEWLET_ID } from '../../../services/search/common/search.js';
import { picodeActivityPages } from '../../../common/picodeActivityPages.js';
import { picodeLayoutOf } from './picodeLayoutStyle.js';
import { $, addDisposableListener, append, clearNode, EventType, getWindow } from '../../../../base/browser/dom.js';
import { StandardKeyboardEvent } from '../../../../base/browser/keyboardEvent.js';
import { disposableTimeout } from '../../../../base/common/async.js';
import { CancellationTokenSource } from '../../../../base/common/cancellation.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { isCancellationError, onUnexpectedError } from '../../../../base/common/errors.js';
import { Emitter, Event } from '../../../../base/common/event.js';
import { KeyCode, KeyMod } from '../../../../base/common/keyCodes.js';
import { DisposableStore, IDisposable, MutableDisposable, toDisposable } from '../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { localize, localize2 } from '../../../../nls.js';
import { Action2, registerAction2 } from '../../../../platform/actions/common/actions.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IInstantiationService, ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { KeybindingWeight } from '../../../../platform/keybinding/common/keybindingsRegistry.js';
import { IWorkbenchLayoutService } from '../../../services/layout/browser/layoutService.js';
import { ACTION_ID_NEW_CHAT } from '../../chat/browser/actions/chatActions.js';
import { AgentSessionsSorting, RETIRED_SESSION_PROVIDERS } from '../../chat/browser/agentSessions/agentSessionsFilter.js';
import { IAgentSession } from '../../chat/browser/agentSessions/agentSessionsModel.js';
import { openSession } from '../../chat/browser/agentSessions/agentSessionsOpener.js';
import { IAgentSessionsService } from '../../chat/browser/agentSessions/agentSessionsService.js';
import { groupAgentSessionsByDate, sessionDateFromNow } from '../../chat/browser/agentSessions/agentSessionsViewer.js';
import { ChatSessionStatus } from '../../chat/common/chatSessionsService.js';
import { PICODE_SHOW_ARTIFACTS_COMMAND_ID } from './picodeArtifacts.js';
import { PICODE_SHOW_CONNECTORS_COMMAND_ID } from './picodeConnectors.js';
import { PICODE_SHOW_STORE_COMMAND_ID } from './picodeStore.js';
import { buildPicodeMascot } from './picodeMascot.js';
import { createPicodeSearchSources, IPicodeSearchEntry, PicodeSearchCategory } from './picodeSearchSources.js';
import { PICODE_SHOW_MEMORY_COMMAND_ID } from './picodeMemory.js';

/**
 * PiCode's search, the same in both layouts: a window in the middle of the screen, over a dimmed
 * workbench, for conversations, files and actions, narrowed with the filter chips. It is also the
 * History of the Editor layout's chat. Arrows move, Tab changes filter, Enter opens, Escape closes.
 *
 * It is its own small window rather than the quick input, which drops from the top of the window
 * and reads as the command palette.
 */
export const PICODE_AGENT_SEARCH_COMMAND_ID = 'picode.agent.search';

/** The editor's page for agents, skills, MCP servers and models (the chat's own gear opened it). */
export const PICODE_CUSTOMIZATION_COMMAND_ID = 'aiCustomization.openManagementEditor';

export const PICODE_AGENT_SEARCH_ICON: ThemeIcon = Codicon.search;
export const PICODE_CUSTOMIZATION_ICON: ThemeIcon = Codicon.settingsGear;

export type PicodeSearchFilter = 'all' | 'waiting' | PicodeSearchCategory;

/** How many of each kind "All" shows before the person picks one, and how many a kind lists alone. */
const ALL_LIMIT = 5;
const KIND_LIMIT = 60;
/** The text in files and the memory are searched from this many letters on. */
const DEEP_FROM = 2;

/** The resources open as tabs in a window, so the search can mark them. */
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

/** The chats open as tabs, in every window of this one. */
export function openChatTabs(): string[] {
	return [...openTabsByWindow.values()].flatMap(provider => [...provider()]);
}

/** When the session last moved: its last answer, else its last question, else its start. */
export function lastActivity(session: IAgentSession): number {
	return session.timing.lastRequestEnded ?? session.timing.lastRequestStarted ?? session.timing.created;
}

/** Waiting on the person: a question pending, still running, or an answer not yet read. */
export function needsAttention(session: IAgentSession): boolean {
	return session.status === ChatSessionStatus.NeedsInput || session.status === ChatSessionStatus.InProgress || !session.isRead();
}

/**
 * A conversation the person would recognise: not archived, and not the editor's own record of a
 * chat (the `Local` provider), which the sessions list hides too because PiCode's transcript
 * already stands for it. Without this every chat showed up twice.
 */
export function isListedSession(session: IAgentSession): boolean {
	return !session.isArchived() && !RETIRED_SESSION_PROVIDERS.includes(session.providerType);
}

/** The conversations to offer, most recently active first. */
export function listOpenSessions(agentSessionsService: IAgentSessionsService): IAgentSession[] {
	return agentSessionsService.model.sessions
		.filter(isListedSession)
		.sort((a, b) => lastActivity(b) - lastActivity(a));
}

export interface IPicodeSearchModel extends IDisposable {
	readonly filters: readonly { readonly id: PicodeSearchFilter; readonly label: string; readonly icon: ThemeIcon }[];
	readonly newSession: IPicodeSearchEntry;
	/** What is being searched for, as it was typed. */
	readonly query: string;
	readonly filter: PicodeSearchFilter;
	/** Some answers are still on their way. */
	readonly pending: boolean;
	/** The list is different: another search, more answers, or a conversation that changed. */
	readonly onDidChange: Event<void>;
	search(query: string, filter: PicodeSearchFilter): void;
	entries(): IPicodeSearchEntry[];
	/** How many there are of a kind, for the kinds that are counted. */
	count(filter: PicodeSearchFilter): number | undefined;
	/** What to say in place of an empty list. */
	emptyMessage(): string;
}

/** The search itself, without a window: PiCode's own draws it, and so does the box over other programs. */
export function createPicodeSearchModel(accessor: ServicesAccessor): IPicodeSearchModel {
	const agentSessionsService = accessor.get(IAgentSessionsService);
	const commandService = accessor.get(ICommandService);
	const instantiationService = accessor.get(IInstantiationService);
	const windowId = getWindow(accessor.get(IWorkbenchLayoutService).activeContainer).vscodeWindowId;
	const sources = instantiationService.invokeFunction(createPicodeSearchSources);
	const attentionLabel = localize('picode.agent.search.attention', "Needs attention");
	const sessionsLabel = localize('picode.search.chats', "Sessions");
	const actionsLabel = localize('picode.agent.search.actions', "Actions");

	const store = new DisposableStore();
	const changed = store.add(new Emitter<void>());
	let typed = '';
	let filter: PicodeSearchFilter = 'all';
	/** What came back from the searches that take a moment: files, the text in them, and memory. */
	let found: Partial<Record<'files' | 'text' | 'memory', IPicodeSearchEntry[]>> = {};
	let pending = 0;
	const searchDelay = store.add(new MutableDisposable());
	let search: CancellationTokenSource | undefined;
	store.add(toDisposable(() => search?.cancel()));
	// A rename, a delete or a new conversation while it is open moves the list with it.
	store.add(agentSessionsService.model.onDidChangeSessions(() => changed.fire()));

	const action = (icon: ThemeIcon, label: string, id: string, ...args: unknown[]): IPicodeSearchEntry => ({
		section: actionsLabel,
		icon,
		label,
		preview: () => ({ title: label }),
		run: () => void commandService.executeCommand(id, ...args),
	});
	const newSession = action(Codicon.add, localize('picode.agent.search.new', "New session"), ACTION_ID_NEW_CHAT);
	const actions: IPicodeSearchEntry[] = [
		newSession,
		action(PICODE_CUSTOMIZATION_ICON, localize('picode.agent.search.customization', "Customization"), PICODE_CUSTOMIZATION_COMMAND_ID, 'chatAgent'),
		action(Codicon.database, localize('picode.sessions.memory', "Memory"), PICODE_SHOW_MEMORY_COMMAND_ID),
		action(Codicon.library, localize('picode.sessions.artifacts', "Library"), PICODE_SHOW_ARTIFACTS_COMMAND_ID),
		action(Codicon.extensions, localize('picode.sessions.store', "Store"), PICODE_SHOW_STORE_COMMAND_ID),
		action(Codicon.plug, localize('picode.sessions.connectors', "Connectors"), PICODE_SHOW_CONNECTORS_COMMAND_ID),
		action(Codicon.settings, localize('picode.search.settings', "Settings"), 'workbench.action.openSettings'),
		action(Codicon.layout, localize('picode.search.layout', "Switch layout"), 'picode.appearance.switchLayout'),
	];

	const filters = ([
		['all', localize('picode.search.all', "All"), Codicon.searchFuzzy],
		['waiting', localize('picode.search.waiting', "Waiting"), Codicon.bell],
		['sessions', sessionsLabel, Codicon.commentDiscussion],
		['files', localize('picode.search.files', "Files"), Codicon.files],
		['text', localize('picode.search.text', "In files"), Codicon.symbolString],
		['commands', localize('picode.search.commands', "Commands"), Codicon.terminal],
		['settings', localize('picode.search.settings', "Settings"), Codicon.settings],
		['memory', localize('picode.sessions.memory', "Memory"), Codicon.database],
	] as [PicodeSearchFilter, string, ThemeIcon][]).map(([id, label, icon]) => ({ id, label, icon }));

	/** Everything a session can be found by: its title, and its description when it has one. */
	const textOf = (session: IAgentSession): string => [session.label, session.description, session.tooltip]
		.filter(part => typeof part === 'string').join(' ').toLowerCase();

	const sessionEntry = (session: IAgentSession, section: string, openTabs: ReadonlySet<string>): IPicodeSearchEntry => {
		const when = sessionDateFromNow(lastActivity(session), true);
		return {
			section,
			icon: session.status === ChatSessionStatus.InProgress ? Codicon.loading : Codicon.commentDiscussion,
			label: session.label,
			detail: when,
			open: openTabs.has(session.resource.toString()),
			preview: () => ({ title: session.label, meta: when, body: typeof session.description === 'string' ? session.description : undefined }),
			run: () => void instantiationService.invokeFunction(openSession, session),
		};
	};

	const collect = (query: string): IPicodeSearchEntry[] => {
		const openTabs = openTabsByWindow.get(windowId)?.() ?? new Set<string>();
		const sessions = listOpenSessions(agentSessionsService);
		const matching = sessions.filter(session => textOf(session).includes(query));
		const waiting = matching.filter(needsAttention).map(session => sessionEntry(session, attentionLabel, openTabs));
		const others = matching.filter(session => !needsAttention(session));
		const files = query ? found.files ?? [] : sources.recentFiles();
		switch (filter) {
			case 'waiting':
				return waiting;
			case 'sessions':
				return [...waiting, ...[...groupAgentSessionsByDate(others, AgentSessionsSorting.Updated).values()]
					.flatMap(group => group.sessions.map(session => sessionEntry(session, group.label, openTabs)))];
			case 'files':
				return files.slice(0, KIND_LIMIT);
			case 'text':
				return found.text ?? [];
			case 'commands':
				return sources.commands(query, KIND_LIMIT);
			case 'settings':
				return sources.settings(query, KIND_LIMIT);
			case 'memory':
				return found.memory ?? [];
			default:
				if (!query) {
					return [...waiting.slice(0, ALL_LIMIT), ...others.slice(0, ALL_LIMIT).map(session => sessionEntry(session, sessionsLabel, openTabs)), ...files.slice(0, ALL_LIMIT), ...actions];
				}
				return [
					...waiting.slice(0, ALL_LIMIT),
					...others.slice(0, ALL_LIMIT).map(session => sessionEntry(session, sessionsLabel, openTabs)),
					...files.slice(0, ALL_LIMIT),
					...(found.text ?? []).slice(0, ALL_LIMIT),
					...actions.filter(entry => entry.label.toLowerCase().includes(query)),
					...sources.commands(query, ALL_LIMIT),
					...sources.settings(query, ALL_LIMIT),
					...(found.memory ?? []).slice(0, ALL_LIMIT),
				];
		}
	};

	/** Asks again for what takes a moment. */
	const searchSlow = () => {
		search?.cancel();
		found = {};
		pending = 0;
		searchDelay.clear();
		const query = typed.trim();
		if (!query) {
			return;
		}
		const source = search = new CancellationTokenSource();
		const all = filter === 'all';
		const deep = query.length >= DEEP_FROM;
		const jobs: ['files' | 'text' | 'memory', () => Promise<IPicodeSearchEntry[]>][] = [];
		if (all || filter === 'files') {
			jobs.push(['files', () => sources.files(query, all ? ALL_LIMIT : KIND_LIMIT, source.token)]);
		}
		if (deep && (all || filter === 'text')) {
			jobs.push(['text', () => sources.text(query, all ? ALL_LIMIT : KIND_LIMIT, source.token)]);
		}
		if (deep && (all || filter === 'memory')) {
			jobs.push(['memory', () => sources.memory(query, all ? ALL_LIMIT : KIND_LIMIT)]);
		}
		pending = jobs.length;
		searchDelay.value = disposableTimeout(() => {
			for (const [kind, job] of jobs) {
				job().catch(error => {
					if (!isCancellationError(error)) {
						onUnexpectedError(error);
					}
					return [];
				}).then(entries => {
					if (!source.token.isCancellationRequested && !store.isDisposed) {
						found[kind] = entries;
						pending--;
						changed.fire();
					}
				});
			}
		}, 180);
	};

	return {
		filters,
		newSession,
		get query() { return typed; },
		get filter() { return filter; },
		get pending() { return pending > 0; },
		onDidChange: changed.event,
		search: (nextQuery, nextFilter) => {
			typed = nextQuery;
			filter = nextFilter;
			searchSlow();
			changed.fire();
		},
		entries: () => collect(typed.trim().toLowerCase()),
		count: id => id === 'sessions' ? listOpenSessions(agentSessionsService).length
			: id === 'waiting' ? listOpenSessions(agentSessionsService).filter(needsAttention).length : undefined,
		emptyMessage: () => (filter === 'text' || filter === 'memory') && typed.trim().length < DEEP_FROM
			? localize('picode.search.type', "Type a word to search")
			: pending > 0 ? localize('picode.search.looking', "Looking…") : localize('picode.search.none', "Nothing matches"),
		dispose: () => store.dispose(),
	};
}

/** The one search window open, so asking again closes it. */
let openSearch: { readonly filter: PicodeSearchFilter; close(): void } | undefined;

export function showPicodeSearch(accessor: ServicesAccessor, initialFilter: PicodeSearchFilter = 'all'): void {
	const layoutService = accessor.get(IWorkbenchLayoutService);
	const instantiationService = accessor.get(IInstantiationService);

	if (openSearch) {
		const same = openSearch.filter === initialFilter;
		openSearch.close();
		if (same) {
			return;
		}
	}

	const disposables = new DisposableStore();
	const close = () => disposables.dispose();
	const model = disposables.add(instantiationService.invokeFunction(createPicodeSearchModel));

	// The window: a dimmed backdrop that closes it, and the card in the middle.
	const backdrop = append(layoutService.activeContainer, $('.picode-search-backdrop'));
	disposables.add({ dispose: () => backdrop.remove() });
	const card = append(backdrop, $('.picode-search', { role: 'dialog', 'aria-label': localize('picode.agent.search.title', "Search") }));
	const header = append(card, $('.picode-search-header'));
	append(header, $(`span.picode-search-header-icon${ThemeIcon.asCSSSelector(Codicon.search)}`));
	const input = append(header, $('input.picode-search-input', { type: 'text', spellcheck: 'false', placeholder: localize('picode.search.placeholder', "Search sessions, files, commands and settings") })) as HTMLInputElement;
	const closeButton = append(header, $(`button.picode-search-close${ThemeIcon.asCSSSelector(Codicon.close)}`, { type: 'button', title: localize('picode.agent.search.close', "Close") }));
	const body = append(card, $('.picode-search-body'));
	const filterBar = append(body, $('.picode-search-filters', { role: 'tablist' }));
	const results = append(body, $('.picode-search-results.show-file-icons', { role: 'listbox' }));
	const preview = append(body, $('.picode-search-preview'));
	const footer = append(card, $('.picode-search-footer'));
	const newButton = append(footer, $('button.picode-search-new', { type: 'button' }));
	append(newButton, $(`span${ThemeIcon.asCSSSelector(Codicon.add)}`));
	append(newButton, $('span')).textContent = localize('picode.sessions.new', "New session");
	for (const [label, key] of [[localize('picode.search.filterHint', "Filter"), 'Tab'], [localize('picode.agent.search.moveHint', "Move"), '↑ ↓'], [localize('picode.agent.search.openHint', "Open"), '↵'], [localize('picode.agent.search.closeHint', "Close"), 'Esc']]) {
		const hint = append(footer, $('span.picode-search-hint'));
		hint.textContent = `${label} `;
		append(hint, $('kbd')).textContent = key;
	}

	let filter = initialFilter;
	let shown: IPicodeSearchEntry[] = [];
	let rows: HTMLElement[] = [];
	let active = 0;
	let previewed = 0;
	const rowDisposables = disposables.add(new DisposableStore());
	const previewDisposables = disposables.add(new DisposableStore());
	const filters = model.filters.map(({ id, label, icon }) => {
		const button = append(filterBar, $('button.picode-search-filter', { type: 'button', role: 'tab' }));
		append(button, $(`span${ThemeIcon.asCSSSelector(icon)}`));
		append(button, $('span')).textContent = label;
		const count = model.count(id) === undefined ? undefined : append(button, $('span.picode-search-filter-count'));
		disposables.add(addDisposableListener(button, EventType.CLICK, () => {
			setFilter(id);
			input.focus();
		}));
		return { id, button, count };
	});
	const mascot = filterBar.appendChild(buildPicodeMascot('searching'));

	/** The label with what was typed marked in it. */
	const appendLabel = (parent: HTMLElement, label: string, query: string) => {
		const at = query ? label.toLowerCase().indexOf(query) : -1;
		if (at < 0) {
			parent.textContent = label;
			return;
		}
		append(parent, $('span')).textContent = label.slice(0, at);
		append(parent, $('mark')).textContent = label.slice(at, at + query.length);
		append(parent, $('span')).textContent = label.slice(at + query.length);
	};

	const run = (entry: IPicodeSearchEntry) => {
		close();
		entry.run();
	};

	const showPreview = async () => {
		const entry = shown[active];
		const turn = ++previewed;
		const content = entry && await entry.preview();
		if (turn !== previewed || disposables.isDisposed) {
			return;
		}
		previewDisposables.clear();
		clearNode(preview);
		if (!entry || !content) {
			return;
		}
		append(preview, $('.picode-search-preview-title')).textContent = content.title;
		if (content.meta) {
			append(preview, $('.picode-search-preview-meta')).textContent = content.meta;
		}
		if (content.body) {
			const text = append(preview, $('.picode-search-preview-body'));
			text.classList.toggle('code', !!content.code);
			text.textContent = content.body;
		}
		const open = append(preview, $('button.picode-search-preview-open', { type: 'button' }));
		open.textContent = localize('picode.agent.search.openHint', "Open");
		previewDisposables.add(addDisposableListener(open, EventType.CLICK, () => run(entry)));
	};

	const select = (index: number) => {
		rows[active]?.classList.remove('active');
		active = index;
		rows[active]?.classList.add('active');
		rows[active]?.scrollIntoView({ block: 'nearest' });
		showPreview().catch(onUnexpectedError);
	};

	const render = () => {
		const query = input.value.trim().toLowerCase();
		for (const item of filters) {
			item.button.classList.toggle('active', item.id === filter);
			item.button.setAttribute('aria-selected', String(item.id === filter));
			if (item.count) {
				item.count.textContent = String(model.count(item.id));
			}
		}
		mascot.classList.toggle('busy', model.pending);
		shown = model.entries();
		active = Math.min(active, Math.max(0, shown.length - 1));
		rows = [];
		rowDisposables.clear();
		clearNode(results);
		if (shown.length === 0) {
			append(results, $('.picode-search-empty')).textContent = model.emptyMessage();
		}
		let section: string | undefined;
		shown.forEach((entry, index) => {
			if (entry.section !== section) {
				section = entry.section;
				append(results, $('.picode-search-section')).textContent = section;
			}
			const row = append(results, $('.picode-search-row', { role: 'option' }));
			rows.push(row);
			if (entry.iconClasses) {
				append(row, $('span.picode-search-row-icon.monaco-icon-label')).classList.add(...entry.iconClasses);
			} else {
				append(row, $(`span.picode-search-row-icon${ThemeIcon.asCSSSelector(entry.icon)}`));
			}
			appendLabel(append(row, $('span.picode-search-row-label')), entry.label, query);
			if (entry.open) {
				const label = localize('picode.chat.history.openInTab', "Already open in a tab");
				append(row, $('span.picode-search-row-open', { title: label, 'aria-label': label }));
			}
			if (entry.detail) {
				append(row, $('span.picode-search-row-detail')).textContent = entry.detail;
			}
			rowDisposables.add(addDisposableListener(row, EventType.MOUSE_MOVE, () => {
				if (active !== index) {
					select(index);
				}
			}));
			rowDisposables.add(addDisposableListener(row, EventType.CLICK, () => run(entry)));
		});
		select(active);
	};

	const setFilter = (next: PicodeSearchFilter) => {
		filter = next;
		active = 0;
		openSearch = { filter, close };
		model.search(input.value, filter);
	};

	disposables.add(addDisposableListener(input, EventType.INPUT, () => {
		active = 0;
		model.search(input.value, filter);
	}));
	disposables.add(addDisposableListener(card, EventType.KEY_DOWN, e => {
		const event = new StandardKeyboardEvent(e);
		if (event.equals(KeyCode.Escape)) {
			event.preventDefault();
			event.stopPropagation();
			close();
		} else if (event.equals(KeyCode.Tab) || event.equals(KeyMod.Shift | KeyCode.Tab)) {
			event.preventDefault();
			const step = event.shiftKey ? filters.length - 1 : 1;
			setFilter(filters[(filters.findIndex(f => f.id === filter) + step) % filters.length].id);
			input.focus();
		} else if (event.equals(KeyCode.DownArrow) && shown.length > 0) {
			event.preventDefault();
			select((active + 1) % shown.length);
		} else if (event.equals(KeyCode.UpArrow) && shown.length > 0) {
			event.preventDefault();
			select((active - 1 + shown.length) % shown.length);
		} else if (event.equals(KeyCode.Enter) && shown[active]) {
			event.preventDefault();
			run(shown[active]);
		}
	}));
	disposables.add(addDisposableListener(backdrop, EventType.MOUSE_DOWN, e => {
		if (e.target === backdrop) {
			close();
		}
	}));
	disposables.add(addDisposableListener(closeButton, EventType.CLICK, close));
	disposables.add(addDisposableListener(newButton, EventType.CLICK, () => run(model.newSession)));
	disposables.add(model.onDidChange(render));
	disposables.add(toDisposable(() => openSearch = undefined));

	setFilter(filter);
	input.focus();
}

registerAction2(class PicodeAgentSearchAction extends Action2 {
	constructor() {
		super({
			id: PICODE_AGENT_SEARCH_COMMAND_ID,
			title: localize2('picode.search.command', "Search Everything"),
			category: localize2('picode.category', "PiCode"),
			icon: Codicon.search,
			f1: true,
			// The same keys open it from any program (`SEARCH_ANYWHERE_DEFAULT_SHORTCUT`).
			keybinding: { weight: KeybindingWeight.WorkbenchContrib, primary: KeyMod.Alt | KeyMod.Shift | KeyCode.KeyK },
		});
	}

	run(accessor: ServicesAccessor): void {
		showPicodeSearch(accessor);
	}
});

// The Editor layout's Search icon opens this window too; the text search view keeps its shortcut.
picodeActivityPages.set(SEARCH_VIEWLET_ID, {
	commandId: PICODE_AGENT_SEARCH_COMMAND_ID,
	applies: configurationService => picodeLayoutOf(configurationService) === 'editor',
});
