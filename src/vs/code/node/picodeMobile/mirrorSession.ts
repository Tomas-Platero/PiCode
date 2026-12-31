/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { closeSync, openSync, readSync, statSync } from 'node:fs';
import { chatNameOf, chatStatsOf, type EditorChatCall } from './editorChat.js';
import { shortenTitle, textOf } from './history.js';
import { isObject, type JsonObject, type SessionInfo } from './protocol.js';
import type { BridgeSession, LoggedEvent, SessionProcess, Subscription } from './session.js';
import { unref } from './unref.js';

/** What a phone is told when a message could not be handed to the PiCode chat that owns the conversation. */
export const MIRROR_READ_ONLY = 'Could not hand that message to PiCode on your computer. Try again.';

/** What a phone is told when the PiCode chat that owns the conversation did not take a rename. */
export const MIRROR_NOT_RENAMED = 'PiCode could not rename this chat on your computer. Try again.';

/** What a phone is told when the PiCode chat that owns the conversation has no usage to show yet. */
export const MIRROR_NO_STATS = 'PiCode has no usage for this chat yet.';

export interface MirrorSessionOptions {
	id: string;
	cwd: string;
	/** The transcript that the editor's chat holds and appends to. The mirror only reads it. */
	file: string;
	/** Max events retained for replay (ring buffer). */
	logLimit?: number;
	/** How often the file is checked for new lines. Tests use a small value. */
	pollMs?: number;
	/** Hands the message to the PiCode chat that holds the transcript. False when none took it. */
	onPrompt?(text: string): Promise<boolean>;
	/** Asks the PiCode chat that holds the transcript something about it. `undefined` when none answered. */
	onChat?(call: EditorChatCall): Promise<unknown>;
	/** Called when the name changes, so devices that are not attached still hear about it. */
	onInfoChange?(session: BridgeSession): void;
}

/**
* A read-only view of a conversation open in a PiCode chat. It never starts pi and never writes
* to the transcript: it answers `get_messages` from the records already there, tails the file for
* new `message` records, and hands prompts, renames and usage to that chat. Everything else is refused.
*/
export class MirrorSession implements BridgeSession {
	readonly id: string;
	readonly cwd: string;
	readonly createdAt: number;
	/** The transcript belongs to a PiCode chat; this side only reads it. */
	readonly owner = 'editor' as const;
	/** Plan mode of the PiCode chat this mirror follows. */
	planMode = false;
	proc: SessionProcess;
	running = false;
	lastActivity: number;
	exited = false;
	private _name: string | null = null;
	private readonly file: string;
	private readonly logLimit: number;
	private readonly pollMs: number;
	private readonly onPrompt?: (text: string) => Promise<boolean>;
	private readonly onChat?: (call: EditorChatCall) => Promise<unknown>;
	private readonly onInfoChange?: (session: BridgeSession) => void;
	private readonly log: LoggedEvent[] = [];
	private readonly listeners = new Set<(entry: LoggedEvent) => void>();
	private readonly messages: JsonObject[] = [];
	private nextSeq = 1;
	private offset = 0;
	private pending: Buffer = Buffer.alloc(0);
	private timer: ReturnType<typeof setInterval> | undefined;
	private started = false;
	private stopped = false;
	private named: string | undefined;
	private firstAsk: string | undefined;

	get name(): string | null {
		return this._name;
	}

	set name(value: string | null) {
		if (value === this._name) return;
		this._name = value;
		this.onInfoChange?.(this);
	}

	constructor(options: MirrorSessionOptions) {
		this.id = options.id;
		this.cwd = options.cwd;
		this.file = options.file;
		this.createdAt = Date.now();
		this.lastActivity = this.createdAt;
		this.logLimit = options.logLimit ?? 5_000;
		this.pollMs = options.pollMs ?? 700;
		this.onPrompt = options.onPrompt;
		this.onChat = options.onChat;
		this.onInfoChange = options.onInfoChange;
		this.proc = this.makeProcess();
	}

