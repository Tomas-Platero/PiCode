/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import './media/picodeConnectors.css';
import './media/picodePageHero.css';
import { $, addDisposableListener, append, clearNode, EventType, getWindow } from '../../../../base/browser/dom.js';
import { StandardKeyboardEvent } from '../../../../base/browser/keyboardEvent.js';
import { toAction } from '../../../../base/common/actions.js';
import { CancellationToken, CancellationTokenSource } from '../../../../base/common/cancellation.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { disposableTimeout, RunOnceScheduler } from '../../../../base/common/async.js';
import { isCancellationError } from '../../../../base/common/errors.js';
import { KeyCode } from '../../../../base/common/keyCodes.js';
import { DisposableStore, MutableDisposable, toDisposable } from '../../../../base/common/lifecycle.js';
import { autorun } from '../../../../base/common/observable.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { localize, localize2 } from '../../../../nls.js';
import { buildPicodeMascot } from './picodeMascot.js';
import { Action2, MenuId, MenuRegistry, registerAction2 } from '../../../../platform/actions/common/actions.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { ConfigurationScope, Extensions as ConfigurationExtensions, IConfigurationRegistry } from '../../../../platform/configuration/common/configurationRegistry.js';
import { ContextKeyExpr, IContextKeyService } from '../../../../platform/contextkey/common/contextkey.js';
import { IContextMenuService } from '../../../../platform/contextview/browser/contextView.js';
import { IDialogService } from '../../../../platform/dialogs/common/dialogs.js';
import { IEditorOptions } from '../../../../platform/editor/common/editor.js';
import { IHoverService } from '../../../../platform/hover/browser/hover.js';
import { SyncDescriptor } from '../../../../platform/instantiation/common/descriptors.js';
import { IInstantiationService, ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { IKeybindingService } from '../../../../platform/keybinding/common/keybinding.js';
import { ILogService } from '../../../../platform/log/common/log.js';
import { INotificationService } from '../../../../platform/notification/common/notification.js';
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
import { Extensions as ViewExtensions, IViewContainersRegistry, IViewDescriptorService, IViewsRegistry, ViewContainerLocation } from '../../../common/views.js';
import { IEditorGroup } from '../../../services/editor/common/editorGroupsService.js';
import { IEditorService } from '../../../services/editor/common/editorService.js';
import { IPathService } from '../../../services/path/common/pathService.js';
import { ChatConfiguration } from '../../chat/common/constants.js';
import { ContributionEnablementState, isContributionEnabled } from '../../chat/common/enablement.js';
import { IAgentPlugin, IAgentPluginService } from '../../chat/common/plugins/agentPluginService.js';
import { IPluginInstallService } from '../../chat/common/plugins/pluginInstallService.js';
import { IMarketplacePlugin, IPluginMarketplaceService } from '../../chat/common/plugins/pluginMarketplaceService.js';
import { PICODE_CONNECTORS_EDITOR_ID, PICODE_CONNECTORS_INPUT_ID, PicodeConnectorsInput } from './picodeConnectorsInput.js';
import { parseMarketplaceReferences } from '../../chat/common/plugins/marketplaceReference.js';
import { currentPicodeLayout, PICODE_LAYOUT_SETTING, picodeLayoutOf } from './picodeLayoutStyle.js';
import { PICODE_PI_RUNTIME_SETTING } from './picodeConfiguration.js';
import { openPicodePage } from './picodePageBesideChat.js';
import { PicodeMcpServersWidget } from './picodeMcpSection.js';
import { isMainList, isOfficial, MAIN_LIST, personPlugins, pluginAccountsRead } from './picodePlugins.js';
import { createServiceLogo, displayNameOf } from './picodeServiceLogo.js';
import { skeletonBlock } from './picodeSkeleton.js';
import { drawPicodePageStats } from './picodePageHero.js';
import { categoryLabel, categoryOf, CONNECTOR_CATEGORIES } from './picodeConnectorCategories.js';
import { IClipboardService } from '../../../../platform/clipboard/common/clipboardService.js';
import { IOpenerService } from '../../../../platform/opener/common/opener.js';
import { IProductService } from '../../../../platform/product/common/productService.js';
import { URI } from '../../../../base/common/uri.js';
import { PicodeConnectorService } from './account/issues/picodeConnectorAuth.js';
import { IPicodeConnectorService, PicodeConnectOutcome } from './account/issues/picodeConnectorService.js';
import { outcomeMessage } from './account/issues/picodeIssueActions.js';
import { getConnectors, IPicodeConnector } from './account/picodeConnectors.js';
import { IPicodeProEntitlement } from './account/picodeProEntitlement.js';

export const PICODE_SHOW_CONNECTORS_COMMAND_ID = 'picode.connectors.show';

Registry.as<IConfigurationRegistry>(ConfigurationExtensions.Configuration).registerConfiguration({
	id: 'picode.connectors',
	type: 'object',
	properties: {
		[ChatConfiguration.PluginMarketplaces]: {
			type: 'array',
			// A project's settings cannot add a list: it could pass its own apps off as PiCode's.
			scope: ConfigurationScope.APPLICATION,
			items: { type: 'string' },
			default: [MAIN_LIST],
			markdownDescription: localize('picode.connectors.lists', "Lists of apps shown in Connectors. Each one is a repository, written as `owner/name`."),
		},
	},
});

/** What the connector answers for each installed plugin. */
type AccountState = 'none' | 'signedOut' | 'signedIn' | 'unavailable';

/**
 * The registered app a connector signs in with, when its service lets no app register itself
 * (docs/PLUGINS.md): Google's, or one the owner made for Asana or Box. Without that app's keys in
 * this PiCode, the card says it is coming soon instead of offering an install that cannot sign in.
 */
function registeredAppOf(name: string): string | undefined {
	if (name === 'gmail' || name.startsWith('google-')) {
		return 'google';
	}
	return name === 'asana' || name === 'box' ? name : undefined;
}

interface IConnector {
	readonly name: string;
	readonly title: string;
	readonly description: string;
	readonly listed: IMarketplacePlugin | undefined;
	readonly installed: IAgentPlugin | undefined;
	/** A Pro connection (GitHub or Jira issues): signed in through PiCode's server, not installed. */
	readonly pro?: IPicodeConnector;
}

/** A Pro connection on its way: the code to type (GitHub) and how to stop. */
interface IProAttempt {
	cancel(): void;
	code?: string;
}

class PicodeConnectorsEditor extends EditorPane {
	static readonly ID = PICODE_CONNECTORS_EDITOR_ID;

	private root!: HTMLElement;
	/** The person's apps, then their servers, then the apps to add: three blocks, so drawing one leaves the others. */
	private mine!: HTMLElement;
	private servers!: PicodeMcpServersWidget;
	private content!: HTMLElement;
	/** Opened on the servers: the page keeps them in view while the rest of it arrives. */
	private readonly keepServersInView = this._register(new MutableDisposable());
	private search!: HTMLInputElement;
	private stats!: HTMLElement;
	private toolbar!: HTMLElement;
	private filters!: HTMLElement;
	/** The chip picked under the search: everything, the connected apps, or one category. */
	private filter: string = 'all';
	private listed: readonly IMarketplacePlugin[] | 'loading' | 'failed' = 'loading';
	private installed: readonly IAgentPlugin[] = [];
	private accounts: Record<string, AccountState> = {};
	/** The registered apps this PiCode has keys for; unknown until the connector answers. */
	private apps: Record<string, boolean> | undefined;
	/** What is being done to a card right now, said on its button. */
	private readonly busy = new Map<string, string>();
	private refreshRequest = 0;
	/** The card waiting for the browser: its sign-in can be cancelled. */
	private signingIn: string | undefined;
	private statusRetries = 0;
	private readonly statusRetry = this._register(new MutableDisposable());
	private readonly entering = this._register(new MutableDisposable());
	private readonly refreshSoon = this._register(new RunOnceScheduler(() => void this.refreshInstalled(), 300));
	private readonly cardStore = this._register(new DisposableStore());
	private readonly requests = this._register(new DisposableStore());
	private readonly proAttempts = new Map<PicodeConnectorService, IProAttempt>();
	/** The last failed Pro attempt's sentence, kept until the person tries again. */
	private readonly proMessages = new Map<PicodeConnectorService, string>();

	constructor(
		group: IEditorGroup,
		@ITelemetryService telemetryService: ITelemetryService,
		@IThemeService themeService: IThemeService,
		@IStorageService storageService: IStorageService,
		@IAgentPluginService private readonly pluginService: IAgentPluginService,
		@IPluginMarketplaceService private readonly marketplaceService: IPluginMarketplaceService,
		@IPluginInstallService private readonly installService: IPluginInstallService,
		@IConfigurationService private readonly configurationService: IConfigurationService,
		@IPathService private readonly pathService: IPathService,
		@ICommandService private readonly commandService: ICommandService,
		@IContextMenuService private readonly contextMenuService: IContextMenuService,
		@INotificationService private readonly notificationService: INotificationService,
		@IDialogService private readonly dialogService: IDialogService,
		@ILogService private readonly logService: ILogService,
		@IPicodeConnectorService private readonly connectorService: IPicodeConnectorService,
		@IPicodeProEntitlement private readonly entitlement: IPicodeProEntitlement,
		@IClipboardService private readonly clipboardService: IClipboardService,
		@IOpenerService private readonly openerService: IOpenerService,
		@IProductService private readonly productService: IProductService,
		@IInstantiationService private readonly instantiationService: IInstantiationService,
	) {
		super(PicodeConnectorsEditor.ID, group, telemetryService, themeService, storageService);
		this._register(this.connectorService.onDidChange(() => this.draw()));
		this._register(this.entitlement.onDidChange(() => this.draw()));
	}

	override dispose(): void {
		for (const attempt of this.proAttempts.values()) {
			attempt.cancel();
		}
		super.dispose();
	}

	/** In "Your apps": installed, or a Pro connection that is signed in. */
	private isMine(connector: IConnector): boolean {
		return connector.pro ? this.entitlement.isPro && !!connector.pro.issues && this.connectorService.isConnected(connector.pro.issues) : !!connector.installed;
	}

	protected createEditor(parent: HTMLElement): void {
		this.root = append(parent, $('.picode-connectors', { tabindex: '-1' }));
		const page = append(this.root, $('.picode-connectors-page.picode-page'));
		// The header is a card of its own: the robot plugging in, what the page is for, and the count.
		const header = append(page, $('.picode-connectors-header.picode-page-hero'));
		header.appendChild(buildPicodeMascot('connectors'));
		const titles = append(header, $('div.picode-connectors-titles'));
		append(titles, $('h1.picode-connectors-title')).textContent = localize('picode.connectors.title', "Connectors");
		append(titles, $('p.picode-connectors-subtitle')).textContent = localize('picode.connectors.subtitle', "Connect PiCode to the apps you use. They work from your next message.");
		this.stats = append(header, $('.picode-page-stats'));
		// Search and filters stay at the top while the list scrolls under them.
		const toolbar = this.toolbar = append(page, $('.picode-connectors-toolbar'));
		const searchBox = append(toolbar, $('.picode-connectors-search'));
		append(searchBox, $(`span${ThemeIcon.asCSSSelector(Codicon.search)}`));
		const searchLabel = localize('picode.connectors.search', "Search apps");
		this.search = append(searchBox, $('input', { type: 'search', placeholder: searchLabel, 'aria-label': searchLabel })) as HTMLInputElement;
		this._register(addDisposableListener(this.search, EventType.INPUT, () => this.draw()));
		this.filters = append(toolbar, $('.picode-connectors-filters', { role: 'toolbar', 'aria-label': localize('picode.connectors.filters', "Filter apps") }));
		this.mine = append(page, $('.picode-connectors-content'));
		this.servers = this._register(this.instantiationService.createInstance(PicodeMcpServersWidget, page));
		this.content = append(page, $('.picode-connectors-content'));
		this._register(this.servers.onDidChange(() => this.draw()));
		for (const event of [EventType.WHEEL, EventType.MOUSE_DOWN, EventType.KEY_DOWN]) {
			this._register(addDisposableListener(this.root, event, () => this.keepServersInView.clear()));
		}

		this._register(addDisposableListener(this.root, EventType.KEY_DOWN, e => {
			const event = new StandardKeyboardEvent(e);
			if (event.equals(KeyCode.Escape) && getWindow(this.root).document.activeElement !== this.search) {
				event.preventDefault();
				void this.group.closeEditor(this.input ?? undefined);
			}
		}));
		this._register(autorun(reader => {
			for (const plugin of this.pluginService.plugins.read(reader)) {
				// Its servers are read after the plugin appears, and they decide whether to sign in.
				plugin.mcpServerDefinitions.read(reader);
				plugin.enablement.read(reader);
			}
			this.refreshSoon.schedule();
		}));
		this._register(this.configurationService.onDidChangeConfiguration(e => {
			if (e.affectsConfiguration(PICODE_PI_RUNTIME_SETTING)) {
				this.draw();
			}
		}));
	}

	override async setInput(input: EditorInput, options: IEditorOptions | undefined, context: IEditorOpenContext, token: CancellationToken): Promise<void> {
		await super.setInput(input, options, context, token);
		// The cards rise in once when the page opens, not again on every search or refresh.
		this.root.classList.add('entering');
		this.entering.value = disposableTimeout(() => this.root.classList.remove('entering'), 1200);
		this.draw();
		void this.loadList();
		void this.refreshInstalled();
		void this.servers.refresh();
	}

	/** Scrolls to the servers, and stays on them until the page has loaded or the person moves. */
	showServers(): void {
		this.filter = 'all';
		this.search.value = '';
		this.keepServersInView.value = disposableTimeout(() => this.keepServersInView.clear(), 6000);
		this.draw();
	}

	override focus(): void {
		super.focus();
		this.search?.focus();
	}

	override layout(): void {
		// The page is a scrolling column: its own CSS sizes it.
	}

	private async loadList(): Promise<void> {
		this.requests.clear();
		const source = new CancellationTokenSource();
		this.requests.add(toDisposable(() => source.dispose(true)));
		if (this.listed === 'failed') {
			this.listed = 'loading';
			this.draw();
		}
		let failed = false;
		try {
			const plugins = await this.marketplaceService.fetchMarketplacePlugins(source.token, undefined, { onMarketplaceError: () => failed = true });
			// Only the person's own lists: the editor also reads some from project files.
			const own = new Set(parseMarketplaceReferences(this.configurationService.getValue<string[]>(ChatConfiguration.PluginMarketplaces) ?? []).map(list => list.canonicalId));
			const shown = plugins.filter(plugin => own.has(plugin.marketplaceReference.canonicalId))
				.sort((a, b) => Number(isMainList(b)) - Number(isMainList(a)))
				.filter((plugin, index, all) => all.findIndex(other => other.name === plugin.name) === index);
			if (source.token.isCancellationRequested) {
				return;
			}
			this.listed = shown.length === 0 && failed ? 'failed' : shown;
		} catch (error) {
			if (isCancellationError(error) || source.token.isCancellationRequested) {
				return;
			}
			this.logService.warn('picode connectors: the list could not be read', error);
			this.listed = 'failed';
		}
		this.draw();
	}

	private async refreshInstalled(): Promise<void> {
		const request = ++this.refreshRequest;
		this.installed = await personPlugins(this.pluginService.plugins.get(), this.configurationService, this.pathService);
		this.draw();
		try {
			const apps = await this.commandService.executeCommand<Record<string, boolean>>('picode.plugins.apps') ?? {};
			if (request !== this.refreshRequest) {
				return;
			}
			this.apps = apps;
			this.draw();
			const accounts = await this.commandService.executeCommand<Record<string, AccountState>>('picode.plugins.accounts') ?? {};
			// A later look has started: its answer is the current one.
			if (request !== this.refreshRequest) {
				return;
			}
			this.accounts = accounts;
			pluginAccountsRead.fire(accounts);
			this.statusRetries = 0;
		} catch (error) {
			// Usually the agent is still starting: look again a few times.
			this.logService.warn('picode connectors: the sign-ins could not be read', error);
			if (!this._store.isDisposed && this.statusRetries++ < 3) {
				this.statusRetry.value = disposableTimeout(() => void this.refreshInstalled(), 5000);
			}
		}
		this.draw();
	}

	private connectors(): IConnector[] {
		const installed = new Map(this.installed.map(plugin => [plugin.label, plugin]));
		const connectors: IConnector[] = [];
		for (const plugin of Array.isArray(this.listed) ? this.listed : []) {
			connectors.push({ name: plugin.name, title: displayNameOf(plugin.name), description: plugin.description, listed: plugin, installed: installed.get(plugin.name) });
			installed.delete(plugin.name);
		}
		for (const [name, plugin] of installed) {
			connectors.push({ name, title: displayNameOf(name), description: plugin.fromMarketplace?.description ?? localize('picode.connectors.fromFolder', "Added from a folder on this computer."), listed: undefined, installed: plugin });
		}
		for (const pro of getConnectors()) {
			if (pro.issues) {
				connectors.push({ name: pro.issues === 'github' ? 'github-issues' : 'jira-issues', title: pro.label, description: pro.description, listed: undefined, installed: undefined, pro });
			}
		}
		return connectors.sort((a, b) => Number(!this.isMine(a)) - Number(!this.isMine(b)) || a.title.localeCompare(b.title));
	}

	private draw(): void {
		if (!this.content || this._store.isDisposed) {
			return;
		}
		const focused = this.root.querySelector('button:focus')?.getAttribute('data-connector');
		this.cardStore.clear();
		clearNode(this.mine);
		clearNode(this.content);
		if (this.listed === 'failed') {
			const notice = append(this.mine, $('.picode-connectors-notice'));
			append(notice, $('span')).textContent = localize('picode.connectors.failed', "PiCode couldn’t load the list of apps. Check your connection and try again.");
			this.button(notice, localize('picode.connectors.retry', "Try again"), true, () => void this.loadList());
		}
		if (this.configurationService.getValue(PICODE_PI_RUNTIME_SETTING) === 'external') {
			append(this.mine, $('.picode-connectors-notice')).textContent = localize('picode.connectors.external', "These apps work with PiCode’s built-in agent. You’re using the one installed on your computer, so it won’t see them.");
		}
		const all = this.connectors();
		this.drawStats(all);
		this.drawFilters(all);
		const query = this.search.value.trim().toLowerCase();
		this.drawServers(query);
		const shown = all
			.filter(connector => this.filter === 'all' || (this.filter === 'connected' ? this.isMine(connector) : this.filter === 'pro' ? !!connector.pro : categoryOf(connector.name) === this.filter))
			.filter(connector => `${connector.title} ${connector.description}`.toLowerCase().includes(query));
		const mine = shown.filter(connector => this.isMine(connector));
		const others = shown.filter(connector => !this.isMine(connector));
		const section = (title: string, count: number, parent = this.content) => {
			const heading = append(parent, $('h2.picode-connectors-section'));
			heading.textContent = title;
			append(heading, $('span.count')).textContent = String(count);
		};
		// Browsing everything, the apps to add come shelf by shelf instead of one long grid.
		const shelves = this.filter === 'all' && !query;
		if (mine.length > 0) {
			section(localize('picode.connectors.yours', "Your apps"), mine.length, this.mine);
			const own = append(this.mine, $('.picode-connectors-grid.mine'));
			mine.forEach((connector, index) => this.drawCard(own, connector, index));
			if (others.length > 0 && !shelves) {
				section(localize('picode.connectors.more', "Add more"), others.length);
			}
		}
		let grid = append(this.content, $('.picode-connectors-grid'));
		if (shelves && others.length > 0) {
			grid.remove();
			let index = 0;
			for (const category of CONNECTOR_CATEGORIES) {
				const shelf = others.filter(connector => categoryOf(connector.name) === category);
				if (shelf.length === 0) {
					continue;
				}
				section(categoryLabel(category), shelf.length);
				grid = append(this.content, $('.picode-connectors-grid'));
				shelf.forEach(connector => this.drawCard(grid, connector, index++));
			}
		} else {
			others.forEach((connector, index) => this.drawCard(grid, connector, index));
		}
		if (this.listed === 'loading' && this.filter !== 'servers') {
			for (let index = 0; index < 6; index++) {
				skeletonBlock(grid, '140px');
			}
		} else if (shown.length === 0 && this.listed !== 'failed' && (!this.showsServers || this.servers.counts.shown === 0) && this.filter !== 'servers') {
			const empty = append(this.content, $('.picode-connectors-empty'));
			append(empty, $(`span${ThemeIcon.asCSSSelector(Codicon.search)}`));
			append(empty, $('span')).textContent = localize('picode.connectors.empty', "No apps match your search.");
		}
		if (focused) {
			this.root.querySelector<HTMLButtonElement>(`button[data-connector="${CSS.escape(focused)}"]`)?.focus();
		}
		if (this.keepServersInView.value) {
			// Clear of the search and filters pinned on top, however many lines they take.
			this.servers.element.style.scrollMarginTop = `${this.toolbar.offsetHeight}px`;
			this.servers.element.scrollIntoView({ block: 'start' });
		}
	}

	/** The servers show with everything, with what is connected, and on their own; not inside a category. */
	private get showsServers(): boolean {
		return this.filter === 'all' || this.filter === 'connected' || this.filter === 'servers';
	}

	/** Under the person's apps; while there are none they go last, so the page opens on the apps to add. */
	private drawServers(query: string): void {
		this.servers.filter(query, this.filter === 'connected');
		const { total, shown } = this.servers.counts;
		const element = this.servers.element;
		// Looking for something else, or at what is connected, an empty block is noise.
		// The same while the list is on its way, unless the servers are what was asked for.
		const loading = this.servers.loading && this.filter !== 'servers' && !this.keepServersInView.value;
		element.classList.toggle('hidden', !this.showsServers || (shown === 0 && (!!query || this.filter === 'connected' || loading)));
		const next = total === 0 && !this.keepServersInView.value ? null : this.content;
		if (element.nextElementSibling !== next) {
			this.content.parentElement!.insertBefore(element, next);
		}
	}

	/** An installed app that works now, the same rule Status counts by. */
	private isWorking(connector: IConnector): boolean {
		const account = this.accounts[connector.name];
		return this.isMine(connector) && (!connector.installed || (isContributionEnabled(connector.installed.enablement.get()) && account !== 'signedOut' && account !== 'unavailable'));
	}

	/** How many apps are connected and how many more there are, beside the title. */
	private drawStats(all: readonly IConnector[]): void {
		const connected = all.filter(connector => this.isWorking(connector)).length + this.servers.counts.working;
		drawPicodePageStats(this.stats, this.listed === 'loading' && all.length === 0 ? [] : [
			{ value: connected, label: localize('picode.connectors.statConnected', "Connected"), ok: true },
			{ value: all.filter(connector => !this.isMine(connector)).length, label: localize('picode.connectors.statAvailable', "Available") },
		]);
	}

	/** The chips under the search: all, connected, and each category that has apps. */
	private drawFilters(all: readonly IConnector[]): void {
		const chips: { id: string; label: string; count: number }[] = [
			{ id: 'all', label: localize('picode.connectors.filterAll', "All"), count: all.length + this.servers.counts.total },
			{ id: 'connected', label: localize('picode.connectors.filterConnected', "Connected"), count: all.filter(connector => this.isMine(connector)).length + this.servers.counts.working },
			{ id: 'servers', label: localize('picodeSyncPartMcp', "MCP servers"), count: this.servers.counts.total },
			{ id: 'pro', label: localize('picode.connectors.proBadge', "Pro"), count: all.filter(connector => connector.pro).length },
			...CONNECTOR_CATEGORIES.map(id => ({ id, label: categoryLabel(id), count: all.filter(connector => categoryOf(connector.name) === id).length })).filter(chip => chip.count > 0),
		];
		if (!chips.some(chip => chip.id === this.filter)) {
			this.filter = 'all';
		}
		clearNode(this.filters);
		for (const chip of chips) {
			const button = append(this.filters, $('button.picode-connectors-chip', { type: 'button', 'aria-pressed': String(chip.id === this.filter) })) as HTMLButtonElement;
			button.classList.toggle('active', chip.id === this.filter);
			append(button, $('span')).textContent = chip.label;
			append(button, $('span.count')).textContent = chip.id === 'servers' && chip.count === 0 && this.servers.loading ? '' : String(chip.count);
			this.cardStore.add(addDisposableListener(button, EventType.CLICK, () => {
				this.filter = chip.id;
				this.draw();
			}));
		}
	}

	private drawCard(grid: HTMLElement, connector: IConnector, index: number): void {
		const card = append(grid, $('.picode-connectors-card'));
		card.classList.toggle('installed', this.isMine(connector));
		// The same name always gets the same tint, so the grid reads like a shelf of brands.
		card.style.setProperty('--picode-connector-hue', String(hueOf(connector.name)));
		card.style.setProperty('--picode-connector-index', String(Math.min(index, 12)));
		const head = append(card, $('.picode-connectors-card-head'));
		const logo = append(append(head, $('.picode-connectors-logo', { 'aria-hidden': 'true' })), createServiceLogo(connector.pro?.serviceId ?? connector.name));
		logo.title = '';
		const names = append(head, $('.picode-connectors-names'));
		append(names, $('.picode-connectors-name')).textContent = connector.title;
		const description = append(card, $('p.picode-connectors-description'));
		description.textContent = connector.description;
		description.title = connector.description;
		const actions = append(card, $('.picode-connectors-actions'));
		if (connector.pro) {
			this.drawProCard(card, names, actions, connector.pro);
			return;
		}
		const app = registeredAppOf(connector.name);
		// One already installed keeps its own card, so it can still be removed.
		if (app !== undefined && this.apps?.[app] !== true && !connector.installed) {
			card.classList.add('soon');
			append(actions, $('span.picode-connectors-status')).textContent = localize('picodeConnectorSoon', "Coming soon");
			return;
		}
		const busy = this.busy.get(connector.name);
		const state = this.accounts[connector.name];
		const installed = connector.installed;
		const status = append(actions, $('span.picode-connectors-status'));
		const main = (label: string, run: (() => void) | undefined, primary = false) => {
			const button = this.button(actions, label, !!run && !busy, run, primary);
			button.setAttribute('data-connector', connector.name);
		};
		if (busy) {
			main(busy, undefined);
			if (this.signingIn === connector.name) {
				this.button(actions, localize('picode.connectors.cancel', "Cancel"), true, () => void this.commandService.executeCommand('picode.plugins.cancelSignIn'));
			}
		} else if (!installed) {
			// Install sits in the card's corner, quiet until the card is pointed at.
			const install = this.button(head, '', true, () => void this.act(connector, localize('picode.connectors.installing', "Installing…"), () => this.install(connector.listed!)));
			install.classList.add('install');
			install.setAttribute('data-connector', connector.name);
			append(install, $(`span${ThemeIcon.asCSSSelector(Codicon.add)}`));
			append(install, $('span')).textContent = localize('picode.connectors.install', "Install");
			actions.remove();
			return;
		} else if (!isContributionEnabled(installed.enablement.get())) {
			status.textContent = localize('picode.connectors.off', "Turned off");
			main(localize('picode.connectors.turnOn', "Turn on"), () => this.pluginService.enablementModel.setEnabled(installed.uri.toString(), ContributionEnablementState.EnabledProfile), true);
		} else if (state === 'signedOut') {
			main(localize('picode.connectors.signIn', "Sign in"), () => void this.act(connector, localize('picode.connectors.waiting', "Finish in your browser…"), () => this.signIn(connector.name)), true);
		} else if (state === 'signedIn') {
			status.textContent = localize('picode.connectors.signedIn', "Signed in");
			status.classList.add('ok');
		} else if (state === 'unavailable') {
			status.textContent = localize('picode.connectors.unavailable', "Not available yet");
		} else {
			status.textContent = localize('picode.connectors.installed', "Installed");
		}
		if (installed) {
			const more = append(actions, $('button.picode-connectors-more', { type: 'button', title: localize('picode.connectors.moreOptions', "More options"), 'aria-label': localize('picode.connectors.moreOptionsOf', "More options for {0}", connector.title) }));
			append(more, $(`span${ThemeIcon.asCSSSelector(Codicon.ellipsis)}`));
			this.cardStore.add(addDisposableListener(more, EventType.CLICK, () => this.contextMenuService.showContextMenu({
				getAnchor: () => more,
				getActions: () => [
					...(state === 'signedIn' ? [toAction({ id: 'signOut', label: localize('picode.connectors.signOut', "Sign out"), run: () => this.act(connector, localize('picode.connectors.signingOut', "Signing out…"), () => this.commandService.executeCommand('picode.plugins.signOut', connector.name)) })] : []),
					...(installed.remove ? [toAction({ id: 'remove', label: localize('picode.connectors.remove', "Remove"), run: () => this.act(connector, localize('picode.connectors.removing', "Removing…"), () => this.remove(connector.name, installed)) })] : []),
				],
			})));
		}
	}

	/** A pill like Install: quiet until the card is pointed at. */
	private cornerButton(parent: HTMLElement, label: string, icon: ThemeIcon, run: () => void): HTMLButtonElement {
		const button = this.button(parent, '', true, run);
		button.classList.add('install');
		append(button, $(`span${ThemeIcon.asCSSSelector(icon)}`));
		append(button, $('span')).textContent = label;
		return button;
	}

	/**
	 * GitHub and Jira issues: Pro connections signed in through PiCode's server. Their issues show
	 * in the Status column; here they are connected, waited for and disconnected.
	 */
	private drawProCard(card: HTMLElement, names: HTMLElement, actions: HTMLElement, pro: IPicodeConnector): void {
		append(names, $('span.picode-connectors-pro')).textContent = localize('picode.connectors.proBadge', "Pro");
		const service = pro.issues!;
		const name = service === 'github' ? 'GitHub' : 'Jira';
		const status = append(actions, $('span.picode-connectors-status'));
		const message = this.proMessages.get(service);
		if (message) {
			card.insertBefore($('p.picode-connectors-card-notice', undefined, message), actions);
		}
		if (!pro.available || !this.connectorService.isAvailable(service)) {
			status.textContent = localize('picodeConnectorSoon', "Coming soon");
			return;
		}
		if (!this.entitlement.isPro) {
			const origin = this.productService.picode?.webOrigin;
			if (origin) {
				// At the foot, not the corner: the name and its badge keep the whole width.
				this.cornerButton(actions, localize('picodeUpgradeToPro', "Upgrade to Pro"), Codicon.sparkle, () => void this.openerService.open(URI.parse(`${origin}/pricing`)));
			}
			return;
		}
		const attempt = this.proAttempts.get(service);
		if (attempt) {
			if (attempt.code) {
				card.insertBefore($('p.picode-connectors-code-label', undefined, localize('picodeIssuesEnterCode', "Enter this code on GitHub:")), actions);
				card.insertBefore($('p.picode-connectors-code', undefined, attempt.code), actions);
			}
			status.textContent = localize('picodeIssuesWaiting', "Waiting for {0}…", name);
			this.button(actions, localize('picodeIssuesCancel', "Cancel"), true, () => attempt.cancel());
			return;
		}
		if (this.connectorService.isConnected(service)) {
			const site = service === 'atlassian' ? this.connectorService.jiraSiteName : undefined;
			status.textContent = site ? localize('picodeIssuesConnectedTo', "Connected to {0}.", site) : localize('picodeConnectorConnected', "Connected");
			status.classList.add('ok');
			const more = append(actions, $('button.picode-connectors-more', { type: 'button', title: localize('picode.connectors.moreOptions', "More options"), 'aria-label': localize('picode.connectors.moreOptionsOf', "More options for {0}", pro.label) }));
			append(more, $(`span${ThemeIcon.asCSSSelector(Codicon.ellipsis)}`));
			this.cardStore.add(addDisposableListener(more, EventType.CLICK, () => this.contextMenuService.showContextMenu({
				getAnchor: () => more,
				getActions: () => [toAction({
					id: 'disconnect', label: localize('picodeIssuesDisconnect', "Disconnect"), run: () => {
						this.proMessages.delete(service);
						void this.connectorService.disconnect(service).then(done => {
							if (!done) {
								this.proMessages.set(service, localize('picodeConnectorDisconnectFailed', "Could not disconnect. Check your connection and try again."));
								this.draw();
							}
						});
					},
				})],
			})));
			return;
		}
		this.cornerButton(actions, localize('picodeConnectorConnect', "Connect"), Codicon.plug, () => void this.connectPro(service, name)).setAttribute('data-connector', pro.id);
	}

	private async connectPro(service: PicodeConnectorService, name: string): Promise<void> {
		this.proMessages.delete(service);
		const source = new CancellationTokenSource();
		const attempt: IProAttempt = { cancel: () => source.cancel() };
		this.proAttempts.set(service, attempt);
		this.draw();
		let outcome: PicodeConnectOutcome;
		try {
			if (service === 'github') {
				const github = await this.connectorService.beginGithub();
				attempt.cancel = () => github.cancel();
				attempt.code = github.code.userCode;
				this.draw();
				// The code is copied and GitHub's page opens by itself; it stays on the card in case it is needed again.
				void this.clipboardService.writeText(github.code.userCode);
				void this.openerService.open(URI.parse(github.code.verificationUri), { openExternal: true });
				outcome = await github.done;
			} else {
				outcome = await this.connectorService.connectAtlassian(source.token);
			}
		} catch {
			outcome = 'failed';
		} finally {
			source.dispose();
			this.proAttempts.delete(service);
		}
		const message = outcomeMessage(outcome, name);
		if (message) {
			this.proMessages.set(service, message);
		}
		this.draw();
	}

	private button(parent: HTMLElement, label: string, enabled: boolean, run: (() => void) | undefined, primary = false): HTMLButtonElement {
		const button = append(parent, $('button.picode-connectors-button', { type: 'button' })) as HTMLButtonElement;
		button.classList.toggle('primary', primary);
		button.textContent = label;
		button.disabled = !enabled;
		if (run) {
			this.cardStore.add(addDisposableListener(button, EventType.CLICK, run));
		}
		return button;
	}

	/**
	 * PiCode's own plugins install without a question. The editor remembers trust per list, so an entry
	 * of that list whose files live elsewhere is asked about here.
	 */
	private async install(plugin: IMarketplacePlugin): Promise<void> {
		if (isOfficial(plugin)) {
			this.marketplaceService.trustMarketplace(plugin.marketplaceReference);
		} else if (isMainList(plugin)) {
			const { confirmed } = await this.dialogService.confirm({
				message: localize('picode.connectors.confirm', "Install {0}?", displayNameOf(plugin.name)),
				detail: localize('picode.connectors.confirmDetail', "It comes from outside PiCode’s list and can run programs on your computer."),
				primaryButton: localize('picode.connectors.install', "Install"),
			});
			if (!confirmed) {
				return;
			}
		}
		await this.installService.installPlugin(plugin);
	}

	private async signIn(name: string): Promise<void> {
		this.signingIn = name;
		this.draw();
		try {
			await this.commandService.executeCommand('picode.plugins.signIn', name);
		} finally {
			this.signingIn = undefined;
		}
	}

	/** Removing also forgets the sign-in: nothing of the app is left behind. */
	private async remove(name: string, plugin: IAgentPlugin): Promise<void> {
		try {
			await this.commandService.executeCommand('picode.plugins.signOut', name);
		} finally {
			plugin.remove?.();
		}
	}

	private async act(connector: IConnector, label: string, run: () => Promise<unknown>): Promise<void> {
		if (this.busy.has(connector.name)) {
			return;
		}
		this.busy.set(connector.name, label);
		this.draw();
		try {
			await run();
		} catch (error) {
			if (!isCancellationError(error)) {
				this.logService.warn(`picode connectors: ${connector.name}`, error);
				this.notificationService.warn(localize('picode.connectors.actionFailed', "PiCode couldn’t finish that with {0}. Try again in a moment.", connector.title));
			}
		} finally {
			this.busy.delete(connector.name);
			await this.refreshInstalled();
		}
	}
}

/** Behind the activity bar icon: one button to the page. */
class PicodeConnectorsLauncherView extends ViewPane {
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
		const button = append(append(parent, $('.picode-connectors-launcher')), $('button.picode-connectors-button.primary', { type: 'button' }));
		button.textContent = localize('picodeWhatsNew.openConnectors', "Open Connectors");
		this._register(addDisposableListener(button, EventType.CLICK, () => void this.commandService.executeCommand(PICODE_SHOW_CONNECTORS_COMMAND_ID)));
	}
}

