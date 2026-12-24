/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The Extensions page: discover, install and update VS Code extensions, with the same look as the
 * Artifacts page. It is a view over the workbench's own extension services, so installing, trust
 * questions, dependencies and updates behave exactly as in the classic Extensions view.
 *
 * In the Agent layout the page takes the chat's place; in the Editor layout it is a tab, and the
 * activity bar's Extensions icon opens it.
 */

import './media/picodeExtensions.css';
import './media/picodePageHero.css';
import { drawPicodePageStats } from './picodePageHero.js';
import { $, addDisposableListener, append, clearNode, EventType, getWindow } from '../../../../base/browser/dom.js';
import { StandardKeyboardEvent } from '../../../../base/browser/keyboardEvent.js';
import { IAction, Separator, toAction } from '../../../../base/common/actions.js';
import { RunOnceScheduler } from '../../../../base/common/async.js';
import { CancellationTokenSource } from '../../../../base/common/cancellation.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { isCancellationError } from '../../../../base/common/errors.js';
import { KeyCode, KeyMod } from '../../../../base/common/keyCodes.js';
import { DisposableStore, toDisposable } from '../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { localize, localize2 } from '../../../../nls.js';
import { buildPicodeMascot } from './picodeMascot.js';
import { Action2, registerAction2 } from '../../../../platform/actions/common/actions.js';
import { KeybindingWeight, KeybindingsRegistry } from '../../../../platform/keybinding/common/keybindingsRegistry.js';
import { IClipboardService } from '../../../../platform/clipboard/common/clipboardService.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IContextMenuService } from '../../../../platform/contextview/browser/contextView.js';
import { IEditorOptions } from '../../../../platform/editor/common/editor.js';
import { IExtensionGalleryService, SortBy } from '../../../../platform/extensionManagement/common/extensionManagement.js';
import { areSameExtensions } from '../../../../platform/extensionManagement/common/extensionManagementUtil.js';
import { ExtensionType } from '../../../../platform/extensions/common/extensions.js';
import { SyncDescriptor } from '../../../../platform/instantiation/common/descriptors.js';
import { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { INotificationService } from '../../../../platform/notification/common/notification.js';
import { Registry } from '../../../../platform/registry/common/platform.js';
import { IStorageService } from '../../../../platform/storage/common/storage.js';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry.js';
import { IThemeService } from '../../../../platform/theme/common/themeService.js';
import { EditorPaneDescriptor, IEditorPaneRegistry } from '../../../browser/editor.js';
import { EditorPane } from '../../../browser/parts/editor/editorPane.js';
import { picodeActivityPages } from '../../../common/picodeActivityPages.js';
import { EditorExtensions, IEditorFactoryRegistry, IEditorOpenContext, IEditorSerializer } from '../../../common/editor.js';
import { EditorInput } from '../../../common/editor/editorInput.js';
import { IEditorGroup } from '../../../services/editor/common/editorGroupsService.js';
import { EnablementState, IWorkbenchExtensionEnablementService } from '../../../services/extensionManagement/common/extensionManagement.js';
import { ExtensionRuntimeActionType, ExtensionState, IExtension, IExtensionsWorkbenchService, VIEWLET_ID } from '../../extensions/common/extensions.js';
import { IViewsService } from '../../../services/views/common/viewsService.js';
import {
	galleryText, letterHue, matchingInstalled, PicodeExtensionsSort, PicodeExtensionsTab, shortCount,
} from './picodeExtensionsData.js';
import { PICODE_EXTENSIONS_EDITOR_ID, PICODE_EXTENSIONS_INPUT_ID, PicodeExtensionsInput } from './picodeExtensionsInput.js';
import { currentPicodeLayout, picodeLayoutOf } from './picodeLayoutStyle.js';
import { openPicodePage } from './picodePageBesideChat.js';
import { skeletonBlock } from './picodeSkeleton.js';

export const PICODE_SHOW_EXTENSIONS_COMMAND_ID = 'picode.extensions.show';

const PAGE_SIZE = 24;
const SEARCH_DELAY_MS = 300;

/** The gallery's categories people look for most, named for what they do. */
const CATEGORIES: ReadonlyArray<{ readonly id: string; readonly emoji: string; readonly label: () => string }> = [
	{ id: 'Themes', emoji: '🎨', label: () => localize('picode.extensions.category.themes', "Themes") },
	{ id: 'Programming Languages', emoji: '💬', label: () => localize('picode.extensions.category.languages', "Programming languages") },
	{ id: 'AI', emoji: '🤖', label: () => localize('picode.extensions.category.ai', "AI") },
	{ id: 'Linters', emoji: '🔍', label: () => localize('picode.extensions.category.linters', "Linters") },
	{ id: 'Formatters', emoji: '🧹', label: () => localize('picode.extensions.category.formatters', "Formatters") },
	{ id: 'SCM Providers', emoji: '🌿', label: () => localize('picode.extensions.category.git', "Git and source control") },
	{ id: 'Debuggers', emoji: '🐞', label: () => localize('picode.extensions.category.debuggers', "Debuggers") },
	{ id: 'Testing', emoji: '🧪', label: () => localize('picode.extensions.category.testing', "Testing") },
	{ id: 'Snippets', emoji: '✂️', label: () => localize('picode.extensions.category.snippets', "Snippets") },
	{ id: 'Keymaps', emoji: '⌨️', label: () => localize('picode.extensions.category.keymaps', "Keyboard shortcuts") },
	{ id: 'Language Packs', emoji: '🌍', label: () => localize('picode.extensions.category.languagePacks', "Display languages") },
];

/** The shelves of the front page: the most installed overall, then of the busiest categories. */
const SHELVES: ReadonlyArray<{ readonly category: string | undefined; readonly size: number }> = [
	{ category: undefined, size: 9 },
	{ category: 'Themes', size: 6 },
	{ category: 'Programming Languages', size: 6 },
	{ category: 'AI', size: 6 },
];

const SORTS: ReadonlyArray<{ readonly id: PicodeExtensionsSort; readonly by: SortBy; readonly label: () => string }> = [
	{ id: 'installs', by: SortBy.InstallCount, label: () => localize('picode.extensions.sort.installs', "Most installed") },
	{ id: 'rating', by: SortBy.WeightedRating, label: () => localize('picode.extensions.sort.rating', "Top rated") },
	{ id: 'updated', by: SortBy.LastUpdatedDate, label: () => localize('picode.extensions.sort.updated', "Recently updated") },
	{ id: 'name', by: SortBy.Title, label: () => localize('picode.extensions.sort.name', "Name") },
];

/** What a gallery question answered: the extensions so far, how many there are, and how to get more. */
interface IListing {
	readonly extensions: IExtension[];
	readonly total: number;
	nextPage(): Promise<IExtension[]>;
}

class PicodeExtensionsEditor extends EditorPane {
	static readonly ID = PICODE_EXTENSIONS_EDITOR_ID;

	private root!: HTMLElement;
	private content!: HTMLElement;
	private tabsHost!: HTMLElement;
	private statsHost!: HTMLElement;
	private chipsHost!: HTMLElement;
	private sortSelect!: HTMLSelectElement;
	private search!: HTMLInputElement;
	private tab: PicodeExtensionsTab = 'discover';
	private category: string | undefined;
	private sort: PicodeExtensionsSort = 'installs';
	/** Gallery answers by question, kept while the page lives so going back is instant. */
	private readonly listings = new Map<string, IListing | 'loading' | 'failed'>();
	private readonly busy = new Set<string>();
	private lastDrawn = '';
	private loadingMore = false;
	private readonly cardStore = this._register(new DisposableStore());
	private readonly requests = this._register(new DisposableStore());
	private readonly redraw = this._register(new RunOnceScheduler(() => this.draw(), 80));
	private readonly searching = this._register(new RunOnceScheduler(() => this.draw(), SEARCH_DELAY_MS));

	constructor(
		group: IEditorGroup,
		@ITelemetryService telemetryService: ITelemetryService,
		@IThemeService themeService: IThemeService,
		@IStorageService storageService: IStorageService,
		@IExtensionsWorkbenchService private readonly extensionsService: IExtensionsWorkbenchService,
		@IExtensionGalleryService private readonly galleryService: IExtensionGalleryService,
		@IWorkbenchExtensionEnablementService private readonly enablementService: IWorkbenchExtensionEnablementService,
		@ICommandService private readonly commandService: ICommandService,
		@IContextMenuService private readonly contextMenuService: IContextMenuService,
		@IClipboardService private readonly clipboardService: IClipboardService,
		@INotificationService private readonly notificationService: INotificationService,
		@IViewsService private readonly viewsService: IViewsService,
	) {
		super(PicodeExtensionsEditor.ID, group, telemetryService, themeService, storageService);
		this._register(this.extensionsService.onChange(() => this.redraw.schedule()));
		this._register(this.enablementService.onEnablementChanged(() => this.redraw.schedule()));
	}

	protected createEditor(parent: HTMLElement): void {
		this.root = append(parent, $('.picode-extensions', { tabindex: '-1' }));
		const page = append(this.root, $('.picode-extensions-page.picode-page'));
		const header = append(page, $('.picode-extensions-header.picode-page-hero'));
		header.appendChild(buildPicodeMascot('extensions'));
		const titles = append(header, $('div.picode-extensions-titles'));
		append(titles, $('h1.picode-extensions-title')).textContent = localize('picode.extensions.title', "Extensions");
		append(titles, $('p.picode-extensions-subtitle')).textContent = localize('picode.extensions.subtitle', "Add themes, languages and tools to PiCode.");
		this.statsHost = append(header, $('.picode-page-stats'));
		const more = append(header, $('button.picode-extensions-icon-button', { type: 'button', title: localize('picode.extensions.moreOptions', "More options"), 'aria-label': localize('picode.extensions.moreOptions', "More options") }));
		append(more, $(`span${ThemeIcon.asCSSSelector(Codicon.ellipsis)}`));
		this._register(addDisposableListener(more, EventType.CLICK, () => this.contextMenuService.showContextMenu({
			getAnchor: () => more,
			getActions: () => [
				toAction({ id: 'check', label: localize('picode.extensions.checkUpdates', "Check for updates"), run: () => this.extensionsService.checkForUpdates() }),
				toAction({ id: 'vsix', label: localize('picode.extensions.vsix', "Install from a file (VSIX)…"), run: () => this.commandService.executeCommand('workbench.extensions.action.installVSIX') }),
				toAction({ id: 'classic', label: localize('picode.extensions.classic', "Open the classic Extensions view"), run: () => this.viewsService.openViewContainer(VIEWLET_ID, true) }),
			],
		})));

		const bar = append(page, $('.picode-extensions-bar'));
		this.tabsHost = append(bar, $('.picode-extensions-tabs', { role: 'tablist' }));
		const tools = append(bar, $('.picode-extensions-tools'));
		const searchBox = append(tools, $('.picode-extensions-search'));
		append(searchBox, $(`span${ThemeIcon.asCSSSelector(Codicon.search)}`));
		const searchLabel = localize('picode.extensions.search', "Search extensions");
		this.search = append(searchBox, $('input', { type: 'search', placeholder: searchLabel, 'aria-label': searchLabel })) as HTMLInputElement;
		this._register(addDisposableListener(this.search, EventType.INPUT, () => this.searching.schedule()));
		this.sortSelect = append(tools, $('select.picode-extensions-sort', { 'aria-label': localize('picode.extensions.sortBy', "Sort by") })) as HTMLSelectElement;
		for (const sort of SORTS) {
			append(this.sortSelect, $('option', { value: sort.id })).textContent = sort.label();
		}
		this._register(addDisposableListener(this.sortSelect, EventType.CHANGE, () => {
			this.sort = this.sortSelect.value as PicodeExtensionsSort;
			this.draw();
		}));

		this.chipsHost = append(page, $('.picode-extensions-chips'));
		this.content = append(page, $('.picode-extensions-content'));

		this._register(addDisposableListener(this.root, EventType.KEY_DOWN, e => {
			const event = new StandardKeyboardEvent(e);
			if (event.equals(KeyCode.Escape) && getWindow(this.root).document.activeElement !== this.search) {
				event.preventDefault();
				void this.group.closeEditor(this.input ?? undefined);
			}
		}));
		this.drawTabs();
		this.drawChips();
	}

	override async setInput(input: EditorInput, options: IEditorOptions | undefined, context: IEditorOpenContext, token: import('../../../../base/common/cancellation.js').CancellationToken): Promise<void> {
		await super.setInput(input, options, context, token);
		this.draw();
		// Installed ones are there once the workbench has read them; asking the gallery for newer
		// versions can take a while, and the page redraws on its own when the answer lands.
		void this.extensionsService.whenInitialized.then(async () => {
			this.redraw.schedule();
			await this.extensionsService.checkForUpdates().catch(() => undefined);
			this.redraw.schedule();
		});
	}

	override focus(): void {
		super.focus();
		this.search?.focus();
	}

	override layout(): void {
		// The page is a scrolling column: its own CSS sizes it.
	}

	// -- The installed ones ----------------------------------------------------------------------

	/** What the person installed: PiCode's own built-in extensions are part of the editor. */
	private userExtensions(): IExtension[] {
		return this.extensionsService.installed.filter(extension => extension.type === ExtensionType.User);
	}

	private outdated(): IExtension[] {
		return this.extensionsService.outdated.filter(extension => extension.type === ExtensionType.User);
	}

	/** The installed copy of a gallery extension, which is the one whose state is current. */
	private current(extension: IExtension): IExtension {
		return this.extensionsService.local.find(known => areSameExtensions(known.identifier, extension.identifier)) ?? extension;
	}

	// -- Tabs, chips -----------------------------------------------------------------------------

	private drawTabs(): void {
		clearNode(this.tabsHost);
		const updates = this.outdated().length;
		const tabs: ReadonlyArray<{ id: PicodeExtensionsTab; label: string; count?: number }> = [
			{ id: 'discover', label: localize('picode.extensions.tab.discover', "Discover") },
			{ id: 'installed', label: localize('picode.extensions.tab.installed', "Installed"), count: this.userExtensions().length },
			{ id: 'updates', label: localize('picode.extensions.tab.updates', "Updates"), count: updates },
		];
		for (const tab of tabs) {
			const button = append(this.tabsHost, $('button.picode-extensions-tab', { type: 'button', role: 'tab', 'aria-selected': String(tab.id === this.tab) }));
			append(button, $('span')).textContent = tab.label;
			if (tab.count) {
				const count = append(button, $('span.count'));
				count.textContent = String(tab.count);
				count.classList.toggle('attention', tab.id === 'updates');
			}
			button.classList.toggle('selected', tab.id === this.tab);
			this.cardStore.add(addDisposableListener(button, EventType.CLICK, () => this.show(tab.id, this.category)));
		}
	}

	private show(tab: PicodeExtensionsTab, category: string | undefined): void {
		this.tab = tab;
		this.category = category;
		this.drawChips();
		this.draw();
		this.root.scrollTop = 0;
	}

	private drawChips(): void {
		clearNode(this.chipsHost);
		const chip = (label: string, category: string | undefined, emoji: string) => {
			const button = append(this.chipsHost, $('button.picode-extensions-chip', { type: 'button', 'aria-pressed': String(this.category === category) }));
			button.classList.toggle('selected', this.category === category);
			append(button, $('span.emoji', { 'aria-hidden': 'true' })).textContent = emoji;
			append(button, $('span')).textContent = label;
			this._register(addDisposableListener(button, EventType.CLICK, () => this.show(this.tab, category)));
		};
		chip(localize('picode.extensions.category.all', "Everything"), undefined, '✨');
		for (const category of CATEGORIES) {
			chip(category.label(), category.id, category.emoji);
		}
	}

	// -- The gallery -----------------------------------------------------------------------------

	private listing(text: string, sortBy: SortBy | undefined, pageSize: number): IListing | 'loading' | 'failed' {
		const key = JSON.stringify([text, sortBy, pageSize]);
		const known = this.listings.get(key);
		if (known) {
			return known;
		}
		this.listings.set(key, 'loading');
		const source = new CancellationTokenSource();
		this.requests.add(toDisposable(() => source.dispose(true)));
		this.extensionsService.queryGallery({ text, sortBy, pageSize }, source.token).then(pager => {
			let page = 0;
			const extensions = [...pager.firstPage];
			this.listings.set(key, {
				extensions,
				total: pager.total,
				nextPage: async () => {
					const next = await pager.getPage(++page, source.token);
					extensions.push(...next);
					return next;
				},
			});
			this.lastDrawn = '';
			this.redraw.schedule();
		}, error => {
			if (!isCancellationError(error)) {
				this.listings.set(key, 'failed');
				this.lastDrawn = '';
				this.redraw.schedule();
			}
		});
		return 'loading';
	}

	// -- Drawing ---------------------------------------------------------------------------------

	private draw(): void {
		if (!this.content) {
			return;
		}
		const updates = this.outdated().length;
		drawPicodePageStats(this.statsHost, [
			{ value: this.userExtensions().length, label: localize('picode.extensions.statInstalled', "Installed") },
			{ value: updates, label: localize('picode.extensions.statUpdates', "Updates"), ok: updates === 0 },
		]);
		const query = this.search.value.trim();
		const home = this.tab === 'discover' && !query && !this.category;
		const lists = this.tab !== 'discover' ? [] : home
			? SHELVES.map(shelf => this.listing(galleryText('', shelf.category), SortBy.InstallCount, shelf.size))
			// Words are answered by relevance unless another order was picked.
			: [this.listing(galleryText(query, this.category), query && this.sort === 'installs' ? undefined : SORTS.find(sort => sort.id === this.sort)!.by, PAGE_SIZE)];
		this.sortSelect.style.display = this.tab === 'discover' && !home ? '' : 'none';

		// Extension events arrive in bursts: nothing is redrawn when nothing shown changed, so a
		// menu or a hover is never pulled out from under the pointer.
		const state = (extension: IExtension) => [extension.identifier.id, extension.state, extension.outdated, extension.enablementState, extension.runtimeState?.action, extension.latestVersion];
		const fingerprint = JSON.stringify([
			this.tab, this.category, query, this.sort, [...this.busy], this.loadingMore,
			this.extensionsService.local.map(state),
			lists.map(list => typeof list === 'string' ? list : list.extensions.length),
		]);
		if (fingerprint === this.lastDrawn) {
			return;
		}
		this.lastDrawn = fingerprint;
		this.cardStore.clear();
		this.drawTabs();
		clearNode(this.content);

		if (this.tab === 'installed') {
			this.drawInstalled(query);
		} else if (this.tab === 'updates') {
			this.drawUpdates(query);
		} else if (!this.galleryService.isEnabled()) {
			this.drawEmpty('🔌', localize('picode.extensions.noStore', "The store isn’t available"), localize('picode.extensions.noStoreHint', "You can still install extensions from a file, in the menu above."));
		} else if (home) {
			this.drawHome(lists);
		} else {
			this.drawResults(lists[0]);
		}
	}

	private drawHome(lists: ReadonlyArray<IListing | 'loading' | 'failed'>): void {
		const updates = this.outdated().length;
		if (updates > 0) {
			const banner = append(this.content, $('.picode-extensions-banner'));
			append(banner, $(`span${ThemeIcon.asCSSSelector(Codicon.cloudDownload)}`));
			append(banner, $('span.text')).textContent = updates === 1
				? localize('picode.extensions.oneUpdate', "1 extension has a new version")
				: localize('picode.extensions.manyUpdates', "{0} extensions have a new version", updates);
			this.button(banner, localize('picode.extensions.seeUpdates', "See updates"), 'secondary', () => this.show('updates', undefined));
			this.button(banner, localize('picode.extensions.updateAll', "Update all"), 'primary', () => this.updateAll());
		}
		if (lists.every(list => list === 'failed')) {
			this.drawFailed();
			return;
		}
		SHELVES.forEach((shelf, index) => {
			const list = lists[index];
			if (list === 'failed' || typeof list !== 'string' && list.extensions.length === 0) {
				return;
			}
			const heading = append(this.content, $('.picode-extensions-shelf'));
			append(heading, $('h2')).textContent = shelf.category
				? CATEGORIES.find(category => category.id === shelf.category)!.label()
				: localize('picode.extensions.popular', "Popular");
			if (shelf.category) {
				const all = append(heading, $('button.picode-extensions-link', { type: 'button' }));
				all.textContent = localize('picode.extensions.seeAll', "See all");
				this.cardStore.add(addDisposableListener(all, EventType.CLICK, () => this.show('discover', shelf.category)));
			}
			const grid = append(this.content, $('.picode-extensions-grid', { role: 'list' }));
			if (list === 'loading') {
				this.drawSkeleton(grid, shelf.size);
			} else {
				list.extensions.slice(0, shelf.size).forEach(extension => this.drawCard(grid, extension));
			}
		});
	}

	private drawResults(list: IListing | 'loading' | 'failed'): void {
		if (list === 'failed') {
			this.drawFailed();
			return;
		}
		if (list !== 'loading' && list.extensions.length === 0) {
			this.drawNothing();
			return;
		}
		const grid = append(this.content, $('.picode-extensions-grid', { role: 'list' }));
		if (list === 'loading') {
			this.drawSkeleton(grid, 9);
			return;
		}
		list.extensions.forEach(extension => this.drawCard(grid, extension));
		if (list.extensions.length < list.total) {
			const more = append(this.content, $('.picode-extensions-more'));
			const button = this.button(more, localize('picode.extensions.showMore', "Show more"), 'secondary', async () => {
				this.loadingMore = true;
				this.draw();
				try {
					await list.nextPage();
				} catch (error) {
					this.report(error, localize('picode.extensions.moreFailed', "PiCode couldn’t load more extensions. Check your connection and try again."));
				} finally {
					this.loadingMore = false;
					this.draw();
				}
			});
			button.disabled = this.loadingMore;
		}
	}

	private drawInstalled(query: string): void {
		const installed = this.userExtensions();
		if (installed.length === 0) {
			this.drawEmpty('🧩', localize('picode.extensions.noneInstalled', "No extensions yet"), localize('picode.extensions.noneInstalledHint', "The ones you install will show up here."),
				{ label: localize('picode.extensions.discover', "Discover extensions"), run: () => this.show('discover', undefined) });
			return;
		}
		this.drawLocal(installed, query);
	}

	private drawUpdates(query: string): void {
		const outdated = this.outdated();
		if (outdated.length === 0) {
			this.drawEmpty('✅', localize('picode.extensions.upToDate', "Everything is up to date"), localize('picode.extensions.upToDateHint', "When an extension has a new version, you’ll see it here."),
				{ label: localize('picode.extensions.checkUpdates', "Check for updates"), run: () => this.extensionsService.checkForUpdates() });
			return;
		}
		const bar = append(this.content, $('.picode-extensions-more.top'));
		this.button(bar, localize('picode.extensions.updateAll', "Update all"), 'primary', () => this.updateAll());
		this.drawLocal(outdated, query);
	}

	private drawLocal(extensions: IExtension[], query: string): void {
		const matching = matchingInstalled(extensions, extension => ({
			id: extension.identifier.id,
			displayName: extension.displayName,
			publisher: extension.publisherDisplayName,
			description: extension.description,
			categories: extension.categories,
		}), query, this.category);
		if (matching.length === 0) {
			this.drawNothing();
			return;
		}
		const grid = append(this.content, $('.picode-extensions-grid', { role: 'list' }));
		matching.forEach(extension => this.drawCard(grid, extension));
	}

	private drawNothing(): void {
		this.drawEmpty('🔎', localize('picode.extensions.noMatch', "Nothing matches that"), localize('picode.extensions.noMatchHint', "Try another word or show everything."));
	}

	private drawFailed(): void {
		this.drawEmpty('📡', localize('picode.extensions.offline', "The store didn’t answer"), localize('picode.extensions.offlineHint', "Check your connection and try again."), {
			label: localize('picode.extensions.retry', "Try again"),
			run: () => {
				this.listings.clear();
				this.lastDrawn = '';
				this.draw();
			},
		});
	}

	private drawEmpty(emoji: string, title: string, hint: string, action?: { label: string; run: () => unknown }): void {
		const empty = append(this.content, $('.picode-extensions-empty'));
		append(empty, $('.emoji', { 'aria-hidden': 'true' })).textContent = emoji;
		append(empty, $('h2')).textContent = title;
		append(empty, $('p')).textContent = hint;
		if (action) {
			this.button(empty, action.label, 'primary', action.run);
		}
	}

	private drawSkeleton(grid: HTMLElement, count: number): void {
		grid.setAttribute('aria-busy', 'true');
		for (let i = 0; i < count; i++) {
			const card = skeletonBlock(grid, '132px');
			card.classList.add('picode-extensions-skeleton');
			card.setAttribute('aria-hidden', 'true');
		}
	}

	private button(parent: HTMLElement, label: string, kind: 'primary' | 'secondary', run: () => unknown): HTMLButtonElement {
		const button = append(parent, $(`button.picode-extensions-button.${kind}`, { type: 'button' })) as HTMLButtonElement;
		button.textContent = label;
		this.cardStore.add(addDisposableListener(button, EventType.CLICK, e => {
			e.stopPropagation();
			void run();
		}));
		return button;
	}

	private drawCard(grid: HTMLElement, listed: IExtension): void {
		const extension = this.current(listed);
		const card = append(grid, $('.picode-extensions-card', { role: 'listitem', tabindex: '0' }));
		const disabled = extension.state === ExtensionState.Installed && !this.enablementService.isEnabledEnablementState(extension.enablementState);
		card.classList.toggle('disabled', disabled);

		const head = append(card, $('.picode-extensions-card-head'));
		this.drawIcon(append(head, $('.picode-extensions-icon')), listed);
		const names = append(head, $('.picode-extensions-names'));
		append(names, $('.picode-extensions-name')).textContent = listed.displayName;
		const publisher = append(names, $('.picode-extensions-publisher'));
		append(publisher, $('span')).textContent = listed.publisherDisplayName;
		if (listed.publisherDomain?.verified) {
			append(publisher, $(`span.verified${ThemeIcon.asCSSSelector(Codicon.verifiedFilled)}`, { title: localize('picode.extensions.verified', "Verified publisher") }));
		}
		const more = append(head, $('button.picode-extensions-icon-button', { type: 'button', title: localize('picode.extensions.moreActions', "More actions"), 'aria-label': localize('picode.extensions.moreActions', "More actions") }));
		append(more, $(`span${ThemeIcon.asCSSSelector(Codicon.ellipsis)}`));

		append(card, $('.picode-extensions-description')).textContent = listed.description;

		const foot = append(card, $('.picode-extensions-foot'));
		const stats = append(foot, $('.picode-extensions-stats'));
		if (listed.installCount) {
			const installs = append(stats, $('span', { title: localize('picode.extensions.installs', "Installs") }));
			append(installs, $(`span${ThemeIcon.asCSSSelector(Codicon.cloudDownload)}`));
			append(installs, $('span')).textContent = shortCount(listed.installCount);
		}
		if (listed.rating) {
			const rating = append(stats, $('span', { title: localize('picode.extensions.rating', "Rating") }));
			append(rating, $(`span${ThemeIcon.asCSSSelector(Codicon.starFull)}`));
			append(rating, $('span')).textContent = listed.rating.toFixed(1);
		}
		if (disabled) {
			append(stats, $('span.off')).textContent = localize('picode.extensions.off', "Turned off");
		}
		this.drawState(foot, extension);

		const open = () => void this.extensionsService.open(extension).catch(error => this.report(error, localize('picode.extensions.openFailed', "PiCode couldn’t open that extension. Try again in a moment.")));
		const menu = (anchor: HTMLElement | { x: number; y: number }) => this.contextMenuService.showContextMenu({
			getAnchor: () => anchor,
			getActions: () => this.actionsFor(extension, open),
		});
		this.cardStore.add(addDisposableListener(card, EventType.CLICK, open));
		this.cardStore.add(addDisposableListener(card, EventType.KEY_DOWN, e => {
			const event = new StandardKeyboardEvent(e);
			if (e.target === card && (event.equals(KeyCode.Enter) || event.equals(KeyCode.Space))) {
				event.preventDefault();
				open();
			}
		}));
		this.cardStore.add(addDisposableListener(card, EventType.CONTEXT_MENU, e => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }); }));
		this.cardStore.add(addDisposableListener(more, EventType.CLICK, e => { e.stopPropagation(); menu(more); }));
	}

	/** The extension's picture, its second address if the first fails, and its initial if both do. */
	private drawIcon(host: HTMLElement, extension: IExtension): void {
		const letter = () => {
			clearNode(host);
			host.classList.add('letter');
			host.style.setProperty('--picode-extensions-hue', String(letterHue(extension.identifier.id)));
			host.textContent = extension.displayName.trim().charAt(0).toUpperCase();
		};
		if (!extension.iconUrl) {
			letter();
			return;
		}
		const image = append(host, $('img', { alt: '', draggable: 'false', loading: 'lazy' })) as HTMLImageElement;
		let fallback = extension.iconUrlFallback;
		this.cardStore.add(addDisposableListener(image, EventType.ERROR, () => {
			if (fallback) {
				image.src = fallback;
				fallback = undefined;
			} else {
				letter();
			}
		}));
		image.src = extension.iconUrl;
	}

	/** The one thing to do with the extension right now, as a button or a word. */
	private drawState(foot: HTMLElement, extension: IExtension): void {
		const working = (label: string) => {
			const state = append(foot, $('span.picode-extensions-working'));
			append(state, $(`span${ThemeIcon.asCSSSelector(ThemeIcon.modify(Codicon.loading, 'spin'))}`));
			append(state, $('span')).textContent = label;
		};
		const id = extension.identifier.id.toLowerCase();
		if (extension.state === ExtensionState.Uninstalling) {
			working(localize('picode.extensions.uninstalling', "Uninstalling…"));
		} else if (extension.state === ExtensionState.Installing) {
			working(localize('picode.extensions.installing', "Installing…"));
		} else if (this.busy.has(id)) {
			working(localize('picode.extensions.working', "Working…"));
		} else if (extension.outdated && extension.state === ExtensionState.Installed) {
			this.button(foot, localize('picode.extensions.update', "Update"), 'primary', () => this.install(extension));
		} else if (extension.runtimeState?.action === ExtensionRuntimeActionType.RestartExtensions) {
			this.button(foot, localize('picode.extensions.restart', "Restart to finish"), 'secondary', () => this.extensionsService.updateRunningExtensions());
		} else if (extension.runtimeState?.action === ExtensionRuntimeActionType.ReloadWindow) {
			this.button(foot, localize('picode.extensions.reload', "Reload to finish"), 'secondary', () => this.commandService.executeCommand('workbench.action.reloadWindow'));
		} else if (extension.state === ExtensionState.Installed) {
			const state = append(foot, $('span.picode-extensions-installed'));
			append(state, $(`span${ThemeIcon.asCSSSelector(Codicon.check)}`));
			append(state, $('span')).textContent = localize('picode.extensions.installed', "Installed");
		} else {
			this.button(foot, localize('picode.extensions.install', "Install"), 'primary', () => this.install(extension));
		}
	}

	private actionsFor(extension: IExtension, open: () => void): IAction[] {
		const actions: IAction[] = [toAction({ id: 'details', label: localize('picode.extensions.details', "Details"), run: open })];
		if (extension.state === ExtensionState.Installed && extension.local) {
			const enabled = this.enablementService.isEnabledEnablementState(extension.enablementState);
			actions.push(
				toAction({
					id: 'enable',
					label: enabled ? localize('picode.extensions.turnOff', "Turn off") : localize('picode.extensions.turnOn', "Turn on"),
					run: () => this.act(extension, () => this.extensionsService.setEnablement(extension, enabled ? EnablementState.DisabledGlobally : EnablementState.EnabledGlobally)),
				}),
				toAction({ id: 'uninstall', label: localize('picode.extensions.uninstall', "Uninstall"), run: () => this.act(extension, () => this.extensionsService.uninstall(extension)) }),
			);
		}
		actions.push(
			new Separator(),
			toAction({ id: 'copy', label: localize('picode.extensions.copyId', "Copy extension ID"), run: () => this.clipboardService.writeText(extension.identifier.id) }),
		);
		return actions;
	}

	// -- Actions ---------------------------------------------------------------------------------

	private install(extension: IExtension): Promise<void> {
		return this.act(extension, () => this.extensionsService.install(extension));
	}

	private async updateAll(): Promise<void> {
		await Promise.all(this.outdated().map(extension => this.install(extension)));
	}

	/** One action on one extension at a time, shown on its card while it runs. */
	private async act(extension: IExtension, run: () => Promise<unknown>): Promise<void> {
		const id = extension.identifier.id.toLowerCase();
		if (this.busy.has(id)) {
			return;
		}
		this.busy.add(id);
		this.draw();
		try {
			await run();
		} catch (error) {
			this.report(error, localize('picode.extensions.actionFailed', "PiCode couldn’t finish that with {0}. Try again in a moment.", extension.displayName));
		} finally {
			this.busy.delete(id);
			this.draw();
		}
	}

	/** Saying no to a question the editor asked is not a failure. */
	private report(error: unknown, message: string): void {
		if (!isCancellationError(error)) {
			this.notificationService.warn(message);
		}
	}
}

