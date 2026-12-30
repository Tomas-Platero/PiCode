/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/*
 * An update that is ready beside the app and has not been applied yet.
 *
 * The person may close PiCode without pressing "Restart to update". What was staged is remembered in
 * the profile folder, so the next start applies it, or offers it again, without another download.
 * The swap script writes there too which version did not come up, so nobody is taken back to it.
 *
 * It only uses `node:` modules and erasable TypeScript: `build/hotfix.test.mjs` runs it with plain node.
 */

import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { readFileSync, rmSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import type { IUpdate } from '../common/update.js';

/** Written by the swap script (`archiveSwapScript.ts`). */
const FAILED_UPDATE_FILE = '.update-failed';
/** Also written by the script: the build whose folder Windows did not let it move. */
const NOT_PLACED_FILE = '.update-not-placed';
const READY_FILE = '.update-ready.json';

export interface IStagedUpdate {
	readonly stagingDir: string;
	readonly update: IUpdate;
}

const isFolderName = (name: unknown): name is string => typeof name === 'string' && name.length > 0 && basename(name) === name && !name.includes('..');

export async function rememberStagedUpdate(appDir: string, staged: IStagedUpdate): Promise<void> {
	const data = join(appDir, 'data');
	await mkdir(data, { recursive: true });
	await writeFile(join(data, READY_FILE), JSON.stringify({ folder: basename(staged.stagingDir), update: staged.update }));
}

export async function forgetStagedUpdate(appDir: string): Promise<void> {
	await rm(join(appDir, 'data', READY_FILE), { force: true });
}

/** Whether `candidate` is a later version than `current`, both as `1.151.18`. */
function isNewer(candidate: unknown, current: string): boolean {
	if (typeof candidate !== 'string') {
		return false;
	}
	const [a, b] = [candidate, current].map(version => version.split(/[.-]/).slice(0, 3).map(Number));
	const at = a.findIndex((part, index) => part !== b[index]);
	return at !== -1 && a[at] > b[at];
}

/**
 * The update waiting beside the app, or `undefined` when there is none, it is not the one that was
 * staged, or this PiCode is already as new: someone may have installed a later one by hand meanwhile.
 */
export async function readStagedUpdate(appDir: string, exeName: string, currentVersion: string): Promise<IStagedUpdate | undefined> {
	try {
		const { folder, update } = JSON.parse(await readFile(join(appDir, 'data', READY_FILE), 'utf8')) as { folder?: unknown; update?: IUpdate };
		if (!isFolderName(folder) || !folder.startsWith(`${basename(appDir)}.update`) || typeof update?.version !== 'string') {
			return undefined;
		}
		const stagingDir = join(dirname(appDir), folder);
		const product = JSON.parse(await readFile(join(stagingDir, 'resources', 'app', 'product.json'), 'utf8')) as { commit?: unknown; version?: unknown };
		if (product.commit !== update.version || !isNewer(product.version, currentVersion) || !(await readdir(stagingDir)).includes(exeName) || await failedUpdate(appDir) === update.version) {
			return undefined;
		}
		return { stagingDir, update };
	} catch {
		return undefined;
	}
}

/** The build (its commit) the last update went back from, because it did not come up. */
export async function failedUpdate(appDir: string): Promise<string | undefined> {
	try {
		return (await readFile(join(appDir, 'data', FAILED_UPDATE_FILE), 'utf8')).trim() || undefined;
	} catch {
		return undefined;
	}
}

/** Whether this same build tried to update by moving folders and could not. A later build forgets it. */
export function couldNotPlaceUpdate(appDir: string, currentCommit: string | undefined): boolean {
	const file = join(appDir, 'data', NOT_PLACED_FILE);
	try {
		if (readFileSync(file, 'utf8').trim() === currentCommit) {
			return true;
		}
		rmSync(file, { force: true });
	} catch {
		// nothing written there
	}
	return false;
}

/** What only the installer puts in the folder: the uninstaller and its tools. */
const INSTALLER_ENTRY = /^(?:unins\d{3}\..+|tools|appx|bootstrap)$/i;

/** Brings the installer's own files to a build unpacked from the zip, so Windows can still uninstall it. */
export async function keepInstallerFiles(appDir: string, stagingDir: string): Promise<void> {
	const present = new Set(await readdir(stagingDir));
	for (const name of await readdir(appDir)) {
		if (INSTALLER_ENTRY.test(name) && !present.has(name)) {
			await cp(join(appDir, name), join(stagingDir, name), { recursive: true });
		}
	}
}
