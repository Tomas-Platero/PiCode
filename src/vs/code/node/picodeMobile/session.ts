/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { PiProcess, type PiLaunchSpec } from './piProcess.js';
import type { JsonObject, SessionInfo, SessionOwner } from './protocol.js';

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

/** What the server needs from a pi process or a stand-in: commands and fire-and-forget writes. */
export interface SessionProcess {
	request(command: JsonObject, timeoutMs?: number): Promise<JsonObject>;
	write(record: JsonObject): void;
	stop(graceMs?: number): void;
}

/** A bridge session: one pi process, or a read-only mirror of a transcript open in PiCode. */
export interface BridgeSession {
	readonly id: string;
	readonly cwd: string;
	readonly createdAt: number;
	/** The phone's own pi process writes the conversation; the editor follows it. */
	readonly owner: SessionOwner;
	/** Plan mode: the agent explores read-only and answers with a plan. */
	planMode: boolean;
	proc: SessionProcess;
	running: boolean;
	lastActivity: number;
	exited: boolean;
	name: string | null;
	start(): void;
	restartIfIdle(minGapMs?: number): boolean;
	info(): SessionInfo;
	subscribe(listener: (entry: LoggedEvent) => void, since?: number): Subscription;
	announceApprovalResolved(id: string): void;
}

export interface SessionOptions {
	id: string;
	cwd: string;
	spec: PiLaunchSpec;
	/** Max events retained for replay (ring buffer). */
	logLimit?: number;
	onStderr?(text: string): void;
	/** Called when running / exited / name changes, so devices that are not attached still hear about it. */
	onInfoChange?(session: BridgeSession): void;
	/** Every record the pi process emits, also while no phone is attached (the bridge follows its tasks from here). */
	onEvent?(event: JsonObject): void;
}

/**
* One pi process plus an append-only, bounded event log. Every pi record
* (except command responses) gets a monotonically increasing `seq`, so a
* client that reconnects can resume with `since` and receive what it missed.
*/
export class Session implements BridgeSession {
	readonly id: string;
	readonly cwd: string;
	readonly createdAt = Date.now();
	readonly owner: SessionOwner = 'phone';
	planMode = false;
	/** The pi process. A chat that has not run anything yet may get a new one (see `restartIfIdle`). */
	proc: PiProcess;
	private readonly options: SessionOptions;
	private hasRun = false;
	private lastRestart = 0;
	running = false;
	lastActivity = Date.now();
	exited = false;
	private _name: string | null = null;
	private readonly onInfoChange?: (session: BridgeSession) => void;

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
		this.options = options;
		this.id = options.id;
		this.cwd = options.cwd;
		this.logLimit = options.logLimit ?? 5_000;
		this.onInfoChange = options.onInfoChange;
		this.proc = this.makeProcess();
	}

	private makeProcess(): PiProcess {
		const mine: { proc?: PiProcess } = {};
		// Whatever an old process still says after a restart is ignored.
		const current = () => mine.proc === this.proc;
		mine.proc = new PiProcess(this.options.spec, {
			onRecord: (record) => { if (current()) { this.append(record); } },
			onExit: (code) => {
				if (!current()) { return; }
				this.exited = true;
				this.running = false;
				this.append({ type: 'bridge_session_exit', code });
			},
			onStderr: this.options.onStderr,
		});
		return mine.proc;
	}

	/**
	 * Start pi again for a chat that has not run anything, so it reads the profile as it is now. Used when
	 * the chat was opened before a provider was connected and pi still reports its placeholder model.
	 * Never for a chat that has run, and at most once every few seconds. Returns whether it restarted.
	 */
	restartIfIdle(minGapMs = 4_000): boolean {
		if (this.hasRun || this.running || this.exited || Date.now() - this.lastRestart < minGapMs) {
			return false;
		}
		this.lastRestart = Date.now();
		const old = this.proc;
		this.proc = this.makeProcess();
		this.proc.start();
		old.stop(500);
		return true;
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
			owner: this.owner,
			planMode: this.planMode,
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
		try {
			this.options.onEvent?.(event);
		} catch {
			// A task reader that fails must never stop the conversation from reaching the phone.
		}
		const wasRunning = this.running;
		if (event.type === 'agent_start') { this.running = true; this.hasRun = true; }
		else if (event.type === 'agent_settled') this.running = false;
		const entry: LoggedEvent = { seq: this.nextSeq++, event };
		this.log.push(entry);
		if (this.log.length > this.logLimit) this.log.shift();
		for (const listener of this.listeners) listener(entry);
		if (this.running !== wasRunning || event.type === 'bridge_session_exit') this.onInfoChange?.(this);
	}
}