// -- Registration --------------------------------------------------------------------------------

Registry.as<IEditorPaneRegistry>(EditorExtensions.EditorPane).registerEditorPane(
	EditorPaneDescriptor.create(PicodeExtensionsEditor, PICODE_EXTENSIONS_EDITOR_ID, localize('picode.extensions.title', "Extensions")),
	// SAFETY: the registry never builds the input itself; the command and the serializer do.
	[new SyncDescriptor(PicodeExtensionsInput as unknown as { new(): PicodeExtensionsInput })]
);

class PicodeExtensionsInputSerializer implements IEditorSerializer {
	canSerialize(editorInput: EditorInput): boolean {
		// In the Agent layout this page takes the chat's place and closes when a session opens; it
		// is not a tab of that layout. Restoring it on the next start put it beside the chat in a
		// state the layout never has, so it is not written down at all and opens again from its
		// own command or the Customization menu.
		return editorInput instanceof PicodeExtensionsInput && currentPicodeLayout() !== 'agent';
	}
	serialize(): string {
		return '{}';
	}
	deserialize(): PicodeExtensionsInput {
		return new PicodeExtensionsInput();
	}
}
Registry.as<IEditorFactoryRegistry>(EditorExtensions.EditorFactory).registerEditorSerializer(PICODE_EXTENSIONS_INPUT_ID, PicodeExtensionsInputSerializer);

