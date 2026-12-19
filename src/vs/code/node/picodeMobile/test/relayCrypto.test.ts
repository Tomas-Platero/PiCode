/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import { createHash, createPrivateKey, createPublicKey, diffieHellman } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
	MessageAssembler, RelayOpener, RelaySealer, buildHostHello, createEphemeral, decodeRelayKey, deriveRelayKeys, encodeRelayKey,
	parsePhoneHello, splitMessage, CHUNK_AT_BYTES, RAW_CHUNK_BYTES,
} from '../relayCrypto.js';

// Copied from PiCode-mobile/docs/relay-test-vectors.json: both sides must reproduce it exactly.
const vectors = JSON.parse(readFileSync(new URL('./relay-test-vectors.json', import.meta.url), 'utf8'));
const b64 = (text: string) => Buffer.from(text, 'base64url');

test('the shared vectors: same keys and the same sealed frames, both ways', () => {
	const key = decodeRelayKey(vectors.key)!;
	const keys = deriveRelayKeys(key, b64(vectors.phoneNonce), b64(vectors.hostNonce));
	assert.equal(keys.phoneToHost.toString('base64url'), vectors.phoneToHostKey);
	assert.equal(keys.hostToPhone.toString('base64url'), vectors.hostToPhoneKey);
	const phone = new RelaySealer(keys.phoneToHost, vectors.room);
	for (const item of vectors.phoneToHost) {
		assert.equal(phone.seal(item.plain), item.frame);
	}
	const host = new RelaySealer(keys.hostToPhone, vectors.room);
	for (const item of vectors.hostToPhone) {
		assert.equal(host.seal(item.plain), item.frame);
	}
	const opener = new RelayOpener(keys.phoneToHost, vectors.room);
	for (const item of vectors.phoneToHost) {
		assert.equal(opener.open(item.frame).toString('utf8'), item.plain);
	}
});

function pair(shared?: Buffer) {
	const key = Buffer.alloc(32, 7);
	const k = deriveRelayKeys(key, Buffer.alloc(16, 1), Buffer.alloc(16, 2), shared);
	const room = 'room-abcdefghijklmnopqrstuv';
	return {
		phone: { seal: new RelaySealer(k.phoneToHost, room), open: new RelayOpener(k.hostToPhone, room) },
		host: { seal: new RelaySealer(k.hostToPhone, room), open: new RelayOpener(k.phoneToHost, room) },
		room,
	};
}

test('a frame opens only in order, once, and only in its own room', () => {
	const { phone, host, room } = pair();
	const a = phone.seal.seal('one');
	const b = phone.seal.seal('two');
	assert.throws(() => host.open.open(b));
	assert.equal(host.open.open(a).toString(), 'one');
	assert.throws(() => host.open.open(a), 'a replay fails');
	assert.equal(host.open.open(b).toString(), 'two');
	const other = pair();
	assert.notEqual(room, 'other');
	assert.throws(() => new RelayOpener(deriveRelayKeys(Buffer.alloc(32, 7), Buffer.alloc(16, 1), Buffer.alloc(16, 2)).phoneToHost, 'another-room-abcdefghijkl').open(other.phone.seal.seal('x')));
});

test('a tampered or oversize frame is refused and does not move the counter', () => {
	const { phone, host } = pair();
	const frame = phone.seal.seal('hello');
	const bad = frame.slice(0, -2) + (frame.endsWith('AA') ? 'BB' : 'AA');
	assert.throws(() => host.open.open(bad));
	assert.equal(host.open.open(frame).toString(), 'hello');
	assert.throws(() => phone.seal.seal('x'.repeat(513 * 1024)));
	assert.throws(() => host.open.open('A'.repeat(900_000)));
	assert.throws(() => host.open.open('not base64 !'));
});

test('v2: an ephemeral key changes every key, and both sides agree', () => {
	const phone = createEphemeral();
	const host = createEphemeral();
	const a = phone.agree(host.publicKey);
	const b = host.agree(phone.publicKey);
	assert.deepEqual(a, b);
	const withShared = deriveRelayKeys(Buffer.alloc(32, 7), Buffer.alloc(16, 1), Buffer.alloc(16, 2), a);
	const without = deriveRelayKeys(Buffer.alloc(32, 7), Buffer.alloc(16, 1), Buffer.alloc(16, 2));
	assert.notDeepEqual(withShared.phoneToHost, without.phoneToHost);
	assert.throws(() => phone.agree(Buffer.alloc(32, 0)), /weak|derivation/);
	assert.throws(() => phone.agree(Buffer.alloc(31, 1)));
});

test('handshake frames: v1 and v2 parse, anything else does not', () => {
	const nonce = Buffer.alloc(16, 9).toString('base64url');
	const eph = Buffer.alloc(32, 5).toString('base64url');
	assert.equal(parsePhoneHello(`H1.${nonce}`)?.ephemeral, undefined);
	assert.deepEqual(parsePhoneHello(`H1.${nonce}.${eph}`)?.ephemeral, Buffer.alloc(32, 5));
	for (const bad of ['', 'H1', `H1.${nonce}.`, `H1.${nonce}.abc`, `H2.${nonce}`, `H1.${nonce}.${eph}.${eph}`, `H1.${'A'.repeat(30)}`, 'E.abc']) {
		assert.equal(parsePhoneHello(bad), undefined, bad);
	}
	assert.equal(buildHostHello(Buffer.alloc(16, 1)), `H2.${Buffer.alloc(16, 1).toString('base64url')}`);
	assert.match(buildHostHello(Buffer.alloc(16, 1), Buffer.alloc(32, 2)), /^H2\.[\w-]{22}\.[\w-]{43}$/);
});

