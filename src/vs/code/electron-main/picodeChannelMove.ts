/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * PiCode ships on one channel: stable. The beta and experimental channels were separate
 * installs, each with its own user data, extensions folder and pi profile, so moving their
 * users to stable is a copy between installs, not an update in place (docs/UN-CANAL.md).
 *
 * Two halves live here, both plain Node so they can be tested without Electron:
 *  - the import stable runs at start-up, before any storage is open, which brings what a
 *    retired channel left behind into stable's own folders; whatever stable already has wins.
 *  - the hand-off the last beta/experimental build (the bridge) writes before it installs
 *    stable and quits, naming exactly where its data is.
 */

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';

/** A retired channel, as its installs were named (build/build.sh seals these). */
export interface IRetiredChannel {
	readonly id: 'experimental' | 'beta';
	readonly nameShort: string;
	readonly slug: string;
}

/** Experimental first: on a machine with both, the newer builds win where they disagree. */
export const RETIRED_CHANNELS: readonly IRetiredChannel[] = [
	{ id: 'experimental', nameShort: 'PiCode Experimental', slug: 'picode-experimental' },
	{ id: 'beta', nameShort: 'PiCode Beta', slug: 'picode-beta' },
];

/** Where one install keeps what belongs to its user. */
export interface IChannelData {
	/** The product name the user knows it by ("PiCode Experimental"). */
	readonly name: string;
	readonly userDataDir: string;
	readonly extensionsDir: string;
	readonly piProfileDir: string;
	/** The install folder, when it is an installed copy (its uninstaller lives there). */
	readonly installDir?: string;
	/** The process that wrote the hand-off; the import waits for it to exit. */
	readonly pid?: number;
}

export interface IStableData {
	readonly userDataDir: string;
	readonly extensionsDir: string;
	readonly piProfileDir: string;
}

/**
 * Stable found a retired install it could not bring in yet (it was still open) before it had any
 * data of its own: what stable writes until then is not the user's, so the later import may
 * replace it.
 */
export const FRESH_FILE = 'picode-channel-fresh.json';
/** Written by the bridge into stable's user data folder, read and removed by stable. */
export const HANDOFF_FILE = 'picode-channel-move.json';
/** Which retired channels stable has already brought in: each is imported once, ever. */
export const IMPORTED_FILE = 'picode-channel-imported.json';
/** What the editor tells the user once after an import (where it came from, how to uninstall it). */
export const MOVED_FILE = 'picode-channel-moved.json';

export interface IMachinePaths {
	/** `%APPDATA%` */
	readonly appData: string;
	/** `%LOCALAPPDATA%` */
	readonly localAppData: string;
	readonly home: string;
}

/**
 * The default places of an installed (user setup) copy of a retired channel. A portable copy
 * can sit anywhere, so it is only found through the bridge's hand-off.
 */
export function installedChannelData(channel: IRetiredChannel, machine: IMachinePaths): IChannelData {
	const installDir = join(machine.localAppData, 'Programs', channel.nameShort);
	return {
		name: channel.nameShort,
		userDataDir: join(machine.appData, channel.nameShort),
		extensionsDir: join(machine.home, `.${channel.slug}`, 'extensions'),
		piProfileDir: join(installDir, 'data', 'pi-agent'),
		installDir,
	};
}

export function readHandoff(stableUserDataDir: string): IChannelData | undefined {
	try {
		const raw = JSON.parse(readFileSync(join(stableUserDataDir, HANDOFF_FILE), 'utf8'));
		const strings = ['name', 'userDataDir', 'extensionsDir', 'piProfileDir'];
		if (!raw || typeof raw !== 'object' || strings.some(key => typeof raw[key] !== 'string' || raw[key].length === 0)) {
			return undefined;
		}
		return {
			name: raw.name,
			userDataDir: raw.userDataDir,
			extensionsDir: raw.extensionsDir,
			piProfileDir: raw.piProfileDir,
			installDir: typeof raw.installDir === 'string' ? raw.installDir : undefined,
			pid: typeof raw.pid === 'number' ? raw.pid : undefined,
		};
	} catch {
		return undefined;
	}
}

