/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DeviceActivity } from '../deviceActivity.js';

function withDir(run: (dir: string) => void): void {
	const dir = mkdtempSync(join(tmpdir(), 'picode-activity-'));
	try {
		run(dir);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

test('a device that never connected has no last seen and is not connected', () => withDir(dir => {
	const activity = new DeviceActivity(join(dir, 'lastseen.json'));
	assert.deepEqual(activity.view('d1'), { lastSeen: null, connected: false });
}));

test('connected until its last connection ends, and last seen is when that happened', () => withDir(dir => {
	let now = 1000;
	const activity = new DeviceActivity(join(dir, 'lastseen.json'), () => now);
	activity.connected('d1');
	now = 2000;
	activity.connected('d1');
	now = 3000;
	activity.disconnected('d1');
	assert.deepEqual(activity.view('d1'), { lastSeen: 3000, connected: true });
	now = 4000;
	activity.disconnected('d1');
	assert.deepEqual(activity.view('d1'), { lastSeen: 4000, connected: false });
}));

test('timestamps survive a restart and the file holds nothing else', () => withDir(dir => {
	const file = join(dir, 'lastseen.json');
	const first = new DeviceActivity(file, () => 5000);
	first.connected('d1');
	first.disconnected('d1');
	first.flush();
	assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { version: 1, lastSeen: { d1: 5000 } });
	assert.equal(new DeviceActivity(file).view('d1').lastSeen, 5000);
}));

test('nothing is written when nothing changed', () => withDir(dir => {
	const file = join(dir, 'lastseen.json');
	new DeviceActivity(file).flush();
	assert.equal(existsSync(file), false);
}));

test('a revoked device is forgotten, in memory and on disk', () => withDir(dir => {
	const file = join(dir, 'lastseen.json');
	const activity = new DeviceActivity(file, () => 7);
	activity.connected('d1');
	activity.forget('d1');
	activity.flush();
	assert.deepEqual(activity.view('d1'), { lastSeen: null, connected: false });
	assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).lastSeen, {});
}));

test('a damaged file only loses timestamps', () => withDir(dir => {
	const file = join(dir, 'lastseen.json');
	writeFileSync(file, '{not json');
	assert.equal(new DeviceActivity(file).view('d1').lastSeen, null);
	writeFileSync(file, JSON.stringify({ version: 1, lastSeen: { d1: 'x', d2: 9 } }));
	const activity = new DeviceActivity(file);
	assert.equal(activity.view('d1').lastSeen, null);
	assert.equal(activity.view('d2').lastSeen, 9);
}));
