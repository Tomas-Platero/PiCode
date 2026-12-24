/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Memory: a page of what PiCode remembers for this window's projects, with the same look as the
 * Artifacts and Extensions pages. It shows the connector's own memory summary, search and filter,
 * opens each memory in its detail tab and runs the memory check in its own sub-tab.
 *
 * In the Agent layout the page takes the chat's place; in the Editor layout it is a tab, and the
 * activity bar's Memory icon opens it.
 */

import './media/picodeMemory.css';
import './media/picodePageHero.css';
import { $, addDisposableListener, append, clearNode, EventType, getWindow } from '../../../../base/browser/dom.js';
import { StandardKeyboardEvent } from '../../../../base/browser/keyboardEvent.js';
import { CancellationToken } from '../../../../base/common/cancellation.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { KeyCode } from '../../../../base/common/keyCodes.js';
import { DisposableStore, toDisposable } from '../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { localize, localize2 } from '../../../../nls.js';
import { Action2, registerAction2, MenuId, MenuRegistry } from '../../../../platform/actions/common/actions.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { ContextKeyExpr, IContextKeyService } from '../../../../platform/contextkey/common/contextkey.js';
import { IContextMenuService } from '../../../../platform/contextview/browser/contextView.js';
import { IEditorOptions } from '../../../../platform/editor/common/editor.js';
import { IHoverService } from '../../../../platform/hover/browser/hover.js';
import { SyncDescriptor } from '../../../../platform/instantiation/common/descriptors.js';
import { IInstantiationService, ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { IKeybindingService } from '../../../../platform/keybinding/common/keybinding.js';
import { IOpenerService } from '../../../../platform/opener/common/opener.js';
import { Registry } from '../../../../platform/registry/common/platform.js';
import { IStorageService } from '../../../../platform/storage/common/storage.js';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry.js';
import { IThemeService } from '../../../../platform/theme/common/themeService.js';
import { EditorPaneDescriptor, IEditorPaneRegistry } from '../../../browser/editor.js';
import { EditorPane } from '../../../browser/parts/editor/editorPane.js';
import { ViewPaneContainer } from '../../../browser/parts/views/viewPaneContainer.js';
import { IViewPaneOptions, ViewPane } from '../../../browser/parts/views/viewPane.js';
import { picodeActivityPages } from '../../../common/picodeActivityPages.js';
import { EditorExtensions, IEditorFactoryRegistry, IEditorOpenContext, IEditorSerializer } from '../../../common/editor.js';
import { EditorInput } from '../../../common/editor/editorInput.js';
import { IViewDescriptorService } from '../../../common/views.js';
import { Extensions as ViewExtensions, IViewContainersRegistry, IViewsRegistry, ViewContainerLocation } from '../../../common/views.js';
import { IEditorGroup } from '../../../services/editor/common/editorGroupsService.js';
import {
	IMemoryCheckSummary, IMemoryProject, IMemoryRow, IMemorySummary, memoryFingerprint, memoryIconHue, memoryKindOf,
} from './picodeMemoryData.js';
import { PICODE_MEMORY_EDITOR_ID, PICODE_MEMORY_INPUT_ID, PicodeMemoryInput } from './picodeMemoryInput.js';
import { currentPicodeLayout, PICODE_LAYOUT_SETTING, picodeLayoutOf } from './picodeLayoutStyle.js';
import { buildPicodeMascot } from './picodeMascot.js';
import { openPicodePage } from './picodePageBesideChat.js';
import { skeletonBlock } from './picodeSkeleton.js';

export const PICODE_SHOW_MEMORY_COMMAND_ID = 'picode.memory.show';

const MEMORY_SUMMARY_COMMAND = 'picode.memory.summary';
const MEMORY_CLEAR_SEARCH_COMMAND = 'picode.memory.clearSearch';
const MEMORY_OPEN_COMMAND = 'picode.memory.open';
const MEMORY_TOGGLE_PROJECT_COMMAND = 'picode.memory.toggleProject';
const MEMORY_SHOW_MORE_COMMAND = 'picode.memory.showMore';
const MEMORY_FILTER_COMMAND = 'picode.memory.filter';
const MEMORY_CLEAR_FILTER_COMMAND = 'picode.memory.clearFilter';
const MEMORY_COPY_COMMAND = 'picode.memory.copy';
const MEMORY_DELETE_COMMAND = 'picode.memory.delete';
const MEMORY_CHECK_COMMAND = 'picode.memory.check';
const MEMORY_CHECK_SUMMARY_COMMAND = 'picode.memory.checkSummary';
const MEMORY_UPDATE_COMMAND = 'picode.memory.updateEngine';

type MemoryTab = 'memories' | 'status' | 'tools';

/** While the page is on screen, it reads the summary again this often. */
const REFRESH_MS = 5000;

/** The name a kind of memory goes by on its badge and its chip. */
function memoryKindLabel(kind: string): string {
	switch (kind) {
		case 'decision': return localize('picode.memory.type.decision', "Decision");
		case 'session': return localize('picode.memory.type.session', "Session summary");
		case 'bugfix': return localize('picode.memory.type.bugfix', "Bug fix");
		case 'pattern': return localize('picode.memory.type.pattern', "Pattern");
		case 'preference': return localize('picode.memory.type.preference', "Preference");
		case 'learning': return localize('picode.memory.type.learning', "Learning");
		case 'discovery': return localize('picode.memory.type.discovery', "Discovery");
		case 'architecture': return localize('picode.memory.type.architecture', "Architecture");
		default: return localize('picode.memory.kind.other', "Other");
	}
}

/** The icon a row is drawn with: the connector's, except the dot it gives a kind it has no icon for. */
function memoryIcon(icon: string): ThemeIcon {
	return icon === 'circle-small-filled' ? Codicon.bookmark : ThemeIcon.fromId(icon);
}

// -- The page ------------------------------------------------------------------------------------

class PicodeMemoryEditor extends EditorPane {
	static readonly ID = PICODE_MEMORY_EDITOR_ID;

	private root!: HTMLElement;
	private statusHost!: HTMLElement;
	private tabsHost!: HTMLElement;
	private search!: HTMLInputElement;
	private chipsHost!: HTMLElement;
	private content!: HTMLElement;
	/** The project and kind the chips narrow the list to; empty means all of them. */
	private projectFilter = '';
	private kindFilter = '';
	private summary: IMemorySummary | undefined;
	private tab: MemoryTab = 'memories';
	private loaded = false;
	private lastDrawn = '';
	private checking = false;
	private checked = false;
	private checkResult: IMemoryCheckSummary | undefined;
	private readonly itemStore = this._register(new DisposableStore());
	private readonly visibleStore = this._register(new DisposableStore());

	constructor(
		group: IEditorGroup,
		@ITelemetryService telemetryService: ITelemetryService,
		@IThemeService themeService: IThemeService,
		@IStorageService storageService: IStorageService,
		@ICommandService private readonly commandService: ICommandService,
	) {
		super(PicodeMemoryEditor.ID, group, telemetryService, themeService, storageService);
	}

	protected createEditor(parent: HTMLElement): void {
		this.root = append(parent, $('.picode-memory', { tabindex: '-1' }));
		const page = append(this.root, $('.picode-memory-page.picode-page'));
		const header = append(page, $('.picode-memory-header.picode-page-hero'));
		header.appendChild(buildPicodeMascot('thinking'));
		const titles = append(header, $('.picode-memory-titles'));
		append(titles, $('h1.picode-memory-title')).textContent = localize('picode.overview.memory', "Memory");
		append(titles, $('p.picode-memory-subtitle')).textContent = localize('picode.memory.subtitle', "What PiCode remembers about your projects, kept here for you to search.");
		this.statusHost = append(titles, $('.picode-memory-status'));

		const bar = append(page, $('.picode-memory-bar'));
		this.tabsHost = append(bar, $('.picode-memory-tabs', { role: 'tablist' }));
		this.chipsHost = append(page, $('.picode-memory-chips', { role: 'toolbar' }));
		const tools = append(bar, $('.picode-memory-tools'));
		const searchBox = append(tools, $('.picode-memory-search'));
		append(searchBox, $(`span${ThemeIcon.asCSSSelector(Codicon.search)}`));
		const searchLabel = localize('picode.overview.memorySearch', "Search memories…");
		this.search = append(searchBox, $('input', { type: 'search', placeholder: searchLabel, 'aria-label': searchLabel })) as HTMLInputElement;
		this._register(addDisposableListener(this.search, EventType.INPUT, () => this.draw()));

		this.content = append(page, $('.picode-memory-content'));

		this._register(addDisposableListener(this.root, EventType.KEY_DOWN, e => {
			const event = new StandardKeyboardEvent(e);
			if (event.equals(KeyCode.Escape) && getWindow(this.root).document.activeElement !== this.search) {
				event.preventDefault();
				void this.group.closeEditor(this.input ?? undefined);
			}
		}));
	}

	override async setInput(input: EditorInput, options: IEditorOptions | undefined, context: IEditorOpenContext, token: CancellationToken): Promise<void> {
		await super.setInput(input, options, context, token);
		await this.refresh();
	}

	protected override setEditorVisible(visible: boolean): void {
		super.setEditorVisible(visible);
		this.visibleStore.clear();
		if (visible) {
			const window = getWindow(this.root);
			const timer = window.setInterval(() => void this.refresh(), REFRESH_MS);
			this.visibleStore.add(toDisposable(() => window.clearInterval(timer)));
			void this.refresh();
		}
	}

	override focus(): void {
		super.focus();
		this.search?.focus();
	}

	override layout(): void {
		// The page is a scrolling column: its own CSS sizes it.
	}

	private async refresh(): Promise<void> {
		const summary = await this.commandService.executeCommand<IMemorySummary>(MEMORY_SUMMARY_COMMAND).catch(() => undefined);
		if (summary !== undefined) {
			this.summary = summary;
		}
		this.loaded = true;
		this.draw();
	}

	private async run(command: string, ...args: unknown[]): Promise<void> {
		await this.commandService.executeCommand(command, ...args).catch(() => undefined);
		await this.refresh();
	}

	private drawTabs(): void {
		clearNode(this.tabsHost);
		const tabs: ReadonlyArray<{ id: MemoryTab; label: string }> = [
			{ id: 'memories', label: localize('picode.memory.tab.memories', "Memories") },
			{ id: 'status', label: localize('picode.memory.tab.status', "Status") },
			{ id: 'tools', label: localize('picode.memory.tab.tools', "Tools") },
		];
		for (const tab of tabs) {
			const button = append(this.tabsHost, $('button.picode-memory-tab', { type: 'button', role: 'tab', 'aria-selected': String(tab.id === this.tab) }));
			button.textContent = tab.label;
			button.classList.toggle('selected', tab.id === this.tab);
			this.itemStore.add(addDisposableListener(button, EventType.CLICK, () => {
				this.tab = tab.id;
				this.draw();
				if (tab.id === 'status' && !this.checked) {
					void this.runCheck();
				}
			}));
		}
	}

	private draw(): void {
		if (!this.content) {
			return;
		}
		const query = this.search.value.trim();
		const fingerprint = `${memoryFingerprint(this.summary)}|${this.loaded}|${this.tab}|${query}|${this.checking}|${this.checked}|${JSON.stringify(this.checkResult ?? null)}|${this.projectFilter}|${this.kindFilter}`;
		if (fingerprint === this.lastDrawn) {
			return;
		}
		this.lastDrawn = fingerprint;
		this.itemStore.clear();
		this.drawTabs();
		this.drawChips();
		// Nothing to search among the tool cards.
		this.search.parentElement!.hidden = this.tab === 'tools';
		clearNode(this.content);
		this.drawStatus();
		if (this.tab === 'tools') {
			this.drawToolsTab();
		} else if (this.tab === 'status') {
			this.drawStatusTab();
		} else {
			this.drawMemoriesTab(query);
		}
	}

	/**
	 * One row of chips under the bar: every project with its count, then every kind of memory the
	 * open projects hold. Shown while the page browses; a search has its own results and no chips.
	 */
	private drawChips(): void {
		clearNode(this.chipsHost);
		const summary = this.summary;
		const projects = summary?.projects ?? [];
		const browsing = this.tab === 'memories' && !!summary && summary.state === 'ready' && !summary.search && projects.length > 0;
		this.chipsHost.hidden = !browsing;
		if (!browsing) {
			return;
		}
		const chip = (label: string, selected: boolean, pick: () => void, icon?: string) => {
			const button = append(this.chipsHost, $('button.picode-memory-chip', { type: 'button', 'aria-pressed': String(selected) }));
			button.classList.toggle('selected', selected);
			if (icon) {
				button.style.setProperty('--picode-memory-hue', String(memoryIconHue(icon)));
				button.dataset.kind = memoryKindOf(icon);
				append(button, $(`span${ThemeIcon.asCSSSelector(memoryIcon(icon))}`));
			}
			append(button, $('span')).textContent = label;
			this.itemStore.add(addDisposableListener(button, EventType.CLICK, () => {
				pick();
				this.draw();
			}));
		};
		chip(localize('picode.memory.chip.allProjects', "All projects"), this.projectFilter === '', () => this.projectFilter = '');
		for (const project of projects) {
			chip(`${project.name} · ${project.memories}`, this.projectFilter === project.name, () => this.projectFilter = this.projectFilter === project.name ? '' : project.name);
		}
		const kinds = new Map<string, { icon: string; count: number }>();
		for (const project of projects) {
			for (const row of project.rows ?? []) {
				const kind = memoryKindOf(row.icon);
				const entry = kinds.get(kind) ?? { icon: row.icon, count: 0 };
				entry.count++;
				kinds.set(kind, entry);
			}
		}
		for (const [kind, { icon, count }] of kinds) {
			chip(`${memoryKindLabel(kind)} · ${count}`, this.kindFilter === kind, () => this.kindFilter = this.kindFilter === kind ? '' : kind, icon);
		}
	}

	private kindMatches(hit: IMemoryRow): boolean {
		return !this.kindFilter || memoryKindOf(hit.icon) === this.kindFilter;
	}

	private drawStatus(): void {
		clearNode(this.statusHost);
		const summary = this.summary;
		if (!summary || summary.state === 'loading') {
			append(this.statusHost, $('span.picode-memory-status-text')).textContent = localize('picode.overview.memoryStarting', "Memory is starting…");
			return;
		}
		if (summary.state === 'unavailable') {
			const row = append(this.statusHost, $('span.picode-memory-status-text.warn'));
			append(row, $(`span${ThemeIcon.asCSSSelector(Codicon.warning)}`));
			append(row, $('span')).textContent = localize('picode.overview.memoryDown', "Memory is not answering");
			const check = append(this.statusHost, $('button.picode-memory-link', { type: 'button' }));
			check.textContent = localize('picode.overview.memoryCheck', "Check");
			this.itemStore.add(addDisposableListener(check, EventType.CLICK, () => void this.run(MEMORY_CHECK_COMMAND)));
			return;
		}
		const heading = append(this.statusHost, $('span.picode-memory-status-text'));
		append(heading, $(`span${ThemeIcon.asCSSSelector(Codicon.database)}`));
		append(heading, $('strong')).textContent = summary.heading ?? '';
		if (summary.detail) {
			append(heading, $('span.picode-memory-status-detail')).textContent = summary.detail;
		}
		if (summary.newerEngine) {
			const update = append(this.statusHost, $('button.picode-memory-button.primary.small', { type: 'button' }));
			update.textContent = localize('picode.overview.memoryUpdate', "Update");
			this.itemStore.add(addDisposableListener(update, EventType.CLICK, () => void this.run(MEMORY_UPDATE_COMMAND)));
		}
	}

	private matches(hit: IMemoryRow, project: string, query: string): boolean {
		if (!query) {
			return true;
		}
		const needle = query.toLowerCase();
		return `${hit.title} ${hit.preview ?? ''} ${hit.when} ${project}`.toLowerCase().includes(needle);
	}

	private drawMemoriesTab(query: string): void {
		if (!this.loaded) {
			this.content.setAttribute('aria-busy', 'true');
			const grid = append(this.content, $('.picode-memory-grid'));
			for (let i = 0; i < 6; i++) {
				const card = skeletonBlock(grid, '96px');
				card.classList.add('picode-memory-skeleton');
				card.setAttribute('aria-hidden', 'true');
			}
			return;
		}
		this.content.removeAttribute('aria-busy');
		const summary = this.summary;
		if (!summary || summary.state === 'loading') {
			this.drawMessage(Codicon.loading, localize('picode.overview.memoryStarting', "Memory is starting…"));
			return;
		}
		if (summary.state === 'unavailable') {
			const row = this.drawMessage(Codicon.warning, localize('picode.overview.memoryDown', "Memory is not answering"));
			row.classList.add('attention');
			const check = append(row, $('button.picode-memory-link', { type: 'button' }));
			check.textContent = localize('picode.overview.memoryCheck', "Check");
			this.itemStore.add(addDisposableListener(check, EventType.CLICK, () => void this.run(MEMORY_CHECK_COMMAND)));
			this.drawMemoriesActions(summary);
			return;
		}

		let shown = 0;
		if (summary.search) {
			const rows = summary.search.rows.filter(hit => this.matches(hit, hit.project, query));
			shown += rows.length;
			const shelf = append(this.content, $('.picode-memory-shelf'));
			const head = append(shelf, $('.picode-memory-shelf-head'));
			const title = append(head, $('h2'));
			append(title, $(`span${ThemeIcon.asCSSSelector(Codicon.search)}`));
			append(title, $('span')).textContent = localize('picode.overview.memoryResults', "“{0}”", summary.search.query);
			append(head, $('span.picode-memory-count')).textContent = `${summary.search.total}${summary.search.capped ? '+' : ''}`;
			const clear = append(head, $('button.picode-memory-link', { type: 'button' }));
			clear.textContent = localize('picode.overview.memoryClear', "Clear");
			this.itemStore.add(addDisposableListener(clear, EventType.CLICK, () => void this.run(MEMORY_CLEAR_SEARCH_COMMAND)));
			if (rows.length > 0) {
				const grid = append(shelf, $('.picode-memory-grid', { role: 'list' }));
				rows.forEach((hit, index) => this.drawCard(grid, hit, hit.project, index, true));
			} else if (summary.search.emptyLabel || query) {
				this.drawMessage(Codicon.circleSlash, summary.search.emptyLabel ?? localize('picode.memory.empty', "No memories here yet."), shelf);
			}
			if (summary.search.moreLabel) {
				this.drawMore(shelf, summary.search.moreLabel);
			}
		} else {
			for (const project of summary.projects ?? []) {
				if (this.projectFilter && project.name !== this.projectFilter) {
					continue;
				}
				const openRows = (project.open ? project.rows ?? [] : []).filter(hit => this.kindMatches(hit));
				const rows = openRows.filter(hit => this.matches(hit, project.name, query));
				const projectMatches = !query || project.name.toLowerCase().includes(query.toLowerCase());
				if (query && !projectMatches && rows.length === 0) {
					continue;
				}
				shown += query ? Math.max(rows.length, projectMatches ? 1 : 0) : openRows.length;
				this.drawProject(project, rows, projectMatches ? query : '');
			}
		}
		this.drawMemoriesActions(summary);
		if (shown === 0 && query && !summary.search) {
			// A search with no hits says so, and clears the box in one click.
			const row = this.drawMessage(Codicon.circleSlash, localize('picode.memory.emptySearch', "No memories match “{0}”.", query));
			const clear = append(row, $('button.picode-memory-link', { type: 'button' }));
			clear.textContent = localize('picode.memory.clearSearch', "Clear search");
			this.itemStore.add(addDisposableListener(clear, EventType.CLICK, () => {
				this.search.value = '';
				this.draw();
			}));
		} else if (shown === 0 && !query && !summary.search && (this.projectFilter || this.kindFilter)) {
			// A filter that hides everything says so, and offers the way back out.
			const row = this.drawMessage(Codicon.circleSlash, localize('picode.memory.emptyFiltered', "No memories match these filters."));
			const showAll = append(row, $('button.picode-memory-link', { type: 'button' }));
			showAll.textContent = localize('picode.memory.showAll', "Show all");
			this.itemStore.add(addDisposableListener(showAll, EventType.CLICK, () => {
				this.projectFilter = '';
				this.kindFilter = '';
				this.draw();
			}));
		}
	}

	private drawProject(project: IMemoryProject, rows: readonly IMemoryRow[], query: string): void {
		const shelf = append(this.content, $('.picode-memory-shelf'));
		const head = append(shelf, $('.picode-memory-shelf-head'));
		const toggle = append(head, $('button.picode-memory-shelf-toggle', { type: 'button', 'aria-expanded': String(!!project.open) }));
		append(toggle, $(`span${ThemeIcon.asCSSSelector(project.open ? Codicon.folderOpened : Codicon.folder)}`));
		append(toggle, $('h2')).textContent = project.name;
		append(toggle, $('span.picode-memory-count')).textContent = String(project.memories);
		append(toggle, $(`span.picode-memory-chevron${ThemeIcon.asCSSSelector(Codicon.chevronRight)}`));
		this.itemStore.add(addDisposableListener(toggle, EventType.CLICK, () => void this.run(MEMORY_TOGGLE_PROJECT_COMMAND, project.name)));
		if (!project.open) {
			return;
		}
		const visible = query ? rows : (project.rows ?? []).filter(hit => this.kindMatches(hit));
		if (visible.length > 0) {
			const grid = append(shelf, $('.picode-memory-grid', { role: 'list' }));
			visible.forEach((hit, index) => this.drawCard(grid, hit, project.name, index, false));
		} else if (project.emptyLabel && !this.kindFilter) {
			this.drawMessage(Codicon.circleSlash, project.emptyLabel, shelf);
		}
		if (project.moreLabel) {
			this.drawMore(shelf, project.moreLabel, project.name);
		}
	}

	/** A card: what kind it is, its title, the start of what it says, and when. */
	private drawCard(grid: HTMLElement, hit: IMemoryRow, project: string | undefined, index: number, showProject: boolean): void {
		const card = append(grid, $('.picode-memory-card', { role: 'listitem', tabindex: '0', title: hit.title }));
		card.style.setProperty('--picode-memory-delay', `${Math.min(index, 12) * 40}ms`);
		card.style.setProperty('--picode-memory-hue', String(memoryIconHue(hit.icon)));
		card.dataset.kind = memoryKindOf(hit.icon);
		const head = append(card, $('.picode-memory-card-head'));
		const icon = append(head, $('.picode-memory-icon'));
		append(icon, $(`span${ThemeIcon.asCSSSelector(memoryIcon(hit.icon))}`));
		const names = append(head, $('.picode-memory-names'));
		append(names, $('.picode-memory-kind')).textContent = memoryKindLabel(memoryKindOf(hit.icon));
		append(names, $('.picode-memory-name')).textContent = hit.title;
		if (hit.preview) {
			append(card, $('p.picode-memory-preview')).textContent = hit.preview;
		}
		const foot = append(card, $('.picode-memory-card-foot'));
		const meta = [showProject ? project : undefined, hit.when].filter(part => !!part).join(' · ');
		append(foot, $('span.picode-memory-meta')).textContent = meta;
		// Copy and delete run the connector's own commands; they need the project the memory belongs to.
		if (project !== undefined) {
			const actions = append(foot, $('.picode-memory-card-actions'));
			const row = { id: hit.id, project, title: hit.title };
			this.cardAction(actions, Codicon.copy, localize('picode.memory.action.copy', "Copy memory"), () => void this.run(MEMORY_COPY_COMMAND, row));
			this.cardAction(actions, Codicon.trash, localize('picode.memory.action.delete', "Delete memory"), () => void this.run(MEMORY_DELETE_COMMAND, row), 'danger');
			// A button inside the card must not also open the memory the card opens.
			this.itemStore.add(addDisposableListener(actions, EventType.CLICK, e => e.stopPropagation()));
			this.itemStore.add(addDisposableListener(actions, EventType.KEY_DOWN, e => e.stopPropagation()));
		}
		const open = () => void this.commandService.executeCommand(MEMORY_OPEN_COMMAND, { id: hit.id });
		this.itemStore.add(addDisposableListener(card, EventType.CLICK, open));
		this.itemStore.add(addDisposableListener(card, EventType.KEY_DOWN, e => {
			const event = new StandardKeyboardEvent(e);
			if (event.equals(KeyCode.Enter) || event.equals(KeyCode.Space)) {
				event.preventDefault();
				open();
			}
		}));
	}

	private cardAction(parent: HTMLElement, icon: ThemeIcon, label: string, run: () => void, tone?: 'danger'): void {
		const button = append(parent, $('button.picode-memory-card-action', { type: 'button', 'aria-label': label, title: label }));
		if (tone) {
			button.classList.add(tone);
		}
		append(button, $(`span${ThemeIcon.asCSSSelector(icon)}`));
		this.itemStore.add(addDisposableListener(button, EventType.CLICK, run));
	}

	private drawMore(parent: HTMLElement, label: string, project?: string): void {
		const more = append(parent, $('.picode-memory-more'));
		const button = append(more, $('button.picode-memory-link', { type: 'button' }));
		button.textContent = label;
		this.itemStore.add(addDisposableListener(button, EventType.CLICK, () => void this.run(MEMORY_SHOW_MORE_COMMAND, project)));
	}

	private drawMemoriesActions(summary: IMemorySummary): void {
		const actions = append(this.content, $('.picode-memory-actions'));
		const action = (icon: ThemeIcon, label: string, run: () => void, detail?: string) => {
			const button = append(actions, $('button.picode-memory-button.secondary', { type: 'button' }));
			append(button, $(`span${ThemeIcon.asCSSSelector(icon)}`));
			append(button, $('span')).textContent = label;
			if (detail) {
				append(button, $('span.detail')).textContent = detail;
			}
			this.itemStore.add(addDisposableListener(button, EventType.CLICK, run));
			return button;
		};
		// The search box above is the one search: no second button here.
		if (summary.filter) {
			const filter = action(Codicon.filter, summary.filter.label, () => void this.run(MEMORY_FILTER_COMMAND), summary.filter.detail);
			if (summary.filter.clearLabel) {
				const clear = append(filter, $('button.picode-memory-link', { type: 'button' }));
				clear.textContent = summary.filter.clearLabel;
				this.itemStore.add(addDisposableListener(clear, EventType.CLICK, e => { e.stopPropagation(); void this.run(MEMORY_CLEAR_FILTER_COMMAND); }));
			}
		}
	}

	/** What memory is, how to use it, and the two chores the engine can do for the person. */
	private drawToolsTab(): void {
		const section = (icon: ThemeIcon, title: string, text: string, ...actions: { label: string; command: string }[]) => {
			const card = append(this.content, $('.picode-memory-check'));
			const heading = append(append(card, $('.picode-memory-check-head')), $('h2'));
			append(heading, $(`span${ThemeIcon.asCSSSelector(icon)}`));
			append(heading, $('span')).textContent = title;
			append(card, $('p.picode-memory-help-text')).textContent = text;
			if (actions.length === 0) {
				return;
			}
			const row = append(card, $('.picode-memory-help-actions'));
			for (const action of actions) {
				const button = append(row, $('button.picode-memory-button', { type: 'button' }));
				button.textContent = action.label;
				this.itemStore.add(addDisposableListener(button, EventType.CLICK, () => void this.run(action.command)));
			}
		};
		section(Codicon.database, localize('picode.memory.help.what', "What PiCode remembers"),
			localize('picode.memory.help.whatText', "Decisions, fixes and preferences from your chats, grouped by project. It stays on this computer, and other agents you use here can read it too."));
		section(Codicon.commentDiscussion, localize('picode.memory.help.ask', "Asking it to remember"),
			localize('picode.memory.help.askText', "Say it in the chat: “remember that we release on Fridays”. To get it back, ask “what did we decide about releases?”."));
		section(Codicon.save, localize('picode.memory.help.copy', "Backup copy"),
			localize('picode.memory.help.copyText', "Save every memory to a file, or bring a copy back. Restoring never deletes what you have."),
			{ label: localize('picode.memory.help.export', "Save a copy…"), command: 'picode.memory.export' },
			{ label: localize('picode.memory.help.import', "Restore a copy…"), command: 'picode.memory.import' });
		section(Codicon.combine, localize('picode.memory.help.tidy', "The same project twice"),
			localize('picode.memory.help.tidyText', "If a project shows up under two names, you can merge them. You see the names before anything changes."),
			{ label: localize('picode.memory.help.tidyAction', "Look for duplicates"), command: 'picode.memory.tidyProjects' });
		section(Codicon.pulse, localize('picode.memory.help.fail', "If something fails"),
			localize('picode.memory.help.failText', "The check looks at your memory and tells you what it finds, without changing anything."),
			{ label: localize('picodePrefMemoryCheck', "Check memory"), command: MEMORY_CHECK_COMMAND },
			{ label: localize('picode.memory.help.restart', "Restart memory"), command: 'picode.memory.restart' });
	}

	private drawStatusTab(): void {
		const card = append(this.content, $('.picode-memory-check'));
		const head = append(card, $('.picode-memory-check-head'));
		const title = append(head, $('h2'));
		append(title, $(`span${ThemeIcon.asCSSSelector(Codicon.pulse)}`));
		append(title, $('span')).textContent = localize('picode.memory.health', "Memory health");
		const button = append(head, $('button.picode-memory-button.primary', { type: 'button' }));
		button.textContent = localize('picodePrefMemoryCheck', "Check memory");
		button.toggleAttribute('disabled', this.checking);
		this.itemStore.add(addDisposableListener(button, EventType.CLICK, () => void this.runCheck()));

		const result = append(card, $('.picode-memory-check-result'));
		if (this.checking) {
			result.classList.add('checking');
			const row = append(result, $('.picode-memory-scan'));
			const orb = append(row, $('.picode-memory-orb.busy'));
			append(orb, $(`span${ThemeIcon.asCSSSelector(Codicon.database)}`));
			append(row, $('span')).textContent = localize('picodeSetMemoryChecking', 'Checking your memory…');
			return;
		}
		if (!this.checked) {
			return;
		}
		if (!this.checkResult) {
			result.classList.add('warn');
			const row = append(result, $('.picode-memory-check-head'));
			append(row, $(`span${ThemeIcon.asCSSSelector(Codicon.warning)}`));
			append(row, $('span')).textContent = localize('picodeSetMemoryNoAnswer', "The memory isn't answering right now. Try again in a moment.");
			return;
		}
		const summary = this.checkResult;
		result.classList.add(summary.healthy ? 'ok' : 'warn');
		const heading = append(result, $('.picode-memory-scan'));
		const orb = append(heading, $('.picode-memory-orb'));
		append(orb, $(`span${ThemeIcon.asCSSSelector(summary.healthy ? Codicon.check : Codicon.warning)}`));
		const text = append(heading, $('.picode-memory-check-text'));
		append(text, $('strong')).textContent = summary.headline;
		append(text, $('span')).textContent = summary.passed === 1
			? localize('picodeSetMemoryPassedOne', "1 check passed.")
			: localize('picodeSetMemoryPassed', "{0} checks passed.", summary.passed);
		for (const issue of summary.issues) {
			const item = append(result, $('.picode-memory-check-issue'));
			append(item, $(`span${ThemeIcon.asCSSSelector(issue.severity === 'error' ? Codicon.error : Codicon.warning)}`));
			const body = append(item, $('.picode-memory-check-text'));
			append(body, $('strong')).textContent = issue.title;
			if (issue.detail) {
				append(body, $('span')).textContent = issue.detail;
			}
		}
	}

	private async runCheck(): Promise<void> {
		if (this.checking) {
			return;
		}
		this.checking = true;
		this.draw();
		const result = await this.commandService.executeCommand<IMemoryCheckSummary | undefined>(MEMORY_CHECK_SUMMARY_COMMAND).catch(() => undefined);
		this.checkResult = result;
		this.checking = false;
		this.checked = true;
		this.draw();
	}

	private drawMessage(icon: ThemeIcon, text: string, parent = this.content): HTMLElement {
		const row = append(parent, $('.picode-memory-message', { role: 'listitem' }));
		append(row, $(`span${ThemeIcon.asCSSSelector(icon)}`));
		append(row, $('span')).textContent = text;
		return row;
	}
}

/** Behind the activity bar icon: one button to the page. */
class PicodeMemoryLauncherView extends ViewPane {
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
	) {
		super(options, keybindingService, contextMenuService, configurationService, contextKeyService, viewDescriptorService, instantiationService, openerService, themeService, hoverService);
	}

	protected override renderBody(parent: HTMLElement): void {
		super.renderBody(parent);
		const button = append(append(parent, $('.picode-memory-launcher')), $('button.picode-memory-button.primary', { type: 'button' }));
		button.textContent = localize('picode.memory.launch', "Open Memory");
		this._register(addDisposableListener(button, EventType.CLICK, () => void this.commandService.executeCommand(PICODE_SHOW_MEMORY_COMMAND_ID)));
	}
}