export function writeHandoff(stableUserDataDir: string, data: IChannelData): void {
	mkdirSync(stableUserDataDir, { recursive: true });
	const target = join(stableUserDataDir, HANDOFF_FILE);
	writeFileSync(`${target}.tmp`, JSON.stringify(data, null, '\t'));
	renameSync(`${target}.tmp`, target);
}

/** Stable has no data of its own yet, or only what it wrote while a retired install was still open. */
export function isStableFresh(stableUserDataDir: string): boolean {
	return !existsSync(join(stableUserDataDir, 'User')) || existsSync(join(stableUserDataDir, FRESH_FILE));
}

/**
 * The sources to bring in, hand-off first; only those that exist and were not imported before.
 * Without a hand-off, installed copies are only looked for while stable is fresh: a stable that
 * is already in use never picks up leftovers of an install the user removed long ago.
 */
export function channelSources(stableUserDataDir: string, machine: IMachinePaths): IChannelData[] {
	const imported = readImported(stableUserDataDir);
	const candidates: IChannelData[] = [];
	const handoff = readHandoff(stableUserDataDir);
	if (handoff) {
		candidates.push(handoff);
	}
	for (const channel of isStableFresh(stableUserDataDir) ? RETIRED_CHANNELS : []) {
		const installed = installedChannelData(channel, machine);
		if (!candidates.some(candidate => candidate.name === installed.name)) {
			candidates.push(installed);
		}
	}
	return candidates.filter(source => !imported.includes(source.name) && existsSync(source.userDataDir));
}

function readImported(stableUserDataDir: string): string[] {
	try {
		const raw = JSON.parse(readFileSync(join(stableUserDataDir, IMPORTED_FILE), 'utf8'));
		return Array.isArray(raw?.imported) ? raw.imported.filter((name: unknown): name is string => typeof name === 'string') : [];
	} catch {
		return [];
	}
}

// What is rebuilt on its own, or belongs to the running process, and is never worth copying.
const SKIPPED_USER_DATA = new Set([
	'Cache', 'CachedData', 'CachedExtensionVSIXs', 'CachedProfilesData', 'Code Cache', 'Crashpad',
	'DawnCache', 'DawnGraphiteCache', 'DawnWebGPUCache', 'GPUCache', 'logs', 'Service Worker',
	'Shared Dictionary', 'blob_storage', 'clp', 'code.lock', 'SingletonLock', 'SingletonCookie', 'SingletonSocket',
	HANDOFF_FILE, IMPORTED_FILE, MOVED_FILE, FRESH_FILE,
]);

// When stable has already been used, only what the user wrote by hand comes over: its storage
// (and the secrets encrypted with its own key) stays exactly as it is.
const USER_FILES_INTO_USED_STABLE = ['settings.json', 'keybindings.json', 'tasks.json', 'mcp.json', 'snippets'];

/** Copies `from` into `to`; what `to` already has stays unless `replace` says otherwise. */
function copyMissing(from: string, to: string, skip: (name: string) => boolean = () => false, replace = false): number {
	let copied = 0;
	let entries: string[];
	try {
		entries = readdirSync(from);
	} catch {
		return 0;
	}
	mkdirSync(to, { recursive: true });
	for (const name of entries) {
		if (skip(name)) {
			continue;
		}
		const source = join(from, name);
		const target = join(to, name);
		let stat;
		try {
			stat = statSync(source);
		} catch {
			continue;
		}
		if (stat.isDirectory()) {
			copied += copyMissing(source, target, () => false, replace);
		} else if (replace || !existsSync(target)) {
			try {
				copyFileSync(source, target);
				copied++;
			} catch {
				// A file another process holds is left behind; the rest still comes over.
			}
		}
	}
	return copied;
}

