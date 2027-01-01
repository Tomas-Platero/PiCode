/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * What the Store page shows and does, whatever the kind: apps come from PiCode's list, extensions
 * and themes from the editor's gallery, packages for the agent from npm and skills from PiCode's
 * picks and skills.sh. Each keeps its own way of installing; here they only learn to say the same.
 */

import { RunOnceScheduler } from '../../../../base/common/async.js';
import { CancellationTokenSource } from '../../../../base/common/cancellation.js';
import { Emitter } from '../../../../base/common/event.js';
import { CancellationError, isCancellationError } from '../../../../base/common/errors.js';
import { Disposable, toDisposable } from '../../../../base/common/lifecycle.js';
import { autorun } from '../../../../base/common/observable.js';
import { basename, dirname, isEqual, isEqualOrParent } from '../../../../base/common/resources.js';
import { URI } from '../../../../base/common/uri.js';
import { localize } from '../../../../nls.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { SortBy } from '../../../../platform/extensionManagement/common/extensionManagement.js';
import { areSameExtensions } from '../../../../platform/extensionManagement/common/extensionManagementUtil.js';
import { ExtensionType } from '../../../../platform/extensions/common/extensions.js';
import { FileSystemProviderCapabilities, IFileService } from '../../../../platform/files/common/files.js';
import { IInstantiationService } from '../../../../platform/instantiation/common/instantiation.js';
import { ILogService } from '../../../../platform/log/common/log.js';
import { INotificationService } from '../../../../platform/notification/common/notification.js';
import { EnablementState, IWorkbenchExtensionEnablementService } from '../../../services/extensionManagement/common/extensionManagement.js';
import { IPathService } from '../../../services/path/common/pathService.js';
import { IWorkbenchThemeService } from '../../../services/themes/common/workbenchThemeService.js';
import { IAICustomizationItemsModel } from '../../chat/browser/aiCustomization/aiCustomizationItemsModel.js';
import { AICustomizationManagementSection } from '../../chat/common/aiCustomizationWorkspaceService.js';
import { isContributionEnabled } from '../../chat/common/enablement.js';
import { IAgentPlugin, IAgentPluginService } from '../../chat/common/plugins/agentPluginService.js';
import { IPluginInstallService } from '../../chat/common/plugins/pluginInstallService.js';
import { IMarketplacePlugin, IPluginMarketplaceService } from '../../chat/common/plugins/pluginMarketplaceService.js';
import { ExtensionRuntimeActionType, ExtensionState, IExtension, IExtensionsWorkbenchService } from '../../extensions/common/extensions.js';
import { installListedPlugin, isOfficial, listedPlugins, personPlugins, registeredAppOf } from './picodePlugins.js';
import { displayNameOf } from './picodeServiceLogo.js';
import { isFromStore, isOneSkill, bundledSkillName, IStorePick, needsOf, StoreKind, storeKey, StoreNeed, storePicks, StoreTrust } from './picodeStoreData.js';
import { askAboutPiece } from './picodeStoreQuestion.js';

/** Where a piece stands: what its button offers. */
export type StoreState = 'available' | 'installed' | 'update' | 'signIn' | 'soon' | 'off' | 'broken' | 'restart' | 'reload';

/** Where a skill that did not come from the Store lives: the person's own, the open project's, or a package's. */
export type StoreSkillHome = 'mine' | 'project' | 'package';

export interface IStoreItem {
	readonly kind: StoreKind;
	readonly id: string;
	readonly title: string;
	readonly description: string;
	readonly publisher: string;
	readonly trust: StoreTrust;
	readonly state: StoreState;
	readonly needs: readonly StoreNeed[];
	readonly pick?: IStorePick;
	/** The person can take it away from here. */
	readonly removable: boolean;
	/** The real numbers of its store, when it has them. */
	readonly installs?: number;
	readonly rating?: number;
	/** Why it does little in PiCode, in words for the person. */
	readonly warning?: string;
	/** Where its text can be read. */
	readonly url?: string;
	readonly extension?: IExtension;
	/** The package as the agent's settings spell it. */
	readonly source?: string;
	/** Where a package that is there but was never added to the agent lives. */
	readonly path?: string;
	readonly commit?: string;
	/** The text of a skill that is on this computer. */
	readonly file?: URI;
	readonly home?: StoreSkillHome;
}

/** What a question to a store outside answered: the pieces so far, and how to get more. */
export interface IStoreListing {
	readonly items: readonly IStoreItem[];
	readonly more?: () => Promise<void>;
}

interface IPackageRow {
	readonly name: string;
	readonly description?: string;
	readonly source?: string;
	readonly path?: string;
	readonly state?: 'enabled' | 'disabled';
	readonly scope?: 'user' | 'workspace';
	readonly warning?: string;
	readonly unchecked?: boolean;
	readonly publisher?: string;
	readonly downloads?: number;
}

