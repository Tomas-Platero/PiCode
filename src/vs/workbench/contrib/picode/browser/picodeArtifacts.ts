/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The Library: a page with everything pi made in this window's sessions, or in every project's
 * (documents, pages, pictures, links), as cards, by type or as a list. An item opens in its viewer
 * and can be shared with a link (3 free, more with Pro), marked as a favorite, put in a collection,
 * hidden, or added to the chat. Its details say which request it came from. It was called Artifacts
 * until 2027-01-01, and its ids still are: changing them would lose people's shortcuts.
 *
 * In the Agent layout the page takes the chat's place: the chat steps aside while it is open and
 * comes back when the page closes (Esc) or a session is opened. In the Editor layout it is a tab.
 */

import './media/picodeArtifacts.css';
import './media/picodePageHero.css';
import { drawPicodePageStats } from './picodePageHero.js';
import { $, addDisposableListener, append, clearNode, EventType, getWindow, isHTMLElement } from '../../../../base/browser/dom.js';
import { skeletonBlock } from './picodeSkeleton.js';
import { StandardKeyboardEvent } from '../../../../base/browser/keyboardEvent.js';
import { toAction, IAction, Separator, SubmenuAction } from '../../../../base/common/actions.js';
import { CancellationToken, CancellationTokenSource } from '../../../../base/common/cancellation.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { fromNow } from '../../../../base/common/date.js';
import { KeyCode } from '../../../../base/common/keyCodes.js';
import { DisposableStore, MutableDisposable, toDisposable } from '../../../../base/common/lifecycle.js';
import { Schemas } from '../../../../base/common/network.js';
import { isEqual, joinPath } from '../../../../base/common/resources.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { URI } from '../../../../base/common/uri.js';
import { generateUuid } from '../../../../base/common/uuid.js';
import { localize, localize2 } from '../../../../nls.js';
import { Action2, registerAction2, MenuId, MenuRegistry } from '../../../../platform/actions/common/actions.js';
import { IClipboardService } from '../../../../platform/clipboard/common/clipboardService.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { IContextMenuService } from '../../../../platform/contextview/browser/contextView.js';
import { IDialogService, IFileDialogService } from '../../../../platform/dialogs/common/dialogs.js';
import { IEditorOptions } from '../../../../platform/editor/common/editor.js';
import { IFileService } from '../../../../platform/files/common/files.js';
import { SyncDescriptor } from '../../../../platform/instantiation/common/descriptors.js';
import { IInstantiationService, ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { INotificationService, Severity } from '../../../../platform/notification/common/notification.js';
import { IOpenerService } from '../../../../platform/opener/common/opener.js';
import { IProductService } from '../../../../platform/product/common/productService.js';
import { IQuickInputService } from '../../../../platform/quickinput/common/quickInput.js';
import { Registry } from '../../../../platform/registry/common/platform.js';
import { IStorageService } from '../../../../platform/storage/common/storage.js';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry.js';
import { IThemeService } from '../../../../platform/theme/common/themeService.js';
import { EditorPaneDescriptor, IEditorPaneRegistry } from '../../../browser/editor.js';
import { EditorPane } from '../../../browser/parts/editor/editorPane.js';
import { EditorExtensions, IEditorFactoryRegistry, IEditorOpenContext, IEditorSerializer } from '../../../common/editor.js';
import { EditorInput } from '../../../common/editor/editorInput.js';
import { IAuthenticationService } from '../../../services/authentication/common/authentication.js';
import { IEditorGroup } from '../../../services/editor/common/editorGroupsService.js';
import { IEditorService } from '../../../services/editor/common/editorService.js';
import { IViewsService } from '../../../services/views/common/viewsService.js';
import { IChatWidgetService } from '../../chat/browser/chat.js';
import { openSessionByResource } from '../../chat/browser/agentSessions/agentSessionsOpener.js';
import { IPicodeProEntitlement } from './account/picodeProEntitlement.js';
import { PICODE_AUTH_PROVIDER_ID } from './picodeAccountProvider.js';
import {
	artifactsOf, createdTogether, dayOf, groupedBy, idsBetween, IPicodeArtifact, IPicodeShare, MAX_INSIDE_BYTES, MAX_INSIDE_FILE_BYTES, passageOf,
	PICODE_MAX_SHARE_BYTES, PicodeArtifactKind, PicodeArtifactsTab, PicodeLibraryDay, PicodeLibraryRange, PicodeLibrarySort, PicodeLibraryView,
	searchableInside, shareOfArtifact, sharesOf, shareUrl, sinceOf, sizeLabel, sortedArtifacts, visibleArtifacts, withIds,
} from './picodeArtifactsData.js';
import { openPicodeChatDraft } from './picodeChatDraft.js';
import { pageText, PicodeLibraryPreviews } from './picodeLibraryPreview.js';
import { PicodeLibrarySaved } from './picodeLibrarySaved.js';
import { picodeActivityPages } from '../../../common/picodeActivityPages.js';
import { ContextKeyExpr } from '../../../../platform/contextkey/common/contextkey.js';
import { ViewPaneContainer } from '../../../browser/parts/views/viewPaneContainer.js';
import { IViewPaneOptions, ViewPane } from '../../../browser/parts/views/viewPane.js';
import { IContextKeyService } from '../../../../platform/contextkey/common/contextkey.js';
import { IHoverService } from '../../../../platform/hover/browser/hover.js';
import { IKeybindingService } from '../../../../platform/keybinding/common/keybinding.js';
import { IViewDescriptorService } from '../../../common/views.js';
import { Extensions as ViewExtensions, IViewContainersRegistry, IViewsRegistry, ViewContainerLocation } from '../../../common/views.js';
import { buildPicodeMascot } from './picodeMascot.js';
import { openPicodePage } from './picodePageBesideChat.js';
import { PICODE_ARTIFACTS_EDITOR_ID, PICODE_ARTIFACTS_INPUT_ID, PicodeArtifactsInput } from './picodeArtifactsInput.js';
import { PICODE_OPEN_IMAGE_COMMAND_ID } from './picodeImageViewer.js';
import { currentPicodeLayout, PICODE_LAYOUT_SETTING, picodeLayoutOf } from './picodeLayoutStyle.js';

export const PICODE_SHOW_ARTIFACTS_COMMAND_ID = 'picode.artifacts.show';
/** The connector's list of what pi made (`extensions/picode/src/artifacts.ts`). */
const LIST_COMMAND = 'picode.artifacts.list';
/** While the page is on screen, it looks again this often: pi may be making something right now. */
const REFRESH_MS = 5000;
/** Every project's sessions can be hundreds of files: that list is looked at less often. */
const REFRESH_EVERYWHERE_MS = 30_000;
/** How many of each type the "By type" view shows before "View all". */
const SAMPLE = 4;

const KIND_FILTERS: ReadonlyArray<{ readonly kind: PicodeArtifactKind; readonly label: () => string }> = [
	{ kind: 'document', label: () => localize('picode.artifacts.kind.documents', "Documents") },
	{ kind: 'page', label: () => localize('picode.artifacts.kind.pages', "Pages") },
	{ kind: 'image', label: () => localize('picode.artifacts.kind.images', "Images") },
	{ kind: 'pdf', label: () => localize('picode.artifacts.kind.pdfs', "PDFs") },
	{ kind: 'sheet', label: () => localize('picode.artifacts.kind.sheets', "Spreadsheets") },
	{ kind: 'slides', label: () => localize('picode.artifacts.kind.slides', "Slides") },
	{ kind: 'video', label: () => localize('picode.artifacts.kind.videos', "Videos") },
	{ kind: 'audio', label: () => localize('picode.artifacts.kind.audio', "Audio") },
	{ kind: 'link', label: () => localize('picode.artifacts.kind.links', "Links") },
];

const VIEWS: ReadonlyArray<{ readonly view: PicodeLibraryView; readonly icon: ThemeIcon; readonly label: () => string }> = [
	{ view: 'grid', icon: Codicon.layout, label: () => localize('picode.library.view.grid', "Grid") },
	{ view: 'grouped', icon: Codicon.listTree, label: () => localize('picode.library.view.grouped', "By type") },
	{ view: 'list', icon: Codicon.listFlat, label: () => localize('picode.library.view.list', "List") },
];

const SORTS: ReadonlyArray<{ readonly sort: PicodeLibrarySort; readonly label: () => string }> = [
	{ sort: 'newest', label: () => localize('picode.library.sort.newest', "Newest first") },
	{ sort: 'oldest', label: () => localize('picode.library.sort.oldest', "Oldest first") },
	{ sort: 'name', label: () => localize('picode.library.sort.name', "Name") },
];

const RANGES: ReadonlyArray<{ readonly range: PicodeLibraryRange; readonly label: () => string }> = [
	{ range: 'any', label: () => localize('picode.library.range.any', "Any date") },
	{ range: 'day', label: () => localize('picode.library.range.day', "Today") },
	{ range: 'week', label: () => localize('picode.library.range.week', "Last 7 days") },
	{ range: 'month', label: () => localize('picode.library.range.month', "Last 30 days") },
];

function dayLabel(day: PicodeLibraryDay): string {
	switch (day) {
		case 'today': return localize('picode.library.day.today', "Today");
		case 'yesterday': return localize('picode.library.day.yesterday', "Yesterday");
		case 'week': return localize('picode.library.day.week', "Previous 7 days");
		case 'month': return localize('picode.library.day.month', "Previous 30 days");
		case 'older': return localize('picode.library.day.older', "Older");
	}
}

/** The icon each kind wears, on its chip and its card. */
const KIND_ICONS: Readonly<Record<PicodeArtifactKind, ThemeIcon>> = {
	document: Codicon.note,
	page: Codicon.globe,
	image: Codicon.fileMedia,
	pdf: Codicon.filePdf,
	sheet: Codicon.table,
	slides: Codicon.preview,
	video: Codicon.deviceCameraVideo,
	audio: Codicon.unmute,
	link: Codicon.link,
};

// -- The cloud's shared links --------------------------------------------------------------------

interface ICloud {
	readonly base: string;
	readonly site: string;
	readonly token: string;
}

async function cloudOf(productService: IProductService, authenticationService: IAuthenticationService): Promise<ICloud | undefined> {
	const base = productService['configurationSync.store']?.url;
	const sessions = await authenticationService.getSessions(PICODE_AUTH_PROVIDER_ID, [], { activateImmediate: true }).catch(() => []);
	const session = sessions[0];
	const token = session?.idToken ?? session?.accessToken;
	if (!base || !token) {
		return undefined;
	}
	const trimmed = base.replace(/\/$/, '');
	return { base: trimmed, site: productService.picode?.webOrigin ?? new URL(trimmed).origin, token };
}

function cloudHeaders(cloud: ICloud, productService: IProductService): Record<string, string> {
	return {
		'Authorization': `Bearer ${cloud.token}`,
		'X-Account-Type': PICODE_AUTH_PROVIDER_ID,
		'X-Client-Name': 'picode',
		'X-Client-Version': productService.version,
	};
}

// -- The page ------------------------------------------------------------------------------------

class PicodeArtifactsEditor extends EditorPane {
	static readonly ID = PICODE_ARTIFACTS_EDITOR_ID;

	private root!: HTMLElement;
	private scroller!: HTMLElement;
	private body!: HTMLElement;
	private aside!: HTMLElement;
	private tabsHost!: HTMLElement;
	private statsHost!: HTMLElement;
	private filtersHost!: HTMLElement;
	private insideHost!: HTMLElement;
	private selectionHost!: HTMLElement;
	private footHost!: HTMLElement;
	private search!: HTMLInputElement;
	private artifacts: IPicodeArtifact[] = [];
	private shares: IPicodeShare[] = [];
	/** The sessions of this window's projects: only those can be opened from here. */
	private openableSessions: ReadonlySet<string> = new Set();
	private everywhere = false;
	private tab: PicodeArtifactsTab = 'all';
	private kind: PicodeArtifactKind | undefined;
	private range: PicodeLibraryRange = 'any';
	private loaded = false;
	private lastRefresh = 0;
	private lastDrawn = '';
	/** What the page last showed as a whole: cards make their entrance only when this changes. */
	private lastPlace = '';
	private order: string[] = [];
	private readonly selected = new Set<string>();
	private lastSelected: string | undefined;
	private detailsOf: string | undefined;
	private inside: { readonly query: string; readonly passages: Map<string, string>; done: number; readonly total: number; running: boolean } | undefined;
	private readonly insideSearch = this._register(new MutableDisposable<DisposableStore>());
	private readonly cardStore = this._register(new DisposableStore());
	private readonly barStore = this._register(new DisposableStore());
	private readonly selectionStore = this._register(new DisposableStore());
	private readonly detailsStore = this._register(new DisposableStore());
	private readonly visibleStore = this._register(new DisposableStore());
	private readonly previews: PicodeLibraryPreviews;
	private readonly saved: PicodeLibrarySaved;
	/** Cards whose link is being created right now: they show it, and can't be shared twice. */
	private readonly sharing = new Set<string>();

	constructor(
		group: IEditorGroup,
		@ITelemetryService telemetryService: ITelemetryService,
		@IThemeService themeService: IThemeService,
		@IStorageService storageService: IStorageService,
		@ICommandService private readonly commandService: ICommandService,
		@IFileService private readonly fileService: IFileService,
		@IContextMenuService private readonly contextMenuService: IContextMenuService,
		@IClipboardService private readonly clipboardService: IClipboardService,
		@IOpenerService private readonly openerService: IOpenerService,
		@INotificationService private readonly notificationService: INotificationService,
		@IDialogService private readonly dialogService: IDialogService,
		@IFileDialogService private readonly fileDialogService: IFileDialogService,
		@IQuickInputService private readonly quickInputService: IQuickInputService,
		@IProductService private readonly productService: IProductService,
		@IAuthenticationService private readonly authenticationService: IAuthenticationService,
		@IPicodeProEntitlement private readonly entitlement: IPicodeProEntitlement,
		@IChatWidgetService private readonly chatWidgetService: IChatWidgetService,
		@IInstantiationService private readonly instantiationService: IInstantiationService,
		@IEditorService private readonly editorService: IEditorService,
		@IViewsService private readonly viewsService: IViewsService,
	) {
		super(PicodeArtifactsEditor.ID, group, telemetryService, themeService, storageService);
		this.previews = this._register(new PicodeLibraryPreviews(fileService));
		this.saved = this._register(new PicodeLibrarySaved(storageService));
		this._register(this.saved.onDidChange(() => this.draw()));
	}

	protected createEditor(parent: HTMLElement): void {
		this.root = append(parent, $('.picode-artifacts', { tabindex: '-1' }));
		this.scroller = append(this.root, $('.picode-artifacts-scroll'));
		const page = append(this.scroller, $('.picode-artifacts-page.picode-page'));
		const header = append(page, $('.picode-artifacts-header.picode-page-hero'));
		header.appendChild(buildPicodeMascot('library'));
		const titles = append(header, $('div'));
		append(titles, $('h1.picode-artifacts-title')).textContent = localize('picode.artifacts.title', "Library");
		append(titles, $('p.picode-artifacts-subtitle')).textContent = localize('picode.artifacts.subtitle', "The documents, pages, images and links PiCode has given you, ready to open or share.");
		this.statsHost = append(header, $('.picode-page-stats'));

		const bar = append(page, $('.picode-artifacts-bar'));
		this.tabsHost = append(bar, $('.picode-artifacts-tabs', { role: 'tablist' }));
		const searchBox = append(bar, $('.picode-artifacts-search'));
		append(searchBox, $(`span${ThemeIcon.asCSSSelector(Codicon.search)}`));
		const searchLabel = localize('picode.artifacts.search', "Search your Library");
		this.search = append(searchBox, $('input', { type: 'search', placeholder: searchLabel, 'aria-label': searchLabel })) as HTMLInputElement;
		this._register(addDisposableListener(this.search, EventType.INPUT, () => {
			this.insideSearch.clear();
			this.inside = undefined;
			this.draw();
		}));
		this._register(addDisposableListener(this.search, EventType.KEY_DOWN, e => {
			if (new StandardKeyboardEvent(e).equals(KeyCode.Enter) && !this.inside) {
				void this.searchInside();
			}
		}));

		this.insideHost = append(page, $('.picode-library-inside', { 'aria-live': 'polite' }));
		this.filtersHost = append(page, $('.picode-artifacts-filters'));
		this.body = append(page, $('.picode-library-body'));
		this.footHost = append(page, $('.picode-library-foot'));
		this.selectionHost = append(this.scroller, $('.picode-library-selection', { role: 'toolbar', 'aria-label': localize('picode.library.selection', "Selected items") }));
		this.aside = append(this.root, $('aside.picode-library-details', { 'aria-label': localize('picode.library.details', "Details") }));

		this._register(addDisposableListener(this.root, EventType.KEY_DOWN, e => {
			const event = new StandardKeyboardEvent(e);
			if (!event.equals(KeyCode.Escape) || getWindow(this.root).document.activeElement === this.search) {
				return;
			}
			// One thing at a time: the selection, then the details, then the page.
			event.preventDefault();
			if (this.selected.size > 0) {
				this.select([], false);
			} else if (this.detailsOf) {
				this.showDetails(undefined);
			} else {
				void this.group.closeEditor(this.input ?? undefined);
			}
		}));
		this._register(this.entitlement.onDidChange(() => { this.lastDrawn = ''; void this.refresh(true); }));
		this.draw();
	}

	override async setInput(input: EditorInput, options: IEditorOptions | undefined, context: IEditorOpenContext, token: CancellationToken): Promise<void> {
		await super.setInput(input, options, context, token);
		await this.refresh(true);
	}

	protected override setEditorVisible(visible: boolean): void {
		super.setEditorVisible(visible);
		this.visibleStore.clear();
		if (visible) {
			const window = getWindow(this.root);
			const timer = window.setInterval(() => {
				if (!this.everywhere || Date.now() - this.lastRefresh >= REFRESH_EVERYWHERE_MS) {
					void this.refresh(false);
				}
			}, REFRESH_MS);
			this.visibleStore.add(toDisposable(() => window.clearInterval(timer)));
			void this.refresh(false);
		}
	}

	override focus(): void {
		super.focus();
		this.root?.focus();
	}

	override layout(): void {
		// The page is a scrolling column: its own CSS sizes it.
	}

	private currentSessionId(): string | undefined {
		const resource = this.chatWidgetService.lastFocusedWidget?.viewModel?.model.sessionResource;
		return resource?.scheme === 'pi' ? resource.path.replace(/^\//, '') : undefined;
	}

	private async refresh(withShares: boolean): Promise<void> {
		const everywhere = this.everywhere;
		this.lastRefresh = Date.now();
		const list = async (all: boolean) => artifactsOf(await this.commandService.executeCommand(LIST_COMMAND, all).catch(() => undefined));
		const here = await list(false);
		const listed = everywhere ? await list(true) : here;
		if (everywhere !== this.everywhere) {
			// Switched meanwhile: the other answer is the one to show.
			return;
		}
		this.openableSessions = new Set(here.map(artifact => artifact.sessionId));
		this.artifacts = listed;
		if (withShares) {
			this.shares = await this.readShares();
		}
		this.loaded = true;
		this.draw();
	}

	private async readShares(): Promise<IPicodeShare[]> {
		const cloud = await cloudOf(this.productService, this.authenticationService);
		if (!cloud) {
			return [];
		}
		try {
			const answer = await fetch(`${cloud.base}/v1/share`, { headers: cloudHeaders(cloud, this.productService) });
			return answer.ok ? sharesOf(await answer.json()) : this.shares;
		} catch {
			return this.shares;
		}
	}

	// -- The bar ---------------------------------------------------------------------------------

	private visibleIn(tab: PicodeArtifactsTab, kind?: PicodeArtifactKind): IPicodeArtifact[] {
		return visibleArtifacts(this.artifacts, this.shares, {
			tab, kind, sessionId: this.currentSessionId(), query: this.search.value, saved: this.saved.value,
			since: sinceOf(this.range, Date.now()), inside: this.inside?.passages,
		});
	}

	private go(tab: PicodeArtifactsTab): void {
		this.tab = tab;
		this.kind = undefined;
		this.draw();
	}

	private drawTabs(): void {
		clearNode(this.tabsHost);
		const add = (label: string, count: number | undefined, selected: boolean, icon?: ThemeIcon) => {
			const button = append(this.tabsHost, $('button.picode-artifacts-tab', { type: 'button', role: 'tab', 'aria-selected': String(selected) }));
			append(button, $('span')).textContent = label;
			if (count !== undefined) {
				append(button, $('span.picode-library-count')).textContent = String(count);
			}
			if (icon) {
				append(button, $(`span${ThemeIcon.asCSSSelector(icon)}`));
			}
			button.classList.toggle('selected', selected);
			return button;
		};
		const tabs: ReadonlyArray<{ id: PicodeArtifactsTab; label: string }> = [
			{ id: 'all', label: localize('picode.artifacts.tab.all', "All") },
			{ id: 'session', label: localize('picode.artifacts.tab.session', "This session") },
			{ id: 'favorites', label: localize('picode.library.tab.favorites', "Favorites") },
			{ id: 'shared', label: localize('picode.artifacts.tab.shared', "Shared") },
		];
		for (const tab of tabs) {
			const button = add(tab.label, this.loaded ? this.visibleIn(tab.id).length : undefined, tab.id === this.tab);
			this.barStore.add(addDisposableListener(button, EventType.CLICK, () => this.go(tab.id)));
		}
		const collection = this.saved.value.collections.find(one => `collection:${one.id}` === this.tab);
		const more = add(
			this.tab === 'hidden' ? localize('picode.library.tab.hidden', "Hidden") : collection?.name ?? localize('picode.library.tab.collections', "Collections"),
			this.tab === 'hidden' || collection ? this.visibleIn(this.tab).length : undefined, this.tab === 'hidden' || !!collection, Codicon.chevronDown);
		more.setAttribute('aria-haspopup', 'menu');
		this.barStore.add(addDisposableListener(more, EventType.CLICK, () => this.contextMenuService.showContextMenu({ getAnchor: () => more, getActions: () => this.collectionsMenu() })));
	}

	private collectionsMenu(): IAction[] {
		const { collections, hidden } = this.saved.value;
		const current = collections.find(one => `collection:${one.id}` === this.tab);
		const actions: IAction[] = collections.map(one => toAction({ id: one.id, label: one.name, checked: one === current, run: () => this.go(`collection:${one.id}`) }));
		if (actions.length > 0) {
			actions.push(new Separator());
		}
		actions.push(toAction({ id: 'new', label: localize('picode.library.newCollection', "New collection…"), run: () => this.newCollection([]) }));
		if (current) {
			actions.push(
				toAction({ id: 'rename', label: localize('picode.library.renameCollection', "Rename “{0}”…", current.name), run: () => this.renameCollection(current.id) }),
				toAction({ id: 'delete', label: localize('picode.library.deleteCollection', "Delete “{0}”", current.name), run: () => this.deleteCollection(current.id) }));
		}
		if (hidden.length > 0 || this.tab === 'hidden') {
			actions.push(new Separator(), toAction({ id: 'hidden', label: localize('picode.library.tab.hidden', "Hidden"), checked: this.tab === 'hidden', run: () => this.go('hidden') }));
		}
		return actions;
	}

	/** One chip per kind there is something of, each saying how many; the picked one always stays. */
	private drawFilters(counts: ReadonlyMap<PicodeArtifactKind, number>): void {
		clearNode(this.filtersHost);
		const chips = append(this.filtersHost, $('.picode-library-chips'));
		const chip = (label: string, kind: PicodeArtifactKind | undefined, icon: ThemeIcon) => {
			const button = append(chips, $('button.picode-artifacts-chip', { type: 'button', 'aria-pressed': String(this.kind === kind) }));
			button.classList.toggle('selected', this.kind === kind);
			button.classList.add(`kind-${kind ?? 'all'}`);
			append(button, $(`span${ThemeIcon.asCSSSelector(icon)}`));
			append(button, $('span')).textContent = label;
			this.barStore.add(addDisposableListener(button, EventType.CLICK, () => {
				this.kind = kind;
				this.draw();
			}));
		};
		chip(localize('picode.artifacts.kind.all', "Everything"), undefined, Codicon.sparkle);
		for (const filter of KIND_FILTERS) {
			const count = counts.get(filter.kind) ?? 0;
			if (count > 0 || this.kind === filter.kind) {
				chip(`${filter.label()} · ${count}`, filter.kind, KIND_ICONS[filter.kind]);
			}
		}

		const tools = append(this.filtersHost, $('.picode-library-tools'));
		const picker = (title: string, label: string, set: boolean, actions: () => IAction[]) => {
			const button = append(tools, $('button.picode-library-picker', { type: 'button', title, 'aria-label': `${title}: ${label}`, 'aria-haspopup': 'menu' }));
			button.classList.toggle('set', set);
			append(button, $('span')).textContent = label;
			append(button, $(`span${ThemeIcon.asCSSSelector(Codicon.chevronDown)}`));
			this.barStore.add(addDisposableListener(button, EventType.CLICK, () => this.contextMenuService.showContextMenu({ getAnchor: () => button, getActions: actions })));
		};
		picker(localize('picode.library.date', "Date"), RANGES.find(one => one.range === this.range)!.label(), this.range !== 'any', () => RANGES.map(one => toAction({
			id: one.range, label: one.label(), checked: one.range === this.range, run: () => { this.range = one.range; this.draw(); },
		})));
		const { sort, view } = this.saved.value;
		picker(localize('picode.library.sort', "Sort by"), SORTS.find(one => one.sort === sort)!.label(), false, () => SORTS.map(one => toAction({
			id: one.sort, label: one.label(), checked: one.sort === sort, run: () => this.saved.update({ sort: one.sort }),
		})));
		const views = append(tools, $('.picode-library-views', { role: 'group', 'aria-label': localize('picode.library.view', "View") }));
		for (const one of VIEWS) {
			const button = append(views, $('button', { type: 'button', title: one.label(), 'aria-label': one.label(), 'aria-pressed': String(one.view === view) }));
			append(button, $(`span${ThemeIcon.asCSSSelector(one.icon)}`));
			this.barStore.add(addDisposableListener(button, EventType.CLICK, () => this.saved.update({ view: one.view })));
		}
	}

	// -- Searching inside ------------------------------------------------------------------------

	private insideFiles(): IPicodeArtifact[] {
		return searchableInside(visibleArtifacts(this.artifacts, this.shares, {
			tab: this.tab, kind: this.kind, sessionId: this.currentSessionId(), query: '', saved: this.saved.value, since: sinceOf(this.range, Date.now()),
		}));
	}

	/** Reads the text files for the words searched. Only when asked, and nothing of it is kept. */
	private async searchInside(): Promise<void> {
		const query = this.search.value.trim();
		const files = this.insideFiles();
		if (query.length === 0 || files.length === 0) {
			return;
		}
		const store = new DisposableStore();
		const source = store.add(new CancellationTokenSource());
		this.insideSearch.value = store;
		const token = source.token;
		store.add(toDisposable(() => source.cancel()));
		const search = { query, passages: new Map<string, string>(), done: 0, total: files.length, running: true };
		this.inside = search;
		this.draw();
		let read = 0, drawn = Date.now();
		for (const file of files) {
			if (token.isCancellationRequested || read >= MAX_INSIDE_BYTES) {
				break;
			}
			try {
				const content = (await this.fileService.readFile(URI.file(file.path), { length: MAX_INSIDE_FILE_BYTES }, token)).value;
				read += content.byteLength;
				const passage = passageOf(file.kind === 'page' ? pageText(content.toString()) : content.toString(), query);
				if (passage) {
					search.passages.set(file.id, passage);
				}
			} catch {
				// Gone or locked: the rest is still searched.
			}
			search.done++;
			if (Date.now() - drawn > 250 && this.inside === search) {
				drawn = Date.now();
				this.draw();
			}
		}
		search.running = false;
		if (this.inside === search) {
			this.draw();
		}
	}

	private drawInside(): void {
		clearNode(this.insideHost);
		const query = this.search.value.trim();
		const files = query ? this.insideFiles().length : 0;
		if (!query || files === 0 && !this.inside) {
			return;
		}
		const text = append(this.insideHost, $('span'));
		const button = (label: string, icon: ThemeIcon, run: () => void) => {
			const one = append(this.insideHost, $('button.picode-library-soft', { type: 'button' }));
			append(one, $(`span${ThemeIcon.asCSSSelector(icon)}`));
			append(one, $('span')).textContent = label;
			this.barStore.add(addDisposableListener(one, EventType.CLICK, run));
		};
		if (!this.inside) {
			text.remove();
			button(localize('picode.library.inside', "Search inside text files ({0})", files), Codicon.fileText, () => void this.searchInside());
		} else if (this.inside.running) {
			text.textContent = localize('picode.library.insideRunning', "Searching inside your files: {0} of {1}", this.inside.done, this.inside.total);
			button(localize('picode.library.insideStop', "Stop"), Codicon.debugStop, () => this.insideSearch.clear());
		} else {
			text.textContent = this.inside.done < this.inside.total
				? localize('picode.library.insidePartial', "Searched inside {0} of {1} text files. Matches: {2}", this.inside.done, this.inside.total, this.inside.passages.size)
				: localize('picode.library.insideDone', "Searched inside your text files. Matches: {0}", this.inside.passages.size);
		}
	}

	// -- The items -------------------------------------------------------------------------------

	private draw(): void {
		if (!this.body) {
			return;
		}
		// A collection deleted in another window leaves its tab without a place.
		if (this.tab.startsWith('collection:') && !this.saved.value.collections.some(one => `collection:${one.id}` === this.tab)) {
			this.tab = 'all';
		}
		const { view, sort } = this.saved.value;
		const visible = sortedArtifacts(this.visibleIn(this.tab, this.kind), sort);
		const counts = new Map<PicodeArtifactKind, number>();
		for (const artifact of this.visibleIn(this.tab)) {
			counts.set(artifact.kind, (counts.get(artifact.kind) ?? 0) + 1);
		}
		// The page looks again every few seconds: nothing is redrawn when nothing changed, so a menu
		// or a hover is never pulled out from under the pointer.
		const place = JSON.stringify([this.loaded, this.tab, this.kind, view, this.everywhere]);
		const fingerprint = JSON.stringify([
			place, this.range, this.search.value.trim(), this.saved.value, this.entitlement.isPro, [...this.sharing],
			this.inside && [this.inside.done, this.inside.running], this.currentSessionId(),
			this.artifacts.map(a => [a.id, a.size, a.createdAt, a.sessionLabel, shareOfArtifact(a, this.shares)?.id]),
		]);
		if (fingerprint === this.lastDrawn) {
			return;
		}
		this.lastDrawn = fingerprint;
		const active = getWindow(this.root).document.activeElement;
		const focused = isHTMLElement(active) && this.body.contains(active) ? active.closest<HTMLElement>('[data-id]')?.dataset['id'] : undefined;

		drawPicodePageStats(this.statsHost, !this.loaded ? [] : [
			{ value: this.artifacts.length, label: localize('picode.library.statItems', "Items") },
			{ value: this.artifacts.filter(artifact => shareOfArtifact(artifact, this.shares)).length, label: localize('picode.artifacts.statShared', "Shared"), ok: true },
		]);
		this.barStore.clear();
		this.drawTabs();
		this.drawInside();
		this.drawFilters(counts);
		this.drawFoot();
		this.cardStore.clear();
		clearNode(this.body);
		this.body.classList.toggle('settled', this.lastPlace === place);
		this.lastPlace = place;
		if (!this.loaded) {
			// The first list is on its way: cards' places, so the page does not open blank.
			this.body.setAttribute('aria-busy', 'true');
			const grid = append(this.body, $('.picode-artifacts-grid'));
			for (let i = 0; i < 6; i++) {
				const card = skeletonBlock(grid, '168px');
				card.classList.add('picode-artifacts-skeleton');
				card.setAttribute('aria-hidden', 'true');
			}
			return;
		}
		this.body.removeAttribute('aria-busy');
		this.order = [];
		if (visible.length === 0) {
			this.drawEmpty();
		} else if (view === 'list') {
			const now = Date.now();
			for (const group of sort === 'name' ? [{ key: undefined, items: visible }] : groupedBy(visible, one => dayOf(one.createdAt, now))) {
				if (group.key) {
					append(this.body, $('h2.picode-library-heading')).textContent = dayLabel(group.key);
				}
				const rows = append(this.body, $('.picode-library-rows', { role: 'list' }));
				group.items.forEach((artifact, index) => this.drawItem(rows, artifact, index, true));
			}
		} else if (view === 'grouped' && this.kind === undefined) {
			const groups = groupedBy(visible, one => one.kind);
			for (const filter of KIND_FILTERS) {
				const items = groups.find(group => group.key === filter.kind)?.items;
				if (!items) {
					continue;
				}
				const heading = append(this.body, $('h2.picode-library-heading'));
				append(heading, $(`span${ThemeIcon.asCSSSelector(KIND_ICONS[filter.kind])}`));
				append(heading, $('span')).textContent = filter.label();
				append(heading, $('span.picode-library-count')).textContent = String(items.length);
				if (items.length > SAMPLE) {
					const all = append(heading, $('button.picode-library-link', { type: 'button' }));
					all.textContent = localize('picode.library.viewAll', "View all");
					this.cardStore.add(addDisposableListener(all, EventType.CLICK, () => {
						this.kind = filter.kind;
						this.draw();
						this.scroller.scrollTop = 0;
					}));
				}
				const grid = append(this.body, $('.picode-artifacts-grid', { role: 'list' }));
				items.slice(0, SAMPLE).forEach((artifact, index) => this.drawItem(grid, artifact, index, false));
			}
		} else {
			const grid = append(this.body, $('.picode-artifacts-grid', { role: 'list' }));
			visible.forEach((artifact, index) => this.drawItem(grid, artifact, index, false));
		}

		// What is no longer on screen cannot stay selected: an action would reach what nobody sees.
		for (const id of [...this.selected]) {
			if (!this.order.includes(id)) {
				this.selected.delete(id);
			}
		}
		this.syncSelection();
		this.drawDetails();
		if (focused) {
			this.itemElement(focused)?.focus();
		}
	}

	private itemElement(id: string): HTMLElement | undefined {
		return [...this.body.querySelectorAll<HTMLElement>('[data-id]')].find(one => one.dataset['id'] === id);
	}

	private drawFoot(): void {
		clearNode(this.footHost);
		if (!this.loaded) {
			return;
		}
		append(this.footHost, $('span')).textContent = this.everywhere
			? localize('picode.library.footAll', "You’re seeing what PiCode made in all your projects.")
			: localize('picode.library.footHere', "You’re seeing what PiCode made in this project.");
		const button = append(this.footHost, $('button.picode-library-link', { type: 'button' }));
		button.textContent = this.everywhere ? localize('picode.library.onlyHere', "Show only this project") : localize('picode.library.everywhere', "Show all projects");
		this.barStore.add(addDisposableListener(button, EventType.CLICK, () => {
			this.everywhere = !this.everywhere;
			this.loaded = false;
			this.draw();
			void this.refresh(false);
		}));
	}

	private drawEmpty(): void {
		const empty = append(this.body, $('.picode-artifacts-empty'));
		const orb = append(empty, $('.picode-artifacts-orb', { 'aria-hidden': 'true' }));
		const filtered = this.search.value.trim().length > 0 || this.kind !== undefined || this.range !== 'any';
		const say = (icon: ThemeIcon, title: string, hint: string) => {
			append(orb, $(`span${ThemeIcon.asCSSSelector(icon)}`));
			append(empty, $('h2')).textContent = title;
			append(empty, $('p')).textContent = hint;
		};
		if (filtered) {
			say(Codicon.search, localize('picode.artifacts.empty.filtered', "Nothing matches that"), localize('picode.artifacts.empty.filteredHint', "Try another word or show everything."));
		} else if (this.tab === 'shared') {
			say(Codicon.link, localize('picode.artifacts.empty.shared', "You haven’t shared anything yet"), localize('picode.artifacts.empty.sharedHint', "Use the link button on any card to send it to anyone."));
		} else if (this.tab === 'favorites') {
			say(Codicon.starEmpty, localize('picode.library.empty.favorites', "No favorites yet"), localize('picode.library.empty.favoritesHint', "Use the star on any item to keep it here."));
		} else if (this.tab === 'hidden') {
			say(Codicon.eyeClosed, localize('picode.library.empty.hidden', "Nothing is hidden"), localize('picode.library.empty.hiddenHint', "What you hide waits here, and its file stays where it is."));
		} else if (this.tab.startsWith('collection:')) {
			say(Codicon.folderLibrary, localize('picode.library.empty.collection', "This collection is empty"), localize('picode.library.empty.collectionHint', "Open the menu of any item and choose Add to collection."));
		} else {
			say(Codicon.sparkle, localize('picode.artifacts.empty.title', "Nothing here yet"), localize('picode.artifacts.empty.hint', "Ask PiCode for a report, a web page or a picture, and it will show up here."));
			const button = append(empty, $('button.picode-artifacts-primary', { type: 'button' }));
			button.textContent = localize('picode.artifacts.empty.new', "New session");
			this.cardStore.add(addDisposableListener(button, EventType.CLICK, () => void this.commandService.executeCommand('workbench.action.chat.newChat')));
		}
	}

	private whereFrom(artifact: IPicodeArtifact): string {
		const session = artifact.sessionLabel || localize('picode.artifacts.untitled', "Untitled session");
		return this.everywhere && artifact.project ? `${artifact.project} · ${session}` : session;
	}

	private measureOf(artifact: IPicodeArtifact): string {
		return artifact.kind === 'link' ? URI.parse(artifact.path).authority : sizeLabel(artifact.size);
	}

	/** A card of the grid, or a row of the list: the same item with the same actions. */
	private drawItem(parent: HTMLElement, artifact: IPicodeArtifact, index: number, row: boolean): void {
		this.order.push(artifact.id);
		const share = shareOfArtifact(artifact, this.shares);
		const favorite = this.saved.value.favorites.includes(artifact.id);
		const busy = this.sharing.has(artifact.id);
		const card = append(parent, $(`${row ? '.picode-library-row' : '.picode-artifacts-card'}.kind-${artifact.kind}`, { role: 'listitem', tabindex: '0', title: artifact.path, 'data-id': artifact.id }));
		card.style.setProperty('--picode-artifacts-delay', `${Math.min(index, 12) * 40}ms`);
		const top = row ? card : append(card, $('.picode-artifacts-preview'));
		if (!row) {
			const sheet = append(top, $('.picode-artifacts-sheet'));
			append(sheet, $(`span.picode-artifacts-glyph${ThemeIcon.asCSSSelector(KIND_ICONS[artifact.kind])}`, { 'aria-hidden': 'true' }));
			void this.previews.fill(artifact, sheet);
		}
		const check = append(top, $('button.picode-library-check', { type: 'button', role: 'checkbox', 'aria-checked': 'false', 'aria-label': localize('picode.library.select', "Select {0}", artifact.name) }));
		append(check, $(`span${ThemeIcon.asCSSSelector(Codicon.check)}`));

		const meta = row ? card : append(card, $('.picode-artifacts-meta'));
		append(append(meta, $('.picode-artifacts-icon', { 'aria-hidden': 'true' })), $(`span${ThemeIcon.asCSSSelector(KIND_ICONS[artifact.kind])}`));
		const names = append(meta, $('.picode-artifacts-names'));
		append(names, $('.picode-artifacts-name')).textContent = artifact.name;
		const when = fromNow(artifact.createdAt, true);
		append(names, $('.picode-artifacts-detail')).textContent = row ? this.whereFrom(artifact) : `${this.whereFrom(artifact)} · ${when} · ${this.measureOf(artifact)}`;
		const passage = this.inside?.passages.get(artifact.id);
		if (passage) {
			append(names, $('.picode-library-passage')).textContent = passage;
		}

		if (busy || share) {
			const badge = append(top, $(`span.picode-artifacts-badge.${busy ? 'busy' : 'shared'}`));
			append(badge, $(`span${ThemeIcon.asCSSSelector(busy ? ThemeIcon.modify(Codicon.loading, 'spin') : Codicon.link)}`));
			append(badge, $('span')).textContent = busy ? localize('picode.artifacts.sharing', "Creating link…") : localize('picode.artifacts.shared', "Shared");
		}
		if (row) {
			append(card, $('span.picode-library-cell.measure')).textContent = this.measureOf(artifact);
			append(card, $('span.picode-library-cell.when')).textContent = when;
		}

		const actions = append(top, $('.picode-artifacts-actions'));
		const act = (label: string, icon: ThemeIcon, run: (button: HTMLElement) => void) => {
			const button = append(actions, $('button.picode-artifacts-action', { type: 'button', title: label, 'aria-label': label }));
			append(button, $(`span${ThemeIcon.asCSSSelector(icon)}`));
			this.cardStore.add(addDisposableListener(button, EventType.CLICK, () => run(button)));
			return button;
		};
		const star = act(favorite ? localize('picode.library.unfavorite', "Remove from favorites") : localize('picode.library.favorite', "Add to favorites"), favorite ? Codicon.starFull : Codicon.starEmpty, () => this.setFavorite([artifact.id], !favorite));
		star.classList.toggle('on', favorite);
		star.setAttribute('aria-pressed', String(favorite));
		act(localize('picode.library.details', "Details"), Codicon.info, () => this.showDetails(this.detailsOf === artifact.id ? undefined : artifact.id));
		// One click to share, or to copy the address of something that already has one.
		if (artifact.kind === 'link' || share) {
			act(localize('picode.artifacts.copyLink', "Copy link"), Codicon.copy, () => void (share ? this.copyLink(share) : this.clipboardService.writeText(artifact.path)));
		} else {
			act(localize('picode.artifacts.shareQuick', "Share link"), Codicon.link, () => void this.share(artifact)).toggleAttribute('disabled', busy);
		}
		const menu = (anchor: HTMLElement | { x: number; y: number }) => this.contextMenuService.showContextMenu({
			getAnchor: () => anchor,
			getActions: () => this.selected.size > 1 && this.selected.has(artifact.id) ? this.selectionActions() : this.actionsFor(artifact),
		});
		act(localize('picode.artifacts.more', "More actions"), Codicon.ellipsis, button => menu(button));

		this.cardStore.add(addDisposableListener(card, EventType.CLICK, e => {
			const target = e.target as Node;
			if (actions.contains(target)) {
				return;
			}
			// While something is selected, a click anywhere on an item selects too.
			if (check.contains(target) || e.ctrlKey || e.metaKey || e.shiftKey || this.selected.size > 0) {
				const add = e.shiftKey || !this.selected.has(artifact.id);
				this.select(e.shiftKey ? idsBetween(this.order, this.lastSelected, artifact.id) : [artifact.id], add, true);
				this.lastSelected = artifact.id;
				return;
			}
			void this.open(artifact);
		}));
		this.cardStore.add(addDisposableListener(card, EventType.KEY_DOWN, e => {
			const event = new StandardKeyboardEvent(e);
			if (e.target === card && (event.equals(KeyCode.Enter) || event.equals(KeyCode.Space))) {
				event.preventDefault();
				void this.open(artifact);
			}
		}));
		this.cardStore.add(addDisposableListener(card, EventType.CONTEXT_MENU, e => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }); }));
	}

	// -- Several at once -------------------------------------------------------------------------

	/** Selects or unselects the ids; without `keep`, only they stay selected. */
	private select(ids: readonly string[], present: boolean, keep = false): void {
		if (!keep) {
			this.selected.clear();
		}
		for (const id of ids) {
			if (present) {
				this.selected.add(id);
			} else {
				this.selected.delete(id);
			}
		}
		this.syncSelection();
	}

	private selectedItems(): IPicodeArtifact[] {
		return this.artifacts.filter(artifact => this.selected.has(artifact.id));
	}

	/** Marks the items without drawing them again, and shows what can be done with them. */
	private syncSelection(): void {
		this.body.classList.toggle('selecting', this.selected.size > 0);
		for (const item of this.body.querySelectorAll<HTMLElement>('[data-id]')) {
			const on = this.selected.has(item.dataset['id'] ?? '');
			item.classList.toggle('picked', on);
			item.querySelector('.picode-library-check')?.setAttribute('aria-checked', String(on));
		}
		this.selectionStore.clear();
		clearNode(this.selectionHost);
		this.selectionHost.classList.toggle('shown', this.selected.size > 0);
		if (this.selected.size === 0) {
			this.lastSelected = undefined;
			return;
		}
		append(this.selectionHost, $('span.picode-library-selected')).textContent = localize('picode.library.selected', "{0} selected", this.selected.size);
		const button = (label: string, icon: ThemeIcon, run: (button: HTMLElement) => void) => {
			const one = append(this.selectionHost, $('button', { type: 'button', title: label, 'aria-label': label }));
			append(one, $(`span${ThemeIcon.asCSSSelector(icon)}`));
			append(one, $('span.label')).textContent = label;
			this.selectionStore.add(addDisposableListener(one, EventType.CLICK, () => run(one)));
		};
		const ids = [...this.selected];
		button(localize('picode.library.addToChat', "Add to chat"), Codicon.commentDiscussion, () => void this.addToChat(this.selectedItems()));
		button(localize('picode.library.favorite', "Add to favorites"), Codicon.starEmpty, () => this.setFavorite(ids, true));
		button(localize('picode.library.addToCollection', "Add to collection"), Codicon.folderLibrary, anchor => this.contextMenuService.showContextMenu({ getAnchor: () => anchor, getActions: () => this.collectionChoices(ids) }));
		if (this.tab === 'hidden') {
			button(localize('picode.library.unhide', "Show again"), Codicon.eye, () => this.setHidden(ids, false));
		} else {
			button(localize('picode.library.hide', "Hide"), Codicon.eyeClosed, () => this.setHidden(ids, true));
		}
		button(localize('picode.library.clearSelection', "Clear selection"), Codicon.close, () => this.select([], false));
	}

	private selectionActions(): IAction[] {
		const ids = [...this.selected];
		return [
			toAction({ id: 'chat', label: localize('picode.library.addToChat', "Add to chat"), run: () => this.addToChat(this.selectedItems()) }),
			toAction({ id: 'favorite', label: localize('picode.library.favorite', "Add to favorites"), run: () => this.setFavorite(ids, true) }),
			new SubmenuAction('collection', localize('picode.library.addToCollection', "Add to collection"), this.collectionChoices(ids)),
			this.tab === 'hidden'
				? toAction({ id: 'unhide', label: localize('picode.library.unhide', "Show again"), run: () => this.setHidden(ids, false) })
				: toAction({ id: 'hide', label: localize('picode.library.hide', "Hide"), run: () => this.setHidden(ids, true) }),
		];
	}

	// -- Favorites, collections, hidden ----------------------------------------------------------

	private setFavorite(ids: readonly string[], present: boolean): void {
		this.saved.update({ favorites: withIds(this.saved.value.favorites, ids, present) });
	}

	private setHidden(ids: readonly string[], present: boolean): void {
		this.saved.update({ hidden: withIds(this.saved.value.hidden, ids, present) });
		if (present) {
			this.offerUndo(localize('picode.library.hiddenDone', "Hidden from your Library. The files stay where they are."), () => this.setHidden(ids, false));
		}
	}

	private offerUndo(message: string, undo: () => void): void {
		this.notificationService.prompt(Severity.Info, message, [{ label: localize('picode.library.undo', "Undo"), run: undo }]);
	}

	private collectionChoices(ids: readonly string[]): IAction[] {
		const choices: IAction[] = this.saved.value.collections.map(one => {
			const inIt = ids.every(id => one.items.includes(id));
			return toAction({ id: one.id, label: one.name, checked: inIt, run: () => this.putInCollection(one.id, ids, !inIt) });
		});
		if (choices.length > 0) {
			choices.push(new Separator());
		}
		choices.push(toAction({ id: 'new', label: localize('picode.library.newCollection', "New collection…"), run: () => this.newCollection(ids) }));
		return choices;
	}

	private putInCollection(id: string, ids: readonly string[], present: boolean): void {
		this.saved.update({ collections: this.saved.value.collections.map(one => one.id === id ? { ...one, items: withIds(one.items, ids, present) } : one) });
	}

	private async askName(title: string, value?: string): Promise<string | undefined> {
		const name = await this.quickInputService.input({
			title, value, placeHolder: localize('picode.library.collectionName', "Name"),
			validateInput: async text => text.trim().length > 60 ? localize('picode.library.collectionNameLong', "Use a shorter name.") : undefined,
		});
		return name?.trim() || undefined;
	}

	private async newCollection(ids: readonly string[]): Promise<void> {
		const name = await this.askName(localize('picode.library.newCollectionTitle', "New collection"));
		if (name) {
			const id = generateUuid();
			this.saved.update({ collections: [...this.saved.value.collections, { id, name, items: [...ids] }] });
			if (ids.length === 0) {
				this.go(`collection:${id}`);
			}
		}
	}

	private async renameCollection(id: string): Promise<void> {
		const name = await this.askName(localize('picode.library.renameCollectionTitle', "Rename collection"), this.saved.value.collections.find(one => one.id === id)?.name);
		if (name) {
			this.saved.update({ collections: this.saved.value.collections.map(one => one.id === id ? { ...one, name } : one) });
		}
	}

	private deleteCollection(id: string): void {
		const gone = this.saved.value.collections.find(one => one.id === id);
		if (gone) {
			this.saved.update({ collections: this.saved.value.collections.filter(one => one.id !== id) });
			this.offerUndo(localize('picode.library.collectionDeleted', "“{0}” deleted. What was in it is still in your Library.", gone.name), () => this.saved.update({ collections: [...this.saved.value.collections, gone] }));
		}
	}

	// -- Details ---------------------------------------------------------------------------------

	private showDetails(id: string | undefined): void {
		const before = this.detailsOf;
		this.detailsOf = id;
		this.drawDetails();
		if (id) {
			this.aside.querySelector<HTMLElement>('button')?.focus();
		} else if (before) {
			this.itemElement(before)?.focus();
		}
	}

	private drawDetails(): void {
		this.detailsStore.clear();
		clearNode(this.aside);
		const artifact = this.detailsOf === undefined ? undefined : this.artifacts.find(one => one.id === this.detailsOf);
		this.root.classList.toggle('with-details', !!artifact);
		for (const item of this.body.querySelectorAll<HTMLElement>('[data-id]')) {
			item.classList.toggle('current', !!artifact && item.dataset['id'] === artifact.id);
		}
		if (!artifact) {
			this.detailsOf = undefined;
			return;
		}
		const listen = (element: HTMLElement, run: () => void) => this.detailsStore.add(addDisposableListener(element, EventType.CLICK, run));
		const head = append(this.aside, $('.picode-library-details-head'));
		const step = (label: string, icon: ThemeIcon, by: number) => {
			const next = this.order[this.order.indexOf(artifact.id) + by];
			const button = append(head, $('button.picode-library-round', { type: 'button', title: label, 'aria-label': label }));
			append(button, $(`span${ThemeIcon.asCSSSelector(icon)}`));
			button.toggleAttribute('disabled', next === undefined || !this.order.includes(artifact.id));
			listen(button, () => {
				this.detailsOf = next;
				this.drawDetails();
				this.itemElement(next)?.scrollIntoView({ block: 'nearest' });
				this.aside.querySelectorAll<HTMLElement>('.picode-library-round')[by < 0 ? 0 : 1]?.focus();
			});
		};
		step(localize('picode.library.previous', "Previous"), Codicon.chevronLeft, -1);
		step(localize('picode.library.next', "Next"), Codicon.chevronRight, 1);
		const closeLabel = localize('picode.library.closeDetails', "Close details");
		const close = append(head, $('button.picode-library-round.close', { type: 'button', title: closeLabel, 'aria-label': closeLabel }));
		append(close, $(`span${ThemeIcon.asCSSSelector(Codicon.close)}`));
		listen(close, () => this.showDetails(undefined));

		const shown = append(this.aside, $(`button.picode-library-shown.picode-artifacts-card.kind-${artifact.kind}`, { type: 'button', 'aria-label': localize('picode.library.openNamed', "Open {0}", artifact.name) }));
		const sheet = append(append(shown, $('.picode-artifacts-preview')), $('.picode-artifacts-sheet'));
		append(sheet, $(`span.picode-artifacts-glyph${ThemeIcon.asCSSSelector(KIND_ICONS[artifact.kind])}`, { 'aria-hidden': 'true' }));
		void this.previews.fill(artifact, sheet, 18);
		listen(shown, () => void this.open(artifact));

		append(this.aside, $('h2')).textContent = artifact.name;
		append(this.aside, $('p.picode-library-facts')).textContent = `${fromNow(artifact.createdAt, true)} · ${this.measureOf(artifact)}`;
		const buttons = append(this.aside, $('.picode-library-details-buttons'));
		const main = append(buttons, $('button.picode-artifacts-primary', { type: 'button' }));
		main.textContent = localize('picode.artifacts.open', "Open");
		listen(main, () => void this.open(artifact));
		const chat = append(buttons, $('button.picode-library-soft', { type: 'button' }));
		append(chat, $(`span${ThemeIcon.asCSSSelector(Codicon.commentDiscussion)}`));
		append(chat, $('span')).textContent = localize('picode.library.addToChat', "Add to chat");
		listen(chat, () => void this.addToChat([artifact]));

		const section = (title: string) => {
			const host = append(this.aside, $('section'));
			append(host, $('h3')).textContent = title;
			return host;
		};
		const from = section(localize('picode.library.cameFrom', "Where it came from"));
		append(from, $('p.picode-library-facts')).textContent = this.whereFrom(artifact);
		if (artifact.request) {
			append(from, $('blockquote')).textContent = artifact.request;
		}
		const links = append(from, $('.picode-library-details-links'));
		if (this.openableSessions.has(artifact.sessionId)) {
			const go = append(links, $('button.picode-library-link', { type: 'button' }));
			go.textContent = localize('picode.artifacts.openSession', "Go to session");
			listen(go, () => void this.openSession(artifact));
		}
		if (artifact.request) {
			const again = append(links, $('button.picode-library-link', { type: 'button' }));
			again.textContent = localize('picode.library.reuse', "Use this request in a new session");
			listen(again, () => void openPicodeChatDraft(this.commandService, this.chatWidgetService, this.viewsService, artifact.request!));
		}
		const together = createdTogether(this.artifacts, artifact);
		if (together.length > 0) {
			const host = section(localize('picode.library.together', "Created together"));
			for (const other of together) {
				const button = append(host, $(`button.picode-library-together.kind-${other.kind}`, { type: 'button' }));
				append(append(button, $('.picode-artifacts-icon', { 'aria-hidden': 'true' })), $(`span${ThemeIcon.asCSSSelector(KIND_ICONS[other.kind])}`));
				append(button, $('span')).textContent = other.name;
				listen(button, () => this.showDetails(other.id));
			}
		}
	}

	// -- One item --------------------------------------------------------------------------------

	private actionsFor(artifact: IPicodeArtifact): IAction[] {
		const share = shareOfArtifact(artifact, this.shares);
		const isLink = artifact.kind === 'link';
		const favorite = this.saved.value.favorites.includes(artifact.id);
		const actions: IAction[] = [
			toAction({ id: 'open', label: localize('picode.artifacts.open', "Open"), run: () => this.open(artifact) }),
			toAction({ id: 'details', label: localize('picode.library.details', "Details"), run: () => this.showDetails(artifact.id) }),
			toAction({ id: 'chat', label: localize('picode.library.addToChat', "Add to chat"), run: () => this.addToChat([artifact]) }),
		];
		if (this.openableSessions.has(artifact.sessionId)) {
			actions.push(toAction({ id: 'session', label: localize('picode.artifacts.openSession', "Go to session"), run: () => this.openSession(artifact) }));
		}
		actions.push(
			new Separator(),
			favorite
				? toAction({ id: 'unfavorite', label: localize('picode.library.unfavorite', "Remove from favorites"), run: () => this.setFavorite([artifact.id], false) })
				: toAction({ id: 'favorite', label: localize('picode.library.favorite', "Add to favorites"), run: () => this.setFavorite([artifact.id], true) }),
			new SubmenuAction('collection', localize('picode.library.addToCollection', "Add to collection"), this.collectionChoices([artifact.id])),
			this.saved.value.hidden.includes(artifact.id)
				? toAction({ id: 'unhide', label: localize('picode.library.unhide', "Show again"), run: () => this.setHidden([artifact.id], false) })
				: toAction({ id: 'hide', label: localize('picode.library.hide', "Hide"), run: () => this.setHidden([artifact.id], true) }),
			new Separator(),
		);
		if (isLink) {
			actions.push(toAction({ id: 'copyLink', label: localize('picode.artifacts.copyLink', "Copy link"), run: () => this.clipboardService.writeText(artifact.path) }));
			return actions;
		}
		actions.push(
			toAction({ id: 'saveCopy', label: localize('picode.library.saveCopy', "Save a copy…"), run: () => this.saveCopy(artifact) }),
			toAction({ id: 'reveal', label: localize('picode.artifacts.reveal', "Show in folder"), run: () => this.commandService.executeCommand('revealFileInOS', URI.file(artifact.path)) }),
			toAction({ id: 'copyPath', label: localize('picode.artifacts.copyPath', "Copy path"), run: () => this.clipboardService.writeText(artifact.path) }),
			new Separator(),
		);
		if (share) {
			actions.push(
				toAction({ id: 'copyLink', label: localize('picode.artifacts.copyLink', "Copy link"), run: () => this.copyLink(share) }),
				toAction({ id: 'unshare', label: localize('picode.artifacts.unshare', "Stop sharing"), run: () => this.unshare(share) }),
			);
		} else {
			actions.push(toAction({
				id: 'share',
				label: localize('picode.artifacts.share', "Share link…"),
				run: () => this.share(artifact),
			}));
		}
		return actions;
	}

	private async saveCopy(artifact: IPicodeArtifact): Promise<void> {
		const source = URI.file(artifact.path);
		const target = await this.fileDialogService.showSaveDialog({
			title: localize('picode.library.saveCopyTitle', "Save a copy"),
			defaultUri: joinPath(await this.fileDialogService.defaultFilePath(Schemas.file), artifact.name),
			availableFileSystems: [Schemas.file],
		});
		if (!target || isEqual(target, source)) {
			return;
		}
		try {
			// The dialog already asked before writing over a file.
			await this.fileService.copy(source, target, true);
		} catch {
			this.notificationService.warn(localize('picode.library.saveCopyFailed', "The copy of {0} couldn’t be saved. Try another folder.", artifact.name));
		}
	}

	/** Puts the files in the open chat's message, and the addresses in its text. Nothing is sent. */
	private async addToChat(artifacts: readonly IPicodeArtifact[]): Promise<void> {
		await this.commandService.executeCommand('workbench.action.chat.open');
		const widget = this.chatWidgetService.lastFocusedWidget ?? this.chatWidgetService.getAllWidgets()[0];
		if (!widget) {
			return;
		}
		for (const artifact of artifacts) {
			if (artifact.kind !== 'link') {
				await widget.attachmentModel.addFile(URI.file(artifact.path));
			}
		}
		const links = artifacts.filter(artifact => artifact.kind === 'link').map(artifact => artifact.path);
		if (links.length > 0) {
			widget.setInput([widget.getInput().trimEnd(), ...links].filter(part => part.length > 0).join('\n'));
		}
		this.select([], false);
		widget.focusInput();
	}

	private async open(artifact: IPicodeArtifact): Promise<void> {
		if (artifact.kind === 'link') {
			await this.openerService.open(URI.parse(artifact.path), { openExternal: true });
			return;
		}
		const resource = URI.file(artifact.path);
		switch (artifact.kind) {
			case 'image': {
				// The pictures on screen come along, so the viewer's arrows go through them.
				const images = this.order.map(id => this.artifacts.find(one => one.id === id)).filter((one): one is IPicodeArtifact => one?.kind === 'image');
				const index = images.findIndex(one => one.id === artifact.id);
				await this.commandService.executeCommand(PICODE_OPEN_IMAGE_COMMAND_ID, {
					images: (index < 0 ? [artifact] : images).map(one => ({ resource: URI.file(one.path).toString(), name: one.name })), index: Math.max(0, index),
				});
				return;
			}
			case 'page':
				await this.commandService.executeCommand('workbench.action.browser.openFile', resource).catch(() => this.openerService.open(resource, { openExternal: true }));
				return;
			case 'document':
				if (/\.(md|markdown)$/i.test(artifact.name)) {
					await this.commandService.executeCommand('markdown.showPreview', resource);
				} else if (/\.txt$/i.test(artifact.name)) {
					await this.editorService.openEditor({ resource });
				} else {
					await this.preview(resource);
				}
				return;
			case 'sheet':
				await this.preview(resource);
				return;
			case 'pdf':
			case 'video':
			case 'audio':
				// The editor's own viewers take these by their extension.
				await this.editorService.openEditor({ resource, options: { pinned: true } });
				return;
			default:
				// Slides open in the program the computer uses for them.
				await this.openerService.open(resource, { openExternal: true });
		}
	}

	/** A spreadsheet or Word document, drawn by the connector; the computer's program if it cannot. */
	private async preview(resource: URI): Promise<void> {
		await this.commandService.executeCommand('picode.artifacts.preview', resource.fsPath)
			.catch(() => this.openerService.open(resource, { openExternal: true }));
	}

	private async openSession(artifact: IPicodeArtifact): Promise<void> {
		await this.instantiationService.invokeFunction(openSessionByResource, URI.from({ scheme: 'pi', path: `/${artifact.sessionId}` }));
	}

	private async share(artifact: IPicodeArtifact): Promise<void> {
		if (this.sharing.has(artifact.id)) {
			return;
		}
		if (artifact.size > PICODE_MAX_SHARE_BYTES) {
			this.notificationService.info(localize('picode.artifacts.tooBig', "{0} is a bit big to share: links hold files up to 4 MB.", artifact.name));
			return;
		}
		const { confirmed } = await this.dialogService.confirm({
			message: localize('picode.artifacts.shareTitle', "Share “{0}” with a link?", artifact.name),
			detail: localize('picode.artifacts.shareDetail', "Anyone with the link can open and download it. You can stop sharing at any time."),
			primaryButton: localize('picode.artifacts.shareConfirm', "Create link"),
		});
		if (!confirmed) {
			return;
		}
		const cloud = await cloudOf(this.productService, this.authenticationService);
		if (!cloud) {
			this.notificationService.warn(localize('picode.artifacts.signIn', "Sign in to your PiCode account to share files."));
			return;
		}
		this.sharing.add(artifact.id);
		this.draw();
		try {
			const bytes = (await this.fileService.readFile(URI.file(artifact.path))).value.buffer;
			const answer = await fetch(`${cloud.base}/v1/share`, {
				method: 'POST',
				headers: { ...cloudHeaders(cloud, this.productService), 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(artifact.name) },
				body: bytes.slice().buffer,
			});
			const json = await answer.json().catch(() => undefined) as { id?: unknown; message?: unknown; error?: unknown } | undefined;
			if (json?.error === 'FreeLimit') {
				await this.offerPro();
				return;
			}
			if (!answer.ok || typeof json?.id !== 'string') {
				const reason = typeof json?.message === 'string' ? json.message : localize('picode.artifacts.shareFailedReason', "please try again in a moment");
				this.notificationService.warn(localize('picode.artifacts.shareFailed', "The link couldn’t be created: {0}", reason));
				return;
			}
			const created: IPicodeShare = { id: json.id, name: artifact.name, size: artifact.size, createdAt: Date.now() };
			this.shares = [created, ...this.shares];
			this.sharing.delete(artifact.id);
			this.draw();
			await this.copyLink(created, true);
		} catch {
			this.notificationService.warn(localize('picode.artifacts.offline', "PiCode couldn’t reach the cloud. Check your connection and try again."));
		} finally {
			if (this.sharing.delete(artifact.id)) {
				this.draw();
			}
		}
	}

	/** The three free links are in use. */
	private async offerPro(): Promise<void> {
		const origin = this.productService.picode?.webOrigin;
		const { confirmed } = await this.dialogService.confirm({
			type: Severity.Info,
			message: localize('picode.artifacts.freeTitle', "Your 3 free links are in use"),
			detail: localize('picode.artifacts.freeDetail', "Stop sharing one to make another, or get Pro and keep up to 200."),
			primaryButton: localize('picode.artifacts.proSee', "See plans"),
		});
		if (confirmed && origin) {
			await this.openerService.open(URI.parse(`${origin}/pricing`));
		}
	}

	private async copyLink(share: IPicodeShare, created = false): Promise<void> {
		const cloud = await cloudOf(this.productService, this.authenticationService);
		const site = cloud?.site ?? this.productService.picode?.webOrigin;
		if (!site) {
			return;
		}
		const url = shareUrl(site, share.id);
		await this.clipboardService.writeText(url);
		const message = created
			? localize('picode.artifacts.created', "Your link is ready and copied. Anyone with it can open {0}.", share.name)
			: localize('picode.artifacts.copied', "Link copied. Anyone with it can open {0}.", share.name);
		this.notificationService.prompt(Severity.Info, message, [{
			label: localize('picode.artifacts.openLink', "Open link"),
			run: () => void this.openerService.open(URI.parse(url), { openExternal: true }),
		}]);
	}

	private async unshare(share: IPicodeShare): Promise<void> {
		const { confirmed } = await this.dialogService.confirm({
			message: localize('picode.artifacts.unshareTitle', "Stop sharing “{0}”?", share.name),
			detail: localize('picode.artifacts.unshareDetail', "The link will stop working for everyone. The file stays on your computer."),
			primaryButton: localize('picode.artifacts.unshareConfirm', "Stop sharing"),
		});
		if (!confirmed) {
			return;
		}
		const cloud = await cloudOf(this.productService, this.authenticationService);
		if (!cloud) {
			return;
		}
		try {
			const answer = await fetch(`${cloud.base}/v1/share/${share.id}`, { method: 'DELETE', headers: cloudHeaders(cloud, this.productService) });
			if (answer.ok || answer.status === 404) {
				this.shares = this.shares.filter(known => known.id !== share.id);
				this.lastDrawn = '';
				this.draw();
				return;
			}
		} catch {
			// Reported below.
		}
		this.notificationService.warn(localize('picode.artifacts.unshareFailed', "The link couldn’t be turned off right now. Please try again."));
	}
}