// -- Registration --------------------------------------------------------------------------------

Registry.as<IEditorPaneRegistry>(EditorExtensions.EditorPane).registerEditorPane(
	EditorPaneDescriptor.create(PicodeMemoryEditor, PICODE_MEMORY_EDITOR_ID, localize('picode.overview.memory', "Memory")),
	// SAFETY: the registry never builds the input itself; the command and the serializer do.
	[new SyncDescriptor(PicodeMemoryInput as unknown as { new(): PicodeMemoryInput })]
);

class PicodeMemoryInputSerializer implements IEditorSerializer {
	canSerialize(editorInput: EditorInput): boolean {
		// In the Agent layout this page takes the chat's place and closes when a session opens; it
		// is not a tab of that layout.
		return editorInput instanceof PicodeMemoryInput && currentPicodeLayout() !== 'agent';
	}
	serialize(): string {
		return '{}';
	}
	deserialize(): PicodeMemoryInput {
		return new PicodeMemoryInput();
	}
}
Registry.as<IEditorFactoryRegistry>(EditorExtensions.EditorFactory).registerEditorSerializer(PICODE_MEMORY_INPUT_ID, PicodeMemoryInputSerializer);

registerAction2(class extends Action2 {
	constructor() {
		super({
			id: PICODE_SHOW_MEMORY_COMMAND_ID,
			title: localize2('picode.memory.command', "Show Memory"),
			category: localize2('picode.category', "PiCode"),
			icon: Codicon.database,
			f1: true,
		});
	}
	run(accessor: ServicesAccessor): Promise<void> {
		return openPicodePage(accessor, PicodeMemoryInput, () => new PicodeMemoryInput());
	}
});