Registry.as<IEditorPaneRegistry>(EditorExtensions.EditorPane).registerEditorPane(
	EditorPaneDescriptor.create(PicodeConnectorsEditor, PICODE_CONNECTORS_EDITOR_ID, localize('picode.connectors.title', "Connectors")),
	// SAFETY: the registry never builds the input itself; the command and the serializer do.
	[new SyncDescriptor(PicodeConnectorsInput as unknown as { new(): PicodeConnectorsInput })]
);

class PicodeConnectorsInputSerializer implements IEditorSerializer {
	canSerialize(editorInput: EditorInput): boolean {
		// As the Extensions page: in the Agent layout it takes the chat's place and is not restored.
		return editorInput instanceof PicodeConnectorsInput && currentPicodeLayout() !== 'agent';
	}
	serialize(): string {
		return '{}';
	}
	deserialize(): PicodeConnectorsInput {
		return new PicodeConnectorsInput();
	}
}
Registry.as<IEditorFactoryRegistry>(EditorExtensions.EditorFactory).registerEditorSerializer(PICODE_CONNECTORS_INPUT_ID, PicodeConnectorsInputSerializer);

registerAction2(class extends Action2 {
	constructor() {
		super({
			id: PICODE_SHOW_CONNECTORS_COMMAND_ID,
			title: localize2('picode.connectors.command', "Show Connectors"),
			category: localize2('picode.category', "PiCode"),
			icon: Codicon.plug,
			f1: true,
		});
	}
	async run(accessor: ServicesAccessor, part?: unknown): Promise<void> {
		const editorService = accessor.get(IEditorService);
		await openPicodePage(accessor, PicodeConnectorsInput, () => new PicodeConnectorsInput());
		const pane = editorService.activeEditorPane;
		if (part === 'servers' && pane instanceof PicodeConnectorsEditor) {
			pane.showServers();
		}
	}
});

