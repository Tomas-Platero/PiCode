/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { DeviceStore } from '../auth.js';
import { syncDeviceStore } from '../../../../platform/userDataSync/node/pairedPhones.js';

let folder: string;
let path: string;
beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), 'picode-phones-'));
	path = join(folder, 'devices.json');
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

test('only names and dates leave, never ids or token hashes', () => {
	const store = new DeviceStore(path);
	const { device } = store.add('Pixel 9', 1000);
	const { tokenHash } = JSON.parse(readFileSync(path, 'utf8')).devices[0];
	const before = readFileSync(path, 'utf8');
	const phones = syncDeviceStore(path, []);
	assert.deepEqual(phones, [{ name: 'Pixel 9', pairedAt: 1000 }]);
	assert.ok(!JSON.stringify(phones).includes(device.id) && !JSON.stringify(phones).includes(tokenHash));
	assert.equal(readFileSync(path, 'utf8'), before);
});

test('an unpaired phone is refused by the bridge and the others still sign in', () => {
	const store = new DeviceStore(path);
	const lost = store.add('Lost phone', 1000);
	const kept = store.add('Pixel 9', 2000);
	assert.deepEqual(syncDeviceStore(path, [1000, 5555]), [{ name: 'Pixel 9', pairedAt: 2000 }]);
	assert.equal(store.verify(lost.device.id, lost.token), false);
	assert.equal(store.isActive(lost.device.id), false);
	assert.equal(store.verify(kept.device.id, kept.token), true);
});

test('no store means no phones; a damaged one says nothing and is left alone', () => {
	assert.deepEqual(syncDeviceStore(path, [1000]), []);
	for (const content of ['{ half', 'null', '{"version":2,"devices":[]}']) {
		writeFileSync(path, content);
		assert.equal(syncDeviceStore(path, [1000]), undefined);
		assert.equal(readFileSync(path, 'utf8'), content);
	}
});
