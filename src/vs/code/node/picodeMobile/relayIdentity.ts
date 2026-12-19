/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { randomBytes } from 'node:crypto';
import { decodeRelayKey } from './relayCrypto.js';

/**
 * What identifies this computer's room at the relay. Made once when the relay is first turned on and
 * kept encrypted by the system's secure store (never in plain text, never in the synced profile). Turning
 * the relay off forgets it, so the next time starts with a new room, secret and key.
 */
export interface RelayIdentity {
	/** Public to the relay; long and random so it cannot be guessed (192 bits). */
	readonly room: string;
	/** Proves this computer owns the room. The relay keeps only its hash. */
	readonly hostSecret: string;
	/** The end-to-end key, 43 base64url characters. Travels only in the pairing QR. */
	readonly key: string;
}

export function newRelayIdentity(): RelayIdentity {
	return {
		room: randomBytes(24).toString('base64url'),
		hostSecret: randomBytes(32).toString('base64url'),
		key: randomBytes(32).toString('base64url'),
	};
}

const ROOM = /^[A-Za-z0-9_-]{22,64}$/;

export function isRelayIdentity(value: unknown): value is RelayIdentity {
	if (typeof value !== 'object' || value === null) {
		return false;
	}
	const v = value as Record<string, unknown>;
	return typeof v['room'] === 'string' && ROOM.test(v['room'])
		&& typeof v['hostSecret'] === 'string' && v['hostSecret'].length >= 32 && v['hostSecret'].length <= 128
		&& typeof v['key'] === 'string' && decodeRelayKey(v['key']) !== null;
}

const HOST_NAME = /^(?=.{3,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const LOOPBACK_HOST = /^(127\.0\.0\.1|localhost):\d{1,5}$/;

/** Why a relay address is not usable, or `undefined`. A bare name like `picode-relay.me.workers.dev`; no scheme, no path. */
export function relayHostProblem(host: string): string | undefined {
	const value = host.trim().toLowerCase();
	if (value.length === 0) {
		return 'Enter the address of your relay.';
	}
	if (HOST_NAME.test(value) || LOOPBACK_HOST.test(value)) {
		return undefined;
	}
	return 'Enter the relay address as a plain name, like picode-relay.example.workers.dev, without https:// or a path.';
}
