/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { createCipheriv, createDecipheriv, createPublicKey, diffieHellman, generateKeyPairSync, hkdfSync, randomBytes, type KeyObject } from 'node:crypto';

/**
 * End-to-end encryption for frames that cross the relay. The relay only forwards text and never
 * holds a key. Wire format (shared with the phone app): `PiCode-mobile/docs/RELAY-E2E.md`.
 *
 *  - v1: both sides mix the shared key `K` with a random half each.
 *  - v2 (optional): each side also adds a fresh X25519 key, so stealing `K` later does not open
 *    the frames of past connections (forward secrecy).
 *  - Large messages are split into numbered chunks, each sealed on its own.
 *
 * Pure: no I/O, no logging. Nothing in here may ever print a key, a nonce or a frame.
 */

export const RELAY_KEY_BYTES = 32;
export const HANDSHAKE_BYTES = 16;
export const EPHEMERAL_BYTES = 32;
export const MAX_PLAIN_BYTES = 512 * 1024;
const TAG_BYTES = 16;
const INFO_V1 = Buffer.from('picode-relay-v1', 'utf8');
const INFO_V2 = Buffer.from('picode-relay-v2', 'utf8');
const BASE64URL = /^[A-Za-z0-9_-]*$/;

export interface RelayKeys {
	readonly phoneToHost: Buffer;
	readonly hostToPhone: Buffer;
}

/** Keys for one connection. With `shared` (the X25519 result) it is v2; without it, v1. */
export function deriveRelayKeys(key: Uint8Array, phoneNonce: Uint8Array, hostNonce: Uint8Array, shared?: Uint8Array): RelayKeys {
	if (key.length !== RELAY_KEY_BYTES) {
		throw new Error('relay key must be 32 bytes');
	}
	if (phoneNonce.length !== HANDSHAKE_BYTES || hostNonce.length !== HANDSHAKE_BYTES) {
		throw new Error('handshake nonces must be 16 bytes');
	}
	if (shared !== undefined && shared.length !== EPHEMERAL_BYTES) {
		throw new Error('shared secret must be 32 bytes');
	}
	const salt = Buffer.concat([phoneNonce, hostNonce]);
	const ikm = shared === undefined ? Buffer.from(key) : Buffer.concat([key, shared]);
	const okm = Buffer.from(hkdfSync('sha256', ikm, salt, shared === undefined ? INFO_V1 : INFO_V2, 64));
	return { phoneToHost: okm.subarray(0, 32), hostToPhone: okm.subarray(32, 64) };
}

// --- X25519 -------------------------------------------------------------------------------

const SPKI_PREFIX = Buffer.from('302a300506032b656e032100', 'hex');

export interface Ephemeral {
	/** The 32 raw public bytes to send to the other side. */
	readonly publicKey: Buffer;
	/** Combine with the other side's public bytes; returns the 32-byte shared secret. */
	agree(peerPublic: Uint8Array): Buffer;
}

export function createEphemeral(): Ephemeral {
	const pair = generateKeyPairSync('x25519');
	const publicKey = Buffer.from(pair.publicKey.export({ format: 'der', type: 'spki' })).subarray(SPKI_PREFIX.length);
	const privateKey: KeyObject = pair.privateKey;
	return {
		publicKey: Buffer.from(publicKey),
		agree(peerPublic: Uint8Array): Buffer {
			if (peerPublic.length !== EPHEMERAL_BYTES) {
				throw new Error('ephemeral key must be 32 bytes');
			}
			const peer = createPublicKey({ key: Buffer.concat([SPKI_PREFIX, peerPublic]), format: 'der', type: 'spki' });
			const secret = diffieHellman({ privateKey, publicKey: peer });
			if (secret.every(byte => byte === 0)) {
				throw new Error('weak ephemeral key'); // a low-order point would make the secret predictable
			}
			return Buffer.from(secret);
		},
	};
}

// --- Sealing ------------------------------------------------------------------------------

