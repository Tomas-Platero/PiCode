/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The Electron half of the move to the single stable channel (the plain half, and why, is in
 * `picodeChannelMove.ts`).
 *  - `importRetiredChannelsAtStartup`: stable, before any storage opens, brings in what a
 *    retired channel left on this machine.
 *  - `moveToStable`: the bridge (a beta or experimental build) downloads stable's signed setup,
 *    tells stable where its data is, installs it, starts it and quits.
 */

import { app, net } from 'electron';
import { spawn, execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import { isWindows } from '../../base/common/platform.js';
import { ILogger, ILogService } from '../../platform/log/common/log.js';
import { IProductService } from '../../platform/product/common/productService.js';
import { IEnvironmentMainService } from '../../platform/environment/electron-main/environmentMainService.js';
import { verifyUpdateSignature } from '../../platform/update/node/updateSignature.js';
import { distributionRootOf } from './picodeOnboarding.js';
import { channelSources, IChannelData, IChannelMoved, IMachinePaths, importChannels, RETIRED_CHANNELS, takeMovedNote, stableFeedUrl, writeHandoff } from './picodeChannelMove.js';

/** Stable's user-setup AppIds (product.json), the identity its uninstall entry is filed under. */
const STABLE_USER_APP_IDS: Record<string, string> = {
	x64: '{2E1F05D1-C245-4562-81EE-28188DB6FD17}',
	arm64: '{57FD70A5-1B8D-4875-9F40-C5553F094828}',
};

function machinePaths(): IMachinePaths {
	const home = homedir();
	return {
		appData: process.env['APPDATA'] ?? join(home, 'AppData', 'Roaming'),
		localAppData: process.env['LOCALAPPDATA'] ?? join(home, 'AppData', 'Local'),
		home,
	};
}

/** The pi profile of this install: the same rule as the connector's `internalProfileDir`. */
function piProfileDirOf(environmentMainService: IEnvironmentMainService): string {
	const portable = process.env['VSCODE_PORTABLE'];
	return join(portable !== undefined && portable.length > 0 ? portable : join(distributionRootOf(environmentMainService), 'data'), 'pi-agent');
}

function isRunning(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

/** Waits for `stillRunning` to turn false, up to `timeoutMs`; answers whether it did. */
async function waitUntilClosed(stillRunning: () => boolean, timeoutMs = 20_000): Promise<boolean> {
	const deadline = Date.now() + timeoutMs;
	while (stillRunning()) {
		if (Date.now() > deadline) {
			return false;
		}
		await new Promise(resolve => setTimeout(resolve, 250));
	}
	return true;
}

/**
 * Stable's first start after a retired channel: copy what it left here. Never throws; a
 * failure leaves stable as it was and is tried again on the next start.
 */
export async function importRetiredChannelsAtStartup(productService: IProductService, environmentMainService: IEnvironmentMainService, logService: ILogger): Promise<void> {
	if (!isWindows || productService.quality !== 'stable' || productService.picodeLocalBuild || productService.nameShort !== 'PiCode') {
		return;
	}
	try {
		const userDataDir = environmentMainService.userDataPath;
		const sources = channelSources(userDataDir, machinePaths());
		if (sources.length === 0) {
			return;
		}
		const mutex = await import('@vscode/windows-mutex').catch(() => undefined);
		const ready: IChannelData[] = [];
		for (const source of sources) {
			const channel = RETIRED_CHANNELS.find(candidate => candidate.nameShort === source.name);
			const closed = await waitUntilClosed(() =>
				(source.pid !== undefined && isRunning(source.pid)) || (channel !== undefined && mutex?.isActive(channel.slug) === true));
			if (closed) {
				ready.push(source);
			} else {
				logService.warn(`picode: ${source.name} is still open; its settings come over next time`);
			}
		}
		const result = importChannels({ userDataDir, extensionsDir: environmentMainService.extensionsPath, piProfileDir: piProfileDirOf(environmentMainService) }, ready);
		if (result.imported.length > 0) {
			logService.info(`picode: brought over ${result.imported.join(', ')}`);
		}
	} catch (error) {
		logService.error('picode: could not bring over the previous PiCode', error);
	}
}

let lastMoved: IChannelMoved | undefined;

/** What stable tells the user once after an import; `undefined` every other time. */
export function takeChannelMoved(environmentMainService: IEnvironmentMainService): IChannelMoved | undefined {
	lastMoved = takeMovedNote(environmentMainService.userDataPath) ?? lastMoved;
	return lastMoved ? { from: lastMoved.from, uninstaller: lastMoved.uninstaller } : undefined;
}

/** Runs the uninstaller of the install stable came from: only the one the import recorded. */
export function uninstallRetiredChannel(): boolean {
	const uninstaller = lastMoved?.uninstaller;
	if (!isWindows || !uninstaller || !existsSync(uninstaller) || !RETIRED_CHANNELS.some(channel => uninstaller.includes(channel.nameShort))) {
		return false;
	}
	spawn(uninstaller, [], { detached: true, stdio: 'ignore' }).unref();
	lastMoved = undefined;
	return true;
}

export type MoveResult = 'started' | 'unsupported' | 'offline' | 'failed';

async function download(url: string, file: string): Promise<string> {
	const response = await net.fetch(url);
	if (!response.ok || !response.body) {
		throw new Error(`download failed: ${response.status}`);
	}
	const hash = createHash('sha256');
	const body = Readable.fromWeb(response.body as unknown as WebReadableStream<Uint8Array>);
	body.on('data', chunk => hash.update(chunk));
	await pipeline(body, createWriteStream(file));
	return hash.digest('hex');
}

function regQuery(key: string, value: string): Promise<string | undefined> {
	return new Promise(resolve => {
		execFile('reg.exe', ['query', key, '/v', value], { windowsHide: true }, (error, stdout) => {
			const match = error ? undefined : new RegExp(`${value}\\s+REG_\\w+\\s+(.+)`).exec(stdout);
			resolve(match?.[1].trim());
		});
	});
}

/** Where the stable setup put PiCode: its uninstall entry says, the default folder otherwise. */
async function stableExecutable(): Promise<string> {
	const appId = STABLE_USER_APP_IDS[process.arch];
	const location = appId ? await regQuery(`HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${appId}_is1`, 'InstallLocation') : undefined;
	const folder = location?.replace(/[\\/]+$/, '') || join(machinePaths().localAppData, 'Programs', 'PiCode');
	return join(folder, 'PiCode.exe');
}

/**
 * The bridge: download stable's setup from its signed feed, leave the hand-off, install it,
 * start it and quit. Resolves only when something went wrong (on success the app quits).
 */
export async function moveToStable(productService: IProductService, environmentMainService: IEnvironmentMainService, logService: ILogService): Promise<MoveResult> {
	const feed = productService.updateUrl ? stableFeedUrl(productService.updateUrl, process.arch) : undefined;
	const publicKey = productService.hotfixPublicKey;
	if (!isWindows || !feed || !publicKey) {
		return 'unsupported';
	}

	let update: { url?: string; version?: string; productVersion?: string; picodeVersion?: string; sha256hash?: string; signature?: string };
	try {
		const response = await net.fetch(feed.url, { cache: 'no-store' });
		update = await response.json();
	} catch (error) {
		logService.error('picode: could not read the stable feed', error);
		return 'offline';
	}
	if (!update?.url || !verifyUpdateSignature(update, feed.feedPath, publicKey)) {
		logService.error('picode: the stable feed is not signed by PiCode; not installing it');
		return 'failed';
	}

	const folder = await mkdtemp(join(tmpdir(), 'picode-move-'));
	try {
		const setup = join(folder, 'PiCodeSetup.exe');
		let hash: string;
		try {
			hash = await download(update.url, setup);
		} catch (error) {
			logService.error('picode: could not download PiCode', error);
			return 'offline';
		}
		if (hash !== update.sha256hash?.toLowerCase()) {
			logService.error('picode: the downloaded setup does not match the signed feed');
			return 'failed';
		}

		const distributionRoot = distributionRootOf(environmentMainService);
		writeHandoff(join(machinePaths().appData, 'PiCode'), {
			name: productService.nameShort,
			userDataDir: environmentMainService.userDataPath,
			extensionsDir: environmentMainService.extensionsPath,
			piProfileDir: piProfileDirOf(environmentMainService),
			installDir: productService.target === 'user' ? distributionRoot : undefined,
			pid: process.pid,
		});

		const exitCode = await new Promise<number | null>(resolve => {
			const child = spawn(setup, ['/verysilent', '/norestart', '/mergetasks=!runcode'], { stdio: 'ignore', windowsHide: true });
			child.once('error', () => resolve(-1));
			child.once('exit', code => resolve(code));
		});
		const executable = await stableExecutable();
		if (exitCode !== 0 || !existsSync(executable)) {
			logService.error(`picode: the PiCode setup did not finish (exit ${exitCode})`);
			return 'failed';
		}

		spawn(executable, [], { detached: true, stdio: 'ignore' }).unref();
		logService.info('picode: PiCode is installed; closing this copy so it can take over');
		app.quit();
		return 'started';
	} finally {
		rm(folder, { recursive: true, force: true }).catch(() => { /* a leftover temp folder is harmless */ });
	}
}
