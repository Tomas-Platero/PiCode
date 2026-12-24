/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatCountdown, groupedFingerprint, hostOfPairingLink, isLoopbackHost, shortFingerprint } from '../../common/picodeMobilePairingFormat.js';
import { encodeQr, qrToSvg } from '../../../../../base/common/picodeQr.js';

test('the countdown reads minutes and seconds and never goes below zero', () => {
	assert.equal(formatCountdown(120_000), '2:00');
	assert.equal(formatCountdown(112_400), '1:53');
	assert.equal(formatCountdown(59_001), '1:00');
	assert.equal(formatCountdown(0), '0:00');
	assert.equal(formatCountdown(-5000), '0:00');
});

test('the fingerprint is shown in groups, short or whole', () => {
	const fp = '3f2a9c4107deb812' + '00ff'.repeat(12);
	assert.equal(shortFingerprint(fp), '3F2A 9C41 07DE B812');
	assert.equal(groupedFingerprint('3f2a9c41'), '3F2A 9C41');
	assert.equal(shortFingerprint('xyz'), '');
});

test('the host comes out of the pairing link; anything else has none', () => {
	assert.equal(hostOfPairingLink('picode://pair?host=192.168.1.20&port=8787&code=ABCDEFGHJK&fp=ab'), '192.168.1.20');
	assert.equal(hostOfPairingLink('https://example.com/?host=1.2.3.4'), undefined);
	assert.equal(hostOfPairingLink('picode://auth?host=1.2.3.4'), undefined);
});

test('a link to this computer itself is told apart from one a phone can use', () => {
	for (const host of ['127.0.0.1', '127.1.2.3', 'localhost', '::1']) {
		assert.ok(isLoopbackHost(host), host);
	}
	for (const host of ['192.168.1.20', '100.90.1.2', undefined]) {
		assert.ok(!isLoopbackHost(host), String(host));
	}
});

test('the QR becomes one path inside a square that includes the quiet zone', () => {
	const qr = encodeQr('hello world');
	const svg = qrToSvg(qr);
	assert.equal(svg.size, qr.size + 8);
	const dark = qr.modules.flat().filter(Boolean).length;
	assert.equal((svg.path.match(/M/g) ?? []).length, dark);
	assert.ok(svg.path.startsWith('M'));
});
