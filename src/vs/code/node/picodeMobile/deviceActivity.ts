/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export interface DeviceActivityView {
	/** Epoch ms of the last time the phone was connected, or `null` if it never was after pairing. */
	readonly lastSeen: number | null;
	readonly connected: boolean;
}

/**
 * When each paired phone was last connected, and whether it is connected now. Kept apart from the
 * device store on purpose: the store holds who may sign in, and writing a timestamp into it at
 * every sign-in could overwrite a revoke made at the same moment. This file only ever holds
 * timestamps, never tokens, and losing it costs nothing.
 */
export class DeviceActivity {
	private readonly lastSeen = new Map<string, number>();
	private readonly open = new Map<string, number>();
	private dirty = false;

	private readonly path: string;
	private readonly now: () => number;

	constructor(path: string, now: () => number = Date.now) {
		this.path = path;
		this.now = now;
		try {
			if (existsSync(path)) {
				const parsed = JSON.parse(readFileSync(path, 'utf8')) as { version?: unknown; lastSeen?: Record<string, unknown> };
				if (parsed.version === 1 && parsed.lastSeen !== undefined && typeof parsed.lastSeen === 'object') {
					for (const [id, at] of Object.entries(parsed.lastSeen)) {
						if (typeof at === 'number' && Number.isFinite(at)) {
							this.lastSeen.set(id, at);
						}
					}
				}
			}
		} catch {
			// A damaged file only loses timestamps.
		}
	}

	connected(deviceId: string): void {
		this.open.set(deviceId, (this.open.get(deviceId) ?? 0) + 1);
		this.touch(deviceId);
	}

	disconnected(deviceId: string): void {
		const left = (this.open.get(deviceId) ?? 1) - 1;
		if (left <= 0) {
			this.open.delete(deviceId);
		} else {
			this.open.set(deviceId, left);
		}
		this.touch(deviceId);
	}

	view(deviceId: string): DeviceActivityView {
		return { lastSeen: this.lastSeen.get(deviceId) ?? null, connected: (this.open.get(deviceId) ?? 0) > 0 };
	}

	/** A revoked device leaves no trace here. */
	forget(deviceId: string): void {
		this.open.delete(deviceId);
		if (this.lastSeen.delete(deviceId)) {
			this.dirty = true;
		}
	}

	/** Write the timestamps if any changed. Atomic: a crash leaves the old file or the new one. */
	flush(): void {
		if (!this.dirty) {
			return;
		}
		try {
			mkdirSync(dirname(this.path), { recursive: true });
			const tmp = `${this.path}.tmp`;
			writeFileSync(tmp, JSON.stringify({ version: 1, lastSeen: Object.fromEntries(this.lastSeen) }), { mode: 0o600 });
			renameSync(tmp, this.path);
			this.dirty = false;
		} catch {
			// Not worth stopping the bridge for.
		}
	}

	private touch(deviceId: string): void {
		this.lastSeen.set(deviceId, this.now());
		this.dirty = true;
	}
}
