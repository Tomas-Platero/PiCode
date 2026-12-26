/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/**
 * Updating the memory engine, on purpose and with a way back.
 *
 * The engine ships with PiCode, pinned. This module is the second path: the owner asks for a newer
 * one and it is downloaded into **their** profile (`~/.picode/memory/`), never into the
 * installation and never over the store. The shipped copy is left alone, so a PiCode update still
 * replaces it — and wins once it is newer (`firstEngramBinary`) — and deleting `~/.picode/memory/`
 * reverts to it. It is offered with everything else in the app's update check (`extension.ts`). Nothing here migrates `~/.engram`:
 * a newer engine may, on first run, but that is the engine's own decision and the backup of the
 * database is taken before anything is started.
 *
 * Every step that can fail is checked and, when it does, the previous engine is put back. A memory
 * update that silently half-succeeds is worse than one that says "no".
 */

import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { execFile, spawnSync } from 'child_process';
import { ENGRAM_VERSION_FILE, engramBinaryName } from './engram';
import { l10n } from './l10n.ts';
import { compatibleTestedVersion } from './tested-versions';
import { abandonRestoredEngineRecovery, beginEngineRecovery, sealEngineRecovery, supersedeEngineRecovery, withRecoveryLock } from './update-recovery';

const REPO = 'Gentleman-Programming/engram';
const API = `https://api.github.com/repos/${REPO}/releases/latest`;

export interface EngineRelease {
	readonly tag: string;       // "v3.5.1"
	readonly version: string;    // "3.5.1"
	readonly asset: string;      // "engram_3.5.1_windows_amd64.zip"
	readonly url: string;       // browser download URL
	readonly checksumsUrl: string;
}

/** `~/.picode/memory` — where an updated engine lives, never the installation. */
export function userEngineDir(home: string): string {
	return path.join(home, '.picode', 'memory');
}

export function userEngineBinary(home: string): string {
	return path.join(userEngineDir(home), engramBinaryName());
}

/** The version of the engine an update left in the profile, or `undefined` when there is none. */
export function installedEngineVersion(home: string): string | undefined {
	try {
		const text = fs.readFileSync(path.join(userEngineDir(home), ENGRAM_VERSION_FILE), 'utf8').trim();
		return /^v?\d+\.\d+\.\d+/.test(text) && fs.existsSync(userEngineBinary(home)) ? text.replace(/^v/i, '') : undefined;
	} catch {
		return undefined;
	}
}

/** Parses "3.4.0" / "v3.5.1" into comparable numbers; missing parts are zero. */
export function parseVersion(value: string): number[] {
	return value.replace(/^v/i, '').split('.').map(part => {
		const match = part.match(/^(\d+)/);
		return match === null ? 0 : Number(match[1]);
	});
}

/** -1 / 0 / 1, the way a person reads version numbers. */
export function compareVersions(left: string, right: string): number {
	const a = parseVersion(left);
	const b = parseVersion(right);
	const length = Math.max(a.length, b.length);
	for (let index = 0; index < length; index++) {
		const diff = (a[index] ?? 0) - (b[index] ?? 0);
		if (diff !== 0) {
			return diff < 0 ? -1 : 1;
		}
	}
	return 0;
}

/** The asset name for this machine, or `undefined` when it is not a supported target. */
export function assetNameFor(version: string, platform: NodeJS.Platform, arch: string): string | undefined {
	const osName = platform === 'win32' ? 'windows' : platform === 'darwin' ? 'darwin' : platform === 'linux' ? 'linux' : undefined;
	const archName = arch === 'x64' ? 'amd64' : arch === 'arm64' ? 'arm64' : undefined;
	if (osName === undefined || archName === undefined) {
		return undefined;
	}
	const ext = osName === 'windows' ? 'zip' : 'tar.gz';
	return `engram_${version}_${osName}_${archName}.${ext}`;
}