interface IFoundSkill {
	readonly id: string;
	readonly name: string;
	readonly source: string;
	readonly installs: number;
}

export interface IStoreSkillInfo {
	readonly description: string;
	readonly commit: string;
	readonly programs: number;
	readonly url: string;
}

interface IStoreAgentState {
	readonly skills: readonly { readonly id: string; readonly name: string; readonly folder: string }[];
	/** Every skill the agent finds in a folder, as it names them. */
	readonly found: readonly { readonly name: string; readonly description?: string; readonly file: string; readonly source: 'user' | 'local' | 'plugin' }[];
	/** Where the person's skills are kept, and where the open projects keep theirs. */
	readonly skillsDir: string;
	readonly projectSkills: readonly string[];
	readonly bundled: readonly string[];
	readonly ownPackages: readonly string[];
	/** The agent in use is not PiCode's own, so nothing of its profile is changed from here. */
	readonly locked: boolean;
}

type Outcome<T> = { readonly value?: T; readonly error?: string } | undefined;
type Result = { readonly ok: boolean; readonly message: string } | undefined;
type AccountState = 'none' | 'signedOut' | 'signedIn' | 'unavailable';
type Listing<T> = { items: T[]; more?: () => Promise<void> } | 'loading' | 'failed';

const PAGE_SIZE = 24;

interface ISkillFile {
	readonly uri: URI;
	readonly name: string;
	readonly description?: string;
	readonly home: StoreSkillHome;
}

/** An error whose words are already for the person. */
class SaidError extends Error { }

export class PicodeStoreSources extends Disposable {
	private readonly changed = this._register(new Emitter<void>());
	readonly onDidChange = this.changed.event;

	private readonly picks = new Map(storePicks().map(pick => [storeKey(pick.kind, pick.id), pick]));
	private listed: readonly IMarketplacePlugin[] | 'loading' | 'failed' = 'loading';
	private plugins: readonly IAgentPlugin[] = [];
	private accounts: Readonly<Record<string, AccountState>> = {};
	/** The registered apps this PiCode has keys for; unknown until the connector answers. */
	private appKeys: Readonly<Record<string, boolean>> | undefined;
	private agent: IStoreAgentState | undefined;
	private packages: readonly IPackageRow[] = [];
	/** Every skill the agent reads from a folder. Its own list: the editor's has others it never uses. */
	private skillFiles: readonly ISkillFile[] = [];
	private readonly newer = new Set<string>();
	private readonly gallery = new Map<string, IExtension>();
	private readonly extensionLists = new Map<string, Listing<IExtension>>();
	private readonly skillLists = new Map<string, Listing<IFoundSkill>>();
	private readonly packageLists = new Map<string, Listing<IPackageRow>>();
	private readonly skillInfos = new Map<string, IStoreSkillInfo | 'loading' | 'failed'>();
	private readonly busy = new Map<string, string>();
	private readonly cancellation = new CancellationTokenSource();
	private readonly appsSoon = this._register(new RunOnceScheduler(() => void this.readApps(), 300));
	/** The editor says when skills change; the agent says which there are. */
	private readonly skillsSoon = this._register(new RunOnceScheduler(() => void this.readSkills(), 200));
	private started = false;

	constructor(
		@IExtensionsWorkbenchService private readonly extensionsService: IExtensionsWorkbenchService,
		@IWorkbenchExtensionEnablementService private readonly enablementService: IWorkbenchExtensionEnablementService,
		@IAgentPluginService private readonly pluginService: IAgentPluginService,
		@IPluginMarketplaceService private readonly marketplaceService: IPluginMarketplaceService,
		@IPluginInstallService private readonly installService: IPluginInstallService,
		@IWorkbenchThemeService private readonly themeService: IWorkbenchThemeService,
		@IConfigurationService private readonly configurationService: IConfigurationService,
		@IPathService private readonly pathService: IPathService,
		@ICommandService private readonly commandService: ICommandService,
		@IInstantiationService private readonly instantiationService: IInstantiationService,
		@INotificationService private readonly notificationService: INotificationService,
		@ILogService private readonly logService: ILogService,
		@IAICustomizationItemsModel private readonly itemsModel: IAICustomizationItemsModel,
		@IFileService private readonly fileService: IFileService,
	) {
		super();
		this._register(autorun(reader => {
			this.itemsModel.getItems(AICustomizationManagementSection.Skills).read(reader);
			this.skillsSoon.schedule();
		}));
		this._register(toDisposable(() => this.cancellation.dispose(true)));
		this._register(this.extensionsService.onChange(() => this.changed.fire()));
		this._register(this.enablementService.onEnablementChanged(() => this.changed.fire()));
		this._register(this.themeService.onDidColorThemeChange(() => this.changed.fire()));
		this._register(autorun(reader => {
			for (const plugin of this.pluginService.plugins.read(reader)) {
				plugin.enablement.read(reader);
			}
			this.appsSoon.schedule();
		}));
	}