/** Behind the activity bar icon: one button to the page. */
class PicodeArtifactsLauncherView extends ViewPane {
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
		const button = append(append(parent, $('.picode-artifacts-launcher')), $('button.picode-artifacts-primary', { type: 'button' }));
		button.textContent = localize('picode.artifacts.launch', "Open Library");
		this._register(addDisposableListener(button, EventType.CLICK, () => void this.commandService.executeCommand(PICODE_SHOW_ARTIFACTS_COMMAND_ID)));
	}
}

// -- Registration --------------------------------------------------------------------------------

Registry.as<IEditorPaneRegistry>(EditorExtensions.EditorPane).registerEditorPane(
	EditorPaneDescriptor.create(PicodeArtifactsEditor, PICODE_ARTIFACTS_EDITOR_ID, localize('picode.artifacts.title', "Library")),
	// SAFETY: the registry never builds the input itself; the command and the serializer do.
	[new SyncDescriptor(PicodeArtifactsInput as unknown as { new(): PicodeArtifactsInput })]
);

class PicodeArtifactsInputSerializer implements IEditorSerializer {
	canSerialize(editorInput: EditorInput): boolean {
		// In the Agent layout this page takes the chat's place and closes when a session opens; it
		// is not a tab of that layout. Restoring it on the next start put it beside the chat in a
		// state the layout never has, so it is not written down at all and opens again from its
		// own command or the Customization menu.
		return editorInput instanceof PicodeArtifactsInput && currentPicodeLayout() !== 'agent';
	}
	serialize(): string {
		return '{}';
	}
	deserialize(): PicodeArtifactsInput {
		return new PicodeArtifactsInput();
	}
}
Registry.as<IEditorFactoryRegistry>(EditorExtensions.EditorFactory).registerEditorSerializer(PICODE_ARTIFACTS_INPUT_ID, PicodeArtifactsInputSerializer);