/** Reads `checksums.txt` into a map of file name → sha256. */
export function parseChecksums(text: string): Map<string, string> {
	const map = new Map<string, string>();
	for (const line of text.split(/\r?\n/)) {
		const match = line.trim().match(/^([0-9a-fA-F]{64})\s+(.+)$/);
		if (match !== null) {
			map.set(match[2].trim(), match[1].toLowerCase());
		}
	}
	return map;
}

/** SHA-256 of a file, in hex. */
export function sha256File(file: string): string {
	const hash = crypto.createHash('sha256');
	hash.update(fs.readFileSync(file));
	return hash.digest('hex');
}

/**
 * Asks GitHub what the newest release is. `undefined` means "could not ask"; `report` says why.
 *
 * The API answers first. When it does not (a rate limit, a proxy that only lets pages through, a
 * network that blocks `api.github.com`), the release page's own redirect names the same tag and the
 * download address follows from it, so the update does not depend on one door being open.
 */
export async function fetchLatestRelease(report?: (reason: string) => void): Promise<EngineRelease | undefined> {
	const fromApi = await releaseFromApi(report);
	if (fromApi !== undefined) {
		return fromApi;
	}
	return releaseFromPage(report);
}

async function releaseFromApi(report?: (reason: string) => void): Promise<EngineRelease | undefined> {
	try {
		const response = await fetch(API, { headers: { 'User-Agent': 'PiCode', Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15_000) });
		if (!response.ok) {
			report?.(`the release API answered ${response.status}`);
			return undefined;
		}
		const body = await response.json() as { tag_name?: unknown; assets?: unknown };
		const tag = typeof body.tag_name === 'string' ? body.tag_name : '';
		const version = tag.replace(/^v/i, '');
		if (version === '') {
			report?.('the release API named no version');
			return undefined;
		}
		const assets = Array.isArray(body.assets) ? body.assets as Array<{ name?: unknown; browser_download_url?: unknown }> : [];
		const asset = assetNameFor(version, process.platform, process.arch);
		if (asset === undefined) {
			report?.('there is no memory engine download for this system');
			return undefined;
		}
		const found = assets.find(item => item.name === asset);
		const url = typeof found?.browser_download_url === 'string' ? found.browser_download_url : '';
		if (url === '') {
			report?.(`the release has no ${asset}`);
			return undefined;
		}
		return releaseFor(tag, version, asset, url);
	} catch (error) {
		report?.(`the release API could not be reached (${error instanceof Error ? error.message : String(error)})`);
		return undefined;
	}
}