	/** Reads everything again; the first time, also what the front page needs from the gallery. */
	refresh(): void {
		void this.readList();
		void this.readApps();
		void this.readAgent();
		void this.extensionsService.whenInitialized.then(async () => {
			this.changed.fire();
			await this.extensionsService.checkForUpdates().catch(() => undefined);
			this.changed.fire();
		});
		if (!this.started) {
			this.started = true;
			const ids = [...this.picks.values()].filter(pick => pick.kind === 'extension' || pick.kind === 'theme').map(pick => ({ id: pick.id }));
			void this.readGallery(ids);
		}
	}

	private async readGallery(ids: { id: string }[]): Promise<void> {
		try {
			for (const extension of await this.extensionsService.getExtensions(ids, this.cancellation.token)) {
				this.gallery.set(extension.identifier.id.toLowerCase(), extension);
			}
			this.changed.fire();
		} catch (error) {
			// The picks still show, with their own icon; installing asks again.
			this.note('the picks could not be read from the gallery', error);
		}
	}

	private async readList(): Promise<void> {
		let failed = false;
		try {
			const plugins = await listedPlugins(this.marketplaceService, this.configurationService, this.cancellation.token, () => failed = true);
			this.listed = plugins.length === 0 && failed ? 'failed' : plugins;
		} catch (error) {
			if (isCancellationError(error)) {
				return;
			}
			this.note('the list of apps could not be read', error);
			this.listed = 'failed';
		}
		this.changed.fire();
	}

	private async readApps(): Promise<void> {
		this.plugins = await personPlugins(this.pluginService.plugins.get(), this.configurationService, this.pathService);
		this.changed.fire();
		try {
			this.appKeys = await this.commandService.executeCommand<Record<string, boolean>>('picode.plugins.apps') ?? {};
			this.accounts = await this.commandService.executeCommand<Record<string, AccountState>>('picode.plugins.accounts') ?? {};
			this.changed.fire();
		} catch (error) {
			this.note('the sign-ins could not be read', error);
		}
	}

	private async readSkills(): Promise<void> {
		try {
			this.agent = await this.commandService.executeCommand<IStoreAgentState>('picode.store.state');
			this.skillFiles = (this.agent?.found ?? []).map(skill => ({ uri: URI.file(skill.file), name: skill.name, description: skill.description, home: skill.source === 'user' ? 'mine' : skill.source === 'local' ? 'project' : 'package' }));
			this.changed.fire();
		} catch (error) {
			this.note('the agent’s skills could not be read', error);
		}
	}

	private async readAgent(): Promise<void> {
		await this.readSkills();
		try {
			this.packages = await this.commandService.executeCommand<IPackageRow[]>('picode.setup.packages') ?? [];
			this.changed.fire();
			const states = await this.commandService.executeCommand<{ name: string; state: string }[]>('picode.packages.updatesCheck') ?? [];
			this.newer.clear();
			states.filter(row => row.state === 'behind').forEach(row => this.newer.add(row.name));
			this.changed.fire();
		} catch (error) {
			this.note('the agent’s packages could not be read', error);
		}
	}

	private note(what: string, error: unknown): void {
		if (!isCancellationError(error)) {
			this.logService.warn(`picode store: ${what}`, error);
		}
	}

	// -- One item per piece ----------------------------------------------------------------------

	get appsLoading(): boolean {
		return this.listed === 'loading';
	}

	get appsFailed(): boolean {
		return this.listed === 'failed';
	}

	private plugin(name: string): IAgentPlugin | undefined {
		return this.plugins.find(plugin => plugin.label === name);
	}

	private appItem(name: string): IStoreItem {
		const listed = Array.isArray(this.listed) ? (this.listed as readonly IMarketplacePlugin[]).find(plugin => plugin.name === name) : undefined;
		const plugin = this.plugin(name);
		// An app of the same name from somebody else's list is not the one that was reviewed.
		const origin = listed ?? plugin?.fromMarketplace;
		const pick = origin && !isOfficial(origin) ? undefined : this.picks.get(storeKey('app', name));
		const account = this.accounts[name];
		const app = registeredAppOf(name);
		const state: StoreState = plugin
			? !isContributionEnabled(plugin.enablement.get()) ? 'off' : account === 'signedOut' ? 'signIn' : 'installed'
			: app !== undefined && this.appKeys?.[app] !== true ? 'soon' : 'available';
		return {
			kind: 'app', id: name, pick, state,
			title: pick?.title ?? displayNameOf(name),
			description: pick?.description ?? listed?.description ?? plugin?.fromMarketplace?.description ?? '',
			publisher: pick?.publisher ?? displayNameOf(name),
			trust: pick || isOfficial(origin) ? 'reviewed' : 'unreviewed',
			needs: pick?.needs ?? needsOf('app'),
			removable: !!plugin?.remove,
		};
	}

