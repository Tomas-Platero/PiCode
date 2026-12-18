/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AuthService, DeviceStore, FailureThrottle, PairingCodes } from '../auth.js';
import { buildPairingUri, parsePairingUri } from '../pairingUri.js';

function tempStore() {
	const dir = mkdtempSync(join(tmpdir(), 'auth-test-'));
	const path = join(dir, 'devices.json');
	return { path, store: new DeviceStore(path), cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

test('a pairing code works once', () => {
	const codes = new PairingCodes();
	const { code } = codes.issue();
	assert.equal(codes.consume(code), true);
	assert.equal(codes.consume(code), false);
});

test('a pairing code expires', () => {
	let now = 1_000;
	const codes = new PairingCodes(() => now);
	const { code } = codes.issue(120_000);
	now += 120_001;
	assert.equal(codes.consume(code), false);
});

test('pairing codes are case/whitespace tolerant but otherwise exact', () => {
	const codes = new PairingCodes();
	const { code } = codes.issue();
	assert.equal(codes.consume(code.slice(0, -1) + '#'), false);
	assert.equal(codes.consume(` ${code.toLowerCase()} `), true);
});

test('issued codes are 10 chars from the unambiguous alphabet and differ', () => {
	const codes = new PairingCodes();
	const a = codes.issue().code;
	const b = codes.issue().code;
	assert.match(a, /^[A-HJKMNP-TV-Z2-9]{10}$/);
	assert.notEqual(a, b);
});

test('pair() issues a token that authenticates; the token is not stored in clear', () => {
	const { path, store, cleanup } = tempStore();
	const auth = new AuthService({ store });
	const { code } = auth.codes.issue();
	const paired = auth.pair(code, 'Pixel', '1.1.1.1');
	assert.ok(paired.ok);
	const { deviceId, token } = paired.value;

	assert.deepEqual(auth.authenticate(deviceId, token, '1.1.1.1'), { ok: true, value: { deviceId } });
	assert.equal(readFileSync(path, 'utf8').includes(token), false);
	assert.deepEqual(auth.authenticate(deviceId, token + 'x', '1.1.1.1'), { ok: false, reason: 'invalid' });
	assert.deepEqual(auth.authenticate('nope', token, '1.1.1.1'), { ok: false, reason: 'invalid' });
	cleanup();
});

test('a wrong code never creates a device', () => {
	const { store, cleanup } = tempStore();
	const auth = new AuthService({ store });
	auth.codes.issue();
	assert.deepEqual(auth.pair('WRONGCODE1', 'x', '1.1.1.1'), { ok: false, reason: 'invalid' });
	assert.equal(store.list().length, 0);
	cleanup();
});

test('revoking a device invalidates its token and active status', () => {
	const { store, cleanup } = tempStore();
	const auth = new AuthService({ store });
	const paired = auth.pair(auth.codes.issue().code, 'Pixel', 'ip');
	assert.ok(paired.ok);
	const { deviceId, token } = paired.value;
	assert.equal(auth.isActive(deviceId), true);
	assert.equal(store.revoke(deviceId), true);
	assert.equal(auth.isActive(deviceId), false);
	assert.equal(auth.authenticate(deviceId, token, 'ip').ok, false);
	assert.equal(store.revoke(deviceId), false);
	cleanup();
});

test('throttle blocks an address after 5 failures, even for a correct credential', () => {
	const { store, cleanup } = tempStore();
	let now = 0;
	const auth = new AuthService({
		store,
		codes: new PairingCodes(() => now),
		throttle: new FailureThrottle(5, 60_000, () => now),
	});
	for (let i = 0; i < 5; i++) assert.deepEqual(auth.pair('BAD', 'x', '9.9.9.9'), { ok: false, reason: 'invalid' });
	const { code } = auth.codes.issue();
	assert.deepEqual(auth.pair(code, 'x', '9.9.9.9'), { ok: false, reason: 'throttled' });
	// another address is unaffected, and the block lifts after the window
	assert.equal(auth.pair(code, 'x', '8.8.8.8').ok, true);
	now += 60_001;
	assert.equal(auth.pair(auth.codes.issue().code, 'x', '9.9.9.9').ok, true);
	cleanup();
});

test('pairing URI round-trips and rejects malformed input', () => {
	const payload = { host: '100.64.0.7', port: 8787, code: 'ABCDEFGHJK', fingerprint: 'AA:BB'.padEnd(95, '0') };
	const fp = 'ab'.repeat(32);
	const uri = buildPairingUri({ ...payload, fingerprint: fp.toUpperCase() });
	assert.deepEqual(parsePairingUri(uri), { host: '100.64.0.7', port: 8787, code: 'ABCDEFGHJK', fingerprint: fp });
	assert.equal(parsePairingUri('https://pair?host=a'), null);
	assert.equal(parsePairingUri('picode://pair?host=a&port=0&code=c&fp=' + fp), null);
	assert.equal(parsePairingUri('picode://pair?host=a&port=1&code=c&fp=zz'), null);
	assert.equal(parsePairingUri('not a uri'), null);
});
