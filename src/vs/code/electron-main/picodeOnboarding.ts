/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { app, BrowserWindow, clipboard, dialog, ipcMain, shell, WebContentsView } from 'electron';
import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { IEnvironmentMainService } from '../../platform/environment/electron-main/environmentMainService.js';
import { ILogService } from '../../platform/log/common/log.js';
import { IProductService } from '../../platform/product/common/productService.js';
import { encodeQr, qrToSvg } from '../../base/common/picodeQr.js';
import { cleanProgress, hasOwnContent, leavingIsSkip, onboardingReason, readOnboardingFlag, SETUP_LANGUAGES, setupLanguageFor, SetupProgress, writeOnboardingFlag } from './picodeOnboardingFlag.js';
import { registerSetupWindowState, signInFromSetup } from './picodeAccountSignIn.js';
import { StorageScope, StorageTarget } from '../../platform/storage/common/storage.js';
import { IEncryptionService } from '../../platform/encryption/common/encryptionService.js';
import { secretStorageKey } from '../../platform/secrets/common/secrets.js';
import { OnboardingSyncBridge, type OnboardingSyncSession } from './picodeOnboardingSyncBridge.js';
import { OnboardingSync } from './picodeOnboardingSync.js';

/**
 * PiCode's setup: a page that fills **the editor's own window**, over the editor, which is already
 * open underneath.
 *
 * On a first run (and after a major version change) the editor opens blank but for the logo, the
 * setup sits on top of it in the same window, and each choice is applied underneath as it is made.
 * When the setup is done the cover is lifted: nothing is restarted and nothing was seen early.
 * While it is up, PiCode's connector and settings sync wait, so only the setup writes (ADR-062).
 *
 * What it guarantees, in order of importance:
 *
 * 1. **The editor is always uncovered.** Every failure — a missing file, a renderer that dies, a
 *    window closed halfway, a backend that never answers — ends in a resolved promise.
 *    Nothing here throws to its caller.
 * 2. **The flag is the only thing this module trusts.** `onboarding.json` next to the
 *    installation's data records `{ completed, onboardingVersion, productVersion }`. A later
 *    start reads it and does nothing at all — no window, no process, no delay.
 * 3. **The window does not touch the disk.** It asks; the backend (`resources/onboarding/host.cjs`,
 *    which loads the connector's own `onboarding-host`) writes. The only exception is the flag
 *    and the folder the owner picked, which belong to the main process by definition.
 *
 * The same window serves the first run, a version upgrade and the in-editor "PiCode: Setup"
 * command: `mode` tells the page which of the three it is, and it preselects from the state it
 * is given instead of asking again what is already configured.
 */

/**
 * Leaves the editor signed in **without starting it**.
 *
 * The session is a refresh token in the editor's encrypted storage plus a few application values
 * beside it. Both stores belong to this process — not to a renderer — so the setup writes exactly
 * what the editor would have written: same key, same scope, same target, same encryption. The
 * editor then finds a session at start instead of asking a browser for one.
 */
async function storeEditorSession(deps: OnboardingDeps, session: { refreshToken: string; uid: string; email: string; picture?: string }): Promise<void> {
	const storage = deps.applicationStorage;
	const encryption = deps.encryptionService;
	if (storage === undefined || encryption === undefined) {
		deps.logService.warn('[picode-onboarding] the editor stores are not reachable; the session will be completed at start instead');
		return;
	}
	try {
		// Storage opens while windows start; writing before it is ready would land in memory only.
		// But the setup can finish before any window exists, so the wait is bounded: if the stores
		// are not open in a few seconds, the code is left for the editor to redeem instead of leaving
		// the window stuck on "waiting" for ever.
		const ready = await Promise.race([
			storage.whenReady.then(() => true),
			new Promise<boolean>(resolve => setTimeout(() => resolve(false), 5000)),
		]);
		if (!ready) {
			deps.logService.warn('[picode-onboarding] the editor stores did not open in time; leaving the sign-in for the editor to finish');
			return;
		}
		const encrypted = await encryption.encrypt(session.refreshToken);
		storage.store(secretStorageKey('picode.account.refreshToken'), encrypted, StorageScope.APPLICATION, StorageTarget.MACHINE);
		storage.store('picode.account.uid', session.uid, StorageScope.APPLICATION, StorageTarget.MACHINE);
		storage.store('picode.account.email', session.email, StorageScope.APPLICATION, StorageTarget.MACHINE);
		if (session.picture) {
			storage.store('picode.account.picture', session.picture, StorageScope.APPLICATION, StorageTarget.MACHINE);
		}
		storage.store('picode.account.scopes', JSON.stringify([]), StorageScope.APPLICATION, StorageTarget.MACHINE);
		deps.logService.info(`[picode-onboarding] the editor is signed in as ${session.email || session.uid} (written by the setup)`);
	} catch (error) {
		deps.logService.warn('[picode-onboarding] the session could not be written to the editor stores', error);
	}
}

/** How the page tells the three situations apart. */
export type OnboardingMode = 'first-run' | 'update' | 'setup' | 'import';

export { ONBOARDING_VERSION, majorVersion, onboardingReason, readOnboardingFlag, writeOnboardingFlag, type OnboardingFlag } from './picodeOnboardingFlag.js';

/** The main-process services this module needs. */
/**
 * The slice of the main process's application storage this module uses.
 *
 * Its own interface because the decorator that provides it is typed as the *service registry*
 * (`IStorageMainService`) rather than the storage itself, and this module wants the three members
 * it actually calls — plus `whenReady`, without which a write lands in memory and never reaches the
 * disk.
 */
export interface EditorApplicationStore {
	readonly whenReady: Promise<void>;
	store(key: string, value: unknown, scope: StorageScope, target: StorageTarget): void;
	get(key: string, scope: StorageScope, fallbackValue?: string): string | undefined;
	remove(key: string, scope: StorageScope): void;
}

export interface OnboardingDeps {
	readonly environmentMainService: IEnvironmentMainService;
	readonly productService: IProductService;
	readonly logService: ILogService;
	/** The editor's own application storage and encryption: what the account session lives in. */
	readonly applicationStorage?: EditorApplicationStore;
	readonly encryptionService?: IEncryptionService;
	/** The provider must verify the current account and its Pro entitlement before returning. */
	readonly createSyncSession?: (signal: AbortSignal) => Promise<OnboardingSyncSession>;
	readonly isSyncWindow?: (id: number) => boolean;
	/** The setup changed the layout: the editor window under it moves to it now. */
	readonly onLayoutChange?: (layout: 'agent' | 'editor', windowId: number) => void;
	/** The phone connection of the running editor; undefined until it exists, or where there is none. */
	readonly phone?: () => SetupPhone | undefined;
}