	apps(): IStoreItem[] {
		const names = new Set<string>([
			...[...this.picks.values()].filter(pick => pick.kind === 'app').map(pick => pick.id),
			...(Array.isArray(this.listed) ? this.listed as readonly IMarketplacePlugin[] : []).map(plugin => plugin.name),
			...this.plugins.map(plugin => plugin.label),
		]);
		return [...names].map(name => this.appItem(name));
	}

	/** The skill on this computer that the Store installed with this id. */
	private storeFile(id: string): URI | undefined {
		const folder = this.agent?.skills.find(skill => skill.id.toLowerCase() === id.toLowerCase())?.folder;
		return folder === undefined ? undefined : this.skillFiles.find(file => isEqual(dirname(file.uri), URI.file(folder), true))?.uri;
	}

	/** A skill that did not come from the Store: written by the person, learned in a chat, or brought by a project or a package. */
	private localSkillItem(file: ISkillFile): IStoreItem {
		return {
			kind: 'skill', id: file.uri.toString(), title: displayNameOf(file.name), description: file.description ?? '', publisher: '',
			trust: 'reviewed', state: 'installed', needs: needsOf('skill'), removable: file.home === 'project' || file.home === 'mine' && !this.agent?.locked, file: file.uri, home: file.home,
		};
	}

	/** A skill known by its file, once that file is no longer there: nothing else is left to show of it. */
	isGone(kind: StoreKind, id: string): boolean {
		return this.agent !== undefined && kind === 'skill' && id.includes('://') && !this.skillFiles.some(file => file.uri.toString() === id);
	}

	private localSkills(): IStoreItem[] {
		const fromStore = new Set((this.agent?.skills ?? []).map(skill => this.storeFile(skill.id)?.toString()));
		return this.skillFiles.filter(file => !fromStore.has(file.uri.toString())).map(file => this.localSkillItem(file));
	}

	private skillItem(id: string, found?: IFoundSkill): IStoreItem {
		const local = this.skillFiles.find(file => file.uri.toString() === id);
		if (local) {
			return this.localSkillItem(local);
		}
		const pick = this.picks.get(storeKey('skill', id));
		// Only a pick can be one of ours: anyone could call their repository the same.
		const bundled = pick && bundledSkillName(id);
		const installed = this.agent?.skills.find(skill => skill.id.toLowerCase() === id.toLowerCase());
		const info = this.skillInfos.get(id);
		const read = typeof info === 'object' ? info : undefined;
		const [owner, repo, name] = id.split('/');
		return {
			kind: 'skill', id, pick,
			title: pick?.title ?? displayNameOf(found?.name ?? name ?? id),
			description: pick?.description ?? read?.description ?? (found ? `${owner}/${repo}` : ''),
			publisher: pick?.publisher ?? owner,
			trust: bundled ? 'picode' : pick ? 'reviewed' : 'unreviewed',
			state: installed || bundled ? 'installed' : 'available',
			needs: pick?.needs ?? needsOf('skill'),
			removable: !!installed,
			file: this.storeFile(id),
			installs: found?.installs,
			url: bundled ? undefined : read?.url ?? (pick?.commit ? `https://github.com/${owner}/${repo}/tree/${pick.commit}/skills/${name}` : `https://www.skills.sh/${id}`),
			commit: pick?.commit ?? read?.commit,
		};
	}

	private packageItem(name: string, found?: IPackageRow): IStoreItem {
		const installed = this.packages.find(row => row.name === name && row.source !== undefined) ?? this.packages.find(row => row.name === name);
		const own = !!this.agent?.ownPackages.includes(name);
		// A package added from a link can call itself anything: only the one from the store is the one that was reviewed.
		const pick = own || isFromStore(name, installed?.source) ? this.picks.get(storeKey('agent', name)) : undefined;
		const row = found ?? installed;
		return {
			kind: 'agent', id: name, pick,
			title: pick?.title ?? name,
			description: pick?.description ?? row?.description ?? '',
			publisher: pick?.publisher ?? found?.publisher ?? '',
			// What npm says of a name says nothing of the copy that is here.
			trust: pick || (installed ? !installed.unchecked : row && !row.unchecked) ? 'reviewed' : 'unreviewed',
			state: own ? 'installed' : !installed ? 'available' : installed.source === undefined ? 'broken' : installed.state === 'disabled' ? 'off' : this.newer.has(name) ? 'update' : 'installed',
			needs: pick?.needs ?? needsOf('agent'),
			removable: !!installed && !own,
			installs: found?.downloads,
			warning: installed?.warning ?? found?.warning,
			url: `https://www.npmjs.com/package/${name}`,
			source: installed?.source,
			path: installed?.path,
		};
	}

