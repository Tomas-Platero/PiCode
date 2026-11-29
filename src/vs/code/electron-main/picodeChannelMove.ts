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

/** The sources to bring in, hand-off first; only those that exist and were not imported before. */
export function channelSources(stableUserDataDir: string, machine: IMachinePaths): IChannelData[] {
	const imported = readImported(stableUserDataDir);
	const candidates: IChannelData[] = [];
	const handoff = readHandoff(stableUserDataDir);
	if (handoff) {
		candidates.push(handoff);
	}
	for (const channel of RETIRED_CHANNELS) {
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
	HANDOFF_FILE, IMPORTED_FILE, MOVED_FILE,
]);

// When stable has already been used, only what the user wrote by hand comes over: its storage
// (and the secrets encrypted with its own key) stays exactly as it is.
const USER_FILES_INTO_USED_STABLE = ['settings.json', 'keybindings.json', 'tasks.json', 'mcp.json', 'snippets'];

/** Copies `from` into `to` without ever replacing what `to` already has. */
function copyMissing(from: string, to: string, skip: (name: string) => boolean = () => false): number {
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
			copied += copyMissing(source, target);
		} else if (!existsSync(target)) {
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

function importUserData(source: string, target: string): void {
	const stableWasUsed = existsSync(join(target, 'User'));
	if (!stableWasUsed) {
		copyMissing(source, target, name => SKIPPED_USER_DATA.has(name));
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
	for (const source of sources) {
		importUserData(source.userDataDir, stable.userDataDir);
		importExtensions(source.extensionsDir, stable.extensionsDir);
		copyMissing(source.piProfileDir, stable.piProfileDir);
		imported.push(source.name);
	}
	if (imported.length > 0) {
		const all = [...new Set([...readImported(stable.userDataDir), ...imported])];
		mkdirSync(stable.userDataDir, { recursive: true });
		writeFileSync(join(stable.userDataDir, IMPORTED_FILE), JSON.stringify({ imported: all }, null, '\t'));
		const first = sources[0];
		const uninstaller = first.installDir ? join(first.installDir, 'unins000.exe') : undefined;
		writeFileSync(join(stable.userDataDir, MOVED_FILE), JSON.stringify({
			from: first.name,
			uninstaller: uninstaller && existsSync(uninstaller) ? uninstaller : undefined,
		}, null, '\t'));
	}
	rmSync(join(stable.userDataDir, HANDOFF_FILE), { force: true });
	return { imported };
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
