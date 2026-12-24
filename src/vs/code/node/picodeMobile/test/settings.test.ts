/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { childConfigFor, mobileStateDir, piCliPath } from '../settings.js';
import { startConfigProblem } from '../childProtocol.js';

const paths = { distributionRoot: 'C:\\PiCode', execPath: 'C:\\PiCode\\PiCode.exe', profileDir: 'C:\\PiCode\\data\\pi-agent', userDataPath: 'C:\\Users\\a\\AppData\\Roaming\\PiCode' };
const on = { enabled: true, host: '', port: 8787, folders: ['C:\\work'] };
const environment = {
	addresses: [{ address: '127.0.0.1', kind: 'this-computer' as const, label: 'This computer only', exposed: false, interfaceName: 'lo' }],
	folderRules: { homeDir: 'C:\\Users\\a', systemDirs: ['C:\\Windows'], privateDirs: ['C:\\Users\\a\\AppData'], isDirectory: () => true },
};
const withLocal = {
	...environment,
	addresses: [...environment.addresses, { address: '192.168.1.134', kind: 'local-network' as const, label: 'Local network', exposed: true, interfaceName: 'Ethernet' }],
};

test('with the feature off nothing is configured, so nothing starts', () => {
	assert.equal(childConfigFor({ ...on, enabled: false }, paths, environment), undefined);
});

test('with no folder open yet the bridge starts with none allowed, so a phone can be paired', () => {
	const result = childConfigFor({ ...on, folders: [] }, paths, environment);
	assert.ok(result && !('problem' in result));
	assert.deepEqual(result.roots, []);
});

test('a wildcard address in the settings never reaches the child', () => {
	for (const host of ['0.0.0.0', '::']) {
		const result = childConfigFor({ ...on, host }, paths, environment);
		assert.ok(result && 'problem' in result, host);
	}
});

test('the child gets PiCode\'s own pi and a state folder outside the pi profile', () => {
	const result = childConfigFor(on, paths, environment);
	assert.ok(result && !('problem' in result));
	assert.equal(result.host, '127.0.0.1', 'with no address chosen, the only one available is used');
	assert.equal(result.cliPath, piCliPath(paths.distributionRoot));
	assert.equal(result.profileDir, paths.profileDir);
	assert.equal(result.stateDir, join(paths.userDataPath, 'mobile'));
	assert.ok(!result.stateDir.startsWith(paths.profileDir), 'devices and certificate are never part of the synced profile');
	assert.equal(mobileStateDir(paths.userDataPath), result.stateDir);
});

test('with no address chosen the local network address is used by itself', () => {
	const result = childConfigFor(on, paths, withLocal);
	assert.ok(result && !('problem' in result));
	assert.equal(result.host, '192.168.1.134');
});

test('a chosen address is kept, and one that went away is replaced by the best one available now', () => {
	const kept = childConfigFor({ ...on, host: '192.168.1.134' }, paths, withLocal);
	assert.ok(kept && !('problem' in kept) && kept.host === '192.168.1.134');
	const gone = childConfigFor({ ...on, host: '192.168.1.99' }, paths, withLocal);
	assert.ok(gone && !('problem' in gone) && gone.host === '192.168.1.134');
});

test('one folder that may not be shared stops the start and is named', () => {
	const result = childConfigFor({ ...on, folders: ['C:\\work', 'C:\\Windows'] }, paths, environment);
	assert.ok(result && 'problem' in result);
	assert.match(result.problem, /C:\\Windows/);
});

test('shared phone settings travel normalized in the child config', () => {
	const result = childConfigFor({
		...on,
		defaultModel: ' omni/deepseek/deepseek-v4-flash ',
		defaultThinking: 'High',
		defaultPlan: true,
		voiceEnabled: false,
		voiceLanguage: 'es',
		voiceInterim: false,
	}, paths, environment);
	assert.ok(result && !('problem' in result));
	assert.deepEqual(result.shared, {
		defaultModel: 'omni/deepseek/deepseek-v4-flash',
		defaultThinking: 'high',
		defaultPlan: true,
		voice: { enabled: false, language: 'es', interim: false },
	});
	assert.equal(startConfigProblem(result), undefined);
	const defaults = childConfigFor(on, paths, environment);
	assert.ok(defaults && !('problem' in defaults));
	assert.deepEqual(defaults.shared, { defaultPlan: false, voice: { enabled: true, interim: true } });
	assert.ok(startConfigProblem({ ...result, shared: 'bad' }));
});

test('the away-from-home tunnel always starts with Remote Mobile', () => {
	const result = childConfigFor(on, paths, environment);
	assert.ok(result && !('problem' in result));
	assert.equal(result.tunnel, true);
	assert.equal(startConfigProblem(result), undefined);
	assert.ok(startConfigProblem({ ...result, tunnel: 'yes' }));
});