	/** The installed copy of a gallery extension, which is the one whose state is current. */
	private current(extension: IExtension): IExtension {
		return this.extensionsService.local.find(known => areSameExtensions(known.identifier, extension.identifier)) ?? extension;
	}

	private extensionItem(listed: IExtension, kind: 'extension' | 'theme'): IStoreItem {
		const extension = this.current(listed);
		const id = listed.identifier.id;
		const pick = this.picks.get(storeKey(kind, id));
		const state = (): StoreState => {
			if (extension.state !== ExtensionState.Installed) {
				return 'available';
			}
			if (extension.runtimeState?.action === ExtensionRuntimeActionType.RestartExtensions) {
				return 'restart';
			}
			if (extension.runtimeState?.action === ExtensionRuntimeActionType.ReloadWindow) {
				return 'reload';
			}
			return extension.outdated ? 'update' : this.enablementService.isEnabledEnablementState(extension.enablementState) ? 'installed' : 'off';
		};
		return {
			kind, id, pick, state: state(),
			title: pick?.title ?? listed.displayName,
			description: pick?.description ?? listed.description,
			publisher: pick?.publisher ?? listed.publisherDisplayName,
			trust: pick ? 'reviewed' : listed.publisherDomain?.verified || extension.publisherDomain?.verified ? 'verified' : 'unreviewed',
			// What calls itself a theme can still bring code.
			needs: pick?.needs ?? needsOf(pick ? kind : 'extension'),
			removable: extension.state === ExtensionState.Installed && extension.type === ExtensionType.User,
			installs: listed.installCount, rating: listed.rating,
			extension,
		};
	}

	private isTheme(extension: IExtension): boolean {
		return extension.categories.some(category => category.toLowerCase() === 'themes');
	}

	/** A piece by its kind and id, as it stands right now. */
	item(kind: StoreKind, id: string): IStoreItem {
		switch (kind) {
			case 'app': return this.appItem(id);
			case 'skill': return this.skillItem(id, this.found(this.skillLists, id, skill => skill.id));
			case 'agent': return this.packageItem(id, this.found(this.packageLists, id, row => row.name));
			case 'extension':
			case 'theme': {
				const known = this.gallery.get(id.toLowerCase()) ?? this.extensionsService.local.find(extension => extension.identifier.id.toLowerCase() === id.toLowerCase());
				const pick = this.picks.get(storeKey(kind, id));
				return known ? this.extensionItem(known, kind) : {
					kind, id, pick, title: pick?.title ?? id, description: pick?.description ?? '', publisher: pick?.publisher ?? '',
					trust: pick ? 'reviewed' : 'unreviewed', state: 'available', needs: pick?.needs ?? needsOf(kind), removable: false,
				};
			}
		}
	}

	private found<T>(lists: ReadonlyMap<string, Listing<T>>, id: string, idOf: (entry: T) => string): T | undefined {
		for (const list of lists.values()) {
			const entry = typeof list === 'object' ? list.items.find(known => idOf(known) === id) : undefined;
			if (entry) {
				return entry;
			}
		}
		return undefined;
	}

	picked(kind: StoreKind): IStoreItem[] {
		return [...this.picks.values()].filter(pick => pick.kind === kind).map(pick => this.item(kind, pick.id));
	}

	/** Everything the person has, by kind: what is part of the editor itself is left out. */
	installed(): IStoreItem[] {
		const extensions = this.extensionsService.installed.filter(extension => extension.type === ExtensionType.User);
		return [
			...this.plugins.map(plugin => this.appItem(plugin.label)),
			...(this.agent?.skills ?? []).map(skill => this.skillItem(skill.id)),
			...[...this.picks.values()].filter(pick => pick.kind === 'skill' && bundledSkillName(pick.id) !== undefined).map(pick => this.skillItem(pick.id)),
			...this.localSkills(),
			...[...new Set(this.packages.map(row => row.name))].filter(name => !this.agent?.ownPackages.includes(name) || this.picks.has(storeKey('agent', name))).map(name => this.packageItem(name)),
			...extensions.map(extension => this.extensionItem(extension, this.isTheme(extension) ? 'theme' : 'extension')),
		];
	}

	updates(): IStoreItem[] {
		return this.installed().filter(item => item.state === 'update');
	}

	// -- Questions to the stores outside ----------------------------------------------------------

	private ask<T>(lists: Map<string, Listing<T>>, key: string, run: () => Promise<{ items: T[]; more?: () => Promise<void> }>): Listing<T> {
		const known = lists.get(key);
		if (known) {
			return known;
		}
		lists.set(key, 'loading');
		run().then(answer => {
			lists.set(key, answer);
			this.changed.fire();
		}, error => {
			this.note(key, error);
			lists.set(key, 'failed');
			this.changed.fire();
		});
		return 'loading';
	}