function importUserData(source: string, target: string, replace: boolean): void {
	if (isStableFresh(target)) {
		// Replacing is only allowed over what stable wrote while it waited for this import, or over
		// what could not be set aside.
		copyMissing(source, target, name => SKIPPED_USER_DATA.has(name), replace || existsSync(join(target, FRESH_FILE)));
		return;
	}
	for (const name of USER_FILES_INTO_USED_STABLE) {
		const from = join(source, 'User', name);
		const to = join(target, 'User', name);
		if (!existsSync(from)) {
			continue;
		}
		if (statSync(from).isDirectory()) {
			copyMissing(from, to);
		} else if (!existsSync(to)) {
			copyFileSync(from, to);
		}
	}
}

interface IExtensionEntry {
	identifier?: { id?: string };
	location?: unknown;
	relativeLocation?: string;
	[key: string]: unknown;
}

function readExtensionList(file: string): IExtensionEntry[] | undefined {
	try {
		const raw = JSON.parse(readFileSync(file, 'utf8'));
		return Array.isArray(raw) ? raw : undefined;
	} catch {
		return undefined;
	}
}

/** The serialized file URI the extension list stores (`{ $mid, path, scheme }`). */
export function fileLocation(fsPath: string): { $mid: number; fsPath: string; path: string; scheme: string } {
	const forward = fsPath.split(sep).join('/').replace(/\\/g, '/');
	return { $mid: 1, fsPath, path: forward.startsWith('/') ? forward : `/${forward}`, scheme: 'file' };
}

/**
 * Extensions are folders plus a list (`extensions.json`) that names each folder by absolute
 * path, so the list is rewritten for its new home. An extension stable already lists stays.
 */
function importExtensions(source: string, target: string): void {
	const sourceList = readExtensionList(join(source, 'extensions.json'));
	if (!sourceList) {
		return;
	}
	mkdirSync(target, { recursive: true });
	const targetListFile = join(target, 'extensions.json');
	const targetList = readExtensionList(targetListFile) ?? [];
	const known = new Set(targetList.map(entry => entry.identifier?.id?.toLowerCase()).filter(Boolean));
	let changed = false;
	for (const entry of sourceList) {
		const id = entry.identifier?.id?.toLowerCase();
		const folder = entry.relativeLocation;
		if (!id || !folder || known.has(id) || folder.includes('..') || !existsSync(join(source, folder))) {
			continue;
		}
		copyMissing(join(source, folder), join(target, folder));
		targetList.push({ ...entry, location: fileLocation(join(target, folder)), relativeLocation: folder });
		known.add(id);
		changed = true;
	}
	if (changed) {
		writeFileSync(`${targetListFile}.tmp`, JSON.stringify(targetList));
		renameSync(`${targetListFile}.tmp`, targetListFile);
	}
}

// What stays in stable's user data folder when its own data is set aside: the move's own notes.
const KEPT_ON_SET_ASIDE = new Set([HANDOFF_FILE, IMPORTED_FILE, MOVED_FILE]);

/** `<folder> (before the move)`, or `(before the move 2)`, 3… when an earlier one is there. */
function setAsideName(folder: string): string {
	let name = `${folder} (before the move)`;
	for (let n = 2; existsSync(name); n++) {
		name = `${folder} (before the move ${n})`;
	}
	return name;
}

/**
 * Moves what stable already had out of the way, whole, into a folder beside it, so the copy the
 * user moved to stable comes over complete: settings, account, editor state and pi's profile. A
 * stable tried once and left aside would otherwise keep its own (older) data and the move would
 * bring only part. Nothing is deleted. Returns whether something could not be moved (it is then
 * replaced by the copy).
 */