test('the key travels as 43 characters', () => {
	const key = Buffer.alloc(32, 3);
	assert.equal(encodeRelayKey(key).length, 43);
	assert.deepEqual(decodeRelayKey(encodeRelayKey(key)), key);
	assert.equal(decodeRelayKey('short'), null);
});

test('chunks: a small message stays whole, a big one comes back identical', () => {
	assert.deepEqual(splitMessage('{"a":1}'), ['{"a":1}']);
	const big = JSON.stringify({ data: 'é'.repeat(CHUNK_AT_BYTES * 2) });
	const pieces = splitMessage(big);
	assert.ok(pieces.length >= 6);
	assert.ok(pieces.every(piece => Buffer.byteLength(piece) <= CHUNK_AT_BYTES), 'every piece fits in 256 KiB');
	const assembler = new MessageAssembler();
	let result: string | undefined;
	for (const piece of pieces) {
		result = assembler.push(piece);
	}
	assert.equal(result, big);
	assert.equal(new MessageAssembler().push('{"a":1}'), '{"a":1}');
});

test('chunks: malformed, repeated or too many open messages are refused', () => {
	const assembler = new MessageAssembler();
	for (const bad of ['~', '~abc.0.2.x', '~abcdefgh.5.2.x', '~abcdefgh.0.1.x', '~abcdefgh.0.99.x']) {
		assert.throws(() => assembler.push(bad), bad);
	}
	assert.equal(assembler.push('~abcdefgh.0.2.AAAA'), undefined);
	assert.throws(() => assembler.push('~abcdefgh.0.2.AAAA'), 'the same piece twice');
	assert.throws(() => assembler.push('~abcdefgh.1.3.AAAA'), 'a different total');
	assert.throws(() => new MessageAssembler().push('~abcdefgh.1.2.AAAA'), 'a first piece that is not number 0');
	assert.throws(() => { const a = new MessageAssembler(); a.push('~abcdefgh.0.3.AAAA'); a.push('~abcdefgh.2.3.AAAA'); }, 'a skipped piece');
	assert.throws(() => new MessageAssembler().push(`~abcdefgh.0.2.${'A'.repeat(RAW_CHUNK_BYTES * 2)}`), 'a piece that is too big');
	for (const id of ['bbbbbbbb', 'cccccccc', 'dddddddd']) {
		assert.equal(assembler.push(`~${id}.0.2.AAAA`), undefined);
	}
	assert.throws(() => assembler.push('~eeeeeeee.0.2.AAAA'), /too many/);
});

const v2 = JSON.parse(readFileSync(new URL('./relay-test-vectors-v2.json', import.meta.url), 'utf8'));
const PKCS8 = Buffer.from('302e020100300506032b656e04220420', 'hex');

test('v2 vectors (made by an independent script): keys, handshake frames and sealed frames', () => {
	const phone = createPrivateKey({ key: Buffer.concat([PKCS8, b64(v2.phonePrivateSeed)]), format: 'der', type: 'pkcs8' });
	const hostPublic = createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b656e032100', 'hex'), b64(v2.hostPublic)]), format: 'der', type: 'spki' });
	const shared = Buffer.from(diffieHellman({ privateKey: phone, publicKey: hostPublic }));
	assert.equal(shared.toString('base64url'), v2.sharedSecret);
	const keys = deriveRelayKeys(decodeRelayKey(v2.key)!, b64(v2.phoneNonce), b64(v2.hostNonce), shared);
	assert.equal(keys.phoneToHost.toString('base64url'), v2.phoneToHostKey);
	assert.equal(keys.hostToPhone.toString('base64url'), v2.hostToPhoneKey);
	const hello = parsePhoneHello(v2.h1)!;
	assert.equal(hello.nonce.toString('base64url'), v2.phoneNonce);
	assert.equal(hello.ephemeral!.toString('base64url'), v2.phonePublic);
	assert.equal(buildHostHello(b64(v2.hostNonce), b64(v2.hostPublic)), v2.h2);
	const toHost = new RelaySealer(keys.phoneToHost, v2.room);
	for (const item of v2.phoneToHost) {
		assert.equal(toHost.seal(item.plain), item.frame);
	}
	const fromHost = new RelaySealer(keys.hostToPhone, v2.room);
	for (const item of v2.hostToPhone) {
		assert.equal(fromHost.seal(item.plain), item.frame);
	}
});

test('v2 chunking vector: the same pieces, each under 256 KiB, and they put the message back', () => {
	const message = '{"d":"' + 'x'.repeat(400000) + '"}';
	const pieces = splitMessage(message, v2.chunking.id);
	assert.equal(pieces.length, v2.chunking.total);
	assert.equal(Buffer.byteLength(message), v2.chunking.messageBytes);
	pieces.forEach((piece, i) => {
		const expected = v2.chunking.pieces[i];
		assert.equal(piece.length, expected.length);
		assert.equal(piece.slice(0, 40), expected.head);
		assert.equal(createHash('sha256').update(piece).digest('hex'), expected.sha256);
	});
	const assembler = new MessageAssembler();
	assert.equal(pieces.map(piece => assembler.push(piece)).pop(), message);
});
