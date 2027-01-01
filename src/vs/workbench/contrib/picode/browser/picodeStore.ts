/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The Store: apps, skills, packages for the agent, extensions and themes in one page. What is put in
 * front is in `picodeStoreData.ts`; where each piece comes from and how it is installed, in
 * `picodeStoreSources.ts`. Here it is only drawn.
 *
 * In the Agent layout the page takes the chat's place; in the Editor layout it is a tab, and the
 * activity bar's Extensions icon opens it. It took the Extensions page's place, whose ids it keeps
 * so shortcuts and saved windows still work.
 */

import './media/picodeStore.css';
import './media/picodePageHero.css';
import { $, addDisposableListener, append, clearNode, EventType, getWindow } from '../../../../base/browser/dom.js';
import { StandardKeyboardEvent } from '../../../../base/browser/keyboardEvent.js';
import { IAction, Separator, toAction } from '../../../../base/common/actions.js';
import { RunOnceScheduler } from '../../../../base/common/async.js';
import { CancellationToken } from '../../../../base/common/cancellation.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { KeyCode, KeyMod } from '../../../../base/common/keyCodes.js';
import { Disposable, DisposableStore, MutableDisposable } from '../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { URI } from '../../../../base/common/uri.js';
import { localize, localize2 } from '../../../../nls.js';
import { IAccessibilityService } from '../../../../platform/accessibility/common/accessibility.js';
import { Action2, registerAction2 } from '../../../../platform/actions/common/actions.js';
import { IClipboardService } from '../../../../platform/clipboard/common/clipboardService.js';
import { CommandsRegistry, ICommandService } from '../../../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { IContextMenuService } from '../../../../platform/contextview/browser/contextView.js';
import { IEditorOptions } from '../../../../platform/editor/common/editor.js';
import { IExtensionGalleryService, SortBy } from '../../../../platform/extensionManagement/common/extensionManagement.js';
import { SyncDescriptor } from '../../../../platform/instantiation/common/descriptors.js';
import { IInstantiationService, ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { KeybindingsRegistry, KeybindingWeight } from '../../../../platform/keybinding/common/keybindingsRegistry.js';
import { INotificationService } from '../../../../platform/notification/common/notification.js';
import { IOpenerService } from '../../../../platform/opener/common/opener.js';
import { IQuickInputService } from '../../../../platform/quickinput/common/quickInput.js';
import { Registry } from '../../../../platform/registry/common/platform.js';
import { IStorageService } from '../../../../platform/storage/common/storage.js';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry.js';
import { IThemeService } from '../../../../platform/theme/common/themeService.js';
import { EditorPaneDescriptor, IEditorPaneRegistry } from '../../../browser/editor.js';
import { EditorPane } from '../../../browser/parts/editor/editorPane.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { EditorExtensions, IEditorFactoryRegistry, IEditorOpenContext, IEditorSerializer } from '../../../common/editor.js';
import { EditorInput } from '../../../common/editor/editorInput.js';
import { picodeActivityPages } from '../../../common/picodeActivityPages.js';
import { ViewContainerLocation } from '../../../common/views.js';
import { IEditorGroup } from '../../../services/editor/common/editorGroupsService.js';
import { IEditorService } from '../../../services/editor/common/editorService.js';
import { IPaneCompositePartService } from '../../../services/panecomposite/browser/panecomposite.js';
import { IViewsService } from '../../../services/views/common/viewsService.js';
import { aiCustomizationManagementSectionRegistry } from '../../chat/browser/aiCustomization/aiCustomizationManagementSectionRegistry.js';
import { IChatWidgetService } from '../../chat/browser/chat.js';
import { AICustomizationManagementSection } from '../../chat/common/aiCustomizationWorkspaceService.js';
import { IExtensionsWorkbenchService, VIEWLET_ID } from '../../extensions/common/extensions.js';
import { VIEWLET_ID as EXPLORER_VIEWLET_ID } from '../../files/common/files.js';
import { openPicodeChatDraft } from './picodeChatDraft.js';
import { currentPicodeLayout, picodeLayoutOf } from './picodeLayoutStyle.js';
import { openPicodePage } from './picodePageBesideChat.js';
import { skeletonBlock } from './picodeSkeleton.js';
import {
	appsOf, GOAL_COLORS, goalLabel, IStoreFeature, IStorePack, kindHint, kindLabel, kindName, matchesStore, nextSlide, STORE_FEATURES, STORE_GOALS, STORE_KINDS,
	StoreGoal, StoreKind, storeKey, StoreNeed, storePacks, storePicks, StoreTab, StoreTrust, trustHint, trustLabel, uniqueByKey,
} from './picodeStoreData.js';
import { buildPicodeMascot } from './picodeMascot.js';
import { drawPicodePageStats } from './picodePageHero.js';
import { galleryText, letterHue, shortCount } from './picodeStoreGallery.js';
import { drawStoreNeed, drawStorePicture } from './picodeStoreQuestion.js';
import { PICODE_STORE_EDITOR_ID, PICODE_STORE_INPUT_ID, PicodeStoreInput } from './picodeStoreInput.js';
import { buildStoreGoal, buildStoreScene, buildThemeWindow } from './picodeStoreScenes.js';
import { IStoreItem, IStoreListing, PicodeStoreSources } from './picodeStoreSources.js';

export const PICODE_SHOW_STORE_COMMAND_ID = 'picode.extensions.show';
const SHOW_CONNECTORS_COMMAND = 'picode.connectors.show';

const SEARCH_DELAY_MS = 300;
/** How many of each kind a search shows before "See all". */
const SAMPLE = 6;

/** The gallery's categories people look for most, named for what they do. Themes have their own place. */
const CATEGORIES: ReadonlyArray<{ readonly id: string; readonly label: () => string }> = [
	{ id: 'Programming Languages', label: () => localize('picode.extensions.category.languages', "Programming languages") },
	{ id: 'AI', label: () => localize('picode.extensions.category.ai', "AI") },
	{ id: 'Linters', label: () => localize('picode.extensions.category.linters', "Linters") },
	{ id: 'Formatters', label: () => localize('picode.extensions.category.formatters', "Formatters") },
	{ id: 'SCM Providers', label: () => localize('picode.extensions.category.git', "Git and source control") },
	{ id: 'Debuggers', label: () => localize('picode.extensions.category.debuggers', "Debuggers") },
	{ id: 'Testing', label: () => localize('picode.extensions.category.testing', "Testing") },
	{ id: 'Snippets', label: () => localize('picode.extensions.category.snippets', "Snippets") },
	{ id: 'Keymaps', label: () => localize('picode.extensions.category.keymaps', "Keyboard shortcuts") },
	{ id: 'Language Packs', label: () => localize('picode.extensions.category.languagePacks', "Display languages") },
];

type StoreSort = 'installs' | 'rating' | 'updated' | 'name';
const SORTS: ReadonlyArray<{ readonly id: StoreSort; readonly by: SortBy; readonly label: () => string }> = [
	{ id: 'installs', by: SortBy.InstallCount, label: () => localize('picode.extensions.sort.installs', "Most installed") },
	{ id: 'rating', by: SortBy.WeightedRating, label: () => localize('picode.extensions.sort.rating', "Top rated") },
	{ id: 'updated', by: SortBy.LastUpdatedDate, label: () => localize('picode.extensions.sort.updated', "Recently updated") },
	{ id: 'name', by: SortBy.Title, label: () => localize('picode.extensions.sort.name', "Name") },
];


const TRUST_ICONS: Readonly<Record<StoreTrust, ThemeIcon>> = {
	picode: Codicon.verifiedFilled, reviewed: Codicon.verified, verified: Codicon.verifiedFilled, unreviewed: Codicon.warning,
};

/** What the page is showing; going back returns to the one before. */
interface IStoreView {
	readonly tab: StoreTab;
	readonly kind?: StoreKind;
	readonly goal?: StoreGoal;
	readonly category?: string;
	readonly query: string;
	readonly pack?: string;
	readonly piece?: { readonly kind: StoreKind; readonly id: string };
}

const HOME: IStoreView = { tab: 'discover', query: '' };

class PicodeStoreEditor extends EditorPane {
	static readonly ID = PICODE_STORE_EDITOR_ID;

	private root!: HTMLElement;
	private body!: HTMLElement;
	private tabsHost!: HTMLElement;
	private statsHost!: HTMLElement;
	private search!: HTMLInputElement;
	private view: IStoreView = HOME;
	private past: { readonly view: IStoreView; readonly top: number }[] = [];
	private sort: StoreSort = 'installs';
	private slide = 0;
	/** The pieces of the pack on screen the person does not want. */
	private readonly leftOut = new Set<string>();
	private installingPack: string | undefined;
	private loadingMore = false;
	private drawn = '';
	private sources!: PicodeStoreSources;
	private readonly packs = storePacks();
	/** What the drawing in progress listens to; it takes the last one's place when it is put on screen. */
	private drawing = new DisposableStore();
	private readonly shown = this._register(new MutableDisposable<DisposableStore>());
	private readonly tabStore = this._register(new DisposableStore());
	private readonly redraw = this._register(new RunOnceScheduler(() => this.draw(), 80));
	private readonly searching = this._register(new RunOnceScheduler(() => this.typed(), SEARCH_DELAY_MS));

	constructor(
		group: IEditorGroup,
		@ITelemetryService telemetryService: ITelemetryService,
		@IThemeService themeService: IThemeService,
		@IStorageService storageService: IStorageService,
		@IInstantiationService private readonly instantiationService: IInstantiationService,
		@IExtensionsWorkbenchService private readonly extensionsService: IExtensionsWorkbenchService,
		@IExtensionGalleryService private readonly galleryService: IExtensionGalleryService,
		@ICommandService private readonly commandService: ICommandService,
		@IContextMenuService private readonly contextMenuService: IContextMenuService,
		@IClipboardService private readonly clipboardService: IClipboardService,
		@INotificationService private readonly notificationService: INotificationService,
		@IViewsService private readonly viewsService: IViewsService,
		@IChatWidgetService private readonly chatWidgetService: IChatWidgetService,
		@IOpenerService private readonly openerService: IOpenerService,
		@IAccessibilityService private readonly accessibilityService: IAccessibilityService,
		@IQuickInputService private readonly quickInputService: IQuickInputService,
	) {
		super(PicodeStoreEditor.ID, group, telemetryService, themeService, storageService);
	}

	protected createEditor(parent: HTMLElement): void {
		this.sources = this._register(this.instantiationService.createInstance(PicodeStoreSources));
		this._register(this.sources.onDidChange(() => this.redraw.schedule()));

		this.root = append(parent, $('.picode-store', { tabindex: '-1' }));
		const page = append(this.root, $('.picode-store-page.picode-page'));
		const header = append(page, $('.picode-store-header.picode-page-hero'));
		header.appendChild(buildPicodeMascot('extensions'));
		const titles = append(header, $('div'));
		append(titles, $('h1')).textContent = localize('picode.store.title', "Store");
		append(titles, $('p')).textContent = localize('picode.store.subtitle', "Apps, skills, extensions and themes for whatever you want to do.");
		this.statsHost = append(header, $('.picode-page-stats'));
		const top = append(page, $('.picode-store-top'));
		this.tabsHost = append(top, $('.picode-store-tabs', { role: 'tablist' }));
		const searchBox = append(top, $('label.picode-store-search'));
		append(searchBox, $(`span${ThemeIcon.asCSSSelector(Codicon.search)}`));
		const searchLabel = localize('picode.store.search.placeholder', "Search the Store");
		this.search = append(searchBox, $('input', { type: 'search', spellcheck: 'false', placeholder: searchLabel, 'aria-label': searchLabel })) as HTMLInputElement;
		this._register(addDisposableListener(this.search, EventType.INPUT, () => this.searching.schedule()));
		const moreLabel = localize('picode.extensions.moreOptions', "More options");
		const more = append(top, $('button.picode-store-round', { type: 'button', title: moreLabel, 'aria-label': moreLabel }));
		append(more, $(`span${ThemeIcon.asCSSSelector(Codicon.ellipsis)}`));
		this._register(addDisposableListener(more, EventType.CLICK, () => this.contextMenuService.showContextMenu({
			getAnchor: () => more,
			getActions: () => [
				toAction({ id: 'check', label: localize('picode.extensions.checkUpdates', "Check for updates"), run: () => this.sources.refresh() }),
				toAction({ id: 'link', label: localize('picode.store.addLink', "Add for the agent from a link…"), run: () => this.addFromLink() }),
				toAction({ id: 'vsix', label: localize('picode.extensions.vsix', "Install from a file (VSIX)…"), run: () => this.commandService.executeCommand('workbench.extensions.action.installVSIX') }),
				toAction({ id: 'classic', label: localize('picode.extensions.classic', "Open the classic Extensions view"), run: () => this.viewsService.openViewContainer(VIEWLET_ID, true) }),
			],
		})));
		this.body = append(page, $('.picode-store-body'));

		this._register(addDisposableListener(this.root, EventType.KEY_DOWN, e => {
			const event = new StandardKeyboardEvent(e);
			if (event.equals(KeyCode.Escape) && getWindow(this.root).document.activeElement !== this.search) {
				event.preventDefault();
				if (this.past.length > 0) {
					this.back();
				} else {
					void this.group.closeEditor(this.input ?? undefined);
				}
			}
		}));
		this.drawTabs();
	}

	override async setInput(input: EditorInput, options: IEditorOptions | undefined, context: IEditorOpenContext, token: CancellationToken): Promise<void> {
		await super.setInput(input, options, context, token);
		this.sources.refresh();
		this.draw();
	}

	override focus(): void {
		super.focus();
		this.search?.focus();
	}

	override layout(): void {
		// The page is a scrolling column: its own CSS sizes it.
	}

	// -- Moving around ---------------------------------------------------------------------------

	private go(view: IStoreView): void {
		this.past.push({ view: this.view, top: this.root.scrollTop });
		this.show(view, 0);
	}

	private back(): void {
		const before = this.past.pop();
		this.show(before?.view ?? HOME, before?.top ?? 0);
	}

	/** Opens where something outside the page asks: a tab, a kind of piece in it, or one piece. */
	reveal(tab: StoreTab, kind?: StoreKind, piece?: string): void {
		this.past = piece ? [{ view: { tab, kind, query: '' }, top: 0 }] : [];
		this.show({ tab, kind, query: '', piece: kind && piece ? { kind, id: piece } : undefined }, 0);
	}

	private async addFromLink(): Promise<void> {
		const link = (await this.quickInputService.input({
			title: localize('picode.store.addLinkTitle', "Add for the agent from a link"),
			prompt: localize('picode.store.addLinkPrompt', "Paste the link of its repository"),
			placeHolder: 'https://github.com/…',
			ignoreFocusLost: true,
		}))?.trim();
		if (link && await this.sources.installFromLink(link)) {
			this.reveal('installed', 'agent');
		}
	}

	private openTab(tab: StoreTab): void {
		this.past = [];
		this.show({ tab, query: '' }, 0);
	}

	private show(view: IStoreView, top: number): void {
		if (view.pack !== this.view.pack) {
			this.leftOut.clear();
		}
		this.view = view;
		if (this.search.value.trim() !== view.query) {
			this.search.value = view.query;
		}
		this.draw();
		this.root.scrollTop = top;
	}

	/** Typing looks in the tab on screen; from a piece's own page it goes back to looking everywhere. */
	private typed(): void {
		const query = this.search.value.trim();
		if (query === this.view.query) {
			return;
		}
		const next: IStoreView = { ...this.view, query, pack: undefined, piece: undefined };
		if (this.view.pack || this.view.piece) {
			this.past = [];
		}
		this.view = next;
		this.draw();
		this.root.scrollTop = 0;
	}

	private get atHome(): boolean {
		return this.view.tab === 'discover' && !this.view.query && !this.view.kind && !this.view.goal;
	}

	// -- Drawing ---------------------------------------------------------------------------------

	private drawTabs(): void {
		this.tabStore.clear();
		const focused = this.tabsHost.contains(getWindow(this.root).document.activeElement);
		clearNode(this.tabsHost);
		const tabs: ReadonlyArray<{ id: StoreTab; label: string; count?: number }> = [
			{ id: 'discover', label: localize('picode.extensions.tab.discover', "Discover") },
			{ id: 'installed', label: localize('picode.extensions.tab.installed', "Installed") },
			{ id: 'updates', label: localize('picode.extensions.tab.updates', "Updates"), count: this.sources.updates().length },
		];
		for (const tab of tabs) {
			const selected = tab.id === this.view.tab;
			const button = append(this.tabsHost, $('button.picode-store-tab', { type: 'button', role: 'tab', 'aria-selected': String(selected) }));
			button.classList.toggle('selected', selected);
			append(button, $('span')).textContent = tab.label;
			if (tab.count) {
				append(button, $('span.count')).textContent = String(tab.count);
			}
			this.tabStore.add(addDisposableListener(button, EventType.CLICK, () => this.openTab(tab.id)));
			if (selected && focused) {
				button.focus();
			}
		}
	}

	/**
	 * Draws aside and only then takes the screen, and not at all when nothing would look different:
	 * news arrive in bursts, and a hover or a menu must not be pulled from under the pointer.
	 */
	private draw(): void {
		if (!this.body) {
			return;
		}
		this.drawing = new DisposableStore();
		const host = $('.picode-store-view');
		if (this.view.piece && this.sources.isGone(this.view.piece.kind, this.view.piece.id)) {
			this.past = [];
			this.view = { tab: 'installed', kind: 'skill', query: '' };
		}
		const { tab, pack, piece } = this.view;
		const shownPack = pack ? this.packs.find(known => known.id === pack) : undefined;
		if (shownPack) {
			this.drawPack(host, shownPack);
		} else if (piece) {
			this.drawPiece(host, this.sources.item(piece.kind, piece.id));
		} else if (tab === 'installed') {
			this.drawInstalled(host);
		} else if (tab === 'updates') {
			this.drawUpdates(host);
		} else if (this.atHome) {
			this.drawHome(host);
		} else {
			this.drawList(host);
		}
		// A pack or a piece has a banner of its own.
		this.root.classList.toggle('inside', !!shownPack || !!piece);
		const installed = this.sources.installed().length;
		drawPicodePageStats(this.statsHost, installed ? [{ value: installed, label: localize('picode.extensions.tab.installed', "Installed"), ok: true }] : []);
		const html = JSON.stringify(this.view) + host.innerHTML;
		if (html === this.drawn) {
			this.drawing.dispose();
			return;
		}
		this.drawn = html;
		this.put(host);
		this.shown.value = this.drawing;
		this.drawTabs();
	}

	/** Puts the new drawing on screen with the pictures already loaded, the focus and the slide where they were. */
	private put(host: HTMLElement): void {
		const old = this.body.firstElementChild;
		const active = getWindow(this.root).document.activeElement;
		const focused = active && this.body.contains(active) ? active.getAttribute('data-focus') : undefined;
		// eslint-disable-next-line no-restricted-syntax
		const pictures = (parent: Element) => parent.querySelectorAll<HTMLElement>('[data-picture]');
		if (old) {
			const loaded = new Map<string, HTMLElement[]>();
			for (const picture of pictures(old)) {
				const name = picture.getAttribute('data-picture')!;
				loaded.set(name, [...loaded.get(name) ?? [], picture]);
			}
			for (const picture of pictures(host)) {
				const before = loaded.get(picture.getAttribute('data-picture')!)?.shift();
				if (before) {
					picture.replaceWith(before);
				}
			}
		}
		const top = this.root.scrollTop;
		this.body.replaceChildren(host);
		this.root.scrollTop = top;
		// eslint-disable-next-line no-restricted-syntax
		const slides = host.querySelector<HTMLElement>('.picode-store-slides');
		if (slides && this.slide > 0) {
			slides.scrollLeft = this.slide * slides.clientWidth;
		}
		if (focused) {
			for (const element of this.focusables(host)) {
				if (element.getAttribute('data-focus') === focused) {
					element.focus({ preventScroll: true });
					break;
				}
			}
		}
	}

	private focusables(host: HTMLElement): NodeListOf<HTMLElement> {
		// eslint-disable-next-line no-restricted-syntax
		return host.querySelectorAll<HTMLElement>('[data-focus]');
	}

	private listen(element: HTMLElement, run: () => unknown): void {
		this.drawing.add(addDisposableListener(element, EventType.CLICK, e => {
			e.stopPropagation();
			void run();
		}));
	}

	private icon(parent: HTMLElement, icon: ThemeIcon, className = ''): HTMLElement {
		return append(parent, $(`span${className}${ThemeIcon.asCSSSelector(icon)}`, { 'aria-hidden': 'true' }));
	}

	private button(parent: HTMLElement, label: string, kind: 'main' | 'soft' | 'link', focus: string, run: () => unknown): HTMLButtonElement {
		const button = append(parent, $(`button.picode-store-button.${kind}`, { type: 'button', 'data-focus': focus })) as HTMLButtonElement;
		button.textContent = label;
		this.listen(button, run);
		return button;
	}

	private heading(parent: HTMLElement, label: string, all?: () => void): void {
		const heading = append(parent, $('.picode-store-heading'));
		append(heading, $('h2')).textContent = label;
		if (all) {
			const button = this.button(heading, localize('picode.extensions.seeAll', "See all"), 'link', `all ${label}`, all);
			button.setAttribute('aria-label', `${localize('picode.extensions.seeAll', "See all")}: ${label}`);
		}
	}

	// -- The front page --------------------------------------------------------------------------

	private drawHome(host: HTMLElement): void {
		this.drawSlides(host);

		this.heading(host, localize('picode.store.goals', "What you can do"));
		const goals = append(host, $('.picode-store-goals'));
		for (const goal of STORE_GOALS) {
			const tile = append(goals, $('button.picode-store-goal', { type: 'button', 'data-focus': `goal ${goal}` }));
			this.glow(tile, GOAL_COLORS[goal]);
			append(tile, $('span.label')).textContent = goalLabel(goal);
			tile.appendChild(buildStoreGoal(goal));
			this.listen(tile, () => this.go({ tab: 'discover', goal, query: '' }));
		}

		this.heading(host, localize('picode.store.packs', "Packs"));
		const packs = append(host, $('.picode-store-packs'));
		this.packs.forEach(pack => this.drawPackCard(packs, pack));

		this.heading(host, localize('picode.store.shelf.apps', "Connect your apps"), () => this.go({ tab: 'discover', kind: 'app', query: '' }));
		if (this.sources.appsFailed) {
			this.drawFailed(host);
		} else {
			this.drawRows(host, this.sources.picked('app').slice(0, SAMPLE));
		}
		this.heading(host, localize('picode.store.shelf.skills', "More things PiCode can do"), () => this.go({ tab: 'discover', kind: 'skill', query: '' }));
		this.drawRows(host, [...this.sources.picked('skill').filter(item => item.trust !== 'picode').slice(0, 3), ...this.sources.picked('agent'), ...this.sources.picked('skill').filter(item => item.trust === 'picode').slice(0, 2)]);
		this.heading(host, localize('picode.store.shelf.extensions', "Extensions for your code"), () => this.go({ tab: 'discover', kind: 'extension', query: '' }));
		this.drawRows(host, this.sources.picked('extension').slice(0, 4));
		this.heading(host, kindLabel('theme'), () => this.go({ tab: 'discover', kind: 'theme', query: '' }));
		this.drawThemes(host, this.sources.picked('theme'));
	}

	private drawSlides(host: HTMLElement): void {
		const strip = append(host, $('.picode-store-slides', { tabindex: '0', role: 'group', 'aria-label': localize('picode.store.featured', "Featured"), 'data-focus': 'slides' }));
		const picks = storePicks();
		const features = STORE_FEATURES.flatMap((feature): { feature: IStoreFeature; pack?: IStorePack; item?: IStoreItem }[] => {
			const pack = this.packs.find(known => known.id === feature.pack);
			const pick = picks.find(known => storeKey(known.kind, known.id) === feature.pick);
			return pack ? [{ feature, pack }] : pick ? [{ feature, item: this.sources.item(pick.kind, pick.id) }] : [];
		});
		for (const { feature, pack, item } of features) {
			const slide = append(strip, $('article.picode-store-slide'));
			this.glow(slide, feature.color);
			const text = append(slide, $('.text'));
			append(text, $('span.kind')).textContent = pack ? localize('picode.store.pack', "Pack") : kindName(item!.kind);
			append(text, $('h2')).textContent = pack?.title ?? item!.title;
			append(text, $('p')).textContent = pack?.description ?? item!.description;
			const actions = append(text, $('.picode-store-actions'));
			if (pack) {
				this.button(actions, localize('picode.store.seePack', "See the pack"), 'main', `slide ${pack.id}`, () => this.go({ tab: 'discover', query: '', pack: pack.id }));
			} else {
				this.drawState(actions, item!, 'slide');
				this.button(actions, localize('picode.extensions.details', "Details"), 'soft', `slide details ${item!.id}`, () => this.open(item!));
			}
			slide.appendChild(buildStoreScene(feature.scene, pack ? appsOf(pack) : item!.kind === 'app' ? [item!.id] : []));
		}

		const dots = append(host, $('.picode-store-dots'));
		const at = () => Math.round(strip.scrollLeft / Math.max(1, strip.clientWidth));
		const move = (index: number) => strip.scrollTo({ left: index * strip.clientWidth, behavior: this.accessibilityService.isMotionReduced() ? 'auto' : 'smooth' });
		const arrow = (icon: ThemeIcon, label: string, step: number) => {
			const button = append(dots, $('button.picode-store-round', { type: 'button', title: label, 'aria-label': label, 'data-focus': `arrow ${step}` }));
			this.icon(button, icon);
			this.listen(button, () => move(nextSlide(at(), step, features.length)));
		};
		arrow(Codicon.chevronLeft, localize('picode.store.previous', "Previous"), -1);
		const marks = features.map((feature, index) => {
			const dot = append(dots, $('button.dot', { type: 'button', 'aria-label': feature.pack?.title ?? feature.item!.title, 'data-focus': `dot ${index}` }));
			dot.classList.toggle('selected', index === this.slide);
			this.listen(dot, () => move(index));
			return dot;
		});
		arrow(Codicon.chevronRight, localize('picode.store.next', "Next"), 1);
		this.drawing.add(addDisposableListener(strip, EventType.SCROLL, () => {
			this.slide = at();
			marks.forEach((mark, index) => mark.classList.toggle('selected', index === this.slide));
		}));
		this.drawing.add(addDisposableListener(strip, EventType.KEY_DOWN, e => {
			const event = new StandardKeyboardEvent(e);
			const step = event.equals(KeyCode.RightArrow) ? 1 : event.equals(KeyCode.LeftArrow) ? -1 : 0;
			if (step !== 0 && e.target === strip) {
				event.preventDefault();
				move(nextSlide(at(), step, features.length));
			}
		}));
	}

	/** The colour the element is lit with, over the editor's own background. */
	private glow(element: HTMLElement, color: string): void {
		element.style.setProperty('--picode-store-color', color);
	}

	// -- Lists -----------------------------------------------------------------------------------

	private drawList(host: HTMLElement): void {
		const { kind, goal, query } = this.view;
		if (this.past.length > 0) {
			this.drawBack(host);
		}
		if (goal) {
			append(host, $('h2.picode-store-title')).textContent = goalLabel(goal);
		}
		this.drawChips(host, true);
		if (goal) {
			this.drawGoal(host, goal);
		} else if (kind) {
			append(host, $('p.picode-store-hint')).textContent = kindHint(kind);
			this.drawKind(host, kind, query);
		} else {
			this.drawFound(host, query);
		}
	}

	private drawChips(host: HTMLElement, everything: boolean): void {
		const chips = append(host, $('.picode-store-chips'));
		const chip = (label: string, selected: boolean, view: IStoreView) => {
			const button = append(chips, $('button.picode-store-chip', { type: 'button', 'aria-pressed': String(selected), 'data-focus': `chip ${label}` }));
			button.classList.toggle('selected', selected);
			button.textContent = label;
			this.listen(button, () => this.show(view, 0));
		};
		// With nothing typed nor picked, "Everything" is the front page itself.
		if (everything || this.view.tab !== 'discover') {
			chip(localize('picode.extensions.category.all', "Everything"), !this.view.kind, { ...this.view, kind: undefined, category: undefined });
		}
		for (const kind of STORE_KINDS) {
			chip(kindLabel(kind), this.view.kind === kind, { ...this.view, kind, category: undefined });
		}
	}

	private drawGoal(host: HTMLElement, goal: StoreGoal): void {
		const { kind, query } = this.view;
		const items = STORE_KINDS.filter(known => !kind || known === kind).flatMap(known => this.sources.picked(known))
			.filter(item => item.pick!.goals.includes(goal) && matchesStore(item, query));
		const packs = this.packs.filter(pack => !kind && !query && pack.goals.includes(goal));
		if (items.length === 0 && packs.length === 0) {
			this.drawNothing(host);
			return;
		}
		if (packs.length > 0) {
			const list = append(host, $('.picode-store-packs'));
			packs.forEach(pack => this.drawPackCard(list, pack));
		}
		this.drawRows(host, items.filter(item => item.kind !== 'theme'), !kind);
		this.drawThemes(host, items.filter(item => item.kind === 'theme'));
	}

	/** The pieces of one kind for what was typed: the picks first, then what its store answers. */
	private answers(kind: StoreKind, query: string): IStoreListing | 'loading' | 'failed' {
		const picks = this.sources.picked(kind).filter(item => matchesStore(item, query));
		if (kind === 'app') {
			return this.sources.appsFailed ? picks.length > 0 ? { items: picks } : 'failed'
				: this.sources.appsLoading ? 'loading' : { items: this.sources.apps().filter(item => matchesStore(item, query)) };
		}
		if (kind === 'skill' && query.length < 2) {
			return { items: picks };
		}
		const { category } = this.view;
		const outside = kind === 'skill' ? this.sources.skills(query)
			: kind === 'agent' ? this.sources.packagesFor(query)
				// Words are answered by relevance unless another order was picked.
				: this.sources.extensions(galleryText(query, kind === 'theme' ? 'Themes' : category), query && this.sort === 'installs' ? undefined : SORTS.find(sort => sort.id === this.sort)!.by);
		if (typeof outside === 'string') {
			return picks.length > 0 && outside === 'failed' ? { items: picks } : outside;
		}
		// An order or a category asks the gallery, not us.
		const first = kind === 'extension' && (category || !query) ? [] : picks;
		return { items: uniqueByKey([...first, ...outside.items.filter(item => kind !== 'extension' || item.kind === 'extension')]), more: outside.more };
	}

	private drawKind(host: HTMLElement, kind: StoreKind, query: string): void {
		const gallery = kind === 'extension' || kind === 'theme';
		if (gallery) {
			this.drawGalleryTools(host, kind);
		}
		if (gallery && !this.galleryService.isEnabled()) {
			this.drawEmpty(host, Codicon.debugDisconnect, localize('picode.extensions.noStore', "The store isn’t available"), localize('picode.extensions.noStoreHint', "You can still install extensions from a file, in the menu above."));
			return;
		}
		const answer = this.answers(kind, query);
		if (answer === 'failed') {
			this.drawFailed(host);
		} else if (answer === 'loading') {
			this.drawSkeleton(host, 8);
		} else if (answer.items.length === 0) {
			this.drawNothing(host);
		} else {
			if (kind === 'theme') {
				this.drawThemes(host, answer.items.filter(item => item.pick));
				this.drawRows(host, answer.items.filter(item => !item.pick));
			} else {
				this.drawRows(host, answer.items);
			}
			if (kind === 'skill' && query.length < 2) {
				append(host, $('p.picode-store-hint.after')).textContent = localize('picode.store.moreSkills', "There are thousands more made by other people. Type what you need to find them.");
			}
			this.drawMore(host, answer);
		}
	}

	private drawGalleryTools(host: HTMLElement, kind: StoreKind): void {
		const tools = append(host, $('.picode-store-tools'));
		if (kind === 'extension') {
			const select = this.select(tools, localize('picode.store.category', "Category"), 'category', this.view.category ?? '', [
				{ id: '', label: localize('picode.store.allCategories', "All categories") },
				...CATEGORIES.map(category => ({ id: category.id, label: category.label() })),
			]);
			this.drawing.add(addDisposableListener(select, EventType.CHANGE, () => this.show({ ...this.view, category: select.value || undefined }, 0)));
		}
		const select = this.select(tools, localize('picode.extensions.sortBy', "Sort by"), 'sort', this.sort, SORTS.map(sort => ({ id: sort.id, label: sort.label() })));
		this.drawing.add(addDisposableListener(select, EventType.CHANGE, () => {
			this.sort = select.value as StoreSort;
			this.draw();
		}));
	}

	private select(parent: HTMLElement, label: string, focus: string, value: string, options: readonly { readonly id: string; readonly label: string }[]): HTMLSelectElement {
		const select = append(parent, $('select.picode-store-select', { 'aria-label': label, 'data-focus': focus })) as HTMLSelectElement;
		for (const option of options) {
			append(select, $('option', { value: option.id, ...(option.id === value ? { selected: 'selected' } : {}) })).textContent = option.label;
		}
		return select;
	}

	private drawMore(host: HTMLElement, answer: IStoreListing): void {
		if (!answer.more) {
			return;
		}
		const more = this.button(append(host, $('.picode-store-more')), localize('picode.extensions.showMore', "Show more"), 'soft', 'more', async () => {
			this.loadingMore = true;
			this.draw();
			try {
				await answer.more!();
			} catch {
				this.notificationService.warn(localize('picode.extensions.moreFailed', "PiCode couldn’t load more extensions. Check your connection and try again."));
			} finally {
				this.loadingMore = false;
				this.draw();
			}
		});
		more.toggleAttribute('disabled', this.loadingMore);
	}

	/** What a search finds everywhere, a few of each kind. */
	private drawFound(host: HTMLElement, query: string): void {
		const packs = this.packs.filter(pack => matchesStore({ kind: 'skill', id: pack.id, title: pack.title, description: pack.description }, query));
		const answers = STORE_KINDS.map(kind => ({ kind, answer: this.answers(kind, query) }));
		if (packs.length > 0) {
			this.heading(host, localize('picode.store.packs', "Packs"));
			const list = append(host, $('.picode-store-packs'));
			packs.forEach(pack => this.drawPackCard(list, pack));
		}
		let any = packs.length > 0;
		for (const { kind, answer } of answers) {
			if (typeof answer === 'string' || answer.items.length === 0) {
				continue;
			}
			any = true;
			this.heading(host, kindLabel(kind), answer.items.length > SAMPLE || answer.more ? () => this.show({ ...this.view, kind }, 0) : undefined);
			this.drawRows(host, answer.items.slice(0, SAMPLE));
		}
		if (answers.some(({ answer }) => answer === 'loading')) {
			this.drawSkeleton(host, any ? 2 : 8);
		} else if (!any) {
			if (answers.some(({ answer }) => answer === 'failed')) {
				this.drawFailed(host);
			} else {
				this.drawNothing(host);
			}
		}
	}

	private drawInstalled(host: HTMLElement): void {
		this.drawChips(host, true);
		const { kind, query } = this.view;
		const items = this.sources.installed();
		if (items.length === 0) {
			this.drawEmpty(host, Codicon.extensions, localize('picode.store.noneInstalled', "Nothing installed yet"), localize('picode.extensions.noneInstalledHint', "What you install will show up here."),
				{ label: localize('picode.extensions.tab.discover', "Discover"), run: () => this.openTab('discover') });
			return;
		}
		const shown = items.filter(item => (!kind || item.kind === kind) && matchesStore(item, query));
		if (kind === 'skill') {
			this.drawSkillTools(host);
		}
		if (shown.length === 0) {
			this.drawNothing(host);
			return;
		}
		for (const known of STORE_KINDS) {
			const own = shown.filter(item => item.kind === known).sort((a, b) => a.title.localeCompare(b.title));
			if (known === 'skill' && kind === 'skill') {
				this.drawSkillGroups(host, own);
				continue;
			}
			// The many a package brings show among the skills, or when they are looked for.
			const front = known === 'skill' && !query ? own.filter(item => item.home !== 'package') : own;
			if (own.length > 0) {
				if (!kind) {
					this.heading(host, kindLabel(known), front.length < own.length ? () => this.show({ ...this.view, kind: known }, 0) : undefined);
				}
				this.drawRows(host, front);
			}
		}
	}

	/** What only makes sense with the skills the person already has. */
	private drawSkillTools(host: HTMLElement): void {
		const tools = append(host, $('.picode-store-tools'));
		this.button(tools, localize('picodeLearnSkill', "Learn from this chat"), 'soft', 'learn', () => this.commandService.executeCommand('picode.skills.learn'));
		this.button(tools, localize('picodeReviewSkills', "Review my skills"), 'soft', 'review', () => this.commandService.executeCommand('picode.skills.review'));
		this.button(tools, localize('picodeFindSkill', "Describe what you need…"), 'soft', 'find', () => this.commandService.executeCommand('picode.skills.find'));
	}

	private drawSkillGroups(host: HTMLElement, skills: readonly IStoreItem[]): void {
		const groups: readonly { readonly label: string; readonly items: readonly IStoreItem[] }[] = [
			{ label: localize('picode.store.skillsMine', "Yours"), items: skills.filter(item => item.home === 'mine' || !item.home && item.removable) },
			{ label: localize('picode.store.skillsProject', "In this project"), items: skills.filter(item => item.home === 'project') },
			{ label: localize('picode.store.skillsIncluded', "Included with PiCode and your packages"), items: skills.filter(item => item.home === 'package' || !item.home && !item.removable) },
		];
		for (const { label, items } of groups.filter(group => group.items.length > 0)) {
			this.heading(host, label);
			this.drawRows(host, items);
		}
		host.classList.add('roomy');
	}

	private drawUpdates(host: HTMLElement): void {
		const updates = this.sources.updates();
		if (updates.length === 0) {
			this.drawEmpty(host, Codicon.passFilled, localize('picode.extensions.upToDate', "Everything is up to date"), localize('picode.store.upToDateHint', "When something you installed has a new version, you’ll see it here."),
				{ label: localize('picode.extensions.checkUpdates', "Check for updates"), run: () => this.sources.refresh() });
			return;
		}
		const bar = append(host, $('.picode-store-updates'));
		append(bar, $('span')).textContent = updates.length === 1 ? localize('picode.store.oneUpdate', "1 update available") : localize('picode.store.manyUpdates', "{0} updates available", updates.length);
		const working = updates.every(item => this.sources.working(item) !== undefined);
		this.button(bar, localize('picode.extensions.updateAll', "Update all"), 'main', 'update all', () => this.sources.updateAll()).toggleAttribute('disabled', working);
		const shown = updates.filter(item => matchesStore(item, this.view.query));
		if (shown.length === 0) {
			this.drawNothing(host);
			return;
		}
		this.drawRows(host, shown);
	}

	private drawNothing(host: HTMLElement): void {
		this.drawEmpty(host, Codicon.search, localize('picode.extensions.noMatch', "Nothing matches that"), localize('picode.extensions.noMatchHint', "Try another word or show everything."));
	}

	private drawFailed(host: HTMLElement): void {
		this.drawEmpty(host, Codicon.debugDisconnect, localize('picode.extensions.offline', "The store didn’t answer"), localize('picode.extensions.offlineHint', "Check your connection and try again."),
			{ label: localize('picode.extensions.retry', "Try again"), run: () => this.sources.retry() });
	}

	private drawEmpty(host: HTMLElement, icon: ThemeIcon, title: string, hint: string, action?: { readonly label: string; readonly run: () => unknown }): void {
		const empty = append(host, $('.picode-store-empty'));
		this.icon(empty, icon);
		append(empty, $('h2')).textContent = title;
		append(empty, $('p')).textContent = hint;
		if (action) {
			this.button(empty, action.label, 'main', 'empty', action.run);
		}
	}

	private drawSkeleton(host: HTMLElement, count: number): void {
		const rows = append(host, $('.picode-store-rows', { 'aria-busy': 'true' }));
		for (let i = 0; i < count; i++) {
			skeletonBlock(rows, '66px').setAttribute('aria-hidden', 'true');
		}
	}

	// -- One piece -------------------------------------------------------------------------------

	private open(item: { readonly kind: StoreKind; readonly id: string }): void {
		this.go({ tab: this.view.tab, query: this.view.query, piece: { kind: item.kind, id: item.id } });
	}

	/** `mixed` says what each piece is, where several kinds share one list. */
	private drawRows(host: HTMLElement, items: readonly IStoreItem[], mixed = false): void {
		if (items.length === 0) {
			return;
		}
		const rows = append(host, $('.picode-store-rows', { role: 'list' }));
		items.forEach(item => this.drawRow(rows, item, mixed));
	}

	private drawRow(rows: HTMLElement, item: IStoreItem, mixed: boolean): void {
		const row = append(rows, $('.picode-store-row', { role: 'listitem' }));
		row.classList.toggle('off', item.state === 'off');
		const open = append(row, $('button.picode-store-open', { type: 'button', 'data-focus': `open ${item.kind} ${item.id}` }));
		drawStorePicture(open, item);
		const text = append(open, $('span.text'));
		const name = append(text, $('span.name'));
		append(name, $('span.title')).textContent = item.title;
		if (item.trust === 'unreviewed' && item.kind !== 'extension' && item.kind !== 'theme') {
			this.drawTrust(name, item.trust);
		}
		const about = item.description || item.publisher;
		append(text, $('span.about')).textContent = mixed ? `${kindName(item.kind)} · ${about}` : about;
		this.listen(open, () => this.open(item));
		// Under *Installed*, every row would say the same.
		if (this.view.tab !== 'installed' || item.state !== 'installed' || item.kind === 'theme' || this.sources.working(item)) {
			this.drawState(row, item, 'row');
		}
		this.drawing.add(addDisposableListener(row, EventType.CONTEXT_MENU, e => {
			e.preventDefault();
			this.showMenu({ x: e.clientX, y: e.clientY }, item);
		}));
	}

	private drawThemes(host: HTMLElement, items: readonly IStoreItem[]): void {
		if (items.length === 0) {
			return;
		}
		const themes = append(host, $('.picode-store-themes', { role: 'list' }));
		for (const item of items) {
			const theme = append(append(themes, $('div', { role: 'listitem' })), $('button.picode-store-theme', { type: 'button', 'data-focus': `open theme ${item.id}` }));
			theme.appendChild(buildThemeWindow(item.pick!.palette!));
			const name = append(theme, $('span.name'));
			append(name, $('span')).textContent = item.title;
			if (this.sources.inUse(item)) {
				append(name, $('span.in-use')).textContent = localize('picode.store.inUse', "In use");
			}
			this.listen(theme, () => this.open(item));
		}
	}

	private drawTrust(parent: HTMLElement, trust: StoreTrust): void {
		const badge = append(parent, $(`span.picode-store-trust.${trust}`, { title: trustHint(trust) }));
		this.icon(badge, TRUST_ICONS[trust]);
		append(badge, $('span')).textContent = trustLabel(trust);
	}

	/** The one thing to do with the piece right now, as a button or a word. */
	private drawState(parent: HTMLElement, item: IStoreItem, where: string): void {
		const focus = `do ${where} ${item.kind} ${item.id}`;
		const word = (icon: ThemeIcon, label: string, className: string) => {
			const state = append(parent, $(`span.picode-store-state.${className}`));
			this.icon(state, icon);
			append(state, $('span')).textContent = label;
		};
		const working = this.sources.working(item);
		if (working) {
			word(ThemeIcon.modify(Codicon.loading, 'spin'), working, 'working');
			return;
		}
		switch (item.state) {
			case 'available':
				if (item.kind === 'theme') {
					this.button(parent, localize('picode.store.apply', "Apply"), 'soft', focus, () => this.sources.applyTheme(item));
				} else {
					this.button(parent, localize('picode.extensions.install', "Install"), 'soft', focus, () => this.sources.install(item));
				}
				return;
			case 'update':
				this.button(parent, localize('picode.extensions.update', "Update"), 'main', focus, () => this.sources.update(item));
				return;
			case 'signIn':
				this.button(parent, localize('picode.connectors.signIn', "Sign in"), 'main', focus, () => this.sources.signIn(item));
				return;
			case 'broken':
				this.button(parent, localize('picode.store.reinstall', "Reinstall"), 'main', focus, () => this.sources.install(item));
				return;
			case 'restart':
				this.button(parent, localize('picode.extensions.restart', "Restart to finish"), 'main', focus, () => this.extensionsService.updateRunningExtensions());
				return;
			case 'reload':
				this.button(parent, localize('picode.extensions.reload', "Reload to finish"), 'main', focus, () => this.commandService.executeCommand('workbench.action.reloadWindow'));
				return;
			case 'off':
				if (item.kind === 'app') {
					this.button(parent, localize('picode.store.seeConnector', "See in Connectors"), 'soft', focus, () => this.commandService.executeCommand(SHOW_CONNECTORS_COMMAND));
				} else {
					this.button(parent, localize('picode.extensions.turnOn', "Turn on"), 'soft', focus, () => this.sources.setEnabled(item, true));
				}
				return;
			case 'soon':
				word(Codicon.clock, localize('picode.store.soon', "Coming soon"), 'soon');
				return;
			case 'installed':
				if (item.kind === 'theme' && !this.sources.inUse(item)) {
					this.button(parent, localize('picode.store.apply', "Apply"), 'soft', focus, () => this.sources.applyTheme(item));
				} else {
					word(Codicon.check, item.kind === 'theme' ? localize('picode.store.inUse', "In use") : localize('picode.extensions.installed', "Installed"), 'done');
				}
		}
	}

	private showMenu(anchor: HTMLElement | { x: number; y: number }, item: IStoreItem): void {
		const actions = this.menuOf(item);
		if (actions.length > 0) {
			this.contextMenuService.showContextMenu({ getAnchor: () => anchor, getActions: () => actions });
		}
	}

	private menuOf(item: IStoreItem): IAction[] {
		const gallery = item.kind === 'extension' || item.kind === 'theme';
		const have = item.state !== 'available' && item.state !== 'soon';
		const actions: IAction[] = [];
		if (gallery && item.extension) {
			actions.push(toAction({ id: 'full', label: localize('picode.store.fullDetails', "Full details"), run: () => this.openExtension(item) }));
		}
		if (item.kind === 'app' && have) {
			actions.push(toAction({ id: 'connectors', label: localize('picode.store.seeConnector', "See in Connectors"), run: () => this.commandService.executeCommand(SHOW_CONNECTORS_COMMAND) }));
		}
		if (have && item.state !== 'broken' && (gallery || item.kind === 'agent') && item.removable) {
			const off = item.state === 'off';
			actions.push(toAction({ id: 'enable', label: off ? localize('picode.extensions.turnOn', "Turn on") : localize('picode.extensions.turnOff', "Turn off"), run: () => this.sources.setEnabled(item, off) }));
		}
		if (item.file) {
			actions.push(toAction({ id: 'file', label: this.fileLabel(item), run: () => this.openFile(item) }));
		}
		if (item.removable) {
			actions.push(toAction({ id: 'remove', label: gallery ? localize('picode.extensions.uninstall', "Uninstall") : localize('picode.connectors.remove', "Remove"), run: () => this.sources.remove(item) }));
		}
		if (gallery) {
			actions.push(new Separator(), toAction({ id: 'copy', label: localize('picode.extensions.copyId', "Copy extension ID"), run: () => this.clipboardService.writeText(item.id) }));
		}
		return actions;
	}

	private fileLabel(item: IStoreItem): string {
		return item.home === 'package' ? localize('picode.store.readSkill', "Read it") : localize('picode.store.editSkill', "Edit");
	}

	private openFile(item: IStoreItem): void {
		void this.openerService.open(item.file!, { openToSide: false, editorOptions: { pinned: true } });
	}

	private openExtension(item: IStoreItem): void {
		this.extensionsService.open(item.extension!).catch(() => this.notificationService.warn(localize('picode.extensions.openFailed', "PiCode couldn’t open that extension. Try again in a moment.")));
	}

	private drawBack(host: HTMLElement): void {
		const back = append(host, $('button.picode-store-back', { type: 'button', 'data-focus': 'back' }));
		this.icon(back, Codicon.arrowLeft);
		append(back, $('span')).textContent = localize('picode.store.back', "Back");
		this.listen(back, () => this.back());
	}

	private banner(host: HTMLElement, kind: string, title: string, description: string): { readonly banner: HTMLElement; readonly actions: HTMLElement } {
		const banner = append(host, $('.picode-store-banner'));
		const text = append(banner, $('.text'));
		append(text, $('span.kind')).textContent = kind;
		append(text, $('h1')).textContent = title;
		append(text, $('p')).textContent = description;
		return { banner, actions: append(text, $('.picode-store-actions')) };
	}

	private drawPiece(host: HTMLElement, item: IStoreItem): void {
		this.drawBack(host);
		const info = item.kind === 'skill' && !item.pick && !item.home ? this.sources.skillInfo(item.id) : undefined;
		const feature = STORE_FEATURES.find(known => known.pick === storeKey(item.kind, item.id));
		const color = feature?.color ?? item.pick?.color ?? `hsl(${letterHue(item.id)} 70% 58%)`;
		const description = info === 'loading' ? localize('picode.store.reading', "Reading what it does…") : item.description;
		const { banner, actions } = this.banner(host, kindName(item.kind), item.title, description);
		this.glow(banner, color);
		this.drawState(actions, item, 'page');
		if (item.file) {
			this.button(actions, this.fileLabel(item), 'soft', 'file', () => this.openFile(item));
		}
		if (this.menuOf(item).length > 0) {
			const label = localize('picode.extensions.moreActions', "More actions");
			const more = append(actions, $('button.picode-store-round', { type: 'button', title: label, 'aria-label': label, 'data-focus': 'more actions' }));
			this.icon(more, Codicon.ellipsis);
			this.listen(more, () => this.showMenu(more, item));
		}
		if (feature) {
			banner.appendChild(buildStoreScene(feature.scene, item.kind === 'app' ? [item.id] : []));
		} else {
			const art = append(banner, $('.picode-store-emblem'));
			if (item.pick?.palette) {
				art.appendChild(buildThemeWindow(item.pick.palette));
			} else {
				drawStorePicture(art, item, '.big');
			}
		}

		const columns = append(host, $('.picode-store-columns'));
		const left = append(columns, $('div'));
		const right = append(columns, $('div'));
		if (item.warning) {
			const warning = append(left, $('p.picode-store-warning'));
			this.icon(warning, Codicon.info);
			append(warning, $('span')).textContent = item.warning;
		}
		if (item.pick?.asks.length) {
			this.drawAsks(left, item.pick.asks, item.state === 'installed');
		} else {
			append(left, $('h2')).textContent = localize('picode.store.about', "What it does");
			append(left, $('p.picode-store-about')).textContent = [description, item.kind === 'extension' ? localize('picode.store.worksAlone', "It works in the editor by itself: you don’t have to ask for it in the chat.")
				: item.kind === 'theme' ? localize('picode.store.themeAbout', "You can go back to your previous theme in Settings at any time.")
					: item.home && description ? '' : localize('picode.store.worksInChat', "Once it’s installed, PiCode uses it on its own when it helps.")].filter(line => line.length > 0).join(' ');
		}
		if (item.extension) {
			this.button(append(left, $('.picode-store-links')), localize('picode.store.fullDetails', "Full details"), 'link', 'full', () => this.openExtension(item));
		}
		this.drawNeeds(right, item.needs);
		const meta = append(right, $('.picode-store-meta'));
		if (item.publisher) {
			append(meta, $('span')).textContent = localize('picode.store.publisher', "Published by {0}", item.publisher);
		}
		const figures = [
			item.installs ? localize('picode.store.installs', "{0} installs", shortCount(item.installs)) : '',
			item.rating ? localize('picode.store.rating', "{0} out of 5", item.rating.toFixed(1)) : '',
		].filter(figure => figure.length > 0);
		if (figures.length > 0) {
			append(meta, $('span')).textContent = figures.join(' · ');
		}
		if (item.home) {
			append(meta, $('span')).textContent = item.home === 'mine' ? localize('picode.store.homeMine', "It’s yours and works in every project.")
				: item.home === 'project' ? localize('picode.store.homeProject', "It comes with this project and only works here.")
					: localize('picode.store.homePackage', "It comes with one of your packages.");
		} else {
			this.drawTrust(meta, item.trust);
			append(meta, $('span')).textContent = trustHint(item.trust);
		}
		if (item.url) {
			const url = item.url;
			this.button(meta, item.kind === 'skill' ? localize('picode.store.readIt', "Read its text on the web") : localize('picode.store.itsPage', "See its page on the web"), 'link', 'url', () => this.openerService.open(URI.parse(url), { openExternal: true }));
		}
	}

	private drawAsks(host: HTMLElement, asks: readonly string[], ready: boolean): void {
		append(host, $('h2')).textContent = localize('picode.store.asks', "Try asking");
		for (const ask of asks) {
			const button = append(host, $('button.picode-store-ask', { type: 'button', 'data-focus': `ask ${ask}` }));
			append(button, $('span')).textContent = ask;
			if (ready) {
				append(button, $('span.try')).textContent = localize('picode.store.try', "Write it in the chat");
				this.listen(button, () => openPicodeChatDraft(this.commandService, this.chatWidgetService, this.viewsService, ask));
			} else {
				button.setAttribute('disabled', '');
			}
		}
		if (!ready) {
			append(host, $('p.picode-store-hint')).textContent = localize('picode.store.installFirst', "You can use these once everything is installed.");
		}
	}

	private drawNeeds(host: HTMLElement, needs: readonly StoreNeed[]): void {
		append(host, $('h2')).textContent = localize('picode.store.needs', "What it can do");
		if (needs.length === 0) {
			const none = append(host, $('.picode-store-need.none'));
			this.icon(none, Codicon.check);
			append(none, $('span')).textContent = localize('picode.store.onlyColors', "It only changes the colours.");
		}
		for (const need of needs) {
			drawStoreNeed(host, need);
		}
	}

	// -- Packs -----------------------------------------------------------------------------------

	private piecesOf(pack: IStorePack): IStoreItem[] {
		const picks = storePicks();
		return pack.pieces.flatMap(key => {
			const pick = picks.find(known => storeKey(known.kind, known.id) === key);
			return pick ? [this.sources.item(pick.kind, pick.id)] : [];
		});
	}

	private drawPackCard(host: HTMLElement, pack: IStorePack): void {
		const pieces = this.piecesOf(pack);
		const card = append(host, $('button.picode-store-pack', { type: 'button', 'data-focus': `pack ${pack.id}` }));
		const lid = append(card, $('span.lid'));
		this.glow(lid, pack.color);
		pieces.forEach(item => drawStorePicture(lid, item));
		const text = append(card, $('span.text'));
		append(text, $('span.name')).textContent = pack.title;
		append(text, $('span.about')).textContent = pack.description;
		const have = pieces.filter(item => item.state !== 'available' && item.state !== 'soon').length;
		append(text, $('span.count')).textContent = have > 0
			? localize('picode.store.packProgress', "{0} of {1} installed", have, pieces.length)
			: localize('picode.store.packSize', "{0} pieces", pieces.length);
		this.listen(card, () => this.go({ tab: 'discover', query: '', pack: pack.id }));
	}

	private drawPack(host: HTMLElement, pack: IStorePack): void {
		this.drawBack(host);
		const pieces = this.piecesOf(pack);
		const wanted = pieces.filter(item => item.state === 'available' && !this.leftOut.has(storeKey(item.kind, item.id)));
		const { banner, actions } = this.banner(host, localize('picode.store.pack', "Pack"), pack.title, pack.description);
		this.glow(banner, pack.color);
		banner.appendChild(buildStoreScene(pack.scene, appsOf(pack)));
		if (this.installingPack === pack.id) {
			const state = append(actions, $('span.picode-store-state.working'));
			this.icon(state, ThemeIcon.modify(Codicon.loading, 'spin'));
			append(state, $('span')).textContent = localize('picode.extensions.installing', "Installing…");
		} else if (pieces.every(item => item.state !== 'available' && item.state !== 'soon')) {
			const state = append(actions, $('span.picode-store-state.done'));
			this.icon(state, Codicon.check);
			append(state, $('span')).textContent = localize('picode.extensions.installed', "Installed");
		} else if (pieces.some(item => item.state === 'available')) {
			const label = wanted.length === 0 ? localize('picode.store.chooseOne', "Choose a piece") : wanted.length === 1 ? localize('picode.store.installOne', "Install 1 piece") : localize('picode.store.installMany', "Install {0} pieces", wanted.length);
			this.button(actions, label, 'main', 'install pack', () => this.installPack(pack, wanted)).toggleAttribute('disabled', wanted.length === 0);
		}

		const columns = append(host, $('.picode-store-columns'));
		const left = append(columns, $('div'));
		const right = append(columns, $('div'));
		append(left, $('h2')).textContent = localize('picode.store.includes', "What it includes");
		for (const item of pieces) {
			this.drawPackPiece(left, item);
		}
		append(left, $('.picode-store-gap'));
		this.drawAsks(left, pack.asks, pieces.every(item => item.state === 'installed' || item.state === 'soon'));
		const needs = new Set(pieces.flatMap(item => item.needs));
		this.drawNeeds(right, (['account', 'internet', 'read', 'run'] as const).filter(need => needs.has(need)));
		const meta = append(right, $('.picode-store-meta'));
		append(meta, $('span')).textContent = localize('picode.store.packHint', "Each piece is installed on its own, so you can remove any of them later.");
	}

	private drawPackPiece(host: HTMLElement, item: IStoreItem): void {
		const key = storeKey(item.kind, item.id);
		const row = append(host, $('.picode-store-row.piece'));
		const choosing = item.state === 'available' && !this.sources.working(item);
		if (choosing) {
			const box = append(row, $('input', { type: 'checkbox', 'aria-label': item.title, 'data-focus': `piece ${key}`, ...(this.leftOut.has(key) ? {} : { checked: 'checked' }) })) as HTMLInputElement;
			this.drawing.add(addDisposableListener(box, EventType.CHANGE, () => {
				if (box.checked) {
					this.leftOut.delete(key);
				} else {
					this.leftOut.add(key);
				}
				this.draw();
			}));
		} else {
			append(row, $('span.no-box'));
		}
		const open = append(row, $('button.picode-store-open', { type: 'button', 'data-focus': `open ${key}` }));
		drawStorePicture(open, item);
		const text = append(open, $('span.text'));
		append(append(text, $('span.name')), $('span.title')).textContent = item.title;
		append(text, $('span.about')).textContent = `${kindName(item.kind)} · ${item.description}`;
		this.listen(open, () => this.open(item));
		if (!choosing) {
			this.drawState(row, item, 'piece');
		}
	}

	/** One after another, so each question and each failure is about the piece it names. */
	private async installPack(pack: IStorePack, pieces: readonly IStoreItem[]): Promise<void> {
		this.installingPack = pack.id;
		this.draw();
		try {
			for (const item of pieces) {
				await this.sources.install(item);
			}
		} finally {
			this.installingPack = undefined;
			this.draw();
		}
	}
}

// -- Registration --------------------------------------------------------------------------------

Registry.as<IEditorPaneRegistry>(EditorExtensions.EditorPane).registerEditorPane(
	EditorPaneDescriptor.create(PicodeStoreEditor, PICODE_STORE_EDITOR_ID, localize('picode.store.title', "Store")),
	// SAFETY: the registry never builds the input itself; the command and the serializer do.
	[new SyncDescriptor(PicodeStoreInput as unknown as { new(): PicodeStoreInput })]
);

class PicodeStoreInputSerializer implements IEditorSerializer {
	canSerialize(editorInput: EditorInput): boolean {
		// In the Agent layout this page takes the chat's place and closes when a session opens; it
		// is not a tab of that layout. Restoring it on the next start put it beside the chat in a
		// state the layout never has, so it is not written down at all and opens again from its
		// own command or the sessions column.
		return editorInput instanceof PicodeStoreInput && currentPicodeLayout() !== 'agent';
	}
	serialize(): string {
		return '{}';
	}
	deserialize(): PicodeStoreInput {
		return new PicodeStoreInput();
	}
}
Registry.as<IEditorFactoryRegistry>(EditorExtensions.EditorFactory).registerEditorSerializer(PICODE_STORE_INPUT_ID, PicodeStoreInputSerializer);

registerAction2(class extends Action2 {
	constructor() {
		super({
			id: PICODE_SHOW_STORE_COMMAND_ID,
			title: localize2('picode.store.command', "Show Store"),
			category: localize2('picode.category', "PiCode"),
			icon: Codicon.extensions,
			f1: true,
		});
	}
	async run(accessor: ServicesAccessor, tab?: unknown, kind?: unknown, piece?: unknown): Promise<void> {
		const editorService = accessor.get(IEditorService);
		await openPicodePage(accessor, PicodeStoreInput, () => new PicodeStoreInput());
		const pane = editorService.activeEditorPane;
		if (pane instanceof PicodeStoreEditor && (tab === 'discover' || tab === 'installed' || tab === 'updates')) {
			pane.reveal(tab, STORE_KINDS.find(known => known === kind), typeof piece === 'string' ? piece : undefined);
		}
	}
});

// The Extensions icon opens this page, and so does Ctrl+Shift+X everywhere: the
// classic view stays only for the page's own menu. One above the workbench's own weight, so it
// wins over the classic Extensions view's default keybinding.
KeybindingsRegistry.registerKeybindingRule({
	id: PICODE_SHOW_STORE_COMMAND_ID,
	weight: KeybindingWeight.WorkbenchContrib + 1,
	when: undefined,
	primary: KeyMod.CtrlCmd | KeyMod.Shift | KeyCode.KeyX,
});

/** The Store in the list of Settings, where the agent's packages used to have a page of their own. */
aiCustomizationManagementSectionRegistry.register({
	id: AICustomizationManagementSection.Plugins,
	label: localize('picode.store.title', "Store"),
	icon: Codicon.extensions,
	description: localize('picode.store.settings', "Apps, skills, extensions and themes: what you have and what you can add."),
	keywords: [localize('picode.store.packages', "Packages"), 'packages', 'plugin', localize('picodeImportCodeExtensions', "Extensions"), 'extensions', localize('picode.overview.contextSkills', "Skills"), 'skills', 'npm', 'marketplace'],
	supportsHarness: () => true,
	// Never drawn: `settingsTarget` sends this entry of the list to the Store.
	create: () => Disposable.None,
});

picodeActivityPages.set(VIEWLET_ID, {
	commandId: PICODE_SHOW_STORE_COMMAND_ID,
	applies: () => true,
	label: () => localize('picode.store.title', "Store"),
	shows: editor => editor instanceof PicodeStoreInput,
});

/**
 * The classic Extensions view opens only from the page's own menu. Its command (the *View* menu, the
 * palette) leads to the Store, and a window that closed with that view in front starts on the files.
 * It waits for the workbench because the view's own command is registered while that starts.
 */
class PicodeClassicExtensionsContribution extends Disposable implements IWorkbenchContribution {
	static readonly ID = 'workbench.contrib.picodeClassicExtensions';

	constructor(
		@IPaneCompositePartService paneCompositeService: IPaneCompositePartService,
		@IConfigurationService configurationService: IConfigurationService,
	) {
		super();
		this._register(CommandsRegistry.registerCommand(VIEWLET_ID, accessor => accessor.get(ICommandService).executeCommand(PICODE_SHOW_STORE_COMMAND_ID)));
		if (picodeLayoutOf(configurationService) === 'editor' && paneCompositeService.getActivePaneComposite(ViewContainerLocation.Sidebar)?.getId() === VIEWLET_ID) {
			void paneCompositeService.openPaneComposite(EXPLORER_VIEWLET_ID, ViewContainerLocation.Sidebar);
		}
	}
}
registerWorkbenchContribution2(PicodeClassicExtensionsContribution.ID, PicodeClassicExtensionsContribution, WorkbenchPhase.AfterRestored);