// The Editor layout's activity bar gets a Memory icon; clicking it opens the page.
const MEMORY_CONTAINER_ID = 'workbench.view.picodeMemory';
const MEMORY_VIEW_ID = 'picode.memory.launcher';
const editorLayoutOnly = ContextKeyExpr.equals(`config.${PICODE_LAYOUT_SETTING}`, 'editor');

const memoryContainer = Registry.as<IViewContainersRegistry>(ViewExtensions.ViewContainersRegistry).registerViewContainer({
	id: MEMORY_CONTAINER_ID,
	title: localize2('picode.overview.memory', "Memory"),
	icon: Codicon.database,
	ctorDescriptor: new SyncDescriptor(ViewPaneContainer, [MEMORY_CONTAINER_ID, { mergeViewWithContainerWhenSingleView: true }]),
	storageId: MEMORY_CONTAINER_ID,
	hideIfEmpty: true,
	// After Artifacts.
	order: 6,
}, ViewContainerLocation.Sidebar, { doNotRegisterOpenCommand: true });

Registry.as<IViewsRegistry>(ViewExtensions.ViewsRegistry).registerViews([{
	id: MEMORY_VIEW_ID,
	name: localize2('picode.overview.memory', "Memory"),
	containerIcon: Codicon.database,
	ctorDescriptor: new SyncDescriptor(PicodeMemoryLauncherView),
	canToggleVisibility: false,
	canMoveView: false,
	when: editorLayoutOnly,
}], memoryContainer);

picodeActivityPages.set(MEMORY_CONTAINER_ID, {
	commandId: PICODE_SHOW_MEMORY_COMMAND_ID,
	applies: configurationService => picodeLayoutOf(configurationService) === 'editor',
	shows: editor => editor instanceof PicodeMemoryInput,
});

MenuRegistry.appendMenuItem(MenuId.MenubarViewMenu, {
	group: '3_views',
	command: { id: PICODE_SHOW_MEMORY_COMMAND_ID, title: localize({ key: 'picodeMiMemory', comment: ['&& denotes a mnemonic'] }, "&&Memory") },
	order: 7,
});