/** What the Phone step needs from the phone connection (`PicodeMobileController`). */
export interface SetupPhone {
	currentState(): { readonly kind: 'off' | 'starting' | 'running' | 'error'; readonly tunnel?: { readonly state: string } };
	/** Starts it again if it stopped with a problem. */
	retry(): void;
	pairPhone(): Promise<{ readonly uri: string; readonly code: string; readonly expiresAt: number; readonly viaTunnel: boolean }>;
	pairedPhones(): Promise<readonly { readonly id: string; readonly name: string }[]>;
}


/**
 * Where the flag lives: the installation's data directory, so it is **one state per
 * installation** rather than one per window, profile or workspace.
 *
 * A portable install passes `<root>/data` in `VSCODE_PORTABLE`; elsewhere the editor's own user
 * data directory is the equivalent place and is used as it is.
 */
export function onboardingDataDir(deps: Pick<OnboardingDeps, 'environmentMainService'>): string {
	return process.env['VSCODE_PORTABLE'] ?? deps.environmentMainService.userDataPath;
}

/** The distribution root: `<root>` in a pack, the repository in a dev run. */
export function distributionRootOf(environmentMainService: IEnvironmentMainService): string {
	const appRoot = environmentMainService.appRoot;
	return /[\\/]resources[\\/]app$/.test(appRoot) ? dirname(dirname(appRoot)) : appRoot;
}

/** The folder holding this window's page, its preload and its backend. */
export function onboardingResourceDir(deps: OnboardingDeps): string | undefined {
	const appRoot = deps.environmentMainService.appRoot;
	const root = distributionRootOf(deps.environmentMainService);
	const candidates = [join(root, 'resources', 'onboarding'), join(appRoot, 'resources', 'onboarding')];
	return candidates.find(candidate => existsSync(join(candidate, 'index.html')));
}

/**
 * The connector's compiled folder, whose `onboarding-host.js` does the writes.
 *
 * The setup shares the connector's modules instead of carrying a second copy of the profile
 * logic: the same `profile-import`, `declarations` and `endpoint` the editor uses at runtime.
 */
export function connectorOutDir(deps: OnboardingDeps): string | undefined {
	const appRoot = deps.environmentMainService.appRoot;
	const root = distributionRootOf(deps.environmentMainService);
	const candidates = [join(appRoot, 'extensions', 'picode', 'out'), join(root, 'resources', 'app', 'extensions', 'picode', 'out')];
	return candidates.find(candidate => existsSync(join(candidate, 'onboarding-host.js')));
}

/**
 * The internal pi profile: PiCode's own, shared by the editor and this window.
 *
 * The same rule the connector uses (`internalProfileDir` in `extensions/picode/src/runtime.ts`):
 * a portable install keeps its data elsewhere and says so in `VSCODE_PORTABLE`, and everything
 * that belongs to that installation — the profile included — moves with it. The two are written
 * separately only because this one runs before any extension host exists; they must not drift.
 */
export function internalProfileDir(deps: OnboardingDeps): string {
	const portable = process.env['VSCODE_PORTABLE'];
	const dataDir = portable !== undefined && portable.length > 0 ? portable : join(distributionRootOf(deps.environmentMainService), 'data');
	return join(dataDir, 'pi-agent');
}

/** The computer's languages, most preferred first (`es-ES`, `en-US`…); empty when the system will not say. */
function systemLanguages(): string[] {
	try {
		const all = [...app.getPreferredSystemLanguages(), app.getSystemLocale()];
		return [...new Set(all.filter(language => typeof language === 'string' && language.length > 0))];
	} catch {
		return [];
	}
}

/** One answer from the backend process. */
interface HostAnswer {
	readonly ok: boolean;
	readonly data?: unknown;
	readonly error?: string;
}

/**
 * Runs one backend command in a child process.
 *
 * A process per command, on purpose: importing a profile or projecting a provider can fail in
 * ways that should not be able to take the window down, and a crashed child is a sentence the
 * page can show rather than a blank window. The child is plain node (`ELECTRON_RUN_AS_NODE`), so
 * it needs neither a workbench nor a display.
 */
async function runHostCommand(deps: OnboardingDeps, resources: string, connector: string, command: string, payload: Record<string, unknown>): Promise<HostAnswer> {
	const script = join(resources, 'host.cjs');
	const env: NodeJS.ProcessEnv = {
		...process.env,
		ELECTRON_RUN_AS_NODE: '1',
		PICODE_ONBOARDING_CONNECTOR: connector,
		PICODE_ONBOARDING_DISTRIBUTION_ROOT: distributionRootOf(deps.environmentMainService),
		PICODE_ONBOARDING_PROFILE_DIR: internalProfileDir(deps),
		PICODE_ONBOARDING_USER_DATA: deps.environmentMainService.userDataPath,
		PICODE_ONBOARDING_EXTENSIONS: deps.environmentMainService.extensionsPath,
	};
	return new Promise<HostAnswer>(resolve => {
		// Only the marked lines are answers; everything else on stdout is pi's own chatter (npm
		// installs its declared packages the first time it loads) and is logged, never parsed.
		const child = spawn(process.execPath, [script, command], { env, windowsHide: true });
		let pending = '';
		let answer = '';
		let finished = false;
		const finish = (value: HostAnswer): void => {
			if (finished) {
				return;
			}
			finished = true;
			clearTimeout(timer);
			resolve(value);
		};
		const timer = setTimeout(() => {
			child.kill();
			finish({ ok: false, error: 'the setup backend took too long' });
		}, 180_000);
		const takeLines = (chunk: string): void => {
			pending += chunk;
			let index = pending.indexOf('\n');
			while (index >= 0) {
				const line = pending.slice(0, index).trim();
				pending = pending.slice(index + 1);
				index = pending.indexOf('\n');
				if (line.startsWith(PROTOCOL_MARK)) {
					answer = line.slice(PROTOCOL_MARK.length);
				} else if (line.length > 0) {
					deps.logService.trace(`[picode-onboarding] ${command}: ${line.slice(0, 400)}`);
				}
			}
		};
		child.stdout.setEncoding('utf8');
		child.stdout.on('data', takeLines);
		child.stderr.setEncoding('utf8');
		child.stderr.on('data', (chunk: string) => deps.logService.trace(`[picode-onboarding] ${command} (stderr): ${chunk.trim().slice(0, 400)}`));
		child.on('error', error => finish({ ok: false, error: error.message }));
		child.on('exit', () => {
			if (pending.trim().startsWith(PROTOCOL_MARK)) {
				answer = pending.trim().slice(PROTOCOL_MARK.length);
			}
			if (answer.length === 0) {
				finish({ ok: false, error: 'the setup backend answered nothing' });
				return;
			}
			try {
				finish(JSON.parse(answer) as HostAnswer);
			} catch {
				finish({ ok: false, error: 'the setup backend answered something unreadable' });
			}
		});
		child.stdin.end(JSON.stringify(payload));
	});
}

