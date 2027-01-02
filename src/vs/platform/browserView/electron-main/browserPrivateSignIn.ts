/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { raceTimeout } from '../../../base/common/async.js';
import { Emitter, Event } from '../../../base/common/event.js';
import { Disposable } from '../../../base/common/lifecycle.js';
import { ILogService } from '../../log/common/log.js';
import { StorageScope, StorageTarget } from '../../storage/common/storage.js';
import { IApplicationStorageMainService } from '../../storage/electron-main/storageMainService.js';
import { BrowserViewStorageScope, IBrowserViewSignedInSite } from '../common/browserView.js';
import { originsBySession, websiteOrigin } from '../common/browserSignedInSites.js';
import type { BrowserSession } from './browserSession.js';
import type { BrowserView } from './browserView.js';

const SITES_STORAGE_KEY = 'browser.picode.signedInSites';
/** Those that keep something in the page's own storage, where a sign-in can live without any cookie. */
const STORED_SITES_STORAGE_KEY = 'browser.picode.signedInSites.pageStorage';
const PAGE_STORAGE_TIMEOUT_MS = 2_000;
const READY_TIMEOUT_MS = 10_000;
/** Apart from the page's own scripts, and from the worlds the browser view uses. */
const PAGE_STORAGE_WORLD_ID = 1907;

export interface IBrowserPrivateSignInHost {
	/** Creates the private view, still blank, in the same session as `source`. */
	openPrivate(source: BrowserView): BrowserView;
	tryGetView(id: string): BrowserView | undefined;
	getSession(id: string): BrowserSession | undefined;
}

/**
 * PiCode: the person signs in to a website in a tab no agent can see (docs/INICIOS-DE-SESION.md).
 *
 * The private tab shares its storage with the agent's page, which is how the agent is signed in
 * afterwards. While it is open {@link isActive} holds and every CDP group with an agent behind it
 * lets go of all its pages. What an agent could have left behind beforehand is a service worker or
 * a cached page that answers for the website, so both are cleared and bypassed.
 */
export class BrowserPrivateSignIn extends Disposable {

	private readonly _onDidChangeActive = this._register(new Emitter<void>());
	readonly onDidChangeActive: Event<void> = this._onDidChangeActive.event;

	private readonly _onDidChangeSites = this._register(new Emitter<void>());
	readonly onDidChangeSites: Event<void> = this._onDidChangeSites.event;

	/** The private tab and the windows it opened, such as "Sign in with Google". */
	private readonly _views = new Map<string, BrowserView>();
	private _sourceId: string | undefined;
	/** The website the person agreed to, while its tab is open. */
	private _openOrigin: string | undefined;
	private _mainId: string | undefined;
	private _session: BrowserSession | undefined;
	private _isActive = false;
	private _ending: Promise<void> | undefined;
	private readonly _visited = new Set<string>();

	/** Origins signed in to, by session ID. Those of sessions kept on disk are stored too. */
	private _sites: Map<string, Set<string>> | undefined;
	private _storedSites: Map<string, Set<string>> | undefined;
	/** A chat's session lives in memory and only while something holds it: these are listed, so they stay. */
	private readonly _heldSessions = new Map<string, BrowserSession>();

	constructor(
		private readonly host: IBrowserPrivateSignInHost,
		private readonly storage: IApplicationStorageMainService,
		private readonly logService: ILogService,
	) {
		super();
	}

	get isActive(): boolean {
		return this._isActive;
	}

	async begin(source: BrowserView, origin: string): Promise<string | undefined> {
		// A tab restored with the window has loaded nothing yet: the website the person agreed to opens.
		const url = websiteOrigin(source.getURL()) === undefined ? origin : source.getURL();
		if (this._isActive || source.isPrivate || websiteOrigin(url) !== origin) {
			return undefined;
		}

		// First of all, and before anything asynchronous: no agent has a page from here on.
		this._isActive = true;
		this._sourceId = source.id;
		this._session = source.session;
		this._visited.clear();
		this._onDidChangeActive.fire();

		let view: BrowserView | undefined;
		try {
			await source.session.electronSession.clearStorageData({ storages: ['serviceworkers', 'cachestorage'] });
			await source.session.electronSession.clearCache();
			view = this.host.openPrivate(source);
			// A tab that has loaded nothing yet does not answer its debugger.
			await view.webContents.loadURL('about:blank');
			const ready = await raceTimeout(this._bypassServiceWorkers(view).then(() => true), READY_TIMEOUT_MS);
			if (!ready) {
				throw new Error('The private tab did not answer');
			}
		} catch (error) {
			this.logService.error('[BrowserPrivateSignIn] Could not open a private tab', error);
			view?.dispose();
			this._finish();
			return undefined;
		}

		const id = view.id;
		this._mainId = id;
		this._openOrigin = origin;
		// Closing the tab the person was signing in from ends it all, popups included.
		Event.once(view.onDidClose)(() => void this.end());
		// A page that fails to load says so in the tab.
		void view.loadURL(url).catch(() => { });
		return id;
	}

	private async _bypassServiceWorkers(view: BrowserView): Promise<void> {
		await view.debugger.sendCommandRaw('Network.enable');
		await view.debugger.sendCommandRaw('Network.setBypassServiceWorker', { bypass: true });
	}

	/** Called with every private view as it is created. */
	track(view: BrowserView): void {
		if (this._views.size > 0) {
			void this._bypassServiceWorkers(view).catch(error => this.logService.warn('[BrowserPrivateSignIn] A window kept its service workers', error));
		}
		this._views.set(view.id, view);
		const visited = view.onDidNavigate(e => {
			const origin = websiteOrigin(e.url);
			if (origin !== undefined) {
				this._visited.add(origin);
			}
		});
		Event.once(view.onDidClose)(() => {
			visited.dispose();
			this._views.delete(view.id);
		});
	}