registerAction2(class extends Action2 {
	constructor() {
		super({
			id: PICODE_SHOW_EXTENSIONS_COMMAND_ID,
			title: localize2('picode.extensions.command', "Show Extensions"),
			category: localize2('picode.category', "PiCode"),
			icon: Codicon.extensions,
			f1: true,
		});
	}
	run(accessor: ServicesAccessor): Promise<void> {
		return openPicodePage(accessor, PicodeExtensionsInput, () => new PicodeExtensionsInput());
	}
});

// The Editor layout's Extensions icon opens this page, and so does Ctrl+Shift+X everywhere: the
// classic view stays only for the page's own menu. One above the workbench's own weight, so it
// wins over the classic Extensions view's default keybinding.
KeybindingsRegistry.registerKeybindingRule({
	id: PICODE_SHOW_EXTENSIONS_COMMAND_ID,
	weight: KeybindingWeight.WorkbenchContrib + 1,
	when: undefined,
	primary: KeyMod.CtrlCmd | KeyMod.Shift | KeyCode.KeyX,
});

picodeActivityPages.set(VIEWLET_ID, {
	commandId: PICODE_SHOW_EXTENSIONS_COMMAND_ID,
	applies: configurationService => picodeLayoutOf(configurationService) === 'editor',
	shows: editor => editor instanceof PicodeExtensionsInput,
});