/* ------------------------------------------------------------------ *
 * The window
 * ------------------------------------------------------------------ */

/** The editor's title bar stays free above the setup: it moves, minimizes and closes the window. */
const TITLE_BAR_HEIGHT = 35;

/** How long the page takes to fade out before the setup leaves the window. */
const LEAVE_MS = 220;

/**
 * The setup inside an editor window: a page that fills it below the title bar, so it is part of
 * PiCode and not a window of its own. It moves and resizes with it, and nothing under it
 * can be clicked.
 */
class SetupView {

	private readonly view: WebContentsView;
	private destroyed = false;
	private readonly fit = (): void => {
		if (!this.isDestroyed()) {
			const { width, height } = this.editor.getContentBounds();
			this.view.setBounds({ x: 0, y: TITLE_BAR_HEIGHT, width, height: Math.max(0, height - TITLE_BAR_HEIGHT) });
		}
	};
	/** The keyboard belongs to the setup while it is there: the editor below must not take keys. */
	private readonly takeFocus = (): void => {
		if (!this.isDestroyed() && this.view.getVisible()) {
			this.view.webContents.focus();
		}
	};

	constructor(readonly editor: BrowserWindow, preload: string) {
		this.view = new WebContentsView({
			webPreferences: {
				// A session of its own, and not only for tidiness: the editor's main process
				// **refuses every `file://` request** on its default session
				// (`protocolMainService.ts` intercepts the scheme and aborts it), which is exactly
				// what a local page needs. An in-memory partition has neither that interception nor
				// the editor's request filters, and it also keeps the setup's page away from the
				// workbench's storage.
				partition: 'picode-setup',
				preload,
				contextIsolation: true,
				nodeIntegration: false,
				sandbox: true,
				spellcheck: false,
			},
		});
		this.view.setBackgroundColor('#0B0F19');
		this.view.setVisible(false);
		editor.contentView.addChildView(this.view);
		this.fit();
		editor.on('resize', this.fit);
		editor.on('focus', this.takeFocus);
		editor.webContents.on('focus', this.takeFocus);
	}

	get webContents(): Electron.WebContents { return this.view.webContents; }

	isDestroyed(): boolean {
		return this.destroyed || this.editor.isDestroyed();
	}

	/** Shows the page and gives it the keyboard, bringing its editor window to the front. */
	focus(): void {
		if (this.isDestroyed()) {
			return;
		}
		this.fit();
		this.view.setVisible(true);
		if (this.editor.isMinimized()) {
			this.editor.restore();
		}
		this.editor.show();
		this.editor.focus();
		this.view.webContents.focus();
	}

	destroy(): void {
		if (this.destroyed) {
			return;
		}
		this.destroyed = true;
		if (!this.editor.isDestroyed()) {
			this.editor.off('resize', this.fit);
			this.editor.off('focus', this.takeFocus);
			this.editor.webContents.off('focus', this.takeFocus);
			this.editor.contentView.removeChildView(this.view);
			this.editor.webContents.focus();
		}
		this.view.webContents?.close();
	}
}

/** The one setup, if one is open. */
let currentWindow: SetupView | undefined;
/** The opener the workbench command uses, registered by `CodeApplication`. */
let setupWindowOpener: ((mode: OnboardingMode) => void) | undefined;
/** The mode the open window was started in, so a second request can tell if it is already there. */
let currentMode: OnboardingMode | undefined;

/** Registers how the editor asks for the setup again. */
export function registerSetupWindowOpener(opener: (mode: OnboardingMode) => void): void {
	setupWindowOpener = opener;
}

/** Called by the in-editor command: opens the same window, without blocking anything. */
export function requestSetupWindow(mode: OnboardingMode = 'setup'): boolean {
	if (currentWindow !== undefined && !currentWindow.isDestroyed()) {
		currentWindow.focus();
		// The Import view is a page of the same window: switch it instead of opening a second one.
		if (mode === 'import' && currentMode !== 'import') {
			currentWindow.webContents.send(CHANNELS.showImport);
		}
		return true;
	}
	if (setupWindowOpener === undefined) {
		return false;
	}
	setupWindowOpener(mode);
	return true;
}

interface SetupWindowResult {
	/** A folder chosen on the last step, opened in the editor window under the setup. */
	readonly folder?: string;
}

/**
 * Shows the setup and waits for it — with every path out settling.
 *
 * The promise settles when the page says it is done, when the window is closed (the X means
 * "skip", and the flag is recorded so it does not come back), when the renderer dies, or when
 * the window fails to load at all. It never rejects.
 */
/** Cancels the account sign-in that is waiting for a browser, if one is. */
let stopAccountSignIn: (() => void) | undefined;

/** The sign-in in progress, if any. One at a time: two browsers for one account is a mess. */
let loginChild: ChildProcessWithoutNullStreams | undefined;
/**
 * Which attempt the events belong to.
 *
 * A cancelled sign-in's child can still be exiting when the next one starts, and its `exit` would
 * otherwise land on a page that is now watching a different attempt. Every event carries the
 * number of the run that produced it, and the window ignores the ones it is not following.
 */
let loginRun = 0;

/** Stops a sign-in that is running, if it is. */
function stopLogin(): void {
	if (loginChild === undefined) {
		return;
	}
	const child = loginChild;
	loginChild = undefined;
	try {
		child.stdin.write(`${JSON.stringify({ type: 'cancel' })}\n`);
	} catch {
		// The pipe may already be gone; killing it below is what matters.
	}
	setTimeout(() => {
		if (child.exitCode === null) {
			child.kill();
		}
	}, 1500);
}

/**
 * Who the editor says it is signed in as, read from the shared settings file.
 *
 * One source of truth: the editor writes `picode.account.sessionEmail` on every auth change, and both
 * surfaces read it. Empty (or a file without it) means signed out.
 */
