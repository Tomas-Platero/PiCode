/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/**
 * The step lists the agent keeps while it works (`todo`), saved with their conversation so they can
 * be read again in full: the Status column only shows the latest one, cut to its width, and drops it
 * a few minutes after it ends.
 *
 * Each list is a Markdown file in `plans/<session>/steps/`. A list that shares a step with the one
 * before is the same plan moving on and rewrites its file; a list with no step in common is a new plan
 * and gets a file of its own. Nothing here imports `vscode`, so `node --test` runs it directly.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { l10n } from './l10n.ts';
import type { TodoRow, TodoStatus } from './agent-todo.ts';
import { todoProgress } from './agent-todo.ts';
import { planFolderOf } from './plan-mode.ts';

/** The folder that holds a conversation's step lists. */
export function stepsFolderOf(plansDir: string, sessionId: string): string | undefined {
	const folder = planFolderOf(plansDir, sessionId);
	return folder === undefined ? undefined : path.join(folder, 'steps');
}

const MARKS: Record<TodoStatus, string> = {
	done: '✅',
	in_progress: '🔄',
	pending: '⬜',
	blocked: '⛔',
	dropped: '➖',
};

/** A list as the document it is saved as. */
export function stepsDocument(tasks: readonly TodoRow[], updatedAt: number): string {
	const lines = [`# ${l10n.t('Plan')} · ${todoProgress(tasks)}`, '', `_${new Date(updatedAt).toLocaleString()}_`, ''];
	for (const task of tasks) {
		const title = task.status === 'dropped' ? `~~${task.title}~~` : task.title;
		lines.push(`${task.id}. ${MARKS[task.status]} ${title}`);
		if (task.note !== undefined) {
			lines.push(`   > ${task.note.replace(/\r?\n/g, ' ')}`);
		}
	}
	return `${lines.join('\n')}\n`;
}

/** The file a new list is saved as: when it started and its first step, so the folder reads in order. */
export function stepsFileName(tasks: readonly TodoRow[], startedAt: number): string {
	const stamp = new Date(startedAt).toISOString().slice(0, 16).replace('T', ' ').replace(':', '-');
	const first = (tasks[0]?.title ?? '').replace(/[<>:"/\\|?*\u0000-\u001f`]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim().replace(/[. ]+$/, '');
	return `${stamp}${first.length === 0 ? '' : ` ${first}`}.md`;
}

/** Whether two lists are the same plan moving on: they share at least one step. */
export function isSamePlan(before: readonly string[], after: readonly TodoRow[]): boolean {
	const known = new Set(before);
	return after.some(task => known.has(task.title));
}

/** Remembers, per conversation, which file its current list is written to. */
export class StepsRecorder {
	private readonly current = new Map<string, { readonly file: string; readonly titles: readonly string[] }>();
	private last: string | undefined;
	private readonly plansDir: () => string | undefined;

	constructor(plansDir: () => string | undefined) {
		this.plansDir = plansDir;
	}

	/** Saves a list the agent wrote. An empty list (the agent cleared it) saves nothing. Returns the file. */
	record(sessionId: string, tasks: readonly TodoRow[], now: number): string | undefined {
		const plansDir = this.plansDir();
		const folder = plansDir === undefined ? undefined : stepsFolderOf(plansDir, sessionId);
		if (folder === undefined || tasks.length === 0) {
			return undefined;
		}
		const previous = this.current.get(sessionId);
		const file = previous !== undefined && isSamePlan(previous.titles, tasks) ? previous.file : path.join(folder, stepsFileName(tasks, now));
		try {
			fs.mkdirSync(folder, { recursive: true });
			fs.writeFileSync(file, stepsDocument(tasks, now), 'utf8');
		} catch {
			return undefined;
		}
		this.current.set(sessionId, { file, titles: tasks.map(task => task.title) });
		this.last = file;
		return file;
	}

	/** The list saved last in this window, if its file is still there. */
	latest(): string | undefined {
		return this.last !== undefined && fs.existsSync(this.last) ? this.last : undefined;
	}
}

/** A conversation's saved step lists, newest first. */
export function savedSteps(plansDir: string, sessionId: string): string[] {
	const folder = stepsFolderOf(plansDir, sessionId);
	if (folder === undefined) {
		return [];
	}
	try {
		return fs.readdirSync(folder).filter(name => name.endsWith('.md')).sort().reverse().map(name => path.join(folder, name));
	} catch {
		return [];
	}
}
