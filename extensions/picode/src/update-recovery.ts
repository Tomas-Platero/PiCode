/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved. Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { cp, lstat, mkdir, readdir, readFile, readlink, realpath, rename, rm, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import { createRequire } from 'node:module';

export interface UpdatedPackage {
	readonly name: string;
	readonly from: string;
	readonly to: string;
}

/** Decide whether the first assistant response confirms or implicates a pending update. */
export function classifyRecoveryResponse(message: unknown, packages: readonly UpdatedPackage[], cancelled: boolean): 'confirm' | 'restore' | 'keep' {
	if (cancelled || typeof message !== 'object' || message === null) { return 'keep'; }
	const result = message as { role?: unknown; stopReason?: unknown; errorMessage?: unknown };
	if (result.role !== 'assistant') { return 'keep'; }
	if (typeof result.errorMessage === 'string' && result.errorMessage.length > 0) {
		const error = result.errorMessage.replace(/\\/g, '/');
		const moduleFailure = /MODULE_NOT_FOUND|ERR_PACKAGE_PATH_NOT_EXPORTED|Cannot find (?:module|package)/i.test(error);
		return moduleFailure && packages.some(item => error.includes(`/node_modules/${item.name}/`) || (item.name === 'pi' && error.includes('/pi-runtime/'))) ? 'restore' : 'keep';
	}
	return result.stopReason === 'stop' || result.stopReason === 'length' ? 'confirm' : 'keep';
}

/** Ignore unrelated extensions when judging an updated package. */
export function hasUpdatedExtensionError(errors: readonly unknown[], packages: readonly UpdatedPackage[]): boolean {
	return errors.some(error => {
		if (typeof error !== 'object' || error === null || typeof (error as { path?: unknown }).path !== 'string') { return false; }
		const file = (error as { path: string }).path.replace(/\\/g, '/');
		return packages.some(item => file.includes(`/node_modules/${item.name}/`));
	});
}

/** Refuse an update unless its recoverable snapshot has been created successfully. */
export async function runRecoverableNpmUpdate(profileDir: string, packages: readonly UpdatedPackage[], update: () => Promise<boolean>, log: (message: string) => void = () => undefined): Promise<boolean> {
	try { return await withRecoveryLock(profileDir, () => runRecoverableNpmUpdateLocked(profileDir, packages, update, log)); }
	catch (error) { log(`Could not lock update recovery: ${String(error)}`); return false; }
}

const FAILED_VERSIONS = 'update-failed.json';

/** The versions PiCode went back from, by package: an automatic update leaves them alone until there is a newer one. */
export async function failedVersions(profileDir: string): Promise<Readonly<Record<string, string>>> {
	try {
		const value: unknown = JSON.parse(await readFile(path.join(profileDir, FAILED_VERSIONS), 'utf8'));
		return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, string> : {};
	} catch {
		return {};
	}
}

export async function rememberFailedVersions(profileDir: string, packages: readonly UpdatedPackage[]): Promise<void> {
	if (packages.length === 0) { return; }
	const next = { ...await failedVersions(profileDir), ...Object.fromEntries(packages.map(item => [item.name, item.to])) };
	await writeFile(path.join(profileDir, FAILED_VERSIONS), `${JSON.stringify(next, undefined, '\t')}\n`);
}

/**
 * An update of packages the person installed. It never waits for a chat to confirm the one before:
 * that one's snapshot then covers both, and going back returns to where the first one started. npm
 * itself undoes an install that fails, so only the finished state has to be recorded again.
 */
export async function runJoinedNpmUpdate(profileDir: string, packages: readonly UpdatedPackage[], update: () => Promise<boolean>, log: (message: string) => void = () => undefined): Promise<boolean> {
	try {
		return await withRecoveryLock(profileDir, async () => {
			if (await pendingNpmRecovery(profileDir) === undefined) { return runRecoverableNpmUpdateLocked(profileDir, packages, update, log); }
			const profile = await realpath(profileDir);
			const file = path.join(profile, 'update-recovery', 'pending.json');
			const state = JSON.parse(await readFile(file, 'utf8')) as { packages: UpdatedPackage[]; previous: unknown[]; after: string };
			// Something else changed the packages since: what was saved no longer leads back.
			const joinable = await fingerprint(path.join(profile, 'npm')) === state.after;
			let succeeded = false;
			try { succeeded = await update(); } catch (error) { log(`Package update failed: ${String(error)}`); }
			if (!joinable) { return succeeded; }
			const added = succeeded ? packages.filter(item => !state.packages.some(known => known.name === item.name)) : [];
			const settings = JSON.parse(await readProfileSettings(profile) ?? '{}') as { packages?: unknown[] };
			const previous = (settings.packages ?? []).filter(entry => added.some(item => sourceNamesPackage(packageSource(entry), item.name)));
			await writeFile(`${file}.new`, JSON.stringify({ ...state, packages: [...state.packages, ...added], previous: [...state.previous, ...previous] }), { flag: 'wx' });
			await rename(`${file}.new`, file);
			await sealNpmRecovery(profileDir);
			return succeeded;
		});
	} catch (error) { log(`Could not finish update recovery: ${String(error)}`); return false; }
}

async function runRecoverableNpmUpdateLocked(profileDir: string, packages: readonly UpdatedPackage[], update: () => Promise<boolean>, log: (message: string) => void): Promise<boolean> {
	try {
		await beginNpmRecovery(profileDir, packages);
	} catch (error) {
		log(`Could not create update backup: ${String(error)}`);
		return false;
	}
	let succeeded = false;
	try { succeeded = await update(); } catch (error) { log(`Package update failed: ${String(error)}`); }
	try {
		if (!(await exists(path.join(profileDir, 'npm')))) { await restoreMissingDirectory(path.join(profileDir, 'update-recovery'), path.join(profileDir, 'npm')); }
		await sealNpmRecovery(profileDir);
		if (!succeeded) { await restoreNpmRecoveryLocked(profileDir); }
	} catch (error) {
		log(`Could not finish update recovery: ${String(error)}`);
		return false;
	}
	return succeeded;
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
	await writeFile(path.join(backup, 'pending.json.new'), JSON.stringify({ packages, previous }), { flag: 'wx' });
	await rename(path.join(backup, 'pending.json.new'), path.join(backup, 'pending.json'));
}

/** Hash contents and link targets so later changes cannot be overwritten by rollback. */
const FINGERPRINT_BATCH = 32;
/** Larger files are streamed, so a batch never holds much in memory. */
const FINGERPRINT_BUFFERED_BYTES = 1024 * 1024;

async function fingerprint(root: string): Promise<string> {
	if ((await lstat(root)).isSymbolicLink() || await realpath(root) !== root) { throw new Error('Invalid npm recovery directory'); }
	const hash = createHash('sha256');
	const walk = async (directory: string, relative: string): Promise<void> => {
		const names = (await readdir(directory)).sort();
		// Read a batch at a time and hash it in order: one file at a time took minutes on a real
		// package tree, and the digest has to stay the one already sealed snapshots hold.
		for (let index = 0; index < names.length; index += FINGERPRINT_BATCH) {
			const batch = await Promise.all(names.slice(index, index + FINGERPRINT_BATCH).map(async name => {
				const file = path.join(directory, name);
				const stat = await lstat(file);
				const content = stat.isFile() && stat.size <= FINGERPRINT_BUFFERED_BYTES ? await readFile(file) : undefined;
				return { name, file, stat, content };
			}));
			for (const { name, file, stat, content } of batch) {
				const rel = path.join(relative, name);
				hash.update(JSON.stringify([rel, stat.isDirectory() ? 'd' : stat.isSymbolicLink() ? 'l' : 'f', stat.size]));
				if (stat.isSymbolicLink()) { hash.update(await readlink(file)); }
				else if (stat.isDirectory()) { await walk(file, rel); }
				else if (content !== undefined) { hash.update(content); }
				else if (stat.isFile()) { for await (const chunk of createReadStream(file)) { hash.update(chunk); } }
				else { throw new Error('Unsupported file in npm project'); }
			}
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

/** A native named mutex disappears with its owning process, including after a crash. */
export class RecoveryBusyError extends Error {}

export async function withRecoveryLock<T>(profileDir: string, operation: () => Promise<T>, sharedResource?: string): Promise<T> {
	if (process.platform !== 'win32') { throw new Error('Update recovery is unavailable on this platform'); }
	const profile = (await realpath(profileDir)).toLowerCase();
	const resources = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
	const appRequire = createRequire(resources === undefined ? path.join(process.cwd(), 'package.json') : path.join(resources, 'app', 'package.json'));
	const native = appRequire('@vscode/windows-mutex') as { Mutex: new (name: string) => { release(): void } };
	const keys = [profile];
	if (sharedResource !== undefined) {
		let parent = path.dirname(path.resolve(sharedResource));
		const missing: string[] = [path.basename(sharedResource)];
		for (;;) {
			try { parent = await realpath(parent); break; } catch (error) {
				if ((error as NodeJS.ErrnoException).code !== 'ENOENT') { throw error; }
				const next = path.dirname(parent);
				if (next === parent) { throw error; }
				missing.unshift(path.basename(parent)); parent = next;
			}
		}
		keys.push(path.join(parent, ...missing).toLowerCase());
	}
	const mutexes: { release(): void }[] = [];
	try {
		for (const key of [...new Set(keys)].sort()) {
			try { mutexes.push(new native.Mutex(`PiCode-UpdateRecovery-${createHash('sha256').update(key).digest('hex')}`)); }
			catch (error) {
				if (error instanceof Error && error.message.includes('mutex already exists')) { throw new RecoveryBusyError('Update recovery is busy'); }
				throw error;
			}
		}
		return await operation();
	} finally { for (const mutex of mutexes.reverse()) { mutex.release(); } }
}

/** Recover a removed installation without overwriting a directory created by another process. */
async function restoreMissingDirectory(backup: string, target: string): Promise<void> {
	backup = path.join(await realpath(path.dirname(backup)), path.basename(backup));
	target = path.join(await realpath(path.dirname(target)), path.basename(target));
	if (await exists(target)) { throw new Error('Installation was recreated during recovery'); }
	if ((await lstat(backup)).isSymbolicLink() || await realpath(backup) !== backup) { throw new Error('Invalid recovery location'); }
	const source = path.join(backup, 'previous');
	const before = await fingerprint(source);
	const staged = `${target}.picode-restore-${randomUUID()}`;
	await cp(source, staged, { recursive: true, errorOnExist: true, force: false, verbatimSymlinks: true });
	if (await fingerprint(staged) !== before || await exists(target)) { throw new Error('Installation changed during recovery'); }
	await rename(staged, target);
}

/** Copy the runtime into the profile before replacing any of its files. */
export async function beginRuntimeRecovery(profileDir: string, runtimeDir: string, from: string, to: string): Promise<void> {
	const profile = await realpath(profileDir);
	const runtime = await realpath(runtimeDir);
	if ((await lstat(runtimeDir)).isSymbolicLink() || !from || !to) { throw new Error('Invalid runtime recovery target'); }
	const backup = path.join(profile, 'runtime-recovery');
	const relation = path.relative(runtime, backup);
	if (!relation.startsWith('..') && !path.isAbsolute(relation)) { throw new Error('Recovery cannot be inside the runtime'); }
	await mkdir(backup);
	await cp(runtime, path.join(backup, 'previous'), { recursive: true, errorOnExist: true, force: false, verbatimSymlinks: true });
	await writeFile(path.join(backup, 'pending.json.new'), JSON.stringify({ runtime, from, to }), { flag: 'wx' });
	await rename(path.join(backup, 'pending.json.new'), path.join(backup, 'pending.json'));
}

/** Fail closed before installation and restore the previous runtime if installation fails. */
export async function runRecoverableRuntimeUpdate(profileDir: string, runtimeDir: string, from: string, to: string, update: () => Promise<boolean>, log: (message: string) => void = () => undefined): Promise<boolean> {
	try { return await withRecoveryLock(profileDir, () => runRecoverableRuntimeUpdateLocked(profileDir, runtimeDir, from, to, update, log), runtimeDir); }
	catch (error) { log(`Could not lock agent recovery: ${String(error)}`); return false; }
}

async function runRecoverableRuntimeUpdateLocked(profileDir: string, runtimeDir: string, from: string, to: string, update: () => Promise<boolean>, log: (message: string) => void): Promise<boolean> {
	try { await beginRuntimeRecovery(profileDir, runtimeDir, from, to); }
	catch (error) { log(`Could not create agent backup: ${String(error)}`); return false; }
	let succeeded = false;
	try { succeeded = await update(); } catch (error) { log(`Agent update failed: ${String(error)}`); }
	try {
		if (!(await exists(runtimeDir))) { await restoreMissingDirectory(path.join(profileDir, 'runtime-recovery'), runtimeDir); }
		await sealRuntimeRecovery(profileDir, runtimeDir);
		if (!succeeded) { await restoreRuntimeRecoveryLocked(profileDir, runtimeDir); }
	} catch (error) { log(`Could not finish agent recovery: ${String(error)}`); return false; }
	return succeeded;
}

export async function sealRuntimeRecovery(profileDir: string, runtimeDir: string): Promise<void> {
	const profile = await realpath(profileDir);
	const file = path.join(profile, 'runtime-recovery', 'pending.json');
	const state = JSON.parse(await readFile(file, 'utf8')) as { runtime?: unknown };
	const runtime = await realpath(runtimeDir);
	if (state.runtime !== runtime) { throw new Error('Runtime changed during update'); }
	const after = await fingerprint(runtime);
	const staged = `${file}.new`;
	await writeFile(staged, JSON.stringify({ ...state, after, sealedAt: Date.now() }), { flag: 'wx' });
	await rename(staged, file);
}

export async function pendingRuntimeRecovery(profileDir: string): Promise<boolean> {
	try {
		const state: unknown = JSON.parse(await readFile(path.join(await realpath(profileDir), 'runtime-recovery', 'pending.json'), 'utf8'));
		return typeof state === 'object' && state !== null && typeof (state as { after?: unknown }).after === 'string';
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') { return false; }
		throw error;
	}
}

async function recoveryId(backup: string): Promise<string> {
	const file = path.join(backup, 'restore-id');
	try { await writeFile(file, randomUUID(), { flag: 'wx' }); } catch (error) {
		if ((error as NodeJS.ErrnoException).code !== 'EEXIST') { throw error; }
	}
	if ((await lstat(file)).isSymbolicLink()) { throw new Error('Invalid recovery identity'); }
	const id = await readFile(file, 'utf8');
	if (!/^[a-zA-Z0-9-]{1,64}$/.test(id)) { throw new Error('Invalid recovery identity'); }
	return id;
}

export async function recoveryInterrupted(profileDir: string, kind: 'runtime' | 'engine'): Promise<boolean> {
	const profile = await realpath(profileDir);
	const backup = path.join(profile, `${kind}-recovery`);
	if (!(await exists(backup))) { return false; }
	if ((await lstat(backup)).isSymbolicLink() || await realpath(backup) !== backup) { throw new Error('Invalid recovery location'); }
	return await exists(path.join(backup, 'restore-id'));
}

export async function recoverRuntimeOnStartup(profileDir: string, runtimeDir: string, onRestoring?: () => void): Promise<boolean> {
	return withRecoveryLock(profileDir, async () => {
		const profile = await realpath(profileDir);
		const backup = path.join(profile, 'runtime-recovery');
		if (!(await exists(backup))) { return false; }
		if ((await lstat(backup)).isSymbolicLink() || await realpath(backup) !== backup) { throw new Error('Invalid recovery location'); }
		const metadata = path.join(backup, 'pending.json');
		if (!(await exists(metadata))) { await rename(backup, path.join(profile, `runtime-recovery-incomplete-${randomUUID()}`)); return false; }
		const state = JSON.parse(await readFile(metadata, 'utf8')) as { runtime?: unknown; after?: unknown };
		if (typeof state.after === 'string') {
			if (!(await exists(path.join(backup, 'restore-id')))) { return false; }
			onRestoring?.();
			await restoreRuntimeRecoveryLocked(profileDir, runtimeDir);
			return true;
		}
		const runtime = path.join(await realpath(path.dirname(runtimeDir)), path.basename(runtimeDir));
		if (state.runtime !== runtime) { throw new Error('Invalid runtime recovery state'); }
		onRestoring?.();
		const before = await fingerprint(path.join(backup, 'previous'));
		const id = await recoveryId(backup);
		const staged = `${runtime}.picode-restore-${id}`;
		const failed = `${runtime}.picode-interrupted-${id}`;
		if (await exists(runtime) && await fingerprint(runtime) === before) {
			await rename(backup, path.join(profile, `runtime-recovery-${id}`)); return true;
		}
		if (await exists(staged) && await fingerprint(staged) !== before) { await rename(staged, `${staged}.incomplete-${randomUUID()}`); }
		if (!(await exists(staged))) { await cp(path.join(backup, 'previous'), staged, { recursive: true, errorOnExist: true, force: false, verbatimSymlinks: true }); }
		if (await fingerprint(staged) !== before) { throw new Error('The saved runtime is incomplete'); }
		if (await exists(runtime)) {
			if (await exists(failed)) { throw new Error('The runtime changed during recovery'); }
			await rename(runtime, failed);
		}
		await rename(staged, runtime);
		await rename(backup, path.join(profile, `runtime-recovery-${id}`));
		return true;
	}, runtimeDir);
}

export async function npmRecoveryInterrupted(profileDir: string): Promise<boolean> {
	const profile = await realpath(profileDir);
	const backup = path.join(profile, 'update-recovery');
	if (!(await exists(backup))) { return false; }
	if ((await lstat(backup)).isSymbolicLink() || await realpath(backup) !== backup) { throw new Error('Invalid recovery location'); }
	return await exists(path.join(backup, 'failed'));
}

export async function recoverNpmOnStartup(profileDir: string, onRestoring?: () => void): Promise<readonly UpdatedPackage[] | undefined> {
	return withRecoveryLock(profileDir, async () => {
		const profile = await realpath(profileDir);
		const backup = path.join(profile, 'update-recovery');
		if (!(await exists(backup))) { return undefined; }
		if ((await lstat(backup)).isSymbolicLink() || await realpath(backup) !== backup) { throw new Error('Invalid recovery location'); }
		const file = path.join(backup, 'pending.json');
		if (!(await exists(file))) { await rename(backup, path.join(profile, `update-recovery-incomplete-${randomUUID()}`)); return undefined; }
		const state = JSON.parse(await readFile(file, 'utf8')) as { after?: unknown };
		if (typeof state.after !== 'string') {
			onRestoring?.();
			if (!(await exists(path.join(profile, 'npm')))) { await restoreMissingDirectory(backup, path.join(profile, 'npm')); }
			if (await exists(`${file}.new`)) { await rename(`${file}.new`, `${file}.incomplete-${randomUUID()}`); }
			await sealNpmRecovery(profile);
		} else if (!(await exists(path.join(backup, 'failed'))) && !(await exists(path.join(backup, 'staged'))) && !(await exists(path.join(backup, 'staged-settings.json')))) { return undefined; }
		else { onRestoring?.(); }
		return (await restoreNpmRecoveryLocked(profile)).packages;
	});
}

/**
 * Undo what an update left unfinished, before this window opens anything inside those folders:
 * Windows does not let a folder with an open handle be renamed, so later it cannot be done.
 * Answers the names that went back. Another window holding the profile leaves it for later.
 */
export async function settleUnfinishedUpdates(profileDir: string, runtimeDir: string, onRestoring: () => void): Promise<readonly string[]> {
	if (process.platform !== 'win32' || !(await exists(profileDir))) { return []; }
	const restored: string[] = [];
	try {
		if (await exists(path.join(profileDir, 'update-recovery'))) {
			restored.push(...(await recoverNpmOnStartup(profileDir, onRestoring) ?? []).map(item => item.name));
		}
		if (await exists(path.join(profileDir, 'runtime-recovery')) && await recoverRuntimeOnStartup(profileDir, runtimeDir, onRestoring)) {
			restored.push('PiCode');
		}
	} catch (error) {
		if (!(error instanceof RecoveryBusyError)) { throw error; }
	}
	return restored;
}

/** Preserve the failed runtime beside the installation, then restore the saved tree. */
export async function restoreRuntimeRecovery(profileDir: string, runtimeDir: string): Promise<void> {
	return withRecoveryLock(profileDir, () => restoreRuntimeRecoveryLocked(profileDir, runtimeDir), runtimeDir);
}

async function restoreRuntimeRecoveryLocked(profileDir: string, runtimeDir: string): Promise<void> {
	const profile = await realpath(profileDir);
	const backup = path.join(profile, 'runtime-recovery');
	if ((await lstat(backup)).isSymbolicLink() || await realpath(backup) !== backup) { throw new Error('Invalid recovery location'); }
	const state = JSON.parse(await readFile(path.join(backup, 'pending.json'), 'utf8')) as { runtime?: unknown; after?: unknown };
	const runtime = path.join(await realpath(path.dirname(runtimeDir)), path.basename(runtimeDir));
	if (state.runtime !== runtime || typeof state.after !== 'string') { throw new Error('The runtime changed since the update'); }
	const saved = path.join(backup, 'previous');
	const before = await fingerprint(saved);
	const id = await recoveryId(backup);
	const staged = `${runtime}.picode-restore-${id}`;
	const failed = `${runtime}.picode-failed-${id}`;
	if (!(await exists(failed))) {
		if (!(await exists(runtime)) || await fingerprint(runtime) !== state.after) { throw new Error('The runtime changed since the update'); }
		if (await exists(staged) && await fingerprint(staged) !== before) { await rename(staged, `${staged}.incomplete-${randomUUID()}`); }
		if (!(await exists(staged))) { await cp(saved, staged, { recursive: true, errorOnExist: true, force: false, verbatimSymlinks: true }); }
		if (await fingerprint(staged) !== before || await fingerprint(runtime) !== state.after) { throw new Error('The runtime changed during recovery'); }
		await rename(runtime, failed);
	}
	if (await fingerprint(failed) !== state.after) { throw new Error('The failed runtime changed'); }
	if (!(await exists(runtime))) {
		if (!(await exists(staged)) || await fingerprint(staged) !== before) { throw new Error('The saved runtime is incomplete'); }
		await rename(staged, runtime);
	} else if (await fingerprint(runtime) !== before) { throw new Error('The runtime changed during recovery'); }
	await rename(backup, path.join(profile, `runtime-recovery-${randomUUID()}`));
}

export async function confirmRuntimeRecovery(profileDir: string): Promise<void> {
	return withRecoveryLock(profileDir, () => confirmRecoveryLocked(profileDir, 'runtime-recovery'));
}

async function confirmRecoveryLocked(profileDir: string, name: string): Promise<void> {
	const profile = await realpath(profileDir);
	const backup = path.join(profile, name);
	if (!(await exists(backup))) { return; }
	if ((await lstat(backup)).isSymbolicLink() || await realpath(backup) !== backup) { throw new Error('Invalid recovery location'); }
	await rm(backup, { recursive: true, force: true });
}

async function fileHash(file: string): Promise<string> {
	const resolved = await realpath(file);
	const expected = path.join(await realpath(path.dirname(file)), path.basename(file));
	if ((await lstat(file)).isSymbolicLink() || (process.platform === 'win32' ? resolved.toLowerCase() !== expected.toLowerCase() : resolved !== expected)) { throw new Error('Invalid recovery file'); }
	const hash = createHash('sha256');
	for await (const chunk of createReadStream(file)) { hash.update(chunk); }
	return hash.digest('hex');
}

/** Save the running engine and any installed override inside PiCode's profile. */
export async function beginEngineRecovery(profileDir: string, currentBinary: string, targetBinary: string, from: string, to: string): Promise<void> {
	const profile = await realpath(profileDir);
	const current = await realpath(currentBinary);
	if ((await lstat(currentBinary)).isSymbolicLink() || !from || !to) { throw new Error('Invalid engine recovery target'); }
	const target = path.resolve(targetBinary);
	const marker = path.join(path.dirname(target), 'engram.version');
	const backup = path.join(profile, 'engine-recovery');
	const hadTarget = await exists(target);
	const hadMarker = await exists(marker);
	if (hadTarget) { await fileHash(target); }
	if (hadMarker) { await fileHash(marker); }
	await mkdir(backup);
	await cp(current, path.join(backup, 'previous-engine'), { errorOnExist: true, force: false });
	if (hadTarget) { await cp(target, path.join(backup, 'previous-target'), { errorOnExist: true, force: false }); }
	if (hadMarker) { await cp(marker, path.join(backup, 'previous-version'), { errorOnExist: true, force: false }); }
	await writeFile(path.join(backup, 'pending.json.new'), JSON.stringify({ target, from, to, hadTarget, hadMarker }), { flag: 'wx' });
	await rename(path.join(backup, 'pending.json.new'), path.join(backup, 'pending.json'));
}

/**
 * Close an earlier engine update nobody confirmed, so it cannot block every later one. Only a sealed
 * one whose rollback never started, and only for a caller that saw the engine in use answer: the new
 * update keeps that engine as its own way back. An unfinished one is left for the next start.
 */
export async function supersedeEngineRecovery(profileDir: string): Promise<void> {
	if (await pendingEngineRecovery(profileDir) && !(await engineRecoveryNeedsResume(profileDir))) {
		await confirmRecoveryLocked(profileDir, 'engine-recovery');
	}
}

export async function sealEngineRecovery(profileDir: string, targetBinary: string): Promise<void> {
	const profile = await realpath(profileDir);
	const file = path.join(profile, 'engine-recovery', 'pending.json');
	const state = JSON.parse(await readFile(file, 'utf8')) as { target?: unknown };
	const target = path.resolve(targetBinary);
	if (state.target !== target) { throw new Error('Engine changed during update'); }
	const after = await fileHash(target);
	const markerAfter = await fileHash(path.join(path.dirname(target), 'engram.version'));
	const staged = `${file}.new`;
	await writeFile(staged, JSON.stringify({ ...state, after, markerAfter }), { flag: 'wx' });
	await rename(staged, file);
}

export async function pendingEngineRecovery(profileDir: string): Promise<boolean> {
	try {
		const state: unknown = JSON.parse(await readFile(path.join(await realpath(profileDir), 'engine-recovery', 'pending.json'), 'utf8'));
		return typeof state === 'object' && state !== null && typeof (state as { after?: unknown }).after === 'string';
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') { return false; }
		throw error;
	}
}

export async function engineRecoveryNeedsResume(profileDir: string): Promise<boolean> {
	const profile = await realpath(profileDir);
	const backup = path.join(profile, 'engine-recovery');
	if (!(await exists(backup))) { return false; }
	if ((await lstat(backup)).isSymbolicLink() || await realpath(backup) !== backup) { throw new Error('Invalid recovery location'); }
	const file = path.join(backup, 'pending.json');
	if (!(await exists(file))) { return true; }
	const state = JSON.parse(await readFile(file, 'utf8')) as { after?: unknown };
	return typeof state.after !== 'string' || await exists(path.join(backup, 'restore-id'));
}

/** Finish an interrupted installation or a previously started rollback under the profile mutex. */
export async function resumeEngineRecovery(profileDir: string, targetBinary: string): Promise<void> {
	return withRecoveryLock(profileDir, () => resumeEngineRecoveryLocked(profileDir, targetBinary), targetBinary);
}

export async function recoverEngineOnStartup(profileDir: string, targetBinary: string, start?: () => Promise<void>): Promise<boolean> {
	return withRecoveryLock(profileDir, async () => {
		const needed = await engineRecoveryNeedsResume(profileDir);
		if (needed) { await resumeEngineRecoveryLocked(profileDir, targetBinary); }
		else {
			const profile = await realpath(profileDir);
			const backup = path.join(profile, 'engine-recovery');
			const previous = `${targetBinary}.bak`;
			if (await exists(backup) && await exists(previous)) {
				const state = JSON.parse(await readFile(path.join(backup, 'pending.json'), 'utf8')) as { target?: unknown; after?: unknown; hadTarget?: unknown };
				if (state.target !== path.resolve(targetBinary) || state.hadTarget !== true || typeof state.after !== 'string' || await fileHash(targetBinary) !== state.after || await fileHash(previous) !== await fileHash(path.join(backup, 'previous-target'))) { throw new Error('The engine backup changed'); }
				await rename(previous, `${previous}.picode-preserved-${randomUUID()}`);
			}
		}
		await start?.();
		return needed;
	}, targetBinary);
}

async function resumeEngineRecoveryLocked(profileDir: string, targetBinary: string): Promise<void> {
		const profile = await realpath(profileDir);
		const backup = path.join(profile, 'engine-recovery');
		if ((await lstat(backup)).isSymbolicLink() || await realpath(backup) !== backup) { throw new Error('Invalid recovery location'); }
		if (!(await exists(path.join(backup, 'pending.json')))) {
			await rename(backup, path.join(profile, `engine-recovery-incomplete-${randomUUID()}`));
			return;
		}
		const state = JSON.parse(await readFile(path.join(backup, 'pending.json'), 'utf8')) as { target?: unknown; after?: unknown; hadTarget?: unknown; hadMarker?: unknown };
		if (typeof state.after === 'string') { await restoreEngineRecoveryLocked(profileDir, targetBinary); return; }
		const target = path.resolve(targetBinary);
		if (state.target !== target || typeof state.hadTarget !== 'boolean' || typeof state.hadMarker !== 'boolean') { throw new Error('Invalid recovery state'); }
		const id = await recoveryId(backup);
		const restoreFile = async (file: string, saved: string, had: boolean): Promise<void> => {
			const previous = path.join(backup, saved);
			const previousHash = had ? await fileHash(previous) : undefined;
			const failed = `${file}.picode-interrupted-${id}`;
			const staged = `${file}.picode-restore-${id}`;
			if (await exists(file)) {
				if (had && await fileHash(file) === previousHash) { return; }
				if (await exists(failed)) { throw new Error('The engine changed during recovery'); }
				await rename(file, failed);
			}
			if (had) {
				if (await exists(staged) && await fileHash(staged) !== previousHash) { await rename(staged, `${staged}.incomplete-${randomUUID()}`); }
				if (!(await exists(staged))) { await cp(previous, staged, { errorOnExist: true, force: false }); }
				if (await fileHash(staged) !== previousHash) { throw new Error('The saved engine is incomplete'); }
				await rename(staged, file);
			}
		};
		await restoreFile(target, 'previous-target', state.hadTarget);
		await restoreFile(path.join(path.dirname(target), 'engram.version'), 'previous-version', state.hadMarker);
		const oldBackup = `${target}.bak`;
		if (await exists(oldBackup)) {
			if (!state.hadTarget || await fileHash(oldBackup) !== await fileHash(path.join(backup, 'previous-target'))) { throw new Error('The engine backup changed'); }
			await rename(oldBackup, `${oldBackup}.picode-preserved-${id}`);
		}
		await rename(backup, path.join(profile, `engine-recovery-${id}`));
}

export async function pendingEngineVersion(profileDir: string): Promise<string | undefined> {
	try {
		const state: unknown = JSON.parse(await readFile(path.join(await realpath(profileDir), 'engine-recovery', 'pending.json'), 'utf8'));
		if (typeof state !== 'object' || state === null) { return undefined; }
		const value = state as { after?: unknown; to?: unknown };
		return typeof value.after === 'string' && typeof value.to === 'string' ? value.to : undefined;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') { return undefined; }
		throw error;
	}
}

/** Archive an unsealed attempt only after the previous files are back in place. */
export async function abandonRestoredEngineRecovery(profileDir: string, targetBinary: string): Promise<void> {
	const profile = await realpath(profileDir);
	const backup = path.join(profile, 'engine-recovery');
	if ((await lstat(backup)).isSymbolicLink() || await realpath(backup) !== backup) { throw new Error('Invalid recovery location'); }
	const state = JSON.parse(await readFile(path.join(backup, 'pending.json'), 'utf8')) as { target?: unknown; after?: unknown; hadTarget?: unknown; hadMarker?: unknown };
	const target = path.resolve(targetBinary);
	const marker = path.join(path.dirname(target), 'engram.version');
	if (state.target !== target || state.after !== undefined || typeof state.hadTarget !== 'boolean' || typeof state.hadMarker !== 'boolean') { throw new Error('Invalid recovery state'); }
	for (const [file, saved, had] of [[target, 'previous-target', state.hadTarget], [marker, 'previous-version', state.hadMarker]] as const) {
		if (await exists(file) !== had || (had && await fileHash(file) !== await fileHash(path.join(backup, saved)))) { throw new Error('The previous engine was not restored'); }
	}
	await rename(backup, path.join(profile, `engine-recovery-${randomUUID()}`));
}

export async function restoreEngineRecovery(profileDir: string, targetBinary: string): Promise<void> {
	return withRecoveryLock(profileDir, () => restoreEngineRecoveryLocked(profileDir, targetBinary), targetBinary);
}

async function restoreEngineRecoveryLocked(profileDir: string, targetBinary: string): Promise<void> {
	const profile = await realpath(profileDir);
	const backup = path.join(profile, 'engine-recovery');
	if ((await lstat(backup)).isSymbolicLink() || await realpath(backup) !== backup) { throw new Error('Invalid recovery location'); }
	const state = JSON.parse(await readFile(path.join(backup, 'pending.json'), 'utf8')) as { target?: unknown; after?: unknown; markerAfter?: unknown; hadTarget?: unknown; hadMarker?: unknown };
	const target = path.resolve(targetBinary);
	const marker = path.join(path.dirname(target), 'engram.version');
	if (state.target !== target || typeof state.after !== 'string' || typeof state.markerAfter !== 'string' || typeof state.hadTarget !== 'boolean' || typeof state.hadMarker !== 'boolean') { throw new Error('The engine changed since the update'); }
	const suffix = await recoveryId(backup);
	const staged = `${target}.picode-restore-${suffix}`;
	const stagedMarker = `${marker}.picode-restore-${suffix}`;
	const restoreFile = async (file: string, saved: string, stage: string, after: string, hadPrevious: boolean): Promise<void> => {
		const failed = `${file}.picode-failed-${suffix}`;
		const before = hadPrevious ? await fileHash(saved) : undefined;
		if (!(await exists(failed))) {
			if (!(await exists(file)) || await fileHash(file) !== after) { throw new Error('The engine changed since the update'); }
			if (hadPrevious && await exists(stage) && await fileHash(stage) !== before) { await rename(stage, `${stage}.incomplete-${randomUUID()}`); }
			if (hadPrevious && !(await exists(stage))) { await cp(saved, stage, { errorOnExist: true, force: false }); }
			if (hadPrevious && await fileHash(stage) !== before) { throw new Error('The saved engine is incomplete'); }
			if (await fileHash(file) !== after) { throw new Error('The engine changed during recovery'); }
			await rename(file, failed);
		}
		if (await fileHash(failed) !== after) { throw new Error('The failed engine changed'); }
		if (hadPrevious) {
			if (!(await exists(file))) {
				if (!(await exists(stage)) || await fileHash(stage) !== before) { throw new Error('The saved engine is incomplete'); }
				await rename(stage, file);
			} else if (await fileHash(file) !== before) { throw new Error('The engine changed during recovery'); }
		} else if (await exists(file)) { throw new Error('The engine changed during recovery'); }
	};
	await restoreFile(target, path.join(backup, 'previous-target'), staged, state.after, state.hadTarget);
	await restoreFile(marker, path.join(backup, 'previous-version'), stagedMarker, state.markerAfter, state.hadMarker);
	await rename(backup, path.join(profile, `engine-recovery-${suffix}`));
}

export async function confirmEngineRecovery(profileDir: string): Promise<void> {
	return withRecoveryLock(profileDir, () => confirmRecoveryLocked(profileDir, 'engine-recovery'));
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

/** A host started before sealing may still have the old code in its module cache. */
export async function recoveryReadyForHost(profileDir: string, kind: 'npm' | 'runtime', hostStartedAt: number): Promise<boolean> {
	const profile = await realpath(profileDir);
	const file = path.join(profile, kind === 'npm' ? 'update-recovery' : 'runtime-recovery', 'pending.json');
	try {
		const info = await lstat(file);
		if (info.isSymbolicLink() || !info.isFile()) { return false; }
		const state: unknown = JSON.parse(await readFile(file, 'utf8'));
		if (typeof state !== 'object' || state === null || typeof (state as { after?: unknown }).after !== 'string') { return false; }
		const sealedAt = (state as { sealedAt?: unknown }).sealedAt;
		return hostStartedAt > (typeof sealedAt === 'number' && Number.isFinite(sealedAt) ? sealedAt : info.mtimeMs);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') { return false; }
		throw error;
	}
}

/** Discard a sealed snapshot once the update has been confirmed working. */
export async function confirmNpmRecovery(profileDir: string): Promise<void> {
	return withRecoveryLock(profileDir, () => confirmRecoveryLocked(profileDir, 'update-recovery'));
}

/** Record the exact result of the update before waiting for its first response. */
export async function sealNpmRecovery(profileDir: string): Promise<void> {
	const profile = await realpath(profileDir);
	const file = path.join(profile, 'update-recovery', 'pending.json');
	const state = JSON.parse(await readFile(file, 'utf8')) as { packages: UpdatedPackage[] };
	const after = await fingerprint(path.join(profile, 'npm'));
	const staged = `${file}.new`;
	await writeFile(staged, JSON.stringify({ ...state, after, sealedAt: Date.now() }), { flag: 'wx' });
	await rename(staged, file);
}

/** Restore a completed snapshot without destroying the version that failed. */
export async function restoreNpmRecovery(profileDir: string): Promise<{ packages: readonly UpdatedPackage[]; archive: string }> {
	return withRecoveryLock(profileDir, () => restoreNpmRecoveryLocked(profileDir));
}

async function restoreNpmRecoveryLocked(profileDir: string): Promise<{ packages: readonly UpdatedPackage[]; archive: string }> {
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
		if (await exists(staged) && await fingerprint(staged) !== before) { await rename(staged, `${staged}.incomplete-${randomUUID()}`); }
		if (!(await exists(staged))) { await cp(path.join(backup, 'previous'), staged, { recursive: true, errorOnExist: true, force: false, verbatimSymlinks: true }); }
		if (await fingerprint(staged) !== before || await fingerprint(npm) !== after) { throw new Error('The profile changed during recovery'); }
	}
	if (await readProfileSettings(profile) !== settingsText) { throw new Error('Profile settings changed during recovery'); }
	const stagedSettings = path.join(backup, 'staged-settings.json');
	if (restoredSettings !== undefined) {
		if (await exists(stagedSettings)) {
			if (await readFile(stagedSettings, 'utf8') !== restoredSettings) {
				if (wasMoved) { throw new Error('Profile settings changed during recovery'); }
				await rename(stagedSettings, `${stagedSettings}.incomplete-${randomUUID()}`);
			}
		}
		if (!(await exists(stagedSettings))) { await writeFile(stagedSettings, restoredSettings, { flag: 'wx' }); }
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
