/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { existsSync, readFileSync, renameSync, writeFileSync } from 'fs';
import type { IMachinePhone } from '../common/userDataSyncMachines.js';

const MAX_PHONES = 20;
const MAX_NAME_LENGTH = 80;

interface IStoredDevice {
	readonly name: string;
	readonly createdAt: number;
}

/**
 * Takes the phones paired at `unpair` out of the bridge's device store and returns the ones left.
 * Only names and pairing dates are returned: the store also holds each phone's id and token hash,
 * which never leave this computer. `undefined` means the store could not be read, which says
 * nothing about the phones; a store that could not be written throws, so the request stays pending.
 */
export function syncDeviceStore(path: string, unpair: readonly number[]): IMachinePhone[] | undefined {
	if (!existsSync(path)) {
		return [];
	}
	let store: { version?: unknown; devices?: unknown } | null;
	try {
		store = JSON.parse(readFileSync(path, 'utf8'));
	} catch {
		return undefined;
	}
	if (store?.version !== 1 || !Array.isArray(store.devices)) {
		return undefined;
	}
	const devices = store.devices.filter(device => !unpair.includes(device?.createdAt));
	if (devices.length !== store.devices.length) {
		// Read and written with nothing in between, to keep the window with the bridge (another
		// process, which writes the same way) as short as it can be. There is no lock.
		const temporary = `${path}.sync.tmp`;
		writeFileSync(temporary, JSON.stringify({ version: 1, devices }, null, 2), { mode: 0o600 });
		renameSync(temporary, path);
	}
	return devices
		.filter((device): device is IStoredDevice => typeof device?.name === 'string' && typeof device.createdAt === 'number')
		.slice(0, MAX_PHONES)
		.map(({ name, createdAt }) => ({ name: name.slice(0, MAX_NAME_LENGTH), pairedAt: createdAt }));
}