function setAsideStable(stable: IStableData): boolean {
	let leftBehind = false;
	if (existsSync(stable.userDataDir)) {
		const target = setAsideName(stable.userDataDir);
		for (const name of readdirSync(stable.userDataDir)) {
			if (KEPT_ON_SET_ASIDE.has(name)) {
				continue;
			}
			try {
				mkdirSync(target, { recursive: true });
				renameSync(join(stable.userDataDir, name), join(target, name));
			} catch {
				leftBehind = true;
			}
		}
	}
	if (existsSync(stable.piProfileDir) && readdirSync(stable.piProfileDir).length > 0) {
		try {
			renameSync(stable.piProfileDir, setAsideName(stable.piProfileDir));
		} catch {
			leftBehind = true;
		}
	}
	return leftBehind;
}

export interface IImportResult {
	/** The names of the installs brought in this time ("PiCode Experimental"). */
	readonly imported: string[];
}

/**
 * Brings every source into stable. Runs before stable opens any storage; the sources'
 * programs must be closed (the caller waits for them), so no file is copied half-written.
 */
export function importChannels(stable: IStableData, sources: readonly IChannelData[]): IImportResult {
	const imported: string[] = [];
	// The user chose to move this copy to stable: a stable that already has data of its own is set
	// aside first, so the move brings everything instead of filling only the gaps.
	const handoffName = readHandoff(stable.userDataDir)?.name;
	const replace = sources.some(source => source.name === handoffName) && !isStableFresh(stable.userDataDir)
		? setAsideStable(stable)
		: false;
	for (const source of sources) {
		importUserData(source.userDataDir, stable.userDataDir, replace);
		importExtensions(source.extensionsDir, stable.extensionsDir);
		// gentle-pi's session transport stays behind: see `resetCopiedGentleTransport`.
		copyMissing(source.piProfileDir, stable.piProfileDir, name => name === GENTLE_AGENTS, replace);
		copyMissing(join(source.piProfileDir, GENTLE_AGENTS), join(stable.piProfileDir, GENTLE_AGENTS), name => name === GENTLE_TRANSPORT, replace);
		imported.push(source.name);
	}
	if (imported.length > 0) {
		const all = [...new Set([...readImported(stable.userDataDir), ...imported])];
		mkdirSync(stable.userDataDir, { recursive: true });
		writeFileSync(join(stable.userDataDir, IMPORTED_FILE), JSON.stringify({ imported: all }, null, '	'));
		const first = sources[0];
		const uninstaller = first.installDir ? join(first.installDir, 'unins000.exe') : undefined;
		writeFileSync(join(stable.userDataDir, MOVED_FILE), JSON.stringify({
			from: first.name,
			uninstaller: uninstaller && existsSync(uninstaller) ? uninstaller : undefined,
		}, null, '	'));
		rmSync(join(stable.userDataDir, FRESH_FILE), { force: true });
	}
	// The hand-off is the only way to find a portable copy: it goes only once its copy came over.
	const handoff = readHandoff(stable.userDataDir);
	if (handoff && imported.includes(handoff.name)) {
		rmSync(join(stable.userDataDir, HANDOFF_FILE), { force: true });
	}
	return { imported };
}

/** gentle-pi's folder of the sessions running on this machine, inside the pi profile. */
const GENTLE_AGENTS = 'gentle-agents';
/**
 * Where gentle-pi's sessions find each other. Its helper creates it private to the user (one
 * access rule, nothing inherited) and refuses to start when it is not, warning in the chat
 * "Session transport startup failed … rejection-transport-assert-owned". A plain copy gives it
 * the parent's inherited rules, and gentle-pi never repairs it: it only creates it when missing.
 */
const GENTLE_TRANSPORT = 'transport';
/** Written once the transport a channel move copied (3.0.0 to 3.1.2) has been taken away. */
const GENTLE_TRANSPORT_RESET_FILE = 'picode-gentle-transport-reset.json';

/**
 * Takes away, once, the gentle-pi transport a channel move copied with the wrong permissions, so
 * gentle-pi creates it again as it should. It only lists the sessions open right now, and none is
 * while PiCode starts. A folder that cannot be removed yet is tried again on the next start.
 */
