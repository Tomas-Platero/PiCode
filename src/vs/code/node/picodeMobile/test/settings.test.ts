/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { childConfigFor, mobileStateDir, piCliPath } from '../settings.js';
import { isRelayIdentity, newRelayIdentity, relayHostProblem } from '../relayIdentity.js';
import { startConfigProblem } from '../childProtocol.js';

const paths = { distributionRoot: 'C:\\PiCode', execPath: 'C:\\PiCode\\PiCode.exe', profileDir: 'C:\\PiCode\\data\\pi-agent', userDataPath: 'C:\\Users\\a\\AppData\\Roaming\\PiCode' };
const on = { enabled: true, host: '127.0.0.1', port: 8787, folders: ['C:\\work'], relayEnabled: false, relayHost: '', relayRequireFreshKey: false };
const environment = {
	addresses: [{ address: '127.0.0.1', kind: 'this-computer' as const, label: 'This computer only', exposed: false, interfaceName: 'lo' }],
	folderRules: { homeDir: 'C:\\Users\\a', systemDirs: ['C:\\Windows'], privateDirs: ['C:\\Users\\a\\AppData'], isDirectory: () => true },
};

test('with the feature off nothing is configured, so nothing starts', () => {
	assert.equal(childConfigFor({ ...on, enabled: false }, paths, environment), undefined);
});

test('the default settings are not enough to start: a phone needs a folder', () => {
	const result = childConfigFor({ ...on, folders: [] }, paths, environment);
	assert.ok(result && 'problem' in result);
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
	assert.equal(result.cliPath, piCliPath(paths.distributionRoot));
	assert.equal(result.profileDir, paths.profileDir);
	assert.equal(result.stateDir, join(paths.userDataPath, 'mobile'));
	assert.ok(!result.stateDir.startsWith(paths.profileDir), 'devices and certificate are never part of the synced profile');
	assert.equal(mobileStateDir(paths.userDataPath), result.stateDir);
});

test('an address this computer no longer has stops the start, with a reason', () => {
	const result = childConfigFor({ ...on, host: '192.168.1.99' }, paths, environment);
	assert.ok(result && 'problem' in result);
});

test('one folder that may not be shared stops the start and is named', () => {
	const result = childConfigFor({ ...on, folders: ['C:\\work', 'C:\\Windows'] }, paths, environment);
	assert.ok(result && 'problem' in result);
	assert.match(result.problem, /C:\\Windows/);
});

test('the relay stays out of the config unless it is on, and needs a valid address and saved keys', () => {
	const identity = newRelayIdentity();
	const off = childConfigFor(on, paths, environment, identity);
	assert.ok(off && !('problem' in off) && off.relay === undefined);
	const noHost = childConfigFor({ ...on, relayEnabled: true }, paths, environment, identity);
	assert.ok(noHost && 'problem' in noHost);
	const noKeys = childConfigFor({ ...on, relayEnabled: true, relayHost: 'relay.example.workers.dev' }, paths, environment);
	assert.ok(noKeys && 'problem' in noKeys, 'without the secure store the relay does not start');
	const withRelay = childConfigFor({ ...on, relayEnabled: true, relayHost: ' Relay.Example.workers.dev ' }, paths, environment, identity);
	assert.ok(withRelay && !('problem' in withRelay));
	assert.deepEqual(withRelay.relay, { host: 'relay.example.workers.dev', ...identity });
	assert.equal(startConfigProblem(withRelay), undefined);
	assert.ok(startConfigProblem({ ...withRelay, relay: { ...withRelay.relay, key: 'short' } }));
});

test('relay addresses are plain names; only a local test relay may carry a port', () => {
	for (const good of ['picode-relay.me.workers.dev', 'relay.example.com', '127.0.0.1:8799', 'localhost:8799']) {
		assert.equal(relayHostProblem(good), undefined, good);
	}
	for (const bad of ['', 'https://relay.example.com', 'relay.example.com/path', 'relay', 'relay.example.com:8080', '10.0.0.5', 'a b.com', '127.0.0.1']) {
		assert.ok(relayHostProblem(bad), bad);
	}
});

test('each relay identity is new and long enough to be unguessable', () => {
	const a = newRelayIdentity();
	const b = newRelayIdentity();
	assert.ok(isRelayIdentity(a));
	assert.notEqual(a.room, b.room);
	assert.notEqual(a.key, b.key);
	assert.equal(a.key.length, 43);
	assert.ok(a.room.length >= 22 && a.hostSecret.length >= 32);
	assert.equal(isRelayIdentity({ ...a, key: 'x' }), false);
});