	private makeProcess(): SessionProcess {
		return {
			request: async (command: JsonObject): Promise<JsonObject> => {
				const type = typeof command.type === 'string' ? command.type : '';
				if (type === 'get_messages') {
					return { type: 'response', command: 'get_messages', success: true, data: { messages: this.messages.slice() } };
				}
				if (type === 'prompt' || type === 'steer' || type === 'follow_up') {
					const text = typeof command.message === 'string' ? command.message : '';
					const accepted = text.trim().length > 0 && this.onPrompt !== undefined && await this.onPrompt(text).catch(() => false);
					if (accepted) {
						return { type: 'response', command: type, success: true };
					}
					// The phone ignores failed prompt responses that carry no id, so the refusal also goes in as a chat notice.
					this.append({
						type: 'message_end',
						message: { role: 'assistant', content: [], stopReason: 'error', errorMessage: MIRROR_READ_ONLY },
					});
					return { type: 'response', command: type, success: false, error: MIRROR_READ_ONLY };
				}
				if (type === 'set_session_name') {
					// The chat writes the name in its transcript, and the tail brings it back here.
					const name = chatNameOf(command.name);
					const renamed = name !== undefined && await this.askChat({ kind: 'rename', name }) === true;
					return { type: 'response', command: type, success: renamed, ...(renamed ? {} : { error: MIRROR_NOT_RENAMED }) };
				}
				if (type === 'get_session_stats') {
					const data = chatStatsOf(await this.askChat({ kind: 'stats' }));
					return { type: 'response', command: type, success: data !== undefined, ...(data === undefined ? { error: MIRROR_NO_STATS } : { data }) };
				}
				return { type: 'response', command: type, success: false, error: MIRROR_READ_ONLY };
			},
			write: (_record: JsonObject): void => { },
			stop: (): void => {
				this.stopped = true;
				if (this.timer !== undefined) {
					clearInterval(this.timer);
					this.timer = undefined;
				}
			},
		};
	}

	private async askChat(call: EditorChatCall): Promise<unknown> {
		return this.onChat?.(call).catch(() => undefined);
	}

	start(): void {
		if (this.started) return;
		this.started = true;
		this.readNew(false);
		this.timer = setInterval(() => this.readNew(true), this.pollMs);
		unref(this.timer);
	}

	restartIfIdle(): boolean {
		return false;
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

	get lastSeq(): number {
		return this.nextSeq - 1;
	}

	get oldestSeq(): number {
		return this.log.length > 0 ? this.log[0].seq : this.nextSeq;
	}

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

	announceApprovalResolved(_id: string): void {
		// Nothing is waiting for an approval here: every write is refused before it reaches the chat.
	}

	private append(event: JsonObject): void {
		this.lastActivity = Date.now();
		const entry: LoggedEvent = { seq: this.nextSeq++, event };
		this.log.push(entry);
		if (this.log.length > this.logLimit) this.log.shift();
		for (const listener of this.listeners) listener(entry);
	}

	/** Read whatever the editor's chat appended since last time. An incomplete last line waits for its LF. */
	private readNew(live: boolean): void {
		if (this.stopped) return;
		let size: number;
		try {
			size = statSync(this.file).size;
		} catch {
			return; // the file may be mid-replace; try again on the next round
		}
		if (size <= this.offset) return;
		const length = size - this.offset;
		const buffer = Buffer.alloc(length);
		let read = 0;
		try {
			const fd = openSync(this.file, 'r');
			try {
				read = readSync(fd, buffer, 0, length, this.offset);
			} finally {
				closeSync(fd);
			}
		} catch {
			return;
		}
		if (read <= 0) return;
		this.offset += read;
		const chunk = buffer.subarray(0, read);
		const data = this.pending.length > 0 ? Buffer.concat([this.pending, chunk]) : chunk;
		let start = 0;
		for (let index = data.indexOf(0x0a); index !== -1; index = data.indexOf(0x0a, start)) {
			let line = data.subarray(start, index).toString('utf8');
			start = index + 1;
			if (line.endsWith('\r')) line = line.slice(0, -1);
			if (line.length === 0) continue;
			let record: unknown;
			try {
				record = JSON.parse(line);
			} catch {
				continue; // garbage line; pi never writes one and it must not stop the mirror
			}
			this.handleRecord(record, live);
		}
		this.pending = start < data.length ? Buffer.from(data.subarray(start)) : Buffer.alloc(0);
	}

	private handleRecord(record: unknown, live: boolean): void {
		if (!isObject(record)) return;
		if (record.type === 'message' && isObject(record.message)) {
			const message = record.message;
			this.messages.push(message);
			if (message.role === 'user' && this.firstAsk === undefined) {
				this.firstAsk = textOf(message.content);
				this.refreshName(live);
			}
			if (live) {
				this.append({ type: 'message_start', message });
				this.append({ type: 'message_end', message });
			}
		} else if (record.type === 'session_info' && typeof record.name === 'string' && record.name.trim()) {
			this.named = record.name;
			this.refreshName(live);
		}
	}

	private refreshName(live: boolean): void {
		const title = shortenTitle((this.named ?? this.firstAsk ?? '').replace(/\s+/g, ' ').trim()) || null;
		if (title === this._name) return;
		this._name = title;
		if (live) this.onInfoChange?.(this);
	}
}
