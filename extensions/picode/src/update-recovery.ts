/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved. Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { cp, lstat, mkdir, readdir, readFile, readlink, realpath, rename, rm, writeFile } from 'node:fs/promises';
import * as path from 'node:path';

export interface UpdatedPackage {
	readonly name: string;
	readonly from: string;
	readonly to: string;
}

function packageSource(entry: unknown): string | undefined {
	if (typeof entry === 'string') { return entry; }
	if (typeof entry === 'object' && entry !== null && typeof (entry as { source?: unknown }).source === 'string') { return (entry as { source: string }).source; }
	return undefined;
}

function sourceNamesPackage(source: string | undefined, name: string): boolean {
	return source === `npm:${name}` || source?.startsWith(`npm:${name}@`) === true;
}

async function readProfileSettings(profile: string): Promise<string | undefined> {
	const file = path.join(profile, 'settings.json');
	try {
		if ((await lstat(file)).isSymbolicLink()) { throw new Error('Settings must belong to the profile'); }
		return await readFile(file, 'utf8');
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') { return undefined; }
		throw error;
	}
}

/** Snapshot the npm project into the profile before any update can alter it. */
export async function beginNpmRecovery(profileDir: string, packages: readonly UpdatedPackage[]): Promise<void> {
	const profile = await realpath(profileDir);
	const npm = path.join(profile, 'npm');
	if ((await lstat(npm)).isSymbolicLink() || await realpath(npm) !== npm) { throw new Error('The npm project must be inside the profile'); }
	if (packages.length === 0 || packages.some(item => !item.name || !item.from || !item.to)) { throw new Error('The update must name its versions'); }
	const backup = path.join(profile, 'update-recovery');
	const settings = await readProfileSettings(profile);
	const parsed: unknown = settings === undefined ? undefined : JSON.parse(settings);
	if (parsed !== undefined && (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))) { throw new Error('Invalid profile settings'); }
	const entries = parsed === undefined ? [] : (parsed as Record<string, unknown>)['packages'];
	if (entries !== undefined && !Array.isArray(entries)) { throw new Error('Invalid package declarations'); }
	const previous = (entries ?? [] as unknown[]).filter((entry: unknown) => packages.some(item => sourceNamesPackage(packageSource(entry), item.name)));
	// An existing snapshot is an unconfirmed update, possibly from another window.
	await mkdir(backup);
	await cp(npm, path.join(backup, 'previous'), { recursive: true, errorOnExist: true, force: false, verbatimSymlinks: true });
	await writeFile(path.join(backup, 'pending.json'), JSON.stringify({ packages, previous }), { flag: 'wx' });
}

/** Hash contents and link targets so later changes cannot be overwritten by rollback. */
async function fingerprint(root: string): Promise<string> {
	if ((await lstat(root)).isSymbolicLink() || await realpath(root) !== root) { throw new Error('Invalid npm recovery directory'); }
	const hash = createHash('sha256');
	const walk = async (directory: string, relative: string): Promise<void> => {
		const names = (await readdir(directory)).sort();
		for (const name of names) {
			const file = path.join(directory, name);
			const rel = path.join(relative, name);
			const stat = await lstat(file);
			hash.update(JSON.stringify([rel, stat.isDirectory() ? 'd' : stat.isSymbolicLink() ? 'l' : 'f', stat.size]));
			if (stat.isSymbolicLink()) { hash.update(await readlink(file)); }
			else if (stat.isDirectory()) { await walk(file, rel); }
			else if (stat.isFile()) { for await (const chunk of createReadStream(file)) { hash.update(chunk); } }
			else { throw new Error('Unsupported file in npm project'); }
		}
	};
	await walk(root, '');
	return hash.digest('hex');
}

async function exists(file: string): Promise<boolean> {
	try { await lstat(file); return true; } catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') { return false; }
		throw error;
	}
}

/** The packages of a sealed, unconfirmed update, or `undefined` when there is none. */
export async function pendingNpmRecovery(profileDir: string): Promise<readonly UpdatedPackage[] | undefined> {
	const profile = await realpath(profileDir);
	const file = path.join(profile, 'update-recovery', 'pending.json');
	let state: unknown;
	try {
		state = JSON.parse(await readFile(file, 'utf8'));
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') { return undefined; }
		throw error;
	}
	if (typeof state !== 'object' || state === null || !Array.isArray((state as { packages?: unknown }).packages) || typeof (state as { after?: unknown }).after !== 'string') {
		return undefined;
	}
	const packages = (state as { packages: UpdatedPackage[] }).packages;
	if (packages.length === 0 || packages.some(item => typeof item?.name !== 'string' || typeof item.from !== 'string' || typeof item.to !== 'string')) { return undefined; }
	return packages;
}

/** Discard a sealed snapshot once the update has been confirmed working. */
export async function confirmNpmRecovery(profileDir: string): Promise<void> {
	const profile = await realpath(profileDir);
	const backup = path.join(profile, 'update-recovery');
	try {
		await lstat(backup);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') { return; }
		throw error;
	}
	await rm(backup, { recursive: true, force: true });
}

