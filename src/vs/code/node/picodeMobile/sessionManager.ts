/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { randomUUID } from 'node:crypto';
import { mkdirSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { EditorChatCall } from './editorChat.js';
import { isSessionId, listHistory, listTranscripts, type HistoryItem, type StoredTranscript } from './history.js';
import { MirrorSession } from './mirrorSession.js';
import type { PiLaunchSpec } from './piProcess.js';
import { isObject, type JsonObject, type SessionInfo } from './protocol.js';
import { Session, type BridgeSession } from './session.js';
import type { ModelRef } from './sharedSettings.js';
import { unref } from './unref.js';
import type { WorkspaceOptions } from './workspace.js';

export type SessionUpdate = { type: 'updated'; session: SessionInfo } | { type: 'closed'; sessionId: string };

/** One message the phone asked PiCode to send later in this session. */
export interface ScheduledMessage {
	readonly id: string;
	readonly prompt: string;
	readonly at: number;
}

interface ScheduledEntry extends ScheduledMessage {
	timer?: ReturnType<typeof setTimeout>;
}

export interface SessionManagerOptions {
	/** Folders a phone may start sessions in (the folder allowlist). The first one is the default. */
	allowedRoots: string[];
	/** `resumeId` is set when reopening a stored conversation; it has already been validated as a plain id. */
	launch(context: { cwd: string; resumeId?: string; sessionId?: string; model?: ModelRef; thinking?: string }): PiLaunchSpec;
	/** Where PiCode's pi keeps its transcripts (for the history list). Required: there is no default, so the pi on the PATH is never read. */
	sessionsDir: string;
	maxSessions?: number;
	logLimit?: number;
	/** How often a read-only mirror checks its transcript for new messages. Tests use a small value. */
	mirrorPollMs?: number;
	/** Hands a message typed on the phone to the PiCode chat that holds the transcript. False when no chat took it. */
	forwardPrompt?(file: string, text: string): Promise<boolean>;
	/** Toggles plan mode on a PiCode chat the phone mirrors. False when no chat took it. */
	forwardPlanMode?(file: string, on: boolean): Promise<boolean>;
	/** Asks the PiCode chat that holds the transcript to rename itself or for its usage. `undefined` when no chat answered. */
	askEditorChat?(file: string, call: EditorChatCall): Promise<unknown>;
	/** Where each phone-owned session's plan-mode flag file is written (`on` / `off`). */
	planFlagDir?: string;
	onStderr?(sessionId: string, text: string): void;
	/** Every record a phone-owned pi process emits, for the bridge's task reader. */
	onSessionEvent?(sessionId: string, event: JsonObject): void;
}

const MAX_RESUME_LOOKUP = 400;

const scopeKey = (path: string) => {
	const resolved = resolve(path);
	return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
};

function isInsideFolder(folder: string, target: string): boolean {
	const outer = scopeKey(folder);
	const inner = scopeKey(target);
	return inner === outer || inner.startsWith(outer.endsWith(sep) ? outer : outer + sep);
}

export class SessionManager {
	private roots: string[];
	private readonly sessions = new Map<string, BridgeSession>();
	private readonly options: SessionManagerOptions;
	private readonly watchers = new Set<(update: SessionUpdate) => void>();
	/** Folders of the workspace PiCode has open right now; sessions and history outside them are hidden. Undefined = all allowed roots. */
	private scope: string[] | undefined;
	/** The transcript each live session writes to: known at once for a resumed one, learned from pi after a fresh one's first message. */
	private readonly transcripts = new Map<string, string>();
	/** Transcripts a chat open in PiCode holds, as comparison keys. */
	private held = new Set<string>();
	/** Sessions the phone started from nothing that have not been given their phone name yet. */
	private readonly fresh = new Set<string>();
	/** Messages waiting for their time, per session. Kept in the bridge process while PiCode runs. */
	private readonly scheduled = new Map<string, ScheduledEntry[]>();

	constructor(options: SessionManagerOptions) {
		this.options = options;
		this.roots = options.allowedRoots.map((root) => realpathSync(resolve(root)));
	}

	/** The transcript files that chats open in PiCode hold. The phone never writes to one of them. */
	setHeld(files: readonly string[]): void {
		this.held = new Set(files.map(transcriptKey));
	}

	/** The transcript a live session writes to, once known (immediately for a mirror or resumed one). */
	transcriptFile(sessionId: string): string | undefined {
		return this.transcripts.get(sessionId);
	}

	/** Allowed folders changed because PiCode moved to another workspace or one was added to the phone's list. */
	setRoots(roots: readonly string[]): void {
		const next: string[] = [];
		for (const root of roots) {
			try {
				const real = realpathSync(resolve(root));
				if (statSync(real).isDirectory() && !next.includes(real)) next.push(real);
			} catch {
				// a folder that disappeared is simply not offered any more
			}
		}
		if (next.length > 0) this.roots = next;
	}

	/**
	 * Restricts sessions and history to the folders of the workspace PiCode has open right now.
	 * Only allowed folders can be the scope; without a usable one, everything allowed stays visible.
	 */
	setWorkspaceScope(folders: readonly string[] | undefined): void {
		if (folders === undefined) {
			this.scope = undefined;
			return;
		}
		const next: string[] = [];
		for (const folder of folders) {
			let real: string;
			try {
				real = realpathSync(resolve(folder));
				if (!statSync(real).isDirectory()) continue;
			} catch {
				continue;
			}
			if (!this.roots.some(root => isInsideFolder(root, real))) continue;
			if (!next.includes(real)) next.push(real);
		}
		this.scope = next.length > 0 ? next : undefined;
	}

	/** Whether a folder belongs to the workspace PiCode has open right now (or no workspace is known). */
	isInCurrentScope(cwd: string): boolean {
		if (this.scope === undefined) return true;
		let real: string;
		try {
			real = realpathSync(resolve(cwd));
		} catch {
			real = resolve(cwd);
		}
		return this.scope.some(folder => isInsideFolder(folder, real));
	}

	/** Be told when any session changes state or is closed. Returns an unsubscribe function. */
	watch(listener: (update: SessionUpdate) => void): () => void {
		this.watchers.add(listener);
		return () => {
			this.watchers.delete(listener);
		};
	}

	private notify(update: SessionUpdate): void {
		for (const watcher of this.watchers) watcher(update);
	}

	/** Resolve a requested cwd against the allowlist (symlinks resolved). Throws if not allowed. */
	resolveCwd(requested?: string): string {
		const wanted = requested ?? this.roots[0];
		if (wanted === undefined) throw new Error('Open a folder in PiCode first.');
		let real: string;
		try {
			real = realpathSync(resolve(wanted));
		} catch {
			throw new Error('folder does not exist');
		}
		if (!statSync(real).isDirectory()) throw new Error('not a directory');
		const allowed = this.roots.some((root) => {
			const rel = relative(root, real);
			return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
		});
		if (!allowed) throw new Error('folder is not in the allowlist');
		return real;
	}

	/** Is this folder inside the allowlist? (Folders that no longer exist are not.) */
	isAllowedCwd(cwd: string): boolean {
		try {
			this.resolveCwd(cwd);
			return true;
		} catch {
			return false;
		}
	}

	/** Stored conversations of the current workspace's allowed folders, newest first. */
	history(limit?: number): HistoryItem[] {
		return listHistory({
			sessionsDir: this.options.sessionsDir,
			isAllowedCwd: (cwd) => this.isInCurrentScope(cwd) && this.isAllowedCwd(cwd),
			limit,
		});
	}

	/** What the phone's home screen, project list and artifact list are built from. */
	workspace(): WorkspaceOptions {
		return { sessionsDir: this.options.sessionsDir, roots: this.roots, isAllowedCwd: (cwd) => this.isAllowedCwd(cwd) };
	}

	/** Allowed roots (no path) or the sub-folders of an allowed folder. `parent: null` means "back to the roots". */
	browse(requested?: string): { path: string | null; parent: string | null; folders: { path: string; name: string }[] } {
		if (requested === undefined) {
			return { path: null, parent: null, folders: this.roots.map((path) => ({ path, name: basename(path) || path })) };
		}
		const real = this.resolveCwd(requested);
		const folders = readdirSync(real, { withFileTypes: true })
			.filter((entry) => entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'node_modules')
			.map((entry) => ({ path: join(real, entry.name), name: entry.name }))
			.sort((a, b) => a.name.localeCompare(b.name))
			.slice(0, 300);
		return { path: real, parent: this.roots.includes(real) ? null : dirname(real), folders };
	}

	async create(request: {
		cwd?: string;
		name?: string;
		resumeId?: string;
		/** Defaults from PiCode's Remote Mobile panel; applied only to fresh sessions. */
		defaults?: { model?: ModelRef; thinking?: string; plan?: boolean };
	}): Promise<BridgeSession> {
		const live = [...this.sessions.values()].filter((s) => !s.exited && !(s instanceof MirrorSession)).length;
		if (live >= (this.options.maxSessions ?? 8)) throw new Error('too many active sessions');

		let requestedCwd = request.cwd;
		let resumedFile: string | undefined;
		if (request.resumeId !== undefined) {
			// Only ids the bridge itself lists are accepted, and the session keeps the folder it was recorded in.
			const stored: StoredTranscript | undefined = isSessionId(request.resumeId)
				? listTranscripts({ sessionsDir: this.options.sessionsDir, isAllowedCwd: (cwd) => this.isAllowedCwd(cwd), limit: MAX_RESUME_LOOKUP }).find((item) => item.id === request.resumeId)
				: undefined;
			if (!stored) throw new Error('that conversation is not available');
			// One writer per conversation: pi appends to the file without locking it.
			if (this.held.has(transcriptKey(stored.file))) {
				// A PiCode chat owns the file. The phone gets a read-only mirror instead of a second writer.
				const existing = this.mirrorFor(stored.file);
				if (existing) return existing;
				const id = randomUUID();
				const mirror = new MirrorSession({
					id,
					cwd: this.resolveCwd(stored.cwd),
					file: stored.file,
					logLimit: this.options.logLimit,
					pollMs: this.options.mirrorPollMs,
					...(this.options.forwardPrompt === undefined ? {} : { onPrompt: (text: string) => this.options.forwardPrompt!(stored.file, text) }),
					...(this.options.askEditorChat === undefined ? {} : { onChat: (call: EditorChatCall) => this.options.askEditorChat!(stored.file, call) }),
					onInfoChange: (changed) => {
						if (this.sessions.get(id) === changed) this.notify({ type: 'updated', session: changed.info() });
					},
				});
				mirror.start();
				this.sessions.set(id, mirror);
				this.transcripts.set(id, stored.file);
				return mirror;
			}
			if ([...this.transcripts].some(([sessionId, file]) => file === stored.file && !(this.sessions.get(sessionId) instanceof MirrorSession) && this.sessions.get(sessionId)?.exited === false)) {
				throw new Error('That conversation is already running. Open it from your running chats.');
			}
			// The editor let go of the file. A normal session owns it now, so any old mirror of it stops.
			for (const [sessionId, file] of [...this.transcripts]) {
				if (file === stored.file && this.sessions.get(sessionId) instanceof MirrorSession) this.close(sessionId);
			}
			requestedCwd = stored.cwd;
			resumedFile = stored.file;
		}
		const cwd = this.resolveCwd(requestedCwd);
		const id = randomUUID();
		const fresh = resumedFile === undefined;
		const defaults = fresh ? request.defaults : undefined;
		let planStarted = false;
		if (defaults?.plan === true && this.options.planFlagDir !== undefined) {
			try {
				mkdirSync(this.options.planFlagDir, { recursive: true });
				writeFileSync(join(this.options.planFlagDir, `${id}.flag`), 'on', 'utf8');
				planStarted = true;
			} catch {
				// plan mode cannot be written: the session still starts, just not in plan mode
			}
		}
		const session = new Session({
			id,
			cwd,
			spec: {
				...this.options.launch({
					cwd,
					resumeId: request.resumeId,
					sessionId: id,
					...(defaults?.model !== undefined ? { model: defaults.model } : {}),
					...(defaults?.thinking !== undefined ? { thinking: defaults.thinking } : {}),
				}),
				cwd,
			},
			logLimit: this.options.logLimit,
			onStderr: (text) => this.options.onStderr?.(id, text),
			onInfoChange: (changed) => {
				if (this.sessions.get(id) === changed) this.notify({ type: 'updated', session: changed.info() });
			},
			onEvent: (event) => this.options.onSessionEvent?.(id, event),
		});
		if (planStarted) {
			session.planMode = true;
		}
		session.start();
		this.sessions.set(id, session);
		if (resumedFile !== undefined) this.transcripts.set(id, resumedFile);
		else this.fresh.add(id);

		if (request.name && !(session instanceof MirrorSession)) {
			// Sent as an RPC command, never as argv: client text must not reach a shell.
			try {
				const response = await session.proc.request({ type: 'set_session_name', name: request.name }, 10_000);
				if (response.success === true) session.name = request.name;
			} catch {
				// best-effort; the session is still usable without a name
			}
		}
		return session;
	}

	private mirrorFor(file: string): MirrorSession | undefined {
		for (const [sessionId, transcript] of this.transcripts) {
			if (transcript !== file) continue;
			const session = this.sessions.get(sessionId);
			if (session instanceof MirrorSession) return session;
		}
		return undefined;
	}

	/**
	 * A chat the phone starts is named after its first message, with a phone in front, so the list of
	 * conversations in PiCode shows where it came from. A chat that already has a name, or that
	 * resumed an older conversation, keeps what it has. Never stops the message from going through.
	 */
	async nameFromFirstPrompt(session: BridgeSession, text: unknown): Promise<void> {
		if (!this.fresh.delete(session.id) || session.name || typeof text !== 'string') return;
		const clean = text.replace(/\s+/g, ' ').trim();
		if (!clean) return;
		const name = `\u{1F4F1} ${clean.length <= 60 ? clean : `${clean.slice(0, 59)}\u2026`}`;
		try {
			const response = await session.proc.request({ type: 'set_session_name', name }, 10_000);
			if (response.success === true) session.name = name;
		} catch {
			// best-effort: the chat works the same without it
		}
	}

	/** A name the person chose: every device hears it, and the first message no longer names the chat. */
	async rename(session: BridgeSession, command: JsonObject): Promise<JsonObject> {
		// Given up before asking pi, so a message sent right behind cannot name the chat over it.
		const wasFresh = this.fresh.delete(session.id);
		let renamed = false;
		try {
			const response = await session.proc.request(command);
			renamed = response.success === true;
			// A mirror reads the name back from the transcript the PiCode chat writes.
			if (renamed && typeof command.name === 'string' && !(session instanceof MirrorSession)) session.name = command.name.trim();
			return response;
		} finally {
			if (!renamed && wasFresh) this.fresh.add(session.id);
		}
	}

	get(id: string): BridgeSession | undefined {
		return this.sessions.get(id);
	}

	/** Transcripts the phone's own pi processes are writing right now. */
	ownedTranscripts(): string[] {
		const files: string[] = [];
		for (const [id, session] of this.sessions) {
			if (session instanceof MirrorSession || session.exited) continue;
			const file = this.transcripts.get(id);
			if (file !== undefined) files.push(file);
		}
		return files;
	}

	/** The phone session that owns `file` right now, if any. */
	findByTranscript(file: string): BridgeSession | undefined {
		const wanted = transcriptKey(file);
		for (const [id, transcript] of this.transcripts) {
			if (transcriptKey(transcript) !== wanted) continue;
			const session = this.sessions.get(id);
			if (session !== undefined && !(session instanceof MirrorSession) && !session.exited) return session;
		}
		return undefined;
	}

	/** Record the transcript a session writes, once pi reports it, and again when pi moved to another one. */
	noteSessionFile(session: BridgeSession, response: JsonObject): void {
		if (session instanceof MirrorSession) return;
		const data = response['data'];
		if (!isObject(data) || typeof data['sessionFile'] !== 'string' || data['sessionFile'].length === 0) return;
		const known = this.transcripts.get(session.id);
		// pi may spell the same path another way: the one already known stays.
		if (known !== undefined && transcriptKey(known) === transcriptKey(data['sessionFile'])) return;
		this.transcripts.set(session.id, data['sessionFile']);
	}

	/**
	 * After a fork, a clone or a new session, pi writes to another transcript under the same process.
	 * Follows it, so PiCode protects the file being written and lets go of the old one.
	 */
	async followTranscript(session: BridgeSession): Promise<void> {
		if (session instanceof MirrorSession) return;
		try {
			const response = await session.proc.request({ type: 'get_state' }, 3_000);
			const data = response['data'];
			if (response.success !== true || !isObject(data)) return;
			this.noteSessionFile(session, response);
			session.name = typeof data['sessionName'] === 'string' && data['sessionName'].length > 0 ? data['sessionName'] : null;
			if (this.sessions.get(session.id) === session) this.notify({ type: 'updated', session: session.info() });
		} catch {
			// the next `get_state` answer corrects it
		}
	}

	/** Ask pi where its transcript is, for a chat started from the phone (pi reveals it after the first message). */
	async learnTranscript(session: BridgeSession): Promise<void> {
		if (session instanceof MirrorSession || this.transcripts.has(session.id)) return;
		for (let attempt = 0; attempt < 4; attempt++) {
			try {
				const response = await session.proc.request({ type: 'get_state' }, 3_000);
				this.noteSessionFile(session, response);
				if (this.transcripts.has(session.id)) return;
			} catch {
				return;
			}
			await new Promise(resolve => setTimeout(resolve, 400));
		}
	}

	/** Turns plan mode on or off for one session; false when that conversation cannot use it. */
	async setPlanMode(id: string, on: boolean): Promise<boolean> {
		const session = this.sessions.get(id);
		if (session === undefined) return false;
		if (session instanceof MirrorSession) {
			const file = this.transcripts.get(id);
			if (file === undefined || this.options.forwardPlanMode === undefined) return false;
			const handled = await this.options.forwardPlanMode(file, on).catch(() => false);
			if (!handled) return false;
			session.planMode = on;
			this.notify({ type: 'updated', session: session.info() });
			return true;
		}
		if (this.options.planFlagDir !== undefined) {
			try {
				mkdirSync(this.options.planFlagDir, { recursive: true });
				writeFileSync(join(this.options.planFlagDir, `${id}.flag`), on ? 'on' : 'off', 'utf8');
			} catch {
				return false;
			}
		}
		session.planMode = on;
		this.notify({ type: 'updated', session: session.info() });
		return true;
	}

	/** Stores a message for later; returns the stored view or a plain reason why it cannot be scheduled. */
	scheduleMessage(id: string, prompt: string, at: number): ScheduledMessage | string {
		const session = this.sessions.get(id);
		if (session === undefined) return 'that session is not open';
		const text = prompt.trim();
		if (text.length === 0 || text.length > 20_000) return 'the message must have between 1 and 20000 characters';
		const now = Date.now();
		if (!Number.isFinite(at) || at <= now || at - now > 366 * 24 * 60 * 60 * 1000) return 'the time must be in the future and within a year';
		const list = this.scheduled.get(id) ?? [];
		if (list.length >= 50) return 'there are too many scheduled messages in this chat';
		const entry: ScheduledEntry = { id: randomUUID(), prompt: text, at: Math.round(at) };
		list.push(entry);
		this.scheduled.set(id, list);
		this.armScheduled(id, entry);
		return { id: entry.id, prompt: entry.prompt, at: entry.at };
	}

	listScheduled(id: string): ScheduledMessage[] {
		return (this.scheduled.get(id) ?? []).map(({ id: entryId, prompt, at }) => ({ id: entryId, prompt, at })).sort((a, b) => a.at - b.at);
	}

	cancelScheduled(id: string, entryId: string): boolean {
		const list = this.scheduled.get(id);
		if (list === undefined) return false;
		const index = list.findIndex(entry => entry.id === entryId);
		if (index < 0) return false;
		const [entry] = list.splice(index, 1);
		if (entry.timer !== undefined) clearTimeout(entry.timer);
		if (list.length === 0) this.scheduled.delete(id);
		return true;
	}

	private armScheduled(sessionId: string, entry: ScheduledEntry): void {
		if (entry.timer !== undefined) clearTimeout(entry.timer);
		const wait = Math.max(0, entry.at - Date.now());
		const MAX_TIMER = 2_147_000_000;
		entry.timer = setTimeout(() => {
			if (wait > MAX_TIMER) {
				this.armScheduled(sessionId, entry);
			} else {
				void this.fireScheduled(sessionId, entry.id);
			}
		}, Math.min(wait, MAX_TIMER));
		unref(entry.timer);
	}

	private async fireScheduled(sessionId: string, entryId: string): Promise<void> {
		const list = this.scheduled.get(sessionId);
		if (list === undefined) return;
		const index = list.findIndex(entry => entry.id === entryId);
		if (index < 0) return;
		const [entry] = list.splice(index, 1);
		if (list.length === 0) this.scheduled.delete(sessionId);
		const session = this.sessions.get(sessionId);
		if (session === undefined || session.exited) return;
		try {
			const command: JsonObject = { type: 'prompt', message: entry.prompt, ...(session.running ? { streamingBehavior: 'followUp' } : {}) };
			await session.proc.request(command, 30_000);
		} catch {
			// The timed message could not be sent; the session's own events say why if pi answered.
		}
	}

	list(): SessionInfo[] {
		return [...this.sessions.values()].map((s) => s.info()).filter((info) => this.isInCurrentScope(info.cwd));
	}

	close(id: string): boolean {
		const session = this.sessions.get(id);
		if (!session) return false;
		for (const entry of this.scheduled.get(id) ?? []) {
			if (entry.timer !== undefined) clearTimeout(entry.timer);
		}
		this.scheduled.delete(id);
		session.proc.stop();
		this.sessions.delete(id);
		this.notify({ type: 'closed', sessionId: id });
		return true;
	}

	closeAll(): void {
		for (const id of [...this.sessions.keys()]) this.close(id);
	}
}

/** Two paths to one transcript compare equal whatever their case or slashes. */
function transcriptKey(file: string): string {
	return resolve(file).replace(/\\/g, '/').toLowerCase();
}
