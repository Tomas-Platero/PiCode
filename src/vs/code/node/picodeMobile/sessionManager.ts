/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { randomUUID } from 'node:crypto';
import { readdirSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { isSessionId, listHistory, listTranscripts, type HistoryItem, type StoredTranscript } from './history.js';
import { MirrorSession } from './mirrorSession.js';
import type { PiLaunchSpec } from './piProcess.js';
import { isObject, type JsonObject, type SessionInfo } from './protocol.js';
import { Session, type BridgeSession } from './session.js';
import type { WorkspaceOptions } from './workspace.js';

export type SessionUpdate = { type: 'updated'; session: SessionInfo } | { type: 'closed'; sessionId: string };

export interface SessionManagerOptions {
	/** Folders a phone may start sessions in (the folder allowlist). The first one is the default. */
	allowedRoots: string[];
	/** `resumeId` is set when reopening a stored conversation; it has already been validated as a plain id. */
	launch(context: { cwd: string; resumeId?: string }): PiLaunchSpec;
	/** Where PiCode's pi keeps its transcripts (for the history list). Required: there is no default, so the pi on the PATH is never read. */
	sessionsDir: string;
	maxSessions?: number;
	logLimit?: number;
	/** How often a read-only mirror checks its transcript for new messages. Tests use a small value. */
	mirrorPollMs?: number;
	/** Hands a message typed on the phone to the PiCode chat that holds the transcript. False when no chat took it. */
	forwardPrompt?(file: string, text: string): Promise<boolean>;
	onStderr?(sessionId: string, text: string): void;
}

const MAX_RESUME_LOOKUP = 400;

export class SessionManager {
	private readonly roots: string[];
	private readonly sessions = new Map<string, BridgeSession>();
	private readonly options: SessionManagerOptions;
	private readonly watchers = new Set<(update: SessionUpdate) => void>();
	/** The transcript each live session writes to: known at once for a resumed one, learned from pi after a fresh one's first message. */
	private readonly transcripts = new Map<string, string>();
	/** Transcripts a chat open in PiCode holds, as comparison keys. */
	private held = new Set<string>();
	/** Sessions the phone started from nothing that have not been given their phone name yet. */
	private readonly fresh = new Set<string>();

	constructor(options: SessionManagerOptions) {
		if (options.allowedRoots.length === 0) throw new Error('at least one allowed root is required');
		this.options = options;
		this.roots = options.allowedRoots.map((root) => realpathSync(resolve(root)));
	}

	/** The transcript files that chats open in PiCode hold. The phone never writes to one of them. */
	setHeld(files: readonly string[]): void {
		this.held = new Set(files.map(transcriptKey));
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
		let real: string;
		try {
			real = realpathSync(resolve(requested ?? this.roots[0]));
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

	/** Stored conversations of allowed folders, newest first. */
	history(limit?: number): HistoryItem[] {
		return listHistory({
			sessionsDir: this.options.sessionsDir,
			isAllowedCwd: (cwd) => this.isAllowedCwd(cwd),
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

	async create(request: { cwd?: string; name?: string; resumeId?: string }): Promise<BridgeSession> {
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
		const session = new Session({
			id,
			cwd,
			spec: { ...this.options.launch({ cwd, resumeId: request.resumeId }), cwd },
			logLimit: this.options.logLimit,
			onStderr: (text) => this.options.onStderr?.(id, text),
			onInfoChange: (changed) => {
				if (this.sessions.get(id) === changed) this.notify({ type: 'updated', session: changed.info() });
			},
		});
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

	/** Record the transcript a session writes, once pi reports it. */
	noteSessionFile(session: BridgeSession, response: JsonObject): void {
		if (session instanceof MirrorSession || this.transcripts.has(session.id)) return;
		const data = response['data'];
		if (!isObject(data) || typeof data['sessionFile'] !== 'string' || data['sessionFile'].length === 0) return;
		this.transcripts.set(session.id, data['sessionFile']);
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

	list(): SessionInfo[] {
		return [...this.sessions.values()].map((s) => s.info());
	}

	close(id: string): boolean {
		const session = this.sessions.get(id);
		if (!session) return false;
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