function readSignedInEmail(deps: OnboardingDeps): string {
	// The editor's storage is the one place both sides write, so it is the truth. The settings mirror
	// is only a stand-in for the moment storage is not reachable; trusting it over storage kept a
	// card saying "signed in" after a sign-out that had already cleared the storage.
	if (deps.applicationStorage !== undefined) {
		try {
			const stored = deps.applicationStorage.get('picode.account.email', StorageScope.APPLICATION);
			return typeof stored === 'string' ? stored : '';
		} catch {
			// Fall through to the mirror below.
		}
	}
	try {
		const raw: unknown = JSON.parse(readFileSync(join(deps.environmentMainService.userDataPath, 'User', 'settings.json'), 'utf8'));
		const value = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>)['picode.account.sessionEmail'] : undefined;
		if (typeof value === 'string' && value.length > 0) {
			return value;
		}
	} catch {
		// No settings file yet: the stored session below is still an answer.
	}
	// The editor mirrors the session into its settings only once it has started, so a sign-in made
	// in this window and then closed is not there yet. The session itself is: the setup wrote it to
	// the editor's own storage, and a sign-out clears it from the same place.
	try {
		const stored = deps.applicationStorage?.get('picode.account.email', StorageScope.APPLICATION);
		return typeof stored === 'string' ? stored : '';
	} catch {
		return '';
	}
}

/** The signed-in account's avatar address, kept by whichever side signed in, or empty. */
function readSignedInPicture(deps: OnboardingDeps): string {
	try {
		const stored = deps.applicationStorage?.get('picode.account.picture', StorageScope.APPLICATION);
		return typeof stored === 'string' ? stored : '';
	} catch {
		return '';
	}
}

/**
 * The steps the open setup page last reported as unfinished. One setup window exists at a time, so
 * one value is enough; it starts from what an earlier setup left, so closing a reopened window
 * without touching anything keeps the old reminder.
 */
let setupPending: SetupProgress = {};
function setPending(progress: SetupProgress): void { setupPending = progress; }
function getPending(): SetupProgress { return setupPending; }

export async function showOnboardingWindow(deps: OnboardingDeps, mode: OnboardingMode, over?: BrowserWindow): Promise<SetupWindowResult> {
	const earlier = readOnboardingFlag(onboardingDataDir(deps));
	setupPending = { pending: earlier?.pending ?? [], seen: earlier?.seen ?? [], kept: earlier?.kept ?? [], ...(earlier?.at ? { at: earlier.at } : {}) };
	const resources = onboardingResourceDir(deps);
	const connector = connectorOutDir(deps);
	if (resources === undefined || connector === undefined) {
		deps.logService.warn('[picode-onboarding] the setup window is not installed; opening the editor instead');
		return {};
	}

	const editor = over ?? editorOwner(deps);
	if (editor === undefined || editor.isDestroyed()) {
		deps.logService.warn('[picode-onboarding] there is no editor window to show the setup in');
		return {};
	}
	// The first run takes the whole screen: the editor under it is what the person keeps.
	if (over && mode === 'first-run') {
		over.maximize();
	}
	const window = new SetupView(editor, join(resources, 'preload.cjs'));
	currentWindow = window;
	currentMode = mode;

	// One promise, and every way out of it goes through `finish()`.
	let settleOne: (result: SetupWindowResult) => void = () => { /* replaced below */ };
	const closed = new Promise<SetupWindowResult>(resolveClosed => {
		settleOne = resolveClosed;
	});

	let resolved = false;
	const settle = (result: SetupWindowResult): void => {
		if (resolved) {
			return;
		}
		resolved = true;
		settleOne(result);
	};

	let finishing = false;

	/** Answers once; the page fades out and is taken away after the cleanup. */
	const finish = (result: SetupWindowResult, reason: string): void => {
		deps.logService.info(`[picode-onboarding] the setup is finishing (${reason})`);
		if (finishing) {
			return;
		}
		finishing = true;
		settle(result);
	};

	// Closing PiCode itself half way through. A first setup is not marked as done: it is there again
	// the next time, with what was already chosen. A reopened one keeps where it was left.
	const editorClosed = (): void => {
		deps.logService.info('[picode-onboarding] the editor window was closed during the setup');
		if (!finishing && mode === 'setup') {
			const skipped = leavingIsSkip(mode, earlier);
			writeOnboardingFlag(onboardingDataDir(deps), deps.productService.version, deps.logService, skipped, skipped ? setupPending : { ...setupPending, at: undefined });
		}
		finish({}, 'editor-closed');
	};
	editor.once('closed', editorClosed);

	window.webContents.on('render-process-gone', (_event, details) => {
		deps.logService.warn(`[picode-onboarding] the setup window stopped (${details.reason}); uncovering the editor`);
		finish({}, 'render-process-gone');
	});
	window.webContents.on('did-fail-load', (_event, code, description, url) => {
		deps.logService.warn(`[picode-onboarding] the setup page failed to load (${code} ${description} ${url}); opening the editor`);
		finish({}, 'did-fail-load');
	});

	unregisterIpc();
	// The editor publishes its auth state in the settings file; watching it is what keeps the two
	// surfaces in step while both are open — sign out in the editor and the card here says so.
	let lastEmail = `${readSignedInEmail(deps)}|${readSignedInPicture(deps)}`;
	const watcher = setInterval(() => {
		if (window.isDestroyed()) {
			return;
		}
		const email = readSignedInEmail(deps);
		const picture = readSignedInPicture(deps);
		// The avatar is part of the answer: the editor stores it just after the email, and the card
		// must repaint when it arrives, not only when the email changes.
		const key = `${email}|${picture}`;
		if (key !== lastEmail) {
			lastEmail = key;
			window.webContents.send(CHANNELS.accountState, { email, picture });
		}
	}, 1000);

	const channels = registerIpc(deps, {
		mode,
		window,
		resources,
		connector,
		finish: result => finish(result, 'page'),
	});

	try {
		await window.webContents.loadFile(join(resources, 'index.html'));
		window.focus();
		// Loaded without an error is not the same as painted: this says the page is on screen, and
		// `bootstrap` below says its own script ran.
		deps.logService.info('[picode-onboarding] the setup window is on screen');
	} catch (error) {
		deps.logService.warn('[picode-onboarding] the setup page could not be opened; opening the editor', error);
		finish({}, 'load-failed');
	}

	try {
		const result = await closed;
		await new Promise(resolve => setTimeout(resolve, LEAVE_MS));
		return result;
	} finally {
		clearInterval(watcher);
		if (!editor.isDestroyed()) { editor.off('closed', editorClosed); }
		// Cleaning up (the sync window above all) must never keep the editor covered: a few seconds
		// at most, then it is uncovered and the cleanup finishes on its own.
		const cleaned = await Promise.race([
			channels.dispose().then(() => true, error => { deps.logService.warn('[picode-onboarding] the setup cleanup failed', error); return true; }),
			new Promise<boolean>(resolve => setTimeout(() => resolve(false), 5000)),
		]);
		if (!cleaned) {
			deps.logService.warn('[picode-onboarding] the setup cleanup is taking too long; uncovering the editor anyway');
		}
		window.destroy();
		if (currentWindow === window) {
			unregisterIpc();
			currentWindow = undefined;
			currentMode = undefined;
		}
	}
}