	extensions(text: string, sortBy: SortBy | undefined): IStoreListing | 'loading' | 'failed' {
		const list = this.ask(this.extensionLists, JSON.stringify(['gallery', text, sortBy]), async () => {
			const pager = await this.extensionsService.queryGallery({ text, sortBy, pageSize: PAGE_SIZE }, this.cancellation.token);
			const keep = (extensions: readonly IExtension[]) => extensions.forEach(extension => this.gallery.set(extension.identifier.id.toLowerCase(), extension));
			keep(pager.firstPage);
			const answer: { items: IExtension[]; more?: () => Promise<void> } = { items: [...pager.firstPage] };
			let page = 0;
			const more = async () => {
				const next = await pager.getPage(++page, this.cancellation.token);
				keep(next);
				answer.items.push(...next);
				answer.more = next.length > 0 && answer.items.length < pager.total ? more : undefined;
				this.changed.fire();
			};
			answer.more = answer.items.length < pager.total ? more : undefined;
			return answer;
		});
		return typeof list === 'string' ? list : { items: list.items.map(extension => this.extensionItem(extension, this.isTheme(extension) ? 'theme' : 'extension')), more: list.more };
	}

	skills(query: string): IStoreListing | 'loading' | 'failed' {
		const list = this.ask(this.skillLists, query, async () => {
			const answer = await this.commandService.executeCommand<Outcome<IFoundSkill[]>>('picode.store.searchSkills', query);
			if (!answer?.value) {
				throw new Error(answer?.error ?? 'no answer');
			}
			return { items: [...answer.value].sort((a, b) => b.installs - a.installs) };
		});
		return typeof list === 'string' ? list : { items: list.items.map(skill => this.skillItem(skill.id, skill)) };
	}

	packagesFor(query: string): IStoreListing | 'loading' | 'failed' {
		const list = this.ask(this.packageLists, query, async () => ({ items: [...await this.commandService.executeCommand<IPackageRow[]>('picode.packages.search', query) ?? []] }));
		// The ones that are part of PiCode are not offered one by one.
		return typeof list === 'string' ? list : { items: list.items.filter(row => !this.agent?.ownPackages.includes(row.name)).map(row => this.packageItem(row.name, row)) };
	}

	/** Forgets the questions that got no answer, to ask them again. */
	retry(): void {
		for (const lists of [this.extensionLists, this.skillLists, this.packageLists] as Map<string, unknown>[]) {
			[...lists].filter(([, list]) => list === 'failed').forEach(([key]) => lists.delete(key));
		}
		if (this.listed === 'failed') {
			this.listed = 'loading';
		}
		this.refresh();
		this.changed.fire();
	}

	/** What a skill nobody at PiCode has read says and brings. */
	skillInfo(id: string): IStoreSkillInfo | 'loading' | 'failed' {
		const known = this.skillInfos.get(id);
		if (!known) {
			this.skillInfos.set(id, 'loading');
			void this.readSkill(id).catch(() => undefined);
		}
		return known ?? 'loading';
	}

	private async readSkill(id: string): Promise<IStoreSkillInfo> {
		const answer = await this.commandService.executeCommand<Outcome<IStoreSkillInfo>>('picode.store.readSkill', { id }).catch(error => ({ error: undefined, value: undefined, cause: error }));
		this.skillInfos.set(id, answer?.value ?? 'failed');
		this.changed.fire();
		if (!answer?.value) {
			throw new SaidError(answer?.error ?? localize('picode.store.noAnswer', "The store didn’t answer. Try again in a moment."));
		}
		return answer.value;
	}

	// -- Doing -----------------------------------------------------------------------------------

	/** What is being done to a piece right now, said in its button's place. */
	working(item: { readonly kind: StoreKind; readonly id: string; readonly extension?: IExtension }): string | undefined {
		const said = this.busy.get(storeKey(item.kind, item.id));
		return said ?? (item.extension?.state === ExtensionState.Installing ? localize('picode.extensions.installing', "Installing…")
			: item.extension?.state === ExtensionState.Uninstalling ? localize('picode.extensions.uninstalling', "Uninstalling…") : undefined);
	}

