/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { childConfigFor, mobileStateDir, piCliPath } from '../settings.js';

const paths = { distributionRoot: 'C:\\PiCode', execPath: 'C:\\PiCode\\PiCode.exe', profileDir: 'C:\\PiCode\\data\\pi-agent', userDataPath: 'C:\\Users\\a\\AppData\\Roaming\\PiCode' };
const on = { enabled: true, host: '127.0.0.1', port: 8787, folders: ['C:\\work'] };

test('with the feature off nothing is configured, so nothing starts', () => {
	assert.equal(childConfigFor({ ...on, enabled: false }, paths), undefined);
});

test('the default settings are not enough to start: a phone needs a folder', () => {
	const result = childConfigFor({ ...on, folders: [] }, paths);
	assert.ok(result && 'problem' in result);
});

test('a wildcard address in the settings never reaches the child', () => {
	for (const host of ['0.0.0.0', '::']) {
		const result = childConfigFor({ ...on, host }, paths);
		assert.ok(result && 'problem' in result, host);
	}
});

test('the child gets PiCode\'s own pi and a state folder outside the pi profile', () => {
	const result = childConfigFor(on, paths);
	assert.ok(result && !('problem' in result));
	assert.equal(result.cliPath, piCliPath(paths.distributionRoot));
	assert.equal(result.profileDir, paths.profileDir);
	assert.equal(result.stateDir, join(paths.userDataPath, 'mobile'));
	assert.ok(!result.stateDir.startsWith(paths.profileDir), 'devices and certificate are never part of the synced profile');
	assert.equal(mobileStateDir(paths.userDataPath), result.stateDir);
});