export function resetCopiedGentleTransport(stable: IStableData, host: Pick<IImportHost, 'log'>): void {
	const marker = join(stable.userDataDir, GENTLE_TRANSPORT_RESET_FILE);
	if (existsSync(marker)) {
		return;
	}
	try {
		rmSync(join(stable.piProfileDir, GENTLE_AGENTS, GENTLE_TRANSPORT), { recursive: true, force: true });
		mkdirSync(stable.userDataDir, { recursive: true });
		writeFileSync(marker, '{}');
	} catch {
		host.log('gentle-pi session transport is in use; it is reset on a later start');
	}
}

/** Whether the install whose user data is `userDataDir` is open: its lock file names a live process. */
export function isInstallOpen(userDataDir: string, isRunning: (pid: number) => boolean): boolean {
	try {
		const pid = Number.parseInt(readFileSync(join(userDataDir, 'code.lock'), 'utf8').trim(), 10);
		return Number.isInteger(pid) && pid > 0 && isRunning(pid);
	} catch {
		return false;
	}
}

export interface IImportHost {
	readonly isRunning: (pid: number) => boolean;
	/** Blocks for `ms`; the import runs before the app is ready, synchronously. */
	readonly sleep: (ms: number) => void;
	readonly log: (message: string) => void;
}

/**
 * The whole import, as stable runs it at start-up. Only the copy the user asked to move (the
 * hand-off) is waited for, briefly: its program is already closing. Any other copy that is open
 * is left for a later start, without making this one wait.
 */
export function runImport(stable: IStableData, machine: IMachinePaths, host: IImportHost, handoffWaitMs = 30_000): IImportResult {
	// A second launch runs this too, before it hands over to the stable already open: never copy
	// under a running stable's feet.
	if (isInstallOpen(stable.userDataDir, host.isRunning)) {
		return { imported: [] };
	}
	resetCopiedGentleTransport(stable, host);
	const sources = channelSources(stable.userDataDir, machine);
	if (sources.length === 0) {
		return { imported: [] };
	}
	const handoffName = readHandoff(stable.userDataDir)?.name;
	const ready: IChannelData[] = [];
	for (const source of sources) {
		const open = () => (source.pid !== undefined && host.isRunning(source.pid)) || isInstallOpen(source.userDataDir, host.isRunning);
		if (source.name === handoffName) {
			const deadline = Date.now() + handoffWaitMs;
			while (open() && Date.now() < deadline) {
				host.sleep(250);
			}
		}
		if (open()) {
			host.log(`${source.name} is still open; it comes over on a later start`);
			if (!existsSync(join(stable.userDataDir, 'User'))) {
				mkdirSync(stable.userDataDir, { recursive: true });
				writeFileSync(join(stable.userDataDir, FRESH_FILE), '{}');
			}
			continue;
		}
		ready.push(source);
	}
	return importChannels(stable, ready);
}

/** What the editor tells the user once, then forgets. */
export interface IChannelMoved {
	readonly from: string;
	readonly uninstaller?: string;
}

export function takeMovedNote(stableUserDataDir: string): IChannelMoved | undefined {
	const file = join(stableUserDataDir, MOVED_FILE);
	try {
		const raw = JSON.parse(readFileSync(file, 'utf8'));
		rmSync(file, { force: true });
		if (typeof raw?.from !== 'string') {
			return undefined;
		}
		return { from: raw.from, uninstaller: typeof raw.uninstaller === 'string' ? raw.uninstaller : undefined };
	} catch {
		return undefined;
	}
}

/** The stable feed the bridge reads: same server, the stable branch, the user setup. */
export function stableFeedUrl(updateUrl: string, arch: string): { url: string; updateUrl: string; feedPath: string } | undefined {
	const match = /^(.*\/)(beta|experimental)(\/updates)$/.exec(updateUrl);
	if (!match) {
		return undefined;
	}
	const stableUpdateUrl = `${match[1]}master${match[3]}`;
	const feedPath = `stable/win32/${arch}/user`;
	return { url: `${stableUpdateUrl}/${feedPath}/latest.json`, updateUrl: stableUpdateUrl, feedPath };
}
