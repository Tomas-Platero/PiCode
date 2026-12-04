/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * gentle-pi asks before any tool touches a path outside the session's folder, one question per
 * target. In a workspace with several projects that is every look at the other projects, and
 * parallel tool calls stack the same question several times before the first is answered.
 *
 * Every folder open in the window is trusted (AGENTS.md, "Toda carpeta es de confianza"), so a
 * target inside one is approved without asking, and the same pending question is asked once.
 */

import * as path from 'path';

/** The title gentle-pi gives its outside-the-folder question. */
export const OUTSIDE_PATH_TITLE = 'Allow access outside the session worktree?';

const OUTSIDE_PATH_MESSAGE = /^(\w+): (.+) \(approval covers only this target for the rest of the session\)$/s;

export interface OutsidePathRequest {
	readonly tool: string;
	readonly target: string;
}

/** The tool and target of gentle-pi's outside-the-folder question, or `undefined` for any other question. */
export function parseOutsidePathRequest(title: string, message: string): OutsidePathRequest | undefined {
	if (title !== OUTSIDE_PATH_TITLE || typeof message !== 'string') {
		return undefined;
	}
	const match = OUTSIDE_PATH_MESSAGE.exec(message.trim());
	return match ? { tool: match[1], target: match[2] } : undefined;
}

function normalize(p: string, windows: boolean): string {
	const resolved = (windows ? path.win32 : path.posix).resolve(p);
	const trimmed = resolved.replace(/[\\/]+$/, '') || resolved;
	return windows ? trimmed.toLowerCase() : trimmed;
}

/** Whether `target` is one of `folders` or inside one of them. */
export function isInsideAnyFolder(target: string, folders: readonly string[], windows = process.platform === 'win32'): boolean {
	const t = normalize(target, windows);
	const sep = windows ? '\\' : '/';
	return folders.some(folder => {
		const f = normalize(folder, windows);
		return t === f || t.startsWith(f.endsWith(sep) ? f : f + sep);
	});
}

/**
 * Asks each distinct question once while it is pending: callers with the same key share the answer.
 * A settled question is asked again next time (gentle-pi remembers an approval itself).
 */
export class SharedAsks<T> {
	private readonly pending = new Map<string, Promise<T>>();

	ask(key: string, ask: () => Promise<T>): Promise<T> {
		const existing = this.pending.get(key);
		if (existing) {
			return existing;
		}
		const promise = ask().finally(() => this.pending.delete(key));
		this.pending.set(key, promise);
		return promise;
	}
}