/** The release page redirects `/releases/latest` to `/releases/tag/<tag>`: that names the newest tag. */
async function releaseFromPage(report?: (reason: string) => void): Promise<EngineRelease | undefined> {
	try {
		const response = await fetch(`https://github.com/${REPO}/releases/latest`, { redirect: 'manual', headers: { 'User-Agent': 'PiCode' }, signal: AbortSignal.timeout(15_000) });
		const location = response.headers.get('location') ?? (response.url.includes('/releases/tag/') ? response.url : '');
		const tag = decodeURIComponent(location.split('/releases/tag/')[1] ?? '').split(/[?#]/)[0];
		const version = tag.replace(/^v/i, '');
		if (version === '') {
			report?.(`the release page did not name a version (it answered ${response.status})`);
			return undefined;
		}
		const asset = assetNameFor(version, process.platform, process.arch);
		if (asset === undefined) {
			report?.('there is no memory engine download for this system');
			return undefined;
		}
		return releaseFor(tag, version, asset, `https://github.com/${REPO}/releases/download/${tag}/${asset}`);
	} catch (error) {
		report?.(`the release page could not be reached (${error instanceof Error ? error.message : String(error)})`);
		return undefined;
	}
}

function releaseFor(tag: string, version: string, asset: string, url: string): EngineRelease {
	return {
		tag,
		version,
		asset,
		url,
		checksumsUrl: `https://github.com/${REPO}/releases/download/${tag}/checksums.txt`,
	};
}

/** The hosts a release download may come from: GitHub's own, and nowhere else. */
const DOWNLOAD_HOSTS = ['github.com', 'api.github.com', 'objects.githubusercontent.com', 'codeload.github.com'];

/**
 * The URL when it is an HTTPS download from GitHub, `undefined` otherwise.
 *
 * The asset URL arrives in a release the API answered, so it is checked here before it is fetched:
 * a download this product does not recognise is not a download it opens.
 */
function githubDownload(url: string): string | undefined {
	try {
		const parsed = new URL(url);
		return parsed.protocol === 'https:' && DOWNLOAD_HOSTS.includes(parsed.hostname) ? parsed.toString() : undefined;
	} catch {
		return undefined;
	}
}

/** The version each engine binary answered, by path and modification time: it only changes when the file does. */
const probedVersions = new Map<string, string | undefined>();

/**
 * `probeEngineVersion` without holding the thread: the update check runs in the extension host,
 * where a synchronous spawn froze the whole window for as long as the engine took to answer.
 */
export function probeEngineVersionAsync(binary: string): Promise<string | undefined> {
	let key: string;
	try {
		key = `${binary}|${fs.statSync(binary).mtimeMs}`;
	} catch {
		return Promise.resolve(undefined);
	}
	if (probedVersions.has(key)) {
		return Promise.resolve(probedVersions.get(key));
	}
	return new Promise(resolve => {
		execFile(binary, ['version'], { encoding: 'utf8', timeout: 10_000, windowsHide: true }, (error, stdout, stderr) => {
			const match = error ? null : `${stdout ?? ''}\n${stderr ?? ''}`.match(/(\d+\.\d+\.\d+)/);
			const version = match === null ? undefined : match[1];
			if (version !== undefined) {
				probedVersions.set(key, version);
			}
			resolve(version);
		});
	});
}

/** Runs the engine and reads the version it reports. `undefined` means it did not answer. */
export function probeEngineVersion(binary: string): string | undefined {
	try {
		const result = spawnSync(binary, ['version'], { encoding: 'utf8', timeout: 10_000, windowsHide: true });
		if (result.status !== 0) {
			return undefined;
		}
		const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
		const match = output.match(/(\d+\.\d+\.\d+)/);
		return match === null ? undefined : match[1];
	} catch {
		return undefined;
	}
}

/**
 * Clears the copies earlier updates left beside the engine. Windows does not delete a program that is
 * still running, so the engine being replaced always leaves its `.bak`; it can be renamed, though.
 */
export function clearOldBackups(backup: string): void {
	const folder = path.dirname(backup);
	for (const name of fs.readdirSync(folder)) {
		if (name === path.basename(backup) || name.startsWith(`${path.basename(backup)}.`)) {
			try { fs.rmSync(path.join(folder, name), { force: true }); } catch { /* still running */ }
		}
	}
	if (fs.existsSync(backup)) { fs.renameSync(backup, `${backup}.old-${Date.now()}`); }
}

/**
 * The whole flow: ask, confirm, download, verify, extract, probe, install, report.
 *
 * `confirm` is the editor's dialog; `progress` is where the owner reads what is happening. Both
 * are injected so this module never imports `vscode`.
 */
export async function updateEngine(options: {
	readonly home: string;
	readonly profileDir: string;
	readonly currentVersion: string | undefined;
	readonly testedVersions: unknown;
	readonly installedVersions: Readonly<Record<string, string | null | undefined>>;
	readonly confirm: (message: string) => Promise<boolean>;
	readonly progress: (line: string) => void;
}): Promise<{ readonly ok: boolean; readonly message: string; /** The new engine is on disk but the running one is the old one. */ readonly restart?: boolean }> {
	const { home, currentVersion, confirm, progress } = options;

	progress('Checking for a newer memory engine…');
	const version = compatibleTestedVersion(options.testedVersions, 'engram', options.installedVersions);
	if (version === undefined) {
		return { ok: false, message: l10n.t('No tested update is available. Nothing was changed.') };
	}
	const asset = assetNameFor(version, process.platform, process.arch);
	if (asset === undefined) {
		return { ok: false, message: l10n.t('Could not reach the release page. Nothing was changed.') };
	}
	const tag = `v${version}`;
	const release = releaseFor(tag, version, asset, `https://github.com/${REPO}/releases/download/${tag}/${asset}`);
	if (currentVersion !== undefined && compareVersions(release.version, currentVersion) <= 0) {
		return { ok: true, message: l10n.t('Already up to date ({0}).', currentVersion) };
	}
	// Downloaded already, but the engine that is running is the old one: only a restart is missing.
	const downloaded = installedEngineVersion(home);
	if (downloaded !== undefined && compareVersions(release.version, downloaded) < 0) {
		return { ok: false, message: l10n.t('No tested update is available. Nothing was changed.') };
	}
	if (downloaded !== undefined && compareVersions(release.version, downloaded) === 0) {
		return { ok: true, restart: true, message: l10n.t('Memory engine {0} is already downloaded. Restart the engine to use it.', downloaded) };
	}

	const current = currentVersion ?? l10n.t('an unknown version');
	const agreed = await confirm(
		l10n.t('Memory engine {0} is available (you have {1}). It will be downloaded into your profile and used after you restart PiCode. The store is not touched.', release.version, current)
	);
	if (!agreed) {
		return { ok: false, message: l10n.t('Update cancelled.') };
	}

	const tempRoot = path.join(os.tmpdir(), `picode-engram-update-${Date.now()}`);
	fs.mkdirSync(tempRoot, { recursive: true });
	try {
		// Both downloads are named by the release and opened only from GitHub's own hosts.
		const downloadUrl = githubDownload(release.url);
		const checksumsUrl = githubDownload(release.checksumsUrl);
		if (downloadUrl === undefined || checksumsUrl === undefined) {
			return { ok: false, message: l10n.t('The release named a download this product does not fetch. Nothing was changed.') };
		}
		progress(`Downloading ${release.asset}…`);
		const archivePath = path.join(tempRoot, release.asset);
		const response = await fetch(downloadUrl, { signal: AbortSignal.timeout(120_000) });
		if (!response.ok || response.body === null) {
			return { ok: false, message: l10n.t('The download failed. Nothing was changed.') };
		}
		const { pipeline } = await import('node:stream/promises');
		const { createWriteStream } = await import('node:fs');
		// SAFETY: undici's body is a web ReadableStream; `pipeline` accepts any async iterable of
		// chunks on this Node version, and the two typings are deliberately unrelated.
		await pipeline(response.body as unknown as NodeJS.ReadableStream, createWriteStream(archivePath));

		progress('Verifying the download…');
		const checksumsResponse = await fetch(checksumsUrl, { signal: AbortSignal.timeout(30_000) });
		if (!checksumsResponse.ok) {
			return { ok: false, message: l10n.t('The checksums could not be fetched. Nothing was changed.') };
		}
		const checksums = parseChecksums(await checksumsResponse.text());
		const expected = checksums.get(release.asset);
		if (expected === undefined || sha256File(archivePath) !== expected) {
			return { ok: false, message: l10n.t('The download did not match its checksum. Nothing was changed.') };
		}

		progress('Extracting…');
		const extractDir = path.join(tempRoot, 'extracted');
		fs.mkdirSync(extractDir, { recursive: true });
		if (process.platform === 'win32') {
			const ps = spawnSync('powershell', ['-NoProfile', '-Command', `Expand-Archive -Path '${archivePath}' -DestinationPath '${extractDir}' -Force`], { encoding: 'utf8', timeout: 120_000, windowsHide: true });
			if (ps.status !== 0) {
				const native = (ps.stderr ?? '').trim() || l10n.t('unknown error');
				return { ok: false, message: l10n.t('Extraction failed: {0}. Nothing was changed.', native) };
			}
		} else {
			const tar = spawnSync('tar', ['-xf', archivePath, '-C', extractDir], { encoding: 'utf8', timeout: 120_000 });
			if (tar.status !== 0) {
				const native = (tar.stderr ?? '').trim() || l10n.t('unknown error');
				return { ok: false, message: l10n.t('Extraction failed: {0}. Nothing was changed.', native) };
			}
		}

		// Find the binary wherever the archive put it.
		let found: string | undefined;
		function walk(dir: string): void {
			if (found !== undefined) {
				return;
			}
			for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
				const full = path.join(dir, entry.name);
				if (entry.isDirectory()) {
					walk(full);
				} else if (entry.name.toLowerCase() === engramBinaryName().toLowerCase()) {
					found = full;
				}
			}
		}
		walk(extractDir);
		if (found === undefined) {
			return { ok: false, message: l10n.t('The archive did not contain the engine. Nothing was changed.') };
		}
		const newVersion = probeEngineVersion(found);
		if (newVersion === undefined || newVersion !== release.version) {
			return { ok: false, message: l10n.t('The downloaded engine did not report the expected version. Nothing was changed.') };
		}
		const downloadedEngine = found;

		progress('Installing…');
		const targetDir = userEngineDir(home);
		const target = userEngineBinary(home);
		fs.mkdirSync(targetDir, { recursive: true });
		const backup = `${target}.bak`;
		const marker = path.join(targetDir, ENGRAM_VERSION_FILE);
		const currentBinary = process.env['ENGRAM_BIN'];
		if (currentBinary === undefined || currentVersion === undefined) {
			return { ok: false, message: l10n.t('Package {0} could not be updated.', 'memory engine') };
		}
		return await withRecoveryLock(options.profileDir, async () => {
		const markerBefore = fs.existsSync(marker) ? fs.readFileSync(marker) : undefined;
		try {
			// What an earlier update left behind must not block this one, once the engine in use answers.
			if (probeEngineVersion(currentBinary) === currentVersion) { await supersedeEngineRecovery(options.profileDir); }
			// With a recovery still open the copy is part of it, and `beginEngineRecovery` refuses.
			if (!fs.existsSync(path.join(options.profileDir, 'engine-recovery'))) { clearOldBackups(backup); }
			await beginEngineRecovery(options.profileDir, currentBinary, target, currentVersion, release.version);
		} catch (error) { progress(`Could not create engine backup: ${String(error)}`); return { ok: false, message: l10n.t('Package {0} could not be updated.', 'memory engine') }; }
		let hadBackup = false;
		let installing = false;
		try {
			if (fs.existsSync(target)) { fs.renameSync(target, backup); hadBackup = true; }
			installing = true;
			fs.copyFileSync(downloadedEngine, target);
			// On Windows the copied file keeps its mode; make it executable where that matters.
			fs.chmodSync(target, 0o755);
			if (probeEngineVersion(target) !== release.version) { throw new Error('The installed engine did not answer'); }
			fs.writeFileSync(marker, `${release.version}\n`);
			await sealEngineRecovery(options.profileDir, target);
		} catch (error) {
			try {
				if (installing && fs.existsSync(target)) { fs.renameSync(target, `${target}.failed-${Date.now()}`); }
				if (hadBackup) { fs.renameSync(backup, target); }
				if (markerBefore !== undefined) { fs.writeFileSync(marker, markerBefore); }
				else if (fs.existsSync(marker)) { fs.renameSync(marker, `${marker}.failed-${Date.now()}`); }
				await abandonRestoredEngineRecovery(options.profileDir, target);
			} catch (restoreError) { progress(`Could not restore the previous engine: ${String(restoreError)}`); }
			progress(`Could not install the engine: ${String(error)}`);
			return { ok: false, message: l10n.t('Package {0} could not be updated.', 'memory engine') };
		}
		if (hadBackup) {
			try { fs.rmSync(backup, { force: true }); } catch { /* leave it; harmless */ }
		}

		return {
			ok: true,
			restart: true,
			message: l10n.t('Memory engine {0} is installed. Restart the engine to use it.', release.version),
		};
		}, target).catch(error => {
			progress(`Could not lock engine recovery: ${String(error)}`);
			return { ok: false, message: l10n.t('Package {0} could not be updated.', 'memory engine') };
		});
	} finally {
		try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch { /* best effort */ }
	}
}
