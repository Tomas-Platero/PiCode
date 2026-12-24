/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Artifacts: a page with everything pi made in this window's sessions (documents, pages,
 * pictures), as cards. A card opens in its viewer and can be shared with a link (3 free, more with Pro).
 *
 * In the Agent layout the page takes the chat's place: the chat steps aside while it is open and
 * comes back when the page closes (Esc) or a session is opened. In the Editor layout it is a tab.
 */

import './media/picodeArtifacts.css';
import './media/picodePageHero.css';
import { drawPicodePageStats } from './picodePageHero.js';
import { $, addDisposableListener, append, clearNode, EventType, getWindow } from '../../../../base/browser/dom.js';
import { skeletonBlock } from './picodeSkeleton.js';
import { StandardKeyboardEvent } from '../../../../base/browser/keyboardEvent.js';
import { toAction, IAction, Separator } from '../../../../base/common/actions.js';
import { CancellationToken } from '../../../../base/common/cancellation.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { fromNow } from '../../../../base/common/date.js';
import { KeyCode } from '../../../../base/common/keyCodes.js';
import { DisposableStore, toDisposable } from '../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { URI } from '../../../../base/common/uri.js';
import { localize, localize2 } from '../../../../nls.js';
import { Action2, registerAction2, MenuId, MenuRegistry } from '../../../../platform/actions/common/actions.js';
import { IClipboardService } from '../../../../platform/clipboard/common/clipboardService.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { IContextMenuService } from '../../../../platform/contextview/browser/contextView.js';
import { IDialogService } from '../../../../platform/dialogs/common/dialogs.js';
import { IEditorOptions } from '../../../../platform/editor/common/editor.js';
import { IFileService } from '../../../../platform/files/common/files.js';
import { SyncDescriptor } from '../../../../platform/instantiation/common/descriptors.js';
import { IInstantiationService, ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { INotificationService, Severity } from '../../../../platform/notification/common/notification.js';
import { IOpenerService } from '../../../../platform/opener/common/opener.js';
import { IProductService } from '../../../../platform/product/common/productService.js';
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
import { IChatWidgetService } from '../../chat/browser/chat.js';
import { openSessionByResource } from '../../chat/browser/agentSessions/agentSessionsOpener.js';
import { IPicodeProEntitlement } from './account/picodeProEntitlement.js';
import { PICODE_AUTH_PROVIDER_ID } from './picodeAccountProvider.js';
import {
	artifactsOf, IPicodeArtifact, IPicodeShare, PICODE_MAX_SHARE_BYTES, PicodeArtifactKind, PicodeArtifactsTab,
	shareOfArtifact, sharesOf, shareUrl, sizeLabel, visibleArtifacts,
} from './picodeArtifactsData.js';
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
/** Pictures larger than this show their emoji instead of a thumbnail. */
const MAX_THUMBNAIL_BYTES = 12 * 1024 * 1024;
const MAX_PREVIEW_TEXT_BYTES = 64 * 1024;

const KIND_FILTERS: ReadonlyArray<{ readonly kind: PicodeArtifactKind; readonly label: () => string }> = [
	{ kind: 'document', label: () => localize('picode.artifacts.kind.documents', "Documents") },
	{ kind: 'page', label: () => localize('picode.artifacts.kind.pages', "Pages") },
	{ kind: 'image', label: () => localize('picode.artifacts.kind.images', "Images") },
	{ kind: 'pdf', label: () => localize('picode.artifacts.kind.pdfs', "PDFs") },
	{ kind: 'sheet', label: () => localize('picode.artifacts.kind.sheets', "Spreadsheets") },
	{ kind: 'slides', label: () => localize('picode.artifacts.kind.slides', "Slides") },
	{ kind: 'video', label: () => localize('picode.artifacts.kind.videos', "Videos") },
	{ kind: 'audio', label: () => localize('picode.artifacts.kind.audio', "Audio") },
];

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
	private grid!: HTMLElement;
	private tabsHost!: HTMLElement;
	private statsHost!: HTMLElement;
	private filtersHost!: HTMLElement;
	private search!: HTMLInputElement;
	private artifacts: IPicodeArtifact[] = [];
	private shares: IPicodeShare[] = [];
	private tab: PicodeArtifactsTab = 'all';
	private kind: PicodeArtifactKind | undefined;
	private loaded = false;
	private lastDrawn = '';
	private readonly cardStore = this._register(new DisposableStore());
	private readonly filterStore = this._register(new DisposableStore());
	private readonly visibleStore = this._register(new DisposableStore());
	private readonly thumbnails = new Map<string, { readonly key: string; readonly url: string }>();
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
		@IProductService private readonly productService: IProductService,
		@IAuthenticationService private readonly authenticationService: IAuthenticationService,
		@IPicodeProEntitlement private readonly entitlement: IPicodeProEntitlement,
		@IChatWidgetService private readonly chatWidgetService: IChatWidgetService,
		@IInstantiationService private readonly instantiationService: IInstantiationService,
		@IEditorService private readonly editorService: IEditorService,
	) {
		super(PicodeArtifactsEditor.ID, group, telemetryService, themeService, storageService);
		this._register(toDisposable(() => this.thumbnails.forEach(entry => URL.revokeObjectURL(entry.url))));
	}

	protected createEditor(parent: HTMLElement): void {
		this.root = append(parent, $('.picode-artifacts', { tabindex: '-1' }));
		const page = append(this.root, $('.picode-artifacts-page.picode-page'));
		const header = append(page, $('.picode-artifacts-header.picode-page-hero'));
		header.appendChild(buildPicodeMascot('library'));
		const titles = append(header, $('div'));
		append(titles, $('h1.picode-artifacts-title')).textContent = localize('picode.artifacts.title', "Artifacts");
		append(titles, $('p.picode-artifacts-subtitle')).textContent = localize('picode.artifacts.subtitle', "Everything PiCode made for you: documents, pages and pictures, ready to open or share.");
		this.statsHost = append(header, $('.picode-page-stats'));

		const bar = append(page, $('.picode-artifacts-bar'));
		this.tabsHost = append(bar, $('.picode-artifacts-tabs', { role: 'tablist' }));
		const searchBox = append(bar, $('.picode-artifacts-search'));
		append(searchBox, $(`span${ThemeIcon.asCSSSelector(Codicon.search)}`));
		this.search = append(searchBox, $('input', { type: 'search', placeholder: localize('picode.artifacts.search', "Search artifacts"), 'aria-label': localize('picode.artifacts.search', "Search artifacts") })) as HTMLInputElement;
		this._register(addDisposableListener(this.search, EventType.INPUT, () => this.draw()));

		this.filtersHost = append(page, $('.picode-artifacts-filters'));
		this.grid = append(page, $('.picode-artifacts-grid', { role: 'list' }));

		this._register(addDisposableListener(this.root, EventType.KEY_DOWN, e => {
			const event = new StandardKeyboardEvent(e);
			if (event.equals(KeyCode.Escape) && getWindow(this.root).document.activeElement !== this.search) {
				event.preventDefault();
				void this.group.closeEditor(this.input ?? undefined);
			}
		}));
		this._register(this.entitlement.onDidChange(() => { this.lastDrawn = ''; void this.refresh(true); }));
		this.drawTabs();
		this.drawFilters(new Map());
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
			const timer = window.setInterval(() => void this.refresh(false), REFRESH_MS);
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
		const listed = artifactsOf(await this.commandService.executeCommand(LIST_COMMAND).catch(() => undefined));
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

	private drawTabs(): void {
		clearNode(this.tabsHost);
		const tabs: ReadonlyArray<{ id: PicodeArtifactsTab; label: string }> = [
			{ id: 'all', label: localize('picode.artifacts.tab.all', "All") },
			{ id: 'session', label: localize('picode.artifacts.tab.session', "This session") },
			{ id: 'shared', label: localize('picode.artifacts.tab.shared', "Shared") },
		];
		for (const tab of tabs) {
			const button = append(this.tabsHost, $('button.picode-artifacts-tab', { type: 'button', role: 'tab', 'aria-selected': String(tab.id === this.tab) }));
			button.textContent = tab.label;
			button.classList.toggle('selected', tab.id === this.tab);
			this._register(addDisposableListener(button, EventType.CLICK, () => {
				this.tab = tab.id;
				this.drawTabs();
				this.draw();
			}));
		}
	}

	/** One chip per kind there is something of, each saying how many; the picked one always stays. */
	private drawFilters(counts: ReadonlyMap<PicodeArtifactKind, number>): void {
		this.filterStore.clear();
		clearNode(this.filtersHost);
		const chip = (label: string, kind: PicodeArtifactKind | undefined, icon: ThemeIcon) => {
			const button = append(this.filtersHost, $('button.picode-artifacts-chip', { type: 'button', 'aria-pressed': String(this.kind === kind) }));
			button.classList.toggle('selected', this.kind === kind);
			button.classList.add(`kind-${kind ?? 'all'}`);
			append(button, $(`span${ThemeIcon.asCSSSelector(icon)}`));
			append(button, $('span')).textContent = label;
			this.filterStore.add(addDisposableListener(button, EventType.CLICK, () => {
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
	}

	private draw(): void {
		if (!this.grid) {
			return;
		}
		drawPicodePageStats(this.statsHost, !this.loaded ? [] : [
			{ value: this.artifacts.length, label: localize('picode.artifacts.statMade', "Created") },
			{ value: this.artifacts.filter(artifact => shareOfArtifact(artifact, this.shares)).length, label: localize('picode.artifacts.statShared', "Shared"), ok: true },
		]);
		const sessionId = this.currentSessionId();
		const visible = visibleArtifacts(this.artifacts, this.shares, { tab: this.tab, sessionId, query: this.search.value, kind: this.kind });
		// The page looks again every few seconds: nothing is redrawn when nothing changed, so a menu
		// or a hover is never pulled out from under the pointer.
		const counts = new Map<PicodeArtifactKind, number>();
		for (const artifact of visibleArtifacts(this.artifacts, this.shares, { tab: this.tab, sessionId, query: this.search.value })) {
			counts.set(artifact.kind, (counts.get(artifact.kind) ?? 0) + 1);
		}
		const fingerprint = JSON.stringify([this.loaded, this.tab, this.kind, this.search.value.trim().length > 0, [...counts], visible.map(a => [a.id, a.size, a.createdAt, shareOfArtifact(a, this.shares)?.id]), this.entitlement.isPro, [...this.sharing]]);
		if (fingerprint === this.lastDrawn) {
			return;
		}
		this.lastDrawn = fingerprint;
		this.cardStore.clear();
		this.drawFilters(counts);
		clearNode(this.grid);
		if (!this.loaded) {
			// The first list is on its way: cards' places, so the page does not open blank.
			this.grid.setAttribute('aria-busy', 'true');
			for (let i = 0; i < 6; i++) {
				const card = skeletonBlock(this.grid, '168px');
				card.classList.add('picode-artifacts-skeleton');
				card.setAttribute('aria-hidden', 'true');
			}
			return;
		}
		this.grid.removeAttribute('aria-busy');
		if (visible.length === 0) {
			this.drawEmpty();
			return;
		}
		visible.forEach((artifact, index) => this.drawCard(artifact, index));
	}

	private drawEmpty(): void {
		const empty = append(this.grid, $('.picode-artifacts-empty'));
		const orb = append(empty, $('.picode-artifacts-orb', { 'aria-hidden': 'true' }));
		append(orb, $(`span${ThemeIcon.asCSSSelector(this.tab === 'shared' ? Codicon.link : Codicon.sparkle)}`));
		const filtered = this.search.value.trim().length > 0 || this.kind !== undefined;
		append(empty, $('h2')).textContent = filtered
			? localize('picode.artifacts.empty.filtered', "Nothing matches that")
			: this.tab === 'shared'
				? localize('picode.artifacts.empty.shared', "You haven’t shared anything yet")
				: localize('picode.artifacts.empty.title', "Nothing here yet");
		append(empty, $('p')).textContent = filtered
			? localize('picode.artifacts.empty.filteredHint', "Try another word or show everything.")
			: this.tab === 'shared'
				? localize('picode.artifacts.empty.sharedHint', "Use the link button on any card to send it to anyone.")
				: localize('picode.artifacts.empty.hint', "Ask PiCode for a report, a web page or a picture, and it will show up here.");
		if (!filtered && this.tab !== 'shared') {
			const button = append(empty, $('button.picode-artifacts-primary', { type: 'button' }));
			button.textContent = localize('picode.artifacts.empty.new', "New session");
			this.cardStore.add(addDisposableListener(button, EventType.CLICK, () => void this.commandService.executeCommand('workbench.action.chat.newChat')));
		}
	}

	private drawCard(artifact: IPicodeArtifact, index: number): void {
		const share = shareOfArtifact(artifact, this.shares);
		const card = append(this.grid, $(`.picode-artifacts-card.kind-${artifact.kind}`, { role: 'listitem', tabindex: '0', title: artifact.path }));
		card.style.setProperty('--picode-artifacts-delay', `${Math.min(index, 12) * 40}ms`);
		const preview = append(card, $('.picode-artifacts-preview'));
		const sheet = append(preview, $('.picode-artifacts-sheet'));
		append(sheet, $(`span.picode-artifacts-glyph${ThemeIcon.asCSSSelector(KIND_ICONS[artifact.kind])}`, { 'aria-hidden': 'true' }));
		void this.fillPreview(artifact, sheet);
		const busy = this.sharing.has(artifact.id);
		if (busy) {
			const badge = append(preview, $('span.picode-artifacts-badge.busy'));
			append(badge, $(`span${ThemeIcon.asCSSSelector(ThemeIcon.modify(Codicon.loading, 'spin'))}`));
			append(badge, $('span')).textContent = localize('picode.artifacts.sharing', "Creating link…");
		} else if (share) {
			const badge = append(preview, $('span.picode-artifacts-badge.shared'));
			append(badge, $(`span${ThemeIcon.asCSSSelector(Codicon.link)}`));
			append(badge, $('span')).textContent = localize('picode.artifacts.shared', "Shared");
		}

		// One click to share (or copy the link of something already shared), next to the menu.
		const actions = append(preview, $('.picode-artifacts-actions'));
		const quickLabel = share
			? localize('picode.artifacts.copyLink', "Copy link")
			: localize('picode.artifacts.shareQuick', "Share link");
		const quick = append(actions, $('button.picode-artifacts-action', { type: 'button', title: quickLabel, 'aria-label': quickLabel }));
		append(quick, $(`span${ThemeIcon.asCSSSelector(share ? Codicon.copy : Codicon.link)}`));
		quick.toggleAttribute('disabled', busy);
		const more = append(actions, $('button.picode-artifacts-action', { type: 'button', title: localize('picode.artifacts.more', "More actions"), 'aria-label': localize('picode.artifacts.more', "More actions") }));
		append(more, $(`span${ThemeIcon.asCSSSelector(Codicon.ellipsis)}`));

		const meta = append(card, $('.picode-artifacts-meta'));
		const tile = append(meta, $('.picode-artifacts-icon', { 'aria-hidden': 'true' }));
		append(tile, $(`span${ThemeIcon.asCSSSelector(KIND_ICONS[artifact.kind])}`));
		const names = append(meta, $('.picode-artifacts-names'));
		append(names, $('.picode-artifacts-name')).textContent = artifact.name;
		const detail = append(names, $('.picode-artifacts-detail'));
		detail.textContent = `${artifact.sessionLabel || localize('picode.artifacts.untitled', "Untitled session")} · ${fromNow(artifact.createdAt, true)} · ${sizeLabel(artifact.size)}`;

		const open = () => void this.open(artifact);
		const menu = (anchor: HTMLElement | { x: number; y: number }) => this.contextMenuService.showContextMenu({
			getAnchor: () => anchor,
			getActions: () => this.actionsFor(artifact, share),
		});
		this.cardStore.add(addDisposableListener(card, EventType.CLICK, e => { if (!actions.contains(e.target as Node)) { open(); } }));
		this.cardStore.add(addDisposableListener(card, EventType.KEY_DOWN, e => {
			const event = new StandardKeyboardEvent(e);
			if (event.equals(KeyCode.Enter) || event.equals(KeyCode.Space)) {
				event.preventDefault();
				open();
			}
		}));
		this.cardStore.add(addDisposableListener(card, EventType.CONTEXT_MENU, e => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }); }));
		this.cardStore.add(addDisposableListener(more, EventType.CLICK, e => { e.stopPropagation(); menu(more); }));
		this.cardStore.add(addDisposableListener(quick, EventType.CLICK, e => {
			e.stopPropagation();
			void (share ? this.copyLink(share) : this.share(artifact));
		}));
	}

	/** The picture itself, or the first lines of a document; the emoji stays when neither can be read. */
	private async fillPreview(artifact: IPicodeArtifact, sheet: HTMLElement): Promise<void> {
		const key = `${artifact.path}:${artifact.size}:${artifact.createdAt}`;
		try {
			if (artifact.kind === 'image' && artifact.size <= MAX_THUMBNAIL_BYTES) {
				let cached = this.thumbnails.get(artifact.id);
				if (cached?.key !== key) {
					const bytes = (await this.fileService.readFile(URI.file(artifact.path))).value.buffer;
					const type = artifact.name.toLowerCase().endsWith('.svg') ? 'image/svg+xml' : '';
					if (cached) {
						URL.revokeObjectURL(cached.url);
					}
					cached = { key, url: URL.createObjectURL(new Blob([bytes.slice().buffer], type ? { type } : {})) };
					this.thumbnails.set(artifact.id, cached);
				}
				clearNode(sheet);
				sheet.classList.add('picture');
				append(sheet, $('img', { src: cached.url, alt: artifact.name, draggable: 'false' }));
				return;
			}
			if (artifact.kind === 'document' && /\.(md|markdown|txt)$/i.test(artifact.name) || artifact.kind === 'page' || /\.csv$/i.test(artifact.name)) {
				const content = await this.fileService.readFile(URI.file(artifact.path), { length: MAX_PREVIEW_TEXT_BYTES });
				const text = artifact.kind === 'page' ? pageText(content.value.toString()) : content.value.toString();
				const lines = text.split(/\r?\n/).map(line => line.trim()).filter(line => line.length > 0).slice(0, 9);
				if (lines.length === 0) {
					return;
				}
				clearNode(sheet);
				sheet.classList.add('text');
				lines.forEach((line, index) => {
					const heading = index === 0 || /^#{1,3}\s/.test(line);
					append(sheet, $(heading ? 'strong' : 'span')).textContent = line.replace(/^#{1,6}\s+/, '').slice(0, 120);
				});
			}
		} catch {
			// Unreadable right now (moved, locked, still being written): the emoji says what it is.
		}
	}

	private actionsFor(artifact: IPicodeArtifact, share: IPicodeShare | undefined): IAction[] {
		const actions: IAction[] = [
			toAction({ id: 'open', label: localize('picode.artifacts.open', "Open"), run: () => this.open(artifact) }),
			toAction({ id: 'session', label: localize('picode.artifacts.openSession', "Go to session"), run: () => this.openSession(artifact) }),
			toAction({ id: 'reveal', label: localize('picode.artifacts.reveal', "Show in folder"), run: () => this.commandService.executeCommand('revealFileInOS', URI.file(artifact.path)) }),
			toAction({ id: 'copyPath', label: localize('picode.artifacts.copyPath', "Copy path"), run: () => this.clipboardService.writeText(artifact.path) }),
			new Separator(),
		];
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

	private async open(artifact: IPicodeArtifact): Promise<void> {
		const resource = URI.file(artifact.path);
		switch (artifact.kind) {
			case 'image':
				await this.commandService.executeCommand(PICODE_OPEN_IMAGE_COMMAND_ID, { images: [{ resource: resource.toString(), name: artifact.name }], index: 0 });
				return;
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

/** The readable words of a page: its title, then its text, without tags or scripts. */
function pageText(html: string): string {
	const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '';
	const body = html
		.replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, ' ')
		.replace(/<\/(p|div|h[1-6]|li|section|article|br)>/gi, '\n')
		.replace(/<[^>]+>/g, ' ')
		.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, '\'');
	return `${title.trim()}\n${body}`.split('\n').map(line => line.replace(/\s+/g, ' ').trim()).join('\n');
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
		button.textContent = localize('picode.artifacts.launch', "Open Artifacts");
		this._register(addDisposableListener(button, EventType.CLICK, () => void this.commandService.executeCommand(PICODE_SHOW_ARTIFACTS_COMMAND_ID)));
	}
}

// -- Registration --------------------------------------------------------------------------------

Registry.as<IEditorPaneRegistry>(EditorExtensions.EditorPane).registerEditorPane(
	EditorPaneDescriptor.create(PicodeArtifactsEditor, PICODE_ARTIFACTS_EDITOR_ID, localize('picode.artifacts.title', "Artifacts")),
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
			title: localize2('picode.artifacts.command', "Show Artifacts"),
			category: localize2('picode.category', "PiCode"),
			icon: Codicon.library,
			f1: true,
		});
	}
	run(accessor: ServicesAccessor): Promise<void> {
		return openPicodePage(accessor, PicodeArtifactsInput, () => new PicodeArtifactsInput());
	}
});

