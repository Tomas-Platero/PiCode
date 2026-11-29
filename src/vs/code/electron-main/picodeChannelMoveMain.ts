/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The Electron half of the move to the single stable channel (the plain half, and why, is in
 * `picodeChannelMove.ts`; stable's import runs from `picodeChannelImportEarly.ts`).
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
import { ILogService } from '../../platform/log/common/log.js';
import { IProductService } from '../../platform/product/common/productService.js';
import { IEnvironmentMainService } from '../../platform/environment/electron-main/environmentMainService.js';
import { verifyUpdateSignature } from '../../platform/update/node/updateSignature.js';
import { distributionRootOf } from './picodeOnboarding.js';
import { IChannelMoved, IMachinePaths, RETIRED_CHANNELS, takeMovedNote, stableFeedUrl, writeHandoff } from './picodeChannelMove.js';

/** The first stable that imports a retired copy's data at start-up. */
const MIN_STABLE_MAJOR = 3;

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

let lastMoved: IChannelMoved | undefined;

/** What stable tells the user once after an import (to the first window); `undefined` every other time. */
export function takeChannelMoved(environmentMainService: IEnvironmentMainService): IChannelMoved | undefined {
	const moved = takeMovedNote(environmentMainService.userDataPath);
	if (moved) {
		lastMoved = moved; // kept only for the uninstall button
	}
	return moved;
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

export type MoveResult = 'started' | 'unsupported' | 'not-ready' | 'offline' | 'stable-open' | 'failed';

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
	// Only a stable that brings this copy's data in (3.0.0 and later) may replace it; an older
	// one would leave the user's things behind. The version is part of what the feed signs.
	if (Number.parseInt(update.picodeVersion ?? '', 10) < MIN_STABLE_MAJOR || !update.picodeVersion) {
		logService.info(`picode: stable ${update.picodeVersion} cannot bring this copy's data yet; trying again later`);
		return 'not-ready';
	}

	// The setup refuses to run (with a system message box, even silent) while stable is open.
	const mutex = await import('@vscode/windows-mutex').catch(() => undefined);
	if (mutex?.isActive('picode')) {
		return 'stable-open';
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

		// Stable starts once this copy has closed its windows (and any "save changes?" has been
		// answered), so its import finds this copy's files finished, not half-written.
		app.once('will-quit', () => spawn(executable, [], { detached: true, stdio: 'ignore' }).unref());
		logService.info('picode: PiCode is installed; closing this copy so it can take over');
		app.quit();
		return 'started';
	} finally {
		rm(folder, { recursive: true, force: true }).catch(() => { /* a leftover temp folder is harmless */ });
	}
}