	/** One action on one piece at a time. Saying no to a question is not a failure. */
	private async act(item: IStoreItem, label: string, run: () => Promise<unknown>): Promise<boolean> {
		const key = storeKey(item.kind, item.id);
		if (this.busy.has(key)) {
			return false;
		}
		this.busy.set(key, label);
		this.changed.fire();
		try {
			await run();
			return true;
		} catch (error) {
			if (!isCancellationError(error)) {
				this.note(key, error);
				// A notification turns `[text](command:…)` into a link, and a title is written by others.
				const title = item.title.replace(/[[\]]/g, '');
				this.notificationService.warn(error instanceof SaidError ? `${title}: ${error.message.replace(/[[\]]/g, '')}` : localize('picode.extensions.actionFailed', "PiCode couldn’t finish that with {0}. Try again in a moment.", title));
			}
			return false;
		} finally {
			this.busy.delete(key);
			if (item.kind === 'app') {
				await this.readApps().catch(() => undefined);
			} else if (item.kind === 'skill' || item.kind === 'agent') {
				await this.readAgent();
			}
			this.changed.fire();
		}
	}

	private async command(id: string, ...args: unknown[]): Promise<void> {
		const answer = await this.commandService.executeCommand<Result & Outcome<unknown>>(id, ...args);
		if (answer?.ok === false || answer?.error !== undefined) {
			throw new SaidError(answer.ok === false ? answer.message : answer.error!);
		}
	}

	/** Before installing something nobody at PiCode has read: what it will be able to do. */
	private agreed(item: IStoreItem, programs = 0): Promise<boolean> {
		return this.instantiationService.invokeFunction(askAboutPiece, {
			item, needs: item.needs, programs,
			title: localize('picode.connectors.confirm', "Install {0}?", item.title),
			warning: item.publisher
				? localize('picode.store.notReviewedBy', "Nobody at PiCode has reviewed it. Install it only if you trust {0}.", item.publisher)
				: localize('picode.store.notReviewed', "Nobody at PiCode has reviewed it. Install it only if you trust who publishes it."),
			button: localize('picode.store.installAnyway', "Install anyway"),
		});
	}

	install(item: IStoreItem): Promise<boolean> {
		return this.act(item, localize('picode.extensions.installing', "Installing…"), async () => {
			switch (item.kind) {
				case 'app': {
					const listed = Array.isArray(this.listed) ? (this.listed as readonly IMarketplacePlugin[]).find(plugin => plugin.name === item.id) : undefined;
					if (!listed) {
						throw new SaidError(localize('picode.store.noAnswer', "The store didn’t answer. Try again in a moment."));
					}
					await installListedPlugin(listed, this.marketplaceService, this.installService, () => this.agreed(item));
					return;
				}
				case 'skill': {
					let commit = item.pick?.commit;
					if (commit === undefined) {
						// What is installed is the version that was read to ask, not a later one.
						const info = await this.readSkill(item.id);
						commit = info.commit;
						if (!await this.agreed(item, info.programs)) {
							throw new CancellationError();
						}
					}
					await this.command('picode.store.installSkill', { id: item.id, commit });
					return;
				}
				case 'agent':
					if (item.trust === 'unreviewed' && !await this.agreed(item)) {
						throw new CancellationError();
					}
					await this.command('picode.packages.install', item.id);
					return;
				case 'extension':
				case 'theme': {
					// A confirmed publisher says who made it, not that anybody at PiCode has looked at it.
					if (item.trust !== 'reviewed' && !await this.agreed(item)) {
						throw new CancellationError();
					}
					const extension = item.extension ?? (await this.extensionsService.getExtensions([{ id: item.id }], this.cancellation.token))[0];
					if (!extension) {
						throw new SaidError(localize('picode.store.noAnswer', "The store didn’t answer. Try again in a moment."));
					}
					this.gallery.set(item.id.toLowerCase(), extension);
					await this.extensionsService.install(extension);
				}
			}
		});
	}

	/** A package that is in no store, from the link of its repository. */
	installFromLink(link: string): Promise<boolean> {
		const title = link.replace(/^(?:git:|https?:\/\/|git@)+/i, '').replace(/^github\.com[/:]/i, '').replace(/\.git$/i, '');
		return this.install({ kind: 'agent', id: link, title, description: '', publisher: '', trust: 'unreviewed', state: 'available', needs: needsOf('agent'), removable: false });
	}

	update(item: IStoreItem): Promise<boolean> {
		return this.act(item, localize('picode.store.updating', "Updating…"), async () => {
			if (item.extension) {
				await this.extensionsService.install(item.extension);
			} else {
				await this.command('picode.packages.update', item.source);
			}
		});
	}

	/** Packages go one by one: two installs of the same folder would trip over each other. */
	async updateAll(): Promise<void> {
		const updates = this.updates();
		await Promise.all([
			Promise.all(updates.filter(item => item.extension).map(item => this.update(item))),
			(async () => {
				for (const item of updates.filter(item => !item.extension)) {
					await this.update(item);
				}
			})(),
		]);
	}

