/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { PiProcess, type PiLaunchSpec } from './piProcess.js';
import type { JsonObject, SessionInfo } from './protocol.js';

export interface LoggedEvent {
	seq: number;
	event: JsonObject;
}

export interface Subscription {
	/** Events with seq > `since` still held in the log, to deliver before any live event. */
	replay: LoggedEvent[];
	/** True when events between `since` and the oldest retained one were evicted. */
	gap: boolean;
	oldestSeq: number;
	lastSeq: number;
	unsubscribe(): void;
}

export interface SessionOptions {
	id: string;
	cwd: string;
	spec: PiLaunchSpec;
	/** Max events retained for replay (ring buffer). */
	logLimit?: number;
	onStderr?(text: string): void;
	/** Called when running / exited / name changes, so devices that are not attached still hear about it. */
	onInfoChange?(session: Session): void;
}

/**
* One pi process plus an append-only, bounded event log. Every pi record
* (except command responses) gets a monotonically increasing `seq`, so a
* client that reconnects can resume with `since` and receive what it missed.
*/
export class Session {
	readonly id: string;
	readonly cwd: string;
	readonly createdAt = Date.now();
	readonly proc: PiProcess;
	running = false;
	lastActivity = Date.now();
	exited = false;
	private _name: string | null = null;
	private readonly onInfoChange?: (session: Session) => void;

	get name(): string | null {
		return this._name;
	}

	set name(value: string | null) {
		this._name = value;
		this.onInfoChange?.(this);
	}

	private readonly log: LoggedEvent[] = [];
	private readonly logLimit: number;
	private nextSeq = 1;
	private readonly listeners = new Set<(entry: LoggedEvent) => void>();

	constructor(options: SessionOptions) {
		this.id = options.id;
		this.cwd = options.cwd;
		this.logLimit = options.logLimit ?? 5_000;
		this.onInfoChange = options.onInfoChange;
		this.proc = new PiProcess(options.spec, {
			onRecord: (record) => this.append(record),
			onExit: (code) => {
				this.exited = true;
				this.running = false;
				this.append({ type: 'bridge_session_exit', code });
			},
			onStderr: options.onStderr,
		});
	}

	start(): void {
		this.proc.start();
	}

	get lastSeq(): number {
		return this.nextSeq - 1;
	}

	get oldestSeq(): number {
		return this.log.length > 0 ? this.log[0].seq : this.nextSeq;
	}

	info(): SessionInfo {
		return {
			sessionId: this.id,
			cwd: this.cwd,
			name: this.name,
			createdAt: this.createdAt,
			lastSeq: this.lastSeq,
			exited: this.exited,
			running: this.running,
			lastActivity: this.lastActivity,
		};
	}

	/**
	* Register a live listener and return the backlog. The caller must deliver
	* `replay` before returning to the event loop so ordering is preserved.
	*/
	subscribe(listener: (entry: LoggedEvent) => void, since = 0): Subscription {
		const gap = this.log.length > 0 && since + 1 < this.oldestSeq;
		const replay = this.log.filter((entry) => entry.seq > since);
		this.listeners.add(listener);
		return {
			replay,
			gap,
			oldestSeq: this.oldestSeq,
			lastSeq: this.lastSeq,
			unsubscribe: () => {
				this.listeners.delete(listener);
			},
		};
	}

	/** Record that a phone answered an approval, so other attached phones can dismiss the dialog. */
	announceApprovalResolved(id: string): void {
		this.append({ type: 'bridge_approval_resolved', id });
	}

	private append(event: JsonObject): void {
		this.lastActivity = Date.now();
		const wasRunning = this.running;
		if (event.type === 'agent_start') this.running = true;
		else if (event.type === 'agent_settled') this.running = false;
		const entry: LoggedEvent = { seq: this.nextSeq++, event };
		this.log.push(entry);
		if (this.log.length > this.logLimit) this.log.shift();
		for (const listener of this.listeners) listener(entry);
		if (this.running !== wasRunning || event.type === 'bridge_session_exit') this.onInfoChange?.(this);
	}
}
