/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/**
 * The working directory a chat session runs in, picked so that it exists.
 *
 * The chat used to hand pi the workspace's first folder as-is. A multi-root workspace keeps a
 * folder in `workspaceFolders` even when it is not on disk — moved, renamed, deleted, or added
 * from a `.code-workspace` whose path no longer resolves — and pi accepted such a directory
 * silently: a session tolerates a missing cwd, but everything pi spawns **into** that directory
 * fails, and Node reports a spawn whose `cwd` does not exist as ENOENT naming the command
 * (`spawn node ENOENT`, `spawn C:\WINDOWS\system32\cmd.exe ENOENT`) — the MCP "need attention"
 * wall the owner saw, pointing at eight commands that were all fine. The rule here is the one
 * that removes the whole class: the session's directory is the first workspace folder that
 * exists on disk, the home directory when none does, and every folder skipped is reported so
 * the sentence the owner reads is about the folder, not about a command.
 *
 * Pure on purpose: no `vscode`, so the chat's handler (`agent.ts`) decides and these tests can
 * exercise the decision with real directories.
 */

import { statSync } from 'node:fs';
import * as path from 'node:path';

/** What a resolution decided: where pi runs, and which folders were skipped for it. */
export interface SessionCwd {
	/** The directory pi runs in: the first workspace folder that exists, else the home one. */
	readonly cwd: string;
	/** Workspace folders skipped because they are not directories on disk, in the editor's order. */
	readonly missing: readonly string[];
}

/** True only for a directory that is there right now. A file with the same name is not. */
function isDirectory(candidate: string): boolean {
	try {
		return statSync(candidate).isDirectory();
	} catch {
		return false;
	}
}

/**
 * Every folder of the list that is not a directory on disk, in the editor's order.
 *
 * Unlike `resolveSessionCwd`'s `missing` — which only names the folders skipped on the way
 * to the first existing one — this checks every folder, wherever it sits in the order: an
 * area context must not present a folder that is gone (the editor keeps it in
 * `workspaceFolders` after a move, rename or delete) as if it were there, just because an
 * earlier folder was.
 */
export function missingDirectories(folders: readonly string[]): readonly string[] {
	return folders.filter(folder => !isDirectory(folder));
}

/**
 * Picks the session directory from the open folders, in the editor's order.
 *
 * `home` is the caller's `os.homedir()`, passed in rather than resolved here so the fallback is
 * visible to the caller — and to the tests.
 */
export function resolveSessionCwd(folders: readonly string[], home: string): SessionCwd {
	const missing: string[] = [];
	for (const folder of folders) {
		if (isDirectory(folder)) {
			return { cwd: folder, missing };
		}
		missing.push(folder);
	}
	// No folder is on disk: pi still has to run somewhere real, and the home directory is the
	// one place that exists without this editor guessing at the workspace.
	return { cwd: home, missing };
}

/** Whether two paths name the same folder, the way the disk compares them. */
function sameFolder(a: string, b: string): boolean {
	const [left, right] = [path.resolve(a), path.resolve(b)];
	return process.platform === 'win32' ? left.toLowerCase() === right.toLowerCase() : left === right;
}

/**
 * The open folders with the chat's own project first, so {@link resolveSessionCwd} starts there.
 *
 * `chosen` is the project the chat was started in, or the one its conversation ran in. One that is
 * not open in this window any more changes nothing: the chat works in the first folder, as always.
 */
export function foldersFrom(chosen: string | undefined, folders: readonly string[]): readonly string[] {
	const own = chosen === undefined ? undefined : folders.find(folder => sameFolder(folder, chosen));
	return own === undefined ? folders : [own, ...folders.filter(folder => folder !== own)];
}

/** Beside a repository, the folder that holds the copies PiCode makes of it for its sessions (`session-worktree.ts`). */
export const WORKTREES_FOLDER = '.picode-worktrees';

/**
 * The project `folder` belongs to: the repository a PiCode worktree was made from, or the folder
 * itself. A repository can hold several projects: `madeFor`, when known, says which one the worktree
 * was made for. Without it, a folder open inside the repository is taken for the one.
 */
export function projectFolderOf(folder: string, open: readonly string[] = [], madeFor?: string): string {
	const parts = path.resolve(folder).split(path.sep);
	const at = parts.indexOf(WORKTREES_FOLDER);
	if (at < 1 || parts[at + 1] === undefined) {
		return folder;
	}
	const repo = [...parts.slice(0, at), parts[at + 1]].join(path.sep);
	const inRepo = (project: string): boolean => {
		const inside = path.relative(repo, project);
		return !inside.startsWith('..') && !path.isAbsolute(inside);
	};
	const known = madeFor !== undefined && inRepo(madeFor) ? madeFor : undefined;
	return (known === undefined ? undefined : open.find(project => sameFolder(project, known)))
		?? open.find(project => sameFolder(project, repo))
		?? known
		?? open.find(inRepo)
		?? repo;
}