/** Record the exact result of the update before waiting for its first response. */
export async function sealNpmRecovery(profileDir: string): Promise<void> {
	const profile = await realpath(profileDir);
	const file = path.join(profile, 'update-recovery', 'pending.json');
	const state = JSON.parse(await readFile(file, 'utf8')) as { packages: UpdatedPackage[] };
	const after = await fingerprint(path.join(profile, 'npm'));
	const staged = `${file}.new`;
	await writeFile(staged, JSON.stringify({ ...state, after }), { flag: 'wx' });
	await rename(staged, file);
}

/** Restore a completed snapshot without destroying the version that failed. */
export async function restoreNpmRecovery(profileDir: string): Promise<{ packages: readonly UpdatedPackage[]; archive: string }> {
	const profile = await realpath(profileDir);
	const backup = path.join(profile, 'update-recovery');
	if ((await lstat(backup)).isSymbolicLink() || await realpath(backup) !== backup) { throw new Error('Invalid recovery location'); }
	const state: unknown = JSON.parse(await readFile(path.join(backup, 'pending.json'), 'utf8'));
	if (typeof state !== 'object' || state === null || !Array.isArray((state as { packages?: unknown }).packages)) { throw new Error('Invalid recovery state'); }
	const packages = (state as { packages: UpdatedPackage[] }).packages;
	if (packages.length === 0 || packages.some(item => typeof item?.name !== 'string' || typeof item.from !== 'string' || typeof item.to !== 'string')) { throw new Error('Invalid recovery packages'); }
	const npm = path.join(profile, 'npm');
	const failed = path.join(backup, 'failed');
	const staged = path.join(backup, 'staged');
	const after = (state as { after?: unknown }).after;
	const wasMoved = await exists(failed);
	const npmExists = await exists(npm);
	const before = await fingerprint(path.join(backup, 'previous'));
	if (typeof after !== 'string' || (wasMoved ? await fingerprint(failed) !== after : !npmExists || await fingerprint(npm) !== after)) { throw new Error('The profile changed since the update'); }
	if (wasMoved && npmExists && await fingerprint(npm) !== before) { throw new Error('The profile changed during recovery'); }
	if (wasMoved && !npmExists && (!(await exists(staged)) || await fingerprint(staged) !== before)) { throw new Error('The saved project is incomplete'); }
	const previous = (state as { previous?: unknown }).previous;
	if (!Array.isArray(previous)) { throw new Error('Invalid saved declarations'); }
	const settingsText = await readProfileSettings(profile);
	let restoredSettings: string | undefined;
	if (settingsText !== undefined) {
		const settings: unknown = JSON.parse(settingsText);
		if (typeof settings !== 'object' || settings === null || Array.isArray(settings)) { throw new Error('Invalid profile settings'); }
		const record = settings as Record<string, unknown>;
		const entries = record['packages'];
		if (entries !== undefined && !Array.isArray(entries)) { throw new Error('Invalid package declarations'); }
		const result = [...(entries ?? [] as unknown[])];
		for (const item of packages) {
			const before = previous.filter(entry => sourceNamesPackage(packageSource(entry), item.name));
			const indexes = result.map((entry, index) => sourceNamesPackage(packageSource(entry), item.name) ? index : -1).filter(index => index >= 0);
			if (before.length === 0 && indexes.length === 0) { continue; }
			if (before.length !== 1 || indexes.length !== 1) { throw new Error('Package declarations changed since the update'); }
			const current = packageSource(result[indexes[0]]);
			if (current === packageSource(before[0])) { continue; }
			if (current !== `npm:${item.name}@${item.to}`) { throw new Error('Package declarations changed since the update'); }
			const entry = result[indexes[0]];
			result[indexes[0]] = typeof entry === 'string'
				? packageSource(before[0])
				: { ...(entry as Record<string, unknown>), source: packageSource(before[0]) };
		}
		restoredSettings = `${JSON.stringify({ ...record, packages: result }, undefined, '\t')}\n`;
	}
	if (!wasMoved) {
		await cp(path.join(backup, 'previous'), staged, { recursive: true, errorOnExist: true, force: false, verbatimSymlinks: true });
		if (await fingerprint(staged) !== before || await fingerprint(npm) !== after) { throw new Error('The profile changed during recovery'); }
	}
	if (await readProfileSettings(profile) !== settingsText) { throw new Error('Profile settings changed during recovery'); }
	const stagedSettings = path.join(backup, 'staged-settings.json');
	if (restoredSettings !== undefined) {
		if (await exists(stagedSettings)) {
			if (await readFile(stagedSettings, 'utf8') !== restoredSettings) { throw new Error('Profile settings changed during recovery'); }
		} else { await writeFile(stagedSettings, restoredSettings, { flag: 'wx' }); }
	}
	if (!wasMoved) { await rename(npm, failed); }
	try {
		if (!npmExists || !wasMoved) { await rename(staged, npm); }
		if (restoredSettings !== undefined) { await rename(stagedSettings, path.join(profile, 'settings.json')); }
	} catch (error) {
		// Both versions remain in the profile so a later retry can finish safely.
		throw error;
	}
	const archive = path.join(profile, `update-recovery-${randomUUID()}`);
	await rename(backup, archive);
	return { packages, archive };
}