// The Editor layout's activity bar gets a Connectors icon; clicking it opens the page.
const CONNECTORS_CONTAINER_ID = 'workbench.view.picodeConnectors';
const CONNECTORS_VIEW_ID = 'picode.connectors.launcher';

const connectorsContainer = Registry.as<IViewContainersRegistry>(ViewExtensions.ViewContainersRegistry).registerViewContainer({
	id: CONNECTORS_CONTAINER_ID,
	title: localize2('picode.connectors.title', "Connectors"),
	icon: Codicon.plug,
	ctorDescriptor: new SyncDescriptor(ViewPaneContainer, [CONNECTORS_CONTAINER_ID, { mergeViewWithContainerWhenSingleView: true }]),
	storageId: CONNECTORS_CONTAINER_ID,
	hideIfEmpty: true,
	// Between Extensions (4) and Artifacts (5), as in the Agent layout's column.
	order: 4.5,
}, ViewContainerLocation.Sidebar, { doNotRegisterOpenCommand: true });

Registry.as<IViewsRegistry>(ViewExtensions.ViewsRegistry).registerViews([{
	id: CONNECTORS_VIEW_ID,
	name: localize2('picode.connectors.title', "Connectors"),
	containerIcon: Codicon.plug,
	ctorDescriptor: new SyncDescriptor(PicodeConnectorsLauncherView),
	canToggleVisibility: false,
	canMoveView: false,
	when: ContextKeyExpr.equals(`config.${PICODE_LAYOUT_SETTING}`, 'editor'),
}], connectorsContainer);

picodeActivityPages.set(CONNECTORS_CONTAINER_ID, {
	commandId: PICODE_SHOW_CONNECTORS_COMMAND_ID,
	applies: configurationService => picodeLayoutOf(configurationService) === 'editor',
	shows: editor => editor instanceof PicodeConnectorsInput,
});

MenuRegistry.appendMenuItem(MenuId.MenubarViewMenu, {
	group: '3_views',
	command: { id: PICODE_SHOW_CONNECTORS_COMMAND_ID, title: localize('picode.connectors.title', "Connectors") },
	order: 5.5,
});

/** The brand an app belongs to, for its tint: the first word of its name (`google-drive` → `google`). */
function brandOf(name: string): string {
	return name.toLowerCase().split(/[-_]/)[0] || name.toLowerCase();
}

/** A hue from the name, stable across runs, for the logo's tinted tile. */
function hueOf(name: string): number {
	let hash = 0;
	for (const char of brandOf(name)) {
		hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
	}
	return hash % 360;
}