	/** Closes everything private and lets the agents back in. Also what a second caller waits for. */
	end(): Promise<void> {
		if (!this._isActive) {
			return Promise.resolve();
		}
		return this._ending ??= this._end().finally(() => this._ending = undefined);
	}

	private async _end(): Promise<void> {
		const session = this._session;
		const stored = new Set<string>();
		// A tab the person closed is gone before its storage can be looked at: its website is listed
		// anyway, because a Sign out too many is better than a sign-in nobody can end.
		if (this._openOrigin !== undefined && this._mainId !== undefined && !this._views.has(this._mainId)) {
			stored.add(this._openOrigin);
		}
		await Promise.all([...this._views.values()].map(async view => {
			try {
				const origin = websiteOrigin(view.getURL());
				if (origin !== undefined && await this._hasPageStorage(view)) {
					stored.add(origin);
				}
			} catch {
				// A page on its way out only loses its place in the list; the browser is always given back.
			}
		}));
		this._closeAll();
		if (session) {
			await this._remember(session, stored).catch(error => this.logService.error('[BrowserPrivateSignIn] Could not list the signed-in websites', error));
		}
		this._closeAll();
		this._finish();
	}

	/** Read again each time: a page can open another window while the others are being looked at. */
	private _closeAll(): void {
		for (const view of [...this._views.values()]) {
			view.dispose();
		}
	}

	private _finish(): void {
		if (!this._isActive) {
			return;
		}
		const source = this._sourceId === undefined ? undefined : this.host.tryGetView(this._sourceId);
		this._sourceId = undefined;
		this._openOrigin = undefined;
		this._mainId = undefined;
		this._session = undefined;
		this._visited.clear();
		// The agent's page starts over, now signed in.
		source?.webContents.reload();
		this._isActive = false;
		this._onDidChangeActive.fire();
	}

	// #region Signed-in websites

	private _load(): Map<string, Set<string>> {
		return this._sites ??= originsBySession(this.storage.get(SITES_STORAGE_KEY, StorageScope.APPLICATION));
	}

	private _loadStored(): Map<string, Set<string>> {
		return this._storedSites ??= originsBySession(this.storage.get(STORED_SITES_STORAGE_KEY, StorageScope.APPLICATION));
	}

	private _save(): void {
		for (const [key, sites] of [[SITES_STORAGE_KEY, this._load()], [STORED_SITES_STORAGE_KEY, this._loadStored()]] as const) {
			const kept: Record<string, string[]> = {};
			for (const [id, origins] of sites) {
				if (origins.size > 0 && this.host.getSession(id)?.storageScope !== BrowserViewStorageScope.Ephemeral) {
					kept[id] = [...origins];
				}
			}
			this.storage.store(key, JSON.stringify(kept), StorageScope.APPLICATION, StorageTarget.MACHINE);
		}
		this._onDidChangeSites.fire();
	}

	private async _remember(session: BrowserSession, stored: ReadonlySet<string>): Promise<void> {
		const sites = this._load();
		this._loadStored().set(session.id, new Set([...this._loadStored().get(session.id) ?? [], ...stored]));
		const origins = sites.get(session.id) ?? new Set<string>();
		for (const origin of new Set([...this._visited, ...stored])) {
			if (stored.has(origin) || await this._hasCookies(session, origin)) {
				origins.add(origin);
			}
		}
		sites.set(session.id, origins);
		if (origins.size > 0) {
			this._heldSessions.set(session.id, session);
		}
		this._save();
	}

	private async _hasCookies(session: BrowserSession, origin: string): Promise<boolean> {
		return (await session.electronSession.cookies.get({ url: origin })).length > 0;
	}

	private async _hasPageStorage(view: BrowserView): Promise<boolean> {
		const code = '(async () => localStorage.length > 0 || (await indexedDB.databases()).length > 0)()';
		const found = view.webContents.executeJavaScriptInIsolatedWorld(PAGE_STORAGE_WORLD_ID, [{ code }]).catch(() => false);
		return await raceTimeout(found, PAGE_STORAGE_TIMEOUT_MS) === true;
	}

	async getSites(): Promise<IBrowserViewSignedInSite[]> {
		await this.storage.whenReady;
		const result = new Map<string, IBrowserViewSignedInSite>();
		for (const [id, origins] of this._load()) {
			const session = this.host.getSession(id);
			if (!session) {
				continue; // A chat's own session, gone with it.
			}
			for (const origin of origins) {
				if (this._loadStored().get(id)?.has(origin) || await this._hasCookies(session, origin)) {
					const kept = session.storageScope !== BrowserViewStorageScope.Ephemeral;
					result.set(origin, { origin, kept: kept || result.get(origin)?.kept === true });
				}
			}
		}
		return [...result.values()].sort((a, b) => a.origin.localeCompare(b.origin));
	}

	async signOut(origin: string): Promise<void> {
		await this.storage.whenReady;
		for (const [id, origins] of this._load()) {
			if (!origins.delete(origin)) {
				continue;
			}
			this._loadStored().get(id)?.delete(origin);
			// The whole website, subdomains included: a sign-in is rarely kept by one of them alone.
			await this.host.getSession(id)?.electronSession.clearData({ origins: [origin], originMatchingMode: 'third-parties-included' });
		}
		this._save();
	}

	// #endregion
}