/** 12-byte GCM nonce: four zero bytes, then the frame counter as a big-endian 64-bit integer. */
function nonceFor(counter: bigint): Buffer {
	const nonce = Buffer.alloc(12);
	nonce.writeBigUInt64BE(counter, 4);
	return nonce;
}

/** Seals the frames one side sends. The counter is the nonce, so a key never meets the same nonce twice. */
export class RelaySealer {
	private counter = 0n;
	private readonly key: Buffer;
	private readonly aad: Buffer;

	constructor(key: Uint8Array, roomId: string) {
		if (key.length !== 32) {
			throw new Error('direction key must be 32 bytes');
		}
		this.key = Buffer.from(key);
		this.aad = Buffer.from(roomId, 'utf8');
	}

	seal(plain: string | Uint8Array): string {
		const bytes = typeof plain === 'string' ? Buffer.from(plain, 'utf8') : Buffer.from(plain);
		if (bytes.length > MAX_PLAIN_BYTES) {
			throw new Error('frame too large');
		}
		const cipher = createCipheriv('aes-256-gcm', this.key, nonceFor(this.counter));
		cipher.setAAD(this.aad);
		const body = Buffer.concat([cipher.update(bytes), cipher.final()]);
		this.counter += 1n;
		return Buffer.concat([body, cipher.getAuthTag()]).toString('base64url');
	}
}

/**
 * Opens the frames the other side sends, strictly in order: the expected counter is the nonce, so a
 * replayed, dropped-then-resent or reordered frame fails. A failed open changes nothing.
 */
export class RelayOpener {
	private counter = 0n;
	private readonly key: Buffer;
	private readonly aad: Buffer;

	constructor(key: Uint8Array, roomId: string) {
		if (key.length !== 32) {
			throw new Error('direction key must be 32 bytes');
		}
		this.key = Buffer.from(key);
		this.aad = Buffer.from(roomId, 'utf8');
	}

	open(frame: string): Buffer {
		if (!BASE64URL.test(frame) || frame.length > Math.ceil((MAX_PLAIN_BYTES + TAG_BYTES) * 4 / 3) + 4) {
			throw new Error('frame is not valid');
		}
		const bytes = Buffer.from(frame, 'base64url');
		if (bytes.length < TAG_BYTES) {
			throw new Error('frame too short');
		}
		const decipher = createDecipheriv('aes-256-gcm', this.key, nonceFor(this.counter));
		decipher.setAAD(this.aad);
		decipher.setAuthTag(bytes.subarray(bytes.length - TAG_BYTES));
		const plain = Buffer.concat([decipher.update(bytes.subarray(0, bytes.length - TAG_BYTES)), decipher.final()]);
		this.counter += 1n; // only after the tag checked out
		return plain;
	}
}

export function encodeRelayKey(key: Uint8Array): string {
	return Buffer.from(key).toString('base64url');
}

export function decodeRelayKey(text: string): Buffer | null {
	if (!/^[A-Za-z0-9_-]{43}$/.test(text)) {
		return null;
	}
	const key = Buffer.from(text, 'base64url');
	return key.length === RELAY_KEY_BYTES ? key : null;
}

export function newRelayKey(): Buffer {
	return randomBytes(RELAY_KEY_BYTES);
}

// --- Handshake frames ---------------------------------------------------------------------

export type Hello = { readonly nonce: Buffer; readonly ephemeral: Buffer | undefined };

function decodeFixed(text: string, bytes: number): Buffer | undefined {
	if (!BASE64URL.test(text) || text.length !== Math.ceil(bytes * 4 / 3)) {
		return undefined;
	}
	const value = Buffer.from(text, 'base64url');
	return value.length === bytes ? value : undefined;
}