registerAction2(class extends Action2 {
	constructor() {
		super({
			id: PICODE_SHOW_ARTIFACTS_COMMAND_ID,
			title: localize2('picode.artifacts.command', "Show Library"),
			category: localize2('picode.category', "PiCode"),
			icon: Codicon.library,
			f1: true,
		});
	}
	run(accessor: ServicesAccessor): Promise<void> {
		return openPicodePage(accessor, PicodeArtifactsInput, () => new PicodeArtifactsInput());
	}
});

// The Editor layout's activity bar gets a Library icon; clicking it opens the page. The view
// behind it only shows if something else opens it, and offers the same page.
const ARTIFACTS_CONTAINER_ID = 'workbench.view.picodeArtifacts';
const ARTIFACTS_VIEW_ID = 'picode.artifacts.launcher';
const editorLayoutOnly = ContextKeyExpr.equals(`config.${PICODE_LAYOUT_SETTING}`, 'editor');

const artifactsContainer = Registry.as<IViewContainersRegistry>(ViewExtensions.ViewContainersRegistry).registerViewContainer({
	id: ARTIFACTS_CONTAINER_ID,
	title: localize2('picode.artifacts.title', "Library"),
	icon: Codicon.library,
	ctorDescriptor: new SyncDescriptor(ViewPaneContainer, [ARTIFACTS_CONTAINER_ID, { mergeViewWithContainerWhenSingleView: true }]),
	storageId: ARTIFACTS_CONTAINER_ID,
	hideIfEmpty: true,
	// After Extensions.
	order: 5,
}, ViewContainerLocation.Sidebar, { doNotRegisterOpenCommand: true });

Registry.as<IViewsRegistry>(ViewExtensions.ViewsRegistry).registerViews([{
	id: ARTIFACTS_VIEW_ID,
	name: localize2('picode.artifacts.title', "Library"),
	containerIcon: Codicon.library,
	ctorDescriptor: new SyncDescriptor(PicodeArtifactsLauncherView),
	canToggleVisibility: false,
	canMoveView: false,
	when: editorLayoutOnly,
}], artifactsContainer);

picodeActivityPages.set(ARTIFACTS_CONTAINER_ID, {
	commandId: PICODE_SHOW_ARTIFACTS_COMMAND_ID,
	applies: configurationService => picodeLayoutOf(configurationService) === 'editor',
	shows: editor => editor instanceof PicodeArtifactsInput,
});

MenuRegistry.appendMenuItem(MenuId.MenubarViewMenu, {
	group: '3_views',
	command: { id: PICODE_SHOW_ARTIFACTS_COMMAND_ID, title: localize({ key: 'picodeMiArtifacts', comment: ['&& denotes a mnemonic'] }, "&&Library") },
	order: 6,
});
