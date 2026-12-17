/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** Running git for the Review page and reading what it prints; `review-repo.ts` puts it together. */

import { execFile } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import * as path from 'node:path';

export type ReviewStatus = 'added' | 'modified' | 'deleted' | 'renamed' | 'conflict';

export interface DiffLine {
	readonly kind: 'context' | 'add' | 'del' | 'hunk';
	readonly text: string;
	/** Line numbers before and after, as the diff's margin shows them. */
	readonly before?: number;
	readonly after?: number;
}

export interface ReviewDiff {
	readonly lines: readonly DiffLine[];
	readonly binary: boolean;
	readonly truncated: boolean;
}

export interface ReviewResult {
	readonly ok: boolean;
	/** Git's own words when it failed. */
	readonly detail: string;
}

const GIT_TIMEOUT_MS = 30_000;
/** A hook or an upload may take far longer than a read. */
export const WRITE_TIMEOUT_MS = 5 * 60_000;
const MAX_DIFF_LINES = 3_000;
const MAX_NEW_FILE_BYTES = 2 * 1024 * 1024;
/** What git compares against in a repository that has no commit yet. */
export const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

interface Run {
	readonly ok: boolean;
	readonly stdout: string;
	readonly stderr: string;
}

export function run(cwd: string, args: readonly string[], timeout = GIT_TIMEOUT_MS): Promise<Run> {
	return new Promise(resolve => {
		// Literal pathspecs: a file called `*.ts` or `:x` means that file, never a pattern.
		execFile('git', ['--literal-pathspecs', '-c', 'core.quotepath=false', ...args], {
			cwd, windowsHide: true, timeout, maxBuffer: 32 * 1024 * 1024,
			env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
		}, (error, stdout, stderr) => resolve({ ok: !error, stdout, stderr: (stderr || error?.message || '').trim() }));
	});
}

/** The two status letters and paths of each entry of `git status --porcelain=v1 -z`. */
export function parseStatusCodes(text: string): { x: string; y: string; path: string; from?: string }[] {
	const parts = text.split('\0');
	const entries: { x: string; y: string; path: string; from?: string }[] = [];
	for (let index = 0; index < parts.length; index++) {
		const entry = parts[index];
		if (entry.length < 4) {
			continue;
		}
		const from = entry[0] === 'R' || entry[0] === 'C' ? parts[++index] : undefined;
		entries.push({ x: entry[0], y: entry[1], path: entry.slice(3), ...(from !== undefined && entry[0] === 'R' ? { from } : {}) });
	}
	return entries;
}

/** `git diff --numstat -z`: lines added and removed per path. */
export function parseNumstatByPath(text: string): Map<string, { added: number; removed: number }> {
	const counts = new Map<string, { added: number; removed: number }>();
	const parts = text.split('\0');
	for (let index = 0; index < parts.length; index++) {
		const match = /^(\d+|-)\t(\d+|-)\t(.*)$/s.exec(parts[index]);
		if (!match) {
			continue;
		}
		// A rename leaves the name empty here and writes the old and new names after it.
		let file = match[3];
		if (file === '') {
			index += 2;
			file = parts[index];
		}
		counts.set(file, { added: Number(match[1]) || 0, removed: Number(match[2]) || 0 });
	}
	return counts;
}

/** A unified diff of one file, without git's header lines. */
export function parseDiff(text: string): ReviewDiff {
	const lines: DiffLine[] = [];
	let inHunk = false;
	let binary = false;
	let before = 0;
	let after = 0;
	for (const line of text.replace(/\n$/, '').split('\n')) {
		if (line.startsWith('@@')) {
			inHunk = true;
			const starts = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line);
			before = Number(starts?.[1] ?? 0);
			after = Number(starts?.[2] ?? 0);
			lines.push({ kind: 'hunk', text: line.replace(/^@@[^@]*@@ ?/, '') });
		} else if (line.startsWith('diff --git ')) {
			inHunk = false;
		} else if (!inHunk) {
			binary ||= line.startsWith('Binary files ');
		} else if (!line.startsWith('\\')) {
			const kind = line[0] === '+' ? 'add' : line[0] === '-' ? 'del' : 'context';
			lines.push({
				kind,
				text: line.slice(1).replace(/\r$/, ''),
				...(kind === 'add' ? {} : { before: before++ }),
				...(kind === 'del' ? {} : { after: after++ }),
			});
		}
		if (lines.length >= MAX_DIFF_LINES) {
			return { lines, binary, truncated: true };
		}
	}
	return { lines, binary, truncated: false };
}

export async function textOfNewFile(root: string, file: string): Promise<string | undefined> {
	try {
		const full = path.join(root, file);
		return (await stat(full)).size <= MAX_NEW_FILE_BYTES ? await readFile(full, 'utf8') : undefined;
	} catch {
		return undefined;
	}
}
