/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addressChoices, foldersToOffer, lastSeenSince, sameFiles, statusLook, withFolder, withoutFolder } from '../../common/picodeMobileState.js';

test('the status bar item is hidden while the feature is off and shows how it is doing otherwise', () => {
	assert.equal(statusLook(false, { kind: 'off' }), 'hidden');
	assert.equal(statusLook(true, { kind: 'off' }), 'working');
	assert.equal(statusLook(true, { kind: 'starting' }), 'working');
	assert.equal(statusLook(true, { kind: 'running', port: 8787, fingerprint: 'ab' }), 'ready');
	assert.equal(statusLook(true, { kind: 'error', reason: 'x' }), 'problem');
	// Switched off but still shutting down, or off with a problem that was reported: still say so.
	assert.equal(statusLook(false, { kind: 'error', reason: 'x' }), 'problem');
});

test('last seen reads as never, now, minutes, hours or days', () => {
	const now = 10_000_000_000;
	assert.deepEqual(lastSeenSince(now, null), { unit: 'never' });
	assert.deepEqual(lastSeenSince(now, now - 20_000), { unit: 'now' });
	assert.deepEqual(lastSeenSince(now, now + 5000), { unit: 'now' });
	assert.deepEqual(lastSeenSince(now, now - 5 * 60_000), { unit: 'minutes', count: 5 });
	assert.deepEqual(lastSeenSince(now, now - 3 * 3_600_000), { unit: 'hours', count: 3 });
	assert.deepEqual(lastSeenSince(now, now - 49 * 3_600_000), { unit: 'days', count: 2 });
});

test('the folder list never gets the same folder twice, whatever its case or ending', () => {
	assert.deepEqual(withFolder(['C:\\Work\\App'], 'c:\\work\\app\\'), ['C:\\Work\\App']);
	assert.deepEqual(withFolder(['C:\\Work\\App'], 'D:\\Other'), ['C:\\Work\\App', 'D:\\Other']);
	assert.deepEqual(withoutFolder(['C:\\Work\\App', 'D:\\Other'], 'c:\\work\\APP\\'), ['D:\\Other']);
	assert.deepEqual(foldersToOffer(['C:\\Work\\App', 'D:\\Other'], ['c:\\work\\app']), ['D:\\Other']);
});

test('the address that is set stays in the picker even when the computer lost it', () => {
	const offered = [{ address: '192.168.1.20', kind: 'local-network' as const, exposed: true }];
	assert.deepEqual(addressChoices(offered, '192.168.1.20').map(c => c.address), ['192.168.1.20']);
	const choices = addressChoices(offered, '100.90.0.5');
	assert.deepEqual(choices.map(c => [c.address, c.kind]), [['100.90.0.5', 'gone'], ['192.168.1.20', 'local-network']]);
});

test('two lists of held conversations are the same when they hold the same files in any order', () => {
	assert.ok(sameFiles(['a', 'b'], ['b', 'a']));
	assert.ok(sameFiles([], []));
	assert.ok(!sameFiles(['a'], ['a', 'b']));
	assert.ok(!sameFiles(['a', 'b'], ['a', 'c']));
});
