/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Stable brings in what a retired beta or experimental install left on this machine
 * (`picodeChannelMove.ts`, docs/UN-CANAL.md).
 *
 * It runs from `src/main.ts` right after the user data folder is set and before the app is
 * ready, synchronously, because Chromium reads that folder's `Local State` (which holds the key
 * the account and connector secrets are encrypted with) while it starts: copied any later, the
 * old key would be overwritten and the copied secrets would never decrypt. Plain Node only, so
 * the bootstrap bundle stays small. Never throws.
 */

import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import type { IProductConfiguration } from '../../base/common/product.js';
import { runImport } from './picodeChannelMove.js';
import { adoptParkedData, restoreParkedData } from './picodeParkedData.js';

function isRunning(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

const sleeper = new Int32Array(new SharedArrayBuffer(4));

/** Puts back what an interrupted update set aside, in the install's update or `data` folder. Never throws. */
export function restoreParkedDataEarly(portableDataPath: string | undefined, setupRunning: () => boolean | undefined): void {
	if (process.platform === 'win32') {
		const dataDir = portableDataPath ?? join(dirname(process.execPath), 'data');
		const log = (message: string) => console.log(`[picode] ${message}`);
		adoptParkedData(dataDir, setupRunning, log);
		restoreParkedData(dataDir, log);
	}
}

export function importRetiredChannelsEarly(product: Partial<IProductConfiguration>, userDataDir: string, portableDataPath: string | undefined, extensionsDirArg: string | undefined): void {
	if (process.platform !== 'win32' || product.quality !== 'stable' || product.picodeLocalBuild || product.nameShort !== 'PiCode') {
		return;
	}
	try {
		const home = homedir();
		const extensionsDir = extensionsDirArg
			?? (portableDataPath ? join(portableDataPath, 'extensions') : join(home, product.dataFolderName ?? '.picode', 'extensions'));
		// The same rule as the connector's `internalProfileDir`: the portable data folder, or the
		// install's own `data` folder.
		const piProfileDir = join(portableDataPath ?? join(dirname(process.execPath), 'data'), 'pi-agent');
		const result = runImport({ userDataDir, extensionsDir, piProfileDir }, {
			appData: process.env['APPDATA'] ?? join(home, 'AppData', 'Roaming'),
			localAppData: process.env['LOCALAPPDATA'] ?? join(home, 'AppData', 'Local'),
			home,
		}, {
			isRunning,
			sleep: ms => Atomics.wait(sleeper, 0, 0, ms),
			log: message => console.log(`[picode] ${message}`),
		});
		if (result.imported.length > 0) {
			console.log(`[picode] brought over ${result.imported.join(', ')}`);
		}
	} catch (error) {
		console.error('[picode] could not bring over the previous PiCode', error);
	}
}