// The Editor layout's activity bar gets an Artifacts icon; clicking it opens the page. The view
// behind it only shows if something else opens it, and offers the same page.
const ARTIFACTS_CONTAINER_ID = 'workbench.view.picodeArtifacts';
const ARTIFACTS_VIEW_ID = 'picode.artifacts.launcher';
const editorLayoutOnly = ContextKeyExpr.equals(`config.${PICODE_LAYOUT_SETTING}`, 'editor');

const artifactsContainer = Registry.as<IViewContainersRegistry>(ViewExtensions.ViewContainersRegistry).registerViewContainer({
	id: ARTIFACTS_CONTAINER_ID,
	title: localize2('picode.artifacts.title', "Artifacts"),
	icon: Codicon.library,
	ctorDescriptor: new SyncDescriptor(ViewPaneContainer, [ARTIFACTS_CONTAINER_ID, { mergeViewWithContainerWhenSingleView: true }]),
	storageId: ARTIFACTS_CONTAINER_ID,
	hideIfEmpty: true,
	// After Extensions.
	order: 5,
}, ViewContainerLocation.Sidebar, { doNotRegisterOpenCommand: true });

Registry.as<IViewsRegistry>(ViewExtensions.ViewsRegistry).registerViews([{
	id: ARTIFACTS_VIEW_ID,
	name: localize2('picode.artifacts.title', "Artifacts"),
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
	command: { id: PICODE_SHOW_ARTIFACTS_COMMAND_ID, title: localize({ key: 'picodeMiArtifacts', comment: ['&& denotes a mnemonic'] }, "&&Artifacts") },
	order: 6,
});