/* ------------------------------------------------------------------ *
 * IPC — and nothing beyond what the page needs
 * ------------------------------------------------------------------ */

interface IpcOptions {
	readonly mode: OnboardingMode;
	readonly window: SetupView;
	readonly resources: string;
	readonly connector: string;
	readonly finish: (result: SetupWindowResult) => void;
}

/** The channel names, in one place so the preload and this file cannot drift. */
const CHANNELS = {
	bootstrap: 'picode-onboarding:bootstrap',
	command: 'picode-onboarding:command',
	finish: 'picode-onboarding:finish',
	chooseFolder: 'picode-onboarding:choose-folder',
	clone: 'picode-onboarding:clone',
	accountSignIn: 'picode-onboarding:account-sign-in',
	accountCancel: 'picode-onboarding:account-cancel',
	accountEvent: 'picode-onboarding:account-event',
	accountState: 'picode-onboarding:account-state',
	showImport: 'picode-onboarding:show-import',
	accountSignOut: 'picode-onboarding:account-sign-out',
	openExternal: 'picode-onboarding:open-external',
	copyText: 'picode-onboarding:copy-text',
	loginStart: 'picode-onboarding:login-start',
	loginAnswer: 'picode-onboarding:login-answer',
	loginCancel: 'picode-onboarding:login-cancel',
	loginEvent: 'picode-onboarding:login-event',
	syncStart: 'picode-onboarding:sync-start',
	syncResolve: 'picode-onboarding:sync-resolve',
	syncFinish: 'picode-onboarding:sync-finish',
	syncCancel: 'picode-onboarding:sync-cancel',
	syncAbort: 'picode-onboarding:sync-abort',
	phoneState: 'picode-onboarding:phone-state',
	phonePair: 'picode-onboarding:phone-pair',
} as const;

/**
 * The only addresses the setup page may hand to the operating system.
 *
 * A page that can open any URL can be pointed at anything, so the list is the providers the
 * setup itself offers plus the product's own site — nothing that the page could invent.
 */
const execFileAsync = promisify(execFile);

/** What the setup backend prefixes its own lines with, so npm's output cannot be mistaken for it. */
const PROTOCOL_MARK = '##picode##';

const OPENABLE_HOSTS: readonly string[] = [
	'openrouter.ai',
	'platform.deepseek.com',
	'deepseek.com',
	'console.groq.com',
	'platform.openai.com',
	'anthropic.com',
	'console.anthropic.com',
	'github.com',
	'picode.dev',
	'getpicode.app',
];

/**
 * The sign-in addresses pi itself announced during the sign-in now running.
 *
 * A provider's own sign-in page (claude.ai, auth.openai.com, a device-code page...) is not one of
 * the hosts above and cannot be: pi picks it. It is safe to open because it came from pi's own
 * process, not from the page, and only that exact address is allowed.
 */
const announcedSignInAddresses = new Set<string>();

/** Whether an address is https and its host is on the list above. */
export function isOpenableAddress(raw: unknown): boolean {
	if (typeof raw !== 'string') {
		return false;
	}
	if (announcedSignInAddresses.has(raw)) {
		return true;
	}
	try {
		const url = new URL(raw);
		if (url.protocol !== 'https:') {
			return false;
		}
		return OPENABLE_HOSTS.some(host => url.hostname === host || url.hostname.endsWith(`.${host}`));
	} catch {
		return false;
	}
}

function unregisterIpc(): void {
	for (const channel of Object.values(CHANNELS)) {
		ipcMain.removeHandler(channel);
	}
}

/**
 * Registers the five channels the page may use, and nothing else.
 *
 * Every handler answers only to the setup window's own web contents: these are global channels,
 * and a page that is not this window must not be able to write into the profile.
 */
