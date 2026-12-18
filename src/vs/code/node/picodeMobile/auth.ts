/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export interface DeviceRecord {
	id: string;
	name: string;
	/** sha256 of the device token (hex). The token itself is never stored. */
	tokenHash: string;
	createdAt: number;
}

export type DeviceSummary = Omit<DeviceRecord, 'tokenHash'>;

interface StoreFile {
	version: 1;
	devices: DeviceRecord[];
}

const sha256 = (value: string): Buffer => createHash('sha256').update(value).digest();

function safeEqualHex(aHex: string, bHex: string): boolean {
	const a = Buffer.from(aHex, 'hex');
	const b = Buffer.from(bHex, 'hex');
	return a.length === b.length && a.length > 0 && timingSafeEqual(a, b);
}

/**
* Paired devices, persisted as JSON. Each operation is a synchronous
* read-modify-write, so the CLI (`devices revoke`) and a running bridge only
* race within a single tick. The server never writes on authentication
* (no lastSeen on disk) so it cannot clobber a revocation.
*/
export class DeviceStore {
	private readonly path: string;

	constructor(path: string) {
		this.path = path;
	}

	private read(): StoreFile {
		if (!existsSync(this.path)) return { version: 1, devices: [] };
		const parsed = JSON.parse(readFileSync(this.path, 'utf8')) as Partial<StoreFile>;
		if (parsed.version !== 1 || !Array.isArray(parsed.devices)) throw new Error(`corrupt device store: ${this.path}`);
		return parsed as StoreFile;
	}

	private write(file: StoreFile): void {
		mkdirSync(dirname(this.path), { recursive: true });
		const tmp = `${this.path}.tmp`;
		writeFileSync(tmp, JSON.stringify(file, null, 2), { mode: 0o600 });
		renameSync(tmp, this.path);
	}

	list(): DeviceSummary[] {
		return this.read().devices.map(({ tokenHash: _omit, ...rest }) => rest);
	}

	/** Create a device and return its token. The token is shown once and never recoverable. */
	add(name: string, now = Date.now()): { device: DeviceSummary; token: string } {
		const token = randomBytes(32).toString('base64url');
		const record: DeviceRecord = {
			id: randomUUID(),
			name,
			tokenHash: sha256(token).toString('hex'),
			createdAt: now,
		};
		const file = this.read();
		file.devices.push(record);
		this.write(file);
		const { tokenHash: _omit, ...device } = record;
		return { device, token };
	}

	revoke(id: string): boolean {
		const file = this.read();
		const remaining = file.devices.filter((d) => d.id !== id);
		if (remaining.length === file.devices.length) return false;
		this.write({ version: 1, devices: remaining });
		return true;
	}

	isActive(id: string): boolean {
		return this.read().devices.some((d) => d.id === id);
	}

	verify(id: string, token: string): boolean {
		const record = this.read().devices.find((d) => d.id === id);
		// Hash even when the device is unknown so timing does not reveal which ids exist.
		const candidate = sha256(token).toString('hex');
		return record ? safeEqualHex(record.tokenHash, candidate) : false;
	}
}

// No 0/O/1/I/L to avoid transcription mistakes; 30 symbols x 10 chars ~ 49 bits.
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
const CODE_LENGTH = 10;

/** One-time pairing codes held in memory only; a bridge restart invalidates them. */
export class PairingCodes {
	private readonly codes = new Map<string, number>();
	private readonly now: () => number;

	constructor(now: () => number = Date.now) {
		this.now = now;
	}

	issue(ttlMs = 120_000): { code: string; expiresAt: number } {
		let code = '';
		for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
		const expiresAt = this.now() + ttlMs;
		this.codes.set(code, expiresAt);
		return { code, expiresAt };
	}

	/** Returns true at most once per issued code, and never after it expired. */
	consume(input: string): boolean {
		const now = this.now();
		for (const [code, expiresAt] of this.codes) if (expiresAt <= now) this.codes.delete(code);
		const wanted = Buffer.from(input.trim().toUpperCase());
		let matched: string | undefined;
		for (const code of this.codes.keys()) {
			const candidate = Buffer.from(code);
			// Compare against every live code so timing does not depend on where a match sits.
			if (candidate.length === wanted.length && timingSafeEqual(candidate, wanted)) matched = code;
		}
		if (matched === undefined) return false;
		this.codes.delete(matched);
		return true;
	}
}

/** Blocks a key (remote address) after too many failures inside a window. */
export class FailureThrottle {
	private readonly entries = new Map<string, { count: number; windowStart: number }>();
	private readonly max: number;
	private readonly windowMs: number;
	private readonly now: () => number;

	constructor(max = 5, windowMs = 60_000, now: () => number = Date.now) {
		this.max = max;
		this.windowMs = windowMs;
		this.now = now;
	}

	private current(key: string): { count: number; windowStart: number } | undefined {
		const entry = this.entries.get(key);
		if (entry && this.now() - entry.windowStart >= this.windowMs) {
			this.entries.delete(key);
			return undefined;
		}
		return entry;
	}

	isBlocked(key: string): boolean {
		return (this.current(key)?.count ?? 0) >= this.max;
	}

	recordFailure(key: string): void {
		const entry = this.current(key);
		if (entry) entry.count++;
		else this.entries.set(key, { count: 1, windowStart: this.now() });
	}

	reset(key: string): void {
		this.entries.delete(key);
	}
}

export type AuthResult<T> = { ok: true; value: T } | { ok: false; reason: 'throttled' | 'invalid' };

export interface AuthServiceOptions {
	store: DeviceStore;
	codes?: PairingCodes;
	throttle?: FailureThrottle;
}

export class AuthService {
	readonly store: DeviceStore;
	readonly codes: PairingCodes;
	private readonly throttle: FailureThrottle;

	constructor(options: AuthServiceOptions) {
		this.store = options.store;
		this.codes = options.codes ?? new PairingCodes();
		this.throttle = options.throttle ?? new FailureThrottle();
	}

	/** Exchange a one-time code for a device token. `ip` keys the failure throttle. */
	pair(code: string, deviceName: string, ip: string): AuthResult<{ deviceId: string; token: string }> {
		if (this.throttle.isBlocked(ip)) return { ok: false, reason: 'throttled' };
		if (!this.codes.consume(code)) {
			this.throttle.recordFailure(ip);
			return { ok: false, reason: 'invalid' };
		}
		this.throttle.reset(ip);
		const { device, token } = this.store.add(deviceName);
		return { ok: true, value: { deviceId: device.id, token } };
	}

	authenticate(deviceId: string, token: string, ip: string): AuthResult<{ deviceId: string }> {
		if (this.throttle.isBlocked(ip)) return { ok: false, reason: 'throttled' };
		if (!this.store.verify(deviceId, token)) {
			this.throttle.recordFailure(ip);
			return { ok: false, reason: 'invalid' };
		}
		this.throttle.reset(ip);
		return { ok: true, value: { deviceId } };
	}

	isActive(deviceId: string): boolean {
		return this.store.isActive(deviceId);
	}
}
