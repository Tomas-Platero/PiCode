/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { randomUUID } from 'node:crypto';
import { readdirSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { isSessionId, listHistory, type HistoryItem } from './history.js';
import type { PiLaunchSpec } from './piProcess.js';
import type { SessionInfo } from './protocol.js';
import { Session } from './session.js';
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
	onStderr?(sessionId: string, text: string): void;
}

const MAX_RESUME_LOOKUP = 400;

export class SessionManager {
	private readonly roots: string[];
	private readonly sessions = new Map<string, Session>();
	private readonly options: SessionManagerOptions;
	private readonly watchers = new Set<(update: SessionUpdate) => void>();

	constructor(options: SessionManagerOptions) {
		if (options.allowedRoots.length === 0) throw new Error('at least one allowed root is required');
		this.options = options;
		this.roots = options.allowedRoots.map((root) => realpathSync(resolve(root)));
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

	async create(request: { cwd?: string; name?: string; resumeId?: string }): Promise<Session> {
		const live = [...this.sessions.values()].filter((s) => !s.exited).length;
		if (live >= (this.options.maxSessions ?? 8)) throw new Error('too many active sessions');

		let requestedCwd = request.cwd;
		if (request.resumeId !== undefined) {
			// Only ids the bridge itself lists are accepted, and the session keeps the folder it was recorded in.
			const stored = isSessionId(request.resumeId) ? this.history(MAX_RESUME_LOOKUP).find((item) => item.id === request.resumeId) : undefined;
			if (!stored) throw new Error('that conversation is not available');
			requestedCwd = stored.cwd;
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

		if (request.name) {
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

	get(id: string): Session | undefined {
		return this.sessions.get(id);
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
