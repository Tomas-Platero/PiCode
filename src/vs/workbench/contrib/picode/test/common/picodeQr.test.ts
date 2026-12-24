/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { encodeQr, QR_MAX_BYTES } from '../../../../../base/common/picodeQr.js';

/**
 * The fingerprints below were taken from the `qrcode` package (byte mode, level M) for the same
 * texts: the encoder here has to produce exactly the same modules, mask included. A separate
 * run compared all 81 combinations of 9 texts with every mask; these keep the check without the package.
 */
const FIXTURES: readonly { text: string; version: number; mask: number; sha: string }[] = [
	{ text: 'hello world', version: 1, mask: 2, sha: '27e613a519a17e692be23cfa9a8f6e0797738fce3233b25320ebb75da993d5c6' },
	{ text: 'a'.repeat(15), version: 2, mask: 2, sha: '71d375639e15a146bf6fc8e121d1de6e3662bfeab2d913c57b893a2bc6227cfd' },
	{ text: 'x'.repeat(42), version: 3, mask: 0, sha: '2f67f6ea3e0c1f9745f83e2cc51ecb7b04b64ba2557a7298d1062e9a966b68bf' },
	{ text: 'picode://pair?host=192.168.100.100&port=8787&code=ABCDEFGHJK&fp=' + 'ab12'.repeat(16), version: 8, mask: 2, sha: 'ea4d003bad1a1e69c38d4b61990ac5877558d151aa2fa51fe664d06dba7ef11d' },
	{ text: 'w'.repeat(213), version: 10, mask: 4, sha: '748feb5b7327524ed211271bf89349e6b77100cb17279cf9b84b22f79860e3e4' },
	{ text: 'ñandú ✓ ' + 'q'.repeat(60), version: 5, mask: 0, sha: 'f5cf33fa154ac078d14e7459e8400c5321906ff0871feee50deff5b3a807cce4' },
];

const fingerprint = (rows: readonly (readonly boolean[])[]) => createHash('sha256').update(rows.map(row => row.map(dark => (dark ? '1' : '0')).join('') + '\n').join('')).digest('hex');

for (const fixture of FIXTURES) {
	test(`same modules as the reference encoder (${fixture.text.length} bytes, version ${fixture.version})`, () => {
		const qr = encodeQr(fixture.text);
		assert.equal(qr.version, fixture.version);
		assert.equal(qr.mask, fixture.mask);
		assert.equal(qr.size, 17 + 4 * fixture.version);
		assert.equal(fingerprint(qr.modules), fixture.sha);
	});
}

test('the corners carry the three finder patterns and the timing lines alternate', () => {
	const { modules, size } = encodeQr('hello world');
	for (const [top, left] of [[0, 0], [0, size - 7], [size - 7, 0]]) {
		for (let i = 0; i < 7; i++) {
			assert.ok(modules[top][left + i] && modules[top + 6][left + i] && modules[top + i][left] && modules[top + i][left + 6]);
		}
		assert.ok(modules[top + 3][left + 3]);
		assert.ok(!modules[top + 1][left + 1]);
	}
	for (let i = 8; i < size - 8; i++) {
		assert.equal(modules[6][i], i % 2 === 0);
		assert.equal(modules[i][6], i % 2 === 0);
	}
});

test('a text that does not fit is refused, and the limit is what the biggest version holds', () => {
	assert.equal(QR_MAX_BYTES, 213);
	assert.doesNotThrow(() => encodeQr('a'.repeat(QR_MAX_BYTES)));
	assert.throws(() => encodeQr('a'.repeat(QR_MAX_BYTES + 1)), /too long/);
});

test('the pairing link of a longest-case address still fits', () => {
	const link = 'picode://pair?host=255.255.255.255&port=65535&code=ABCDEFGHJK&fp=' + 'f'.repeat(64);
	assert.ok(new TextEncoder().encode(link).length <= QR_MAX_BYTES);
	assert.doesNotThrow(() => encodeQr(link));
});