	remove(item: IStoreItem): Promise<boolean> {
		return this.act(item, localize('picode.connectors.removing', "Removing…"), async () => {
			switch (item.kind) {
				case 'app': {
					const plugin = this.plugin(item.id);
					try {
						await this.commandService.executeCommand('picode.plugins.signOut', item.id);
					} finally {
						plugin?.remove?.();
					}
					return;
				}
				case 'skill': return item.home ? this.removeLocalSkill(item) : this.command('picode.store.removeSkill', item.id);
				case 'agent': {
					const confirmed = await this.instantiationService.invokeFunction(askAboutPiece, {
						item,
						title: localize('picode.store.confirmRemove', "Remove {0}?", item.title),
						button: localize('picode.connectors.remove', "Remove"),
					});
					return !confirmed ? undefined : item.source === undefined ? this.command('picode.packages.removeUndeclared', item.path) : this.command('picode.packages.uninstall', item.source);
				}
				case 'extension':
				case 'theme': return this.extensionsService.uninstall(item.extension!);
			}
		});
	}

	/** Whether a folder is one skill, and not the place where several are kept with a `SKILL.md` lying among them. */
	private async holdsOnlyThatSkill(folder: URI): Promise<boolean> {
		if ([this.agent?.skillsDir, ...this.agent?.projectSkills ?? []].some(dir => dir === undefined || isEqual(URI.file(dir), folder, true))) {
			return false;
		}
		const inside = (await this.fileService.resolve(folder)).children ?? [];
		const nested = await Promise.all(inside.filter(child => child.isDirectory).map(async child =>
			((await this.fileService.resolve(child.resource)).children ?? []).some(file => file.name.toLowerCase() === 'skill.md')));
		return isOneSkill(basename(folder), nested.includes(true) || this.skillFiles.some(file => isEqualOrParent(file.uri, folder) && !isEqual(dirname(file.uri), folder, true)));
	}

	/** A skill of the person's or of the project: there is no copy of it in any store. */
	private async removeLocalSkill(item: IStoreItem): Promise<void> {
		const file = item.file;
		if (!file || !item.removable) {
			throw new CancellationError();
		}
		// A skill is usually a folder with its SKILL.md, but it can also be a single file among others.
		const target = basename(file).toLowerCase() === 'skill.md' && await this.holdsOnlyThatSkill(dirname(file)) ? dirname(file) : file;
		const useTrash = this.fileService.hasCapability(target, FileSystemProviderCapabilities.Trash);
		if (await this.instantiationService.invokeFunction(askAboutPiece, {
			item,
			title: localize('picode.store.confirmRemove', "Remove {0}?", item.title),
			warning: useTrash ? localize('picode.store.removeToBin', "It goes to the recycle bin, so you can still get it back.") : localize('picode.store.removeForever', "It will be deleted for good."),
			button: localize('picode.connectors.remove', "Remove"),
		})) {
			await this.fileService.del(target, { useTrash, recursive: true });
		}
	}

	signIn(item: IStoreItem): Promise<boolean> {
		return this.act(item, localize('picode.connectors.waiting', "Finish in your browser…"), () => this.commandService.executeCommand('picode.plugins.signIn', item.id));
	}

	/** Turns an extension on or off; apps are turned off in Connectors and packages in Settings. */
	setEnabled(item: IStoreItem, on: boolean): Promise<boolean> {
		return this.act(item, localize('picode.extensions.working', "Working…"), () => item.kind === 'agent'
			? this.command(on ? 'picode.packages.enable' : 'picode.packages.disable', item.source)
			: this.extensionsService.setEnablement(item.extension!, on ? EnablementState.EnabledGlobally : EnablementState.DisabledGlobally));
	}

	/** Whether the theme in use comes from this extension. */
	inUse(item: IStoreItem): boolean {
		return item.kind === 'theme' && this.themeService.getColorTheme().extensionData?.extensionId.toLowerCase() === item.id.toLowerCase();
	}

	/** Installs the theme if needed and paints the editor with it; one that brings several lets the person choose. */
	async applyTheme(item: IStoreItem): Promise<void> {
		if (item.state === 'available' && !await this.install(item)) {
			return;
		}
		await this.act(item, localize('picode.extensions.working', "Working…"), async () => {
			// Installed is not yet listed: the editor's themes catch up a moment later.
			for (let attempt = 0; attempt < 15; attempt++) {
				const themes = (await this.themeService.getColorThemes()).filter(theme => theme.extensionData?.extensionId.toLowerCase() === item.id.toLowerCase());
				const wanted = themes.find(theme => theme.label === item.pick?.theme) ?? (themes.length === 1 ? themes[0] : undefined);
				if (wanted) {
					await this.themeService.setColorTheme(wanted, 'auto');
					return;
				}
				if (themes.length > 1) {
					await this.commandService.executeCommand('workbench.action.selectTheme');
					return;
				}
				await new Promise<void>(resolve => setTimeout(resolve, 300));
			}
			throw new SaidError(localize('picode.store.noTheme', "It is installed, but it brings no colour theme. Look for it in Settings."));
		});
	}
}