function registerIpc(deps: OnboardingDeps, options: IpcOptions): { dispose: () => Promise<void> } {
	const sender = options.window.webContents.id;
	let syncBridge = new OnboardingSyncBridge(deps.createSyncSession, driver => new OnboardingSync(driver), error => deps.logService.warn('[picode-onboarding] sync failed', error));
	// Attempts left with "Not now" while still connecting close here, behind the scenes. A new
	// attempt waits for them: two sync transactions on one account must never overlap.
	let retiring: Promise<void> = Promise.resolve();

	// The editor under the setup follows the layout the moment it is chosen. Theme, models and
	// account reach it through the files and stores it already watches.
	let layout: unknown;
	const followLayout = (snapshot: unknown): void => {
		const next = (snapshot as { layout?: unknown } | undefined)?.layout;
		const previous = layout;
		layout = next ?? layout;
		if (previous !== undefined && (next === 'agent' || next === 'editor') && next !== previous && !options.window.isDestroyed()) {
			deps.onLayoutChange?.(next, options.window.editor.id);
		}
	};

	const fromThisWindow = (event: Electron.IpcMainInvokeEvent): boolean => event.sender.id === sender;
	const guard = <A extends unknown[], R>(handler: (...args: A) => Promise<R>): ((event: Electron.IpcMainInvokeEvent, ...args: A) => Promise<R | { ok: false; error: string }>) => {
		return async (event, ...args) => {
			if (!fromThisWindow(event)) {
				return { ok: false, error: 'not the setup window' };
			}
			try {
				return await handler(...args);
			} catch (error) {
				deps.logService.warn('[picode-onboarding] a setup request failed', error);
				return { ok: false, error: error instanceof Error ? error.message : String(error) };
			}
		};
	};

	ipcMain.handle(CHANNELS.syncStart, guard(async () => {
		const bridge = syncBridge;
		await retiring;
		// Left, or signed out, while it waited: starting now would open a sync nobody is looking at.
		if (bridge !== syncBridge) { return { ok: false, error: 'Sync was left before it started.', terminal: false }; }
		return bridge.start();
	}));
	ipcMain.handle(CHANNELS.syncAbort, guard(async () => {
		const left = syncBridge;
		syncBridge = new OnboardingSyncBridge(deps.createSyncSession, driver => new OnboardingSync(driver), error => deps.logService.warn('[picode-onboarding] sync failed', error));
		retiring = retiring.then(() => left.dispose()).catch(error => deps.logService.warn('[picode-onboarding] could not stop a left sync attempt', error));
		deps.logService.info('[picode-onboarding] sync: left while connecting');
		return { ok: true };
	}));
	ipcMain.handle(CHANNELS.syncResolve, guard((id: unknown, side: unknown) => syncBridge.resolve(id, side)));
	ipcMain.handle(CHANNELS.syncFinish, guard(async () => {
		const answer = await syncBridge.finish();
		if (!answer.ok) { return answer; }
		const state = await runHostCommand(deps, options.resources, options.connector, 'state', {});
		if (state.ok) { followLayout(state.data); }
		return state.ok
			? { ...answer, snapshot: state.data }
			: { ok: false, terminal: true, error: 'Could not refresh your restored settings. Reopen setup to continue.' };
	}));
	ipcMain.handle(CHANNELS.syncCancel, guard(() => syncBridge.cancel()));

	ipcMain.handle(CHANNELS.bootstrap, guard(async () => {
		const saved = readOnboardingFlag(onboardingDataDir(deps));
		deps.logService.info(`[picode-onboarding] the setup page asked for its state (${options.mode})`);
		const state = await runHostCommand(deps, options.resources, options.connector, 'state', {});
		if (state.ok) { followLayout(state.data); }
		return {
			ok: true,
			mode: options.mode,
			version: deps.productService.version,
			platform: process.platform,
			dataDir: onboardingDataDir(deps),
			// The computer's own languages. The page cannot ask for them: inside this editor the browser
			// reports the editor's language (English until a language pack is installed), not the computer's.
			systemLanguages: systemLanguages(),
			snapshot: state.ok ? state.data : undefined,
			// Who is signed in right now, so a reopened setup starts on the truth instead of waiting
			// for a change that never comes.
			accountEmail: readSignedInEmail(deps),
			accountPicture: readSignedInPicture(deps),
			stateError: state.ok ? undefined : state.error,
			// Offered only when the host can really open a sync session; the plan is still verified
			// live with the service before any sync starts.
			syncAvailable: deps.createSyncSession !== undefined,
			// With work of its own here, a restore asks which side to keep.
			hasOwnContent: hasOwnContent(deps.environmentMainService.userDataPath, internalProfileDir(deps)),
			// What an earlier setup left unfinished, so a reopened one marks it and starts there.
			pending: saved?.pending ?? [],
			// What it saw and kept, and where it stopped, so the rail and the way back match.
			seen: saved?.seen ?? [],
			kept: saved?.kept ?? [],
			...(saved?.at ? { at: saved.at } : {}),
		};
	}));

	ipcMain.handle(CHANNELS.command, guard(async (name: string, payload: Record<string, unknown> | undefined) => {
		if (typeof name !== 'string' || name.length === 0) {
			return { ok: false, error: 'the setup asked for nothing' };
		}
		// The page reports its unfinished steps as it goes: a window closed mid-way still records them.
		if (name === 'setupPending') {
			const report = (payload ?? {}) as Record<string, unknown>;
			setPending(cleanProgress({ pending: report['steps'], seen: report['seen'], kept: report['kept'], at: report['at'] }));
			return { ok: true };
		}
		const answer = await runHostCommand(deps, options.resources, options.connector, name, payload ?? {});
		const snapshot = answer.ok ? ((answer.data as { snapshot?: unknown } | undefined)?.snapshot) : undefined;
		followLayout(snapshot);
		return { ...answer, snapshot };
	}));

	ipcMain.handle(CHANNELS.finish, guard(async (result: { folder?: unknown; skipped?: unknown; pending?: unknown; seen?: unknown; kept?: unknown } | undefined) => {
		// Finished: no stopping point, the rest as reported. Skipped: where it stood stays.
		const last = getPending();
		const done = result?.skipped !== true;
		const progress = cleanProgress({
			pending: result?.pending === undefined ? last.pending : result.pending,
			seen: result?.seen ?? last.seen, kept: result?.kept ?? last.kept,
			at: done ? undefined : last.at,
		});
		writeOnboardingFlag(onboardingDataDir(deps), deps.productService.version, deps.logService, result?.skipped === true && leavingIsSkip(options.mode, readOnboardingFlag(onboardingDataDir(deps))), progress);
		const folder = typeof result?.folder === 'string' && result.folder.length > 0 ? result.folder : undefined;
		// The reply goes first; `finish` only hides the window, so the page is alive to receive it.
		setTimeout(() => options.finish({ folder }), 0);
		return { ok: true };
	}));

	// The Phone step: how the connection is doing, who is paired, and a code to scan. The code goes
	// only to this page, which drops it on leaving the step.
	ipcMain.handle(CHANNELS.phoneState, guard(async (again: unknown) => {
		const phone = deps.phone?.();
		if (again === true) { phone?.retry(); }
		const state = phone?.currentState();
		return {
			ok: true,
			kind: state?.kind ?? 'off',
			// Away from home the phone goes through a tunnel that takes a few seconds: a code given
			// before it is ready would only work on this network.
			preparing: state?.kind === 'starting' || (state?.kind === 'running' && (state.tunnel === undefined || state.tunnel.state === 'starting')),
			phones: await phone?.pairedPhones() ?? [],
			app: qrToSvg(encodeQr(`${deps.productService.picode?.webOrigin ?? 'https://www.getpicode.app'}/mobile/download`)),
		};
	}));
	ipcMain.handle(CHANNELS.phonePair, guard(async () => {
		const phone = deps.phone?.();
		if (phone === undefined) { return { ok: false, error: 'the phone connection is not available' }; }
		const { uri, code, expiresAt, viaTunnel } = await phone.pairPhone();
		return { ok: true, code, expiresAt, viaTunnel, qr: qrToSvg(encodeQr(uri)) };
	}));

	ipcMain.handle(CHANNELS.chooseFolder, guard(async () => {
		const picked = await dialog.showOpenDialog(options.window.editor, {
			title: 'Open a folder',
			properties: ['openDirectory', 'createDirectory'],
			buttonLabel: 'Open',
		});
		return { ok: true, path: picked.canceled ? undefined : picked.filePaths[0] };
	}));

	/**
	 * Starts a subscription sign-in.
	 *
	 * The child is plain node running pi over PiCode's profile, and it talks back in JSON lines:
	 * `event` (a URL, a device code, a progress line), `prompt` (a question with an id), and how it
	 * ended. The window answers by id. Nothing is inferred here — pi's own words are what travel.
	 */
	ipcMain.handle(CHANNELS.loginStart, guard(async (providerId: unknown) => {
		if (typeof providerId !== 'string' || providerId.length === 0) {
			return { ok: false, error: 'a sign-in needs a provider' };
		}
		stopLogin();
		announcedSignInAddresses.clear();
		const script = join(options.resources, 'host.cjs');
		const env: NodeJS.ProcessEnv = {
			...process.env,
			ELECTRON_RUN_AS_NODE: '1',
			PICODE_ONBOARDING_CONNECTOR: options.connector,
			PICODE_ONBOARDING_DISTRIBUTION_ROOT: distributionRootOf(deps.environmentMainService),
			PICODE_ONBOARDING_PROFILE_DIR: internalProfileDir(deps),
			PICODE_ONBOARDING_USER_DATA: deps.environmentMainService.userDataPath,
		};
		const child = loginChild = spawn(process.execPath, [script, 'login', providerId], { env, windowsHide: true });
		const sender = options.window.webContents;
		const run = ++loginRun;
		const emit = (message: Record<string, unknown>): void => {
			if (!sender.isDestroyed()) {
				sender.send(CHANNELS.loginEvent, { ...message, run });
			}
		};
		let buffer = '';
		// Same rule as the one-shot path: marked lines are events, the rest is noise.
		const takeEvents = (chunk: string): void => {
			buffer += chunk;
			let index = buffer.indexOf('\n');
			while (index >= 0) {
				const line = buffer.slice(0, index).trim();
				buffer = buffer.slice(index + 1);
				index = buffer.indexOf('\n');
				if (line.length === 0) {
					continue;
				}
				if (!line.startsWith(PROTOCOL_MARK)) {
					deps.logService.trace(`[picode-onboarding] sign-in: ${line.slice(0, 400)}`);
					continue;
				}
				try {
					const message = JSON.parse(line.slice(PROTOCOL_MARK.length)) as Record<string, unknown>;
					// The page may open exactly the sign-in address pi just announced, and no other.
					const announced = message['event'] as { type?: unknown; url?: unknown; verificationUri?: unknown } | undefined;
					for (const address of [announced?.url, announced?.verificationUri]) {
						if (typeof address === 'string' && address.startsWith('https://')) {
							announcedSignInAddresses.add(address);
						}
					}
					emit(message);
				} catch {
					// A line that cannot be read is not a reason to end somebody's sign-in.
				}
			}
		};
		child.stdout.setEncoding('utf8');
		child.stdout.on('data', takeEvents);
		child.stderr.setEncoding('utf8');
		child.stderr.on('data', (chunk: string) => deps.logService.trace(`[picode-onboarding] sign-in (stderr): ${chunk.trim().slice(0, 400)}`));
		child.on('exit', () => {
			if (loginChild === child) {
				loginChild = undefined;
			}
			emit({ type: 'exit' });
		});
		return { ok: true, run };
	}));

	ipcMain.handle(CHANNELS.loginAnswer, guard(async (id: unknown, value: unknown) => {
		if (loginChild === undefined) {
			return { ok: false, error: 'the sign-in is not running' };
		}
		loginChild.stdin.write(`${JSON.stringify({ type: 'answer', id: String(id), value: typeof value === 'string' ? value : '' })}\n`);
		return { ok: true };
	}));

	ipcMain.handle(CHANNELS.loginCancel, guard(async () => {
		// The answer goes out first: a sign-in waiting on a browser poll has no prompt to reject,
		// so the window would otherwise sit on "waiting" for ever after a cancel.
		if (!options.window.isDestroyed()) {
			options.window.webContents.send(CHANNELS.loginEvent, { type: 'cancelled', run: loginRun });
		}
		stopLogin();
		return { ok: true };
	}));

	/**
	 * Signs in to PiCode **here**, not in the editor.
	 *
	 * The window starts a loopback listener, opens the browser, waits for the code and exchanges
	 * it, so the answer arrives while this window is still on screen. The code is handed back to
	 * the page and kept for the editor, which mints its own session from it at start (its token
	 * lives in secret storage this process does not own), without opening a second browser.
	 */
	// Signing out here signs the editor out too, now and not at its next start: the account lives in
	// the editor's own storage, the editor listens to it, and removing it is what both sides read as
	// "signed out".
	ipcMain.handle(CHANNELS.accountSignOut, guard(async () => {
		await syncBridge.dispose();
		syncBridge = new OnboardingSyncBridge(deps.createSyncSession, driver => new OnboardingSync(driver), error => deps.logService.warn('[picode-onboarding] sync failed', error));
		const storage = deps.applicationStorage;
		if (storage === undefined) {
			return { ok: false, error: 'the editor stores are not reachable' };
		}
		for (const key of [secretStorageKey('picode.account.refreshToken'), 'picode.account.uid', 'picode.account.email', 'picode.account.scopes', 'picode.account.picture']) {
			storage.remove(key, StorageScope.APPLICATION);
		}
		return { ok: true };
	}));

	ipcMain.handle(CHANNELS.accountCancel, guard(async () => {
		stopAccountSignIn?.();
		return { ok: true };
	}));

	ipcMain.handle(CHANNELS.accountSignIn, guard(async () => {
		await syncBridge.dispose();
		syncBridge = new OnboardingSyncBridge(deps.createSyncSession, driver => new OnboardingSync(driver), error => deps.logService.warn('[picode-onboarding] sync failed', error));
		const picode = deps.productService.picode;
		if (picode?.webOrigin === undefined) {
			return { ok: false, error: 'this build has no PiCode account configured' };
		}
		deps.logService.info('[picode-onboarding] sign-in: starting from the setup window');
		stopAccountSignIn = undefined;
		// The browser had focus while the owner approved; the window takes it back to show the result.
		const bringBack = (): void => {
			if (!options.window.isDestroyed()) {
				options.window.focus();
			}
		};
		const result = await signInFromSetup({
			onStart: (cancel, url) => {
				stopAccountSignIn = cancel;
				// The window shows the address, so a browser that opened behind everything can be
				// brought forward with one click instead of a second sign-in attempt.
				if (!options.window.isDestroyed()) {
					options.window.webContents.send(CHANNELS.accountEvent, { type: 'opening', url });
				}
			},
			webOrigin: picode.webOrigin,
			firebaseApiKey: picode.firebaseApiKey,
			openExternal: url => shell.openExternal(url),
			// Claimed for this executable right before the browser is sent away, so a stale entry
			// pointing at another copy cannot swallow the callback.
			registerProtocol: () => app.setAsDefaultProtocolClient(deps.productService.urlProtocol ?? 'picode', process.execPath, ['--open-url', '--']),
			log: line => deps.logService.info(line),
		});
		deps.logService.info(`[picode-onboarding] sign-in: ${result.ok ? `signed in as ${result.email ?? 'the account'}` : `did not finish (${result.error})`}`);
		if (result.ok && result.session !== undefined) {
			// In the background: the window answers as soon as the password is approved, and the
			// write either lands (storage was open) or is skipped with a line in the log.
			await storeEditorSession(deps, { ...result.session, picture: result.picture });
		}
		if (result.ok && result.session !== undefined) {
			// The session travels, not the code: the code was spent by the exchange above and is
			// single-use, so the editor could only reject it. This is what the editor itself stores.
			void runHostCommand(deps, options.resources, options.connector, 'setPendingSession', { session: result.session })
				.then(answer => {
					deps.logService.info(`[picode-onboarding] the editor session is saved for its next start: ${answer.ok ? 'yes' : `not saved (${answer.error})`}`);
				});
		}
		bringBack();
		// The code travels back to the window on purpose: it is what the editor redeems at start to
		// mint its own session. Without it the window can only *say* you are signed in, which is
		// exactly the bug this line fixes.
		return { ok: result.ok, email: result.email, picture: result.picture, plan: result.plan, code: result.code, error: result.error };
	}));

	ipcMain.handle(CHANNELS.openExternal, guard(async (url: unknown) => {
		if (!isOpenableAddress(url)) {
			return { ok: false, error: 'that address cannot be opened from here' };
		}
		await shell.openExternal(url as string);
		return { ok: true };
	}));

	ipcMain.handle(CHANNELS.copyText, guard(async (text: unknown) => {
		if (typeof text !== 'string' || text.length === 0 || text.length > 4000) {
			return { ok: false, error: 'there was nothing to copy' };
		}
		clipboard.writeText(text);
		return { ok: true };
	}));

	ipcMain.handle(CHANNELS.clone, guard(async (url: unknown) => {
		if (typeof url !== 'string' || !/^(https?:\/\/|git@)/.test(url.trim())) {
			return { ok: false, error: 'that is not a repository address' };
		}
		const picked = await dialog.showOpenDialog(options.window.editor, {
			title: 'Choose where to clone',
			properties: ['openDirectory', 'createDirectory'],
			buttonLabel: 'Clone here',
		});
		if (picked.canceled || picked.filePaths.length === 0) {
			return { ok: false, error: 'cancelled' };
		}
		const target = picked.filePaths[0];
		try {
			// `git` from the machine, the same one the editor's own clone uses. No shell, so the
			// address is an argument and cannot become a command.
			await execFileAsync('git', ['clone', '--progress', url.trim(), target], { timeout: 600_000, windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
			return { ok: true, path: target };
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			return { ok: false, error: `git could not clone that repository: ${message}` };
		}
	}));

	return {
		dispose: async () => {
			if (currentWindow === options.window) {
				stopLogin();
				unregisterIpc();
			}
			deps.logService.info('[picode-onboarding] stopping sync');
			await syncBridge.dispose().catch(error => deps.logService.warn('[picode-onboarding] could not stop sync', error));
			await retiring;
			deps.logService.info('[picode-onboarding] sync stopped');
		},
	};
}

/* ------------------------------------------------------------------ *
 * What the application calls
 * ------------------------------------------------------------------ */

/**
 * Whether this start has a setup to run, and which.
 *
 * None — silently and for free — when the flag says it is done and the version did not change, or
 * when somebody asked for something specific (`--agents`, an extension test run).
 */
export function pendingSetup(deps: OnboardingDeps): 'first-run' | 'update' | undefined {
	const args = deps.environmentMainService.args;
	if (args['agents'] || args.extensionTestsPath || !onboardingResourceDir(deps) || !connectorOutDir(deps)) {
		return undefined;
	}
	return onboardingReason(readOnboardingFlag(onboardingDataDir(deps)), deps.productService.version);
}

/**
 * Downloads the language pack for this computer's language, before any window opens: the editor's
 * language is fixed when it starts, so this is what spares a restart at the end of the setup.
 * Answers the language to apply, or nothing when there is none to change to (or no network).
 */
export async function prepareSetupLanguage(deps: OnboardingDeps): Promise<string | undefined> {
	const resources = onboardingResourceDir(deps);
	const connector = connectorOutDir(deps);
	const language = setupLanguageFor(systemLanguages(), SETUP_LANGUAGES);
	if (!resources || !connector || language === 'en') {
		return undefined;
	}
	const answer = await runHostCommand(deps, resources, connector, 'prepareLanguage', { language, label: language, firstRun: true });
	const outcome = (answer.data as { language?: unknown } | undefined)?.language;
	return outcome === 'ready' || outcome === 'installed' ? language : undefined;
}

/** Runs the setup over the editor window `over`. Never throws: the editor is uncovered after it. */
export async function runSetupOverEditor(deps: OnboardingDeps, reason: 'first-run' | 'update', over: BrowserWindow | undefined): Promise<SetupWindowResult> {
	// The launch path asks this before opening a window for a `picode://` URL: that callback is
	// the setup's own.
	registerSetupWindowState(() => currentWindow !== undefined && !currentWindow.isDestroyed());
	deps.logService.info(`[picode-onboarding] the setup runs (${reason})`);
	try {
		return await showOnboardingWindow(deps, reason, over);
	} catch (error) {
		deps.logService.warn('[picode-onboarding] the setup failed; uncovering the editor', error);
		return {};
	}
}

/** The editor window a reopened setup belongs to: the focused one, else any visible editor. */
function editorOwner(deps: OnboardingDeps): BrowserWindow | undefined {
	const editor = (candidate: BrowserWindow | null | undefined): candidate is BrowserWindow =>
		!!candidate && !candidate.isDestroyed() && candidate.isVisible() && !deps.isSyncWindow?.(candidate.id);
	const focused = BrowserWindow.getFocusedWindow();
	return editor(focused) ? focused : BrowserWindow.getAllWindows().find(editor);
}

/** The setup window as the in-editor command opens it: same page, `setup` mode. */
export function openSetupWindowFromEditor(deps: OnboardingDeps, mode: OnboardingMode = 'setup'): void {
	if (currentWindow !== undefined && !currentWindow.isDestroyed()) {
		currentWindow.focus();
		return;
	}
	void showOnboardingWindow(deps, mode).catch(error => {
		deps.logService.warn('[picode-onboarding] the setup window could not be opened', error);
	});
}

