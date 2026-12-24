/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isInstalledByPerson, serverWithCwd } from '../../common/picodePluginsData.js';

test('only what the person installed here reaches the agent', () => {
	const locations = { 'C:\\plugins\\mine': true, '~/own': true, 'C:\\plugins\\off': false, 'relative/one': true };
	const has = (folder: string, listed = false) => isInstalledByPerson(folder, listed, locations, 'C:\\Users\\me', true);
	assert.equal(has('c:\\plugins\\mine'), true);
	assert.equal(has('C:\\Users\\me\\own'), true);
	assert.equal(has('C:\\anywhere', true), true);
	assert.equal(has('C:\\plugins\\off'), false);
	assert.equal(has('C:\\repo\\relative\\one'), false);
	assert.equal(has('C:\\Users\\me\\.copilot\\installed-plugins\\a\\b'), false);
});

test('a server without its own folder keeps the plugin\'s', () => {
	assert.deepEqual(serverWithCwd({ command: 'node', cwd: undefined }, 'C:\\p'), { command: 'node', cwd: 'C:\\p' });
	assert.deepEqual(serverWithCwd({ command: 'node', cwd: 'C:\\q' }, 'C:\\p'), { command: 'node', cwd: 'C:\\q' });
});