/** `H1.<nonce>` (v1) or `H1.<nonce>.<ephemeral>` (v2). `undefined` for anything else. */
export function parsePhoneHello(frame: string): Hello | undefined {
	const parts = frame.split('.');
	if (parts[0] !== 'H1' || (parts.length !== 2 && parts.length !== 3)) {
		return undefined;
	}
	const nonce = decodeFixed(parts[1], HANDSHAKE_BYTES);
	const ephemeral = parts.length === 3 ? decodeFixed(parts[2], EPHEMERAL_BYTES) : undefined;
	if (nonce === undefined || (parts.length === 3 && ephemeral === undefined)) {
		return undefined;
	}
	return { nonce, ephemeral };
}

export function buildHostHello(nonce: Uint8Array, ephemeral?: Uint8Array): string {
	const base = `H2.${Buffer.from(nonce).toString('base64url')}`;
	return ephemeral === undefined ? base : `${base}.${Buffer.from(ephemeral).toString('base64url')}`;
}

// --- Chunks -------------------------------------------------------------------------------

/** A message bigger than this (in UTF-8 bytes) is split. */
export const CHUNK_AT_BYTES = 256 * 1024;
/** Raw bytes per piece: its base64url form (4/3 as long) plus the header stays under 256 KiB. */
export const RAW_CHUNK_BYTES = 192_000;
export const MAX_CHUNKS = 40;
export const MAX_OPEN_MESSAGES = 4;
export const MAX_REASSEMBLED_BYTES = 10 * 1024 * 1024;
const CHUNK = /^~([A-Za-z0-9_-]{8})\.(\d{1,2})\.(\d{1,2})\.([A-Za-z0-9_-]*)$/;

/** One plaintext per frame. A message that fits stays as it is; a bigger one becomes `~id.i.n.data` pieces. */
export function splitMessage(json: string, id: string = randomBytes(6).toString('base64url').slice(0, 8)): string[] {
	const bytes = Buffer.from(json, 'utf8');
	if (bytes.length <= CHUNK_AT_BYTES) {
		return [json];
	}
	const total = Math.ceil(bytes.length / RAW_CHUNK_BYTES);
	if (total > MAX_CHUNKS) {
		throw new Error('message too large');
	}
	const pieces: string[] = [];
	for (let i = 0; i < total; i++) {
		pieces.push(`~${id}.${i}.${total}.${bytes.subarray(i * RAW_CHUNK_BYTES, (i + 1) * RAW_CHUNK_BYTES).toString('base64url')}`);
	}
	return pieces;
}

/** Puts chunks back together. Bounded: a few open messages, a few dozen pieces, a fixed total size. */
export class MessageAssembler {
	private readonly open = new Map<string, { total: number; parts: Buffer[]; count: number; bytes: number }>();

	/** The complete message once its last piece arrives, `undefined` while waiting; throws on anything malformed. */
	push(plain: string): string | undefined {
		if (!plain.startsWith('~')) {
			return plain;
		}
		const match = CHUNK.exec(plain);
		if (!match) {
			throw new Error('bad chunk');
		}
		const [, id, indexText, totalText, data] = match;
		const index = Number(indexText);
		const total = Number(totalText);
		if (total < 2 || total > MAX_CHUNKS || index >= total) {
			throw new Error('bad chunk');
		}
		let entry = this.open.get(id);
		if (entry === undefined) {
			if (index !== 0) {
				throw new Error('bad chunk');
			}
			if (this.open.size >= MAX_OPEN_MESSAGES) {
				throw new Error('too many open messages');
			}
			entry = { total, parts: new Array<Buffer>(total), count: 0, bytes: 0 };
			this.open.set(id, entry);
		}
		// Strict order: the piece must be exactly the next one expected.
		if (entry.total !== total || index !== entry.count) {
			throw new Error('bad chunk');
		}
		const piece = Buffer.from(data, 'base64url');
		entry.bytes += piece.length;
		if (piece.length > RAW_CHUNK_BYTES || entry.bytes > MAX_REASSEMBLED_BYTES) {
			throw new Error('bad chunk');
		}
		entry.parts[index] = piece;
		entry.count++;
		if (entry.count < entry.total) {
			return undefined;
		}
		this.open.delete(id);
		return Buffer.concat(entry.parts).toString('utf8');
	}
}
