/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Brings back the agent's data an interrupted update left behind.
 *
 * An installed copy parks its `data` folder inside the update folder while it swaps versions
 * (build/win32/code.iss, `StashDataFolder`). If that is cut short and PiCode opens before the
 * update runs again, `adoptParkedData` takes the parked copy out of there before a new, empty `data`
 * is used. With two copies nobody can tell which one is good, so both are kept: the parked one goes to
 * `data/recovered/<date>` (here or in the installer) and `restoreParkedData` puts it to use.
 *
 *  - Nothing talked about in the current profile yet: the recovered one takes its place, and the
 *    new one is kept in the recovered folder.
 *  - Both used: what the current profile lacks is copied in; what it has always wins.
 *
 * Nothing is deleted, and each recovered folder is used once. Plain Node only: it runs from the
 * bootstrap, before anything opens the profile.
 */

import { constants, copyFileSync, type Dirent, existsSync, mkdirSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** Inside `data`: on the same disk, and carried along by every update. The installer writes the same name. */
export const RECOVERED_FOLDER = 'recovered';
/** Marks a recovered folder that was already put to use, so a chat deleted later stays deleted. */
export const RESTORED_MARK = 'restored.txt';

const PROFILE = 'pi-agent';
const REPLACED = 'pi-agent-replaced';

// Installed again on its own, or only meaningful to the process that wrote it.
const NOT_COPIED = new Set(['npm', 'intercom', 'web-search-cache']);

export type RestoreOutcome = 'replaced' | 'merged' | 'empty';

function entries(folder: string): Dirent[] {
	try {
		return readdirSync(folder, { withFileTypes: true });
	} catch {
		return [];
	}
}

function hasConversations(profile: string): boolean {
	const search = (folder: string): boolean => entries(folder).some(entry =>
		entry.isDirectory() ? search(join(folder, entry.name)) : entry.name.endsWith('.jsonl'));
	return search(join(profile, 'sessions'));
}

/** Copies what `to` lacks. A file that cannot be copied is reported and the rest still comes; returns how many failed. */
function copyMissing(from: string, to: string, log: (message: string) => void, skip?: ReadonlySet<string>): number {
	let failed = 0;
	mkdirSync(to, { recursive: true });
	for (const entry of entries(from)) {
		if (skip?.has(entry.name)) {
			continue;
		}
		const source = join(from, entry.name);
		const target = join(to, entry.name);
		try {
			if (entry.isDirectory()) {
				failed += copyMissing(source, target, log);
			} else if (entry.isFile() && !existsSync(target)) {
				copyFileSync(source, target, constants.COPYFILE_EXCL);
			}
		} catch (error) {
			failed++;
			log(`could not bring back ${source}: ${error}`);
		}
	}
	return failed;
}

function restoreOne(folder: string, profile: string, log: (message: string) => void): RestoreOutcome {
	const parked = join(folder, PROFILE);
	const replaced = join(folder, REPLACED);
	if (!existsSync(parked)) {
		// Cut between the two moves below: the profile it was replacing goes back.
		if (existsSync(replaced) && !existsSync(profile)) {
			renameSync(replaced, profile);
		}
		return 'empty';
	}
	if (!existsSync(profile)) {
		renameSync(parked, profile);
		return 'replaced';
	}
	if (hasConversations(parked) && !hasConversations(profile) && !existsSync(replaced)) {
		try {
			renameSync(profile, replaced);
			try {
				renameSync(parked, profile);
				return 'replaced';
			} catch (error) {
				renameSync(replaced, profile);
				throw error;
			}
		} catch (error) {
			log(`could not swap the recovered profile in, copying instead: ${error}`);
		}
	}
	const failed = copyMissing(parked, profile, log, NOT_COPIED);
	if (failed > 0) {
		throw new Error(`${failed} files are still missing`);
	}
	return 'merged';
}

/**
 * Takes the `data` folder an interrupted update left inside the update folder out of it. While an
 * installer runs, that folder is its own and moving it would lose the data in the swap, so without
 * a clear "no" from `setupRunning` nothing is touched. Never throws.
 */
export function adoptParkedData(dataDir: string, setupRunning: () => boolean | undefined, log: (message: string) => void): void {
	const parked = join(dirname(dataDir), '_', 'data');
	try {
		if (!existsSync(parked) || setupRunning() !== false) {
			return;
		}
		if (!existsSync(dataDir)) {
			renameSync(parked, dataDir);
			log('the data an unfinished update had set aside is back');
			return;
		}
		const root = join(dataDir, RECOVERED_FOLDER);
		mkdirSync(root, { recursive: true });
		const name = new Date().toISOString().replace(/[-:]|\..*$/g, '').replace('T', '-');
		renameSync(parked, join(root, name));
		log(`data left by an unfinished update kept in ${name}`);
	} catch (error) {
		log(`could not take back the data of an unfinished update: ${error}`);
	}
}

/** Puts every recovered folder not used yet to use, newest first. Never throws. */
export function restoreParkedData(dataDir: string, log: (message: string) => void): RestoreOutcome[] {
	const root = join(dataDir, RECOVERED_FOLDER);
	const done: RestoreOutcome[] = [];
	const folders = entries(root).filter(entry => entry.isDirectory()).map(entry => entry.name).sort().reverse();
	for (const name of folders) {
		const folder = join(root, name);
		if (existsSync(join(folder, RESTORED_MARK))) {
			continue;
		}
		try {
			const outcome = restoreOne(folder, join(dataDir, PROFILE), log);
			writeFileSync(join(folder, RESTORED_MARK), `${outcome}\n`);
			log(`recovered data ${name}: ${outcome}`);
			done.push(outcome);
		} catch (error) {
			log(`could not use the recovered data ${name}, trying again next time: ${error}`);
		}
	}
	return done;
}
