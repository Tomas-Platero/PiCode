/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The tasks and agents PiCode is running, as the phone sees them, per conversation.
 *
 * The window reads them per PiCode chat (`picode.tasks.byTranscript`) and sends plain boards keyed
 * by the chat's transcript file. The bridge matches a phone session to its transcript and answers
 * `get_tasks { sessionId }` with only that conversation's board. Everything here is validated and
 * trimmed before it reaches a phone: no file paths, no tool arguments, only what the Tasks list
 * shows (a name, what it is, how it stands and its clock).
 */

import { open as openFile } from 'node:fs/promises';
import { resolve } from 'node:path';

export type MobileTaskKind = 'chat' | 'job' | 'agent';
export type MobileTaskState = 'queued' | 'running' | 'waiting' | 'done' | 'failed' | 'stopped';

/** What a phone is told about one task: never a file path and never the full transcript. */
export interface MobileTaskItem {
	readonly id: string;
	readonly kind: MobileTaskKind;
	readonly state: MobileTaskState;
	readonly title: string;
	readonly activity: string;
	readonly startedAt?: number;
	readonly endedAt?: number;
}

/** The same row as the bridge keeps it: the job's output file and an agent's transcript stay on this computer. */
export interface MobileTaskEntry extends MobileTaskItem {
	readonly outputFile?: string;
	readonly transcript?: string;
}

export interface MobileTaskBoard {
	readonly running: readonly MobileTaskEntry[];
	readonly finished: readonly MobileTaskEntry[];
}

/** The public part of a task row, safe to send to a phone. */
export function publicTaskItem(item: MobileTaskEntry): MobileTaskItem {
	return {
		id: item.id,
		kind: item.kind,
		state: item.state,
		title: item.title,
		activity: item.activity,
		...(item.startedAt === undefined ? {} : { startedAt: item.startedAt }),
		...(item.endedAt === undefined ? {} : { endedAt: item.endedAt }),
	};
}

/** How much of a task's live transcript a phone gets at once. */
export const TASK_DETAIL_LIMIT = 32_000;

export interface MobileTaskDetail {
	readonly available: boolean;
	readonly content: string;
}

/** The last bytes of a job's output file, with a mark when it was cut. */
export async function readTaskOutput(file: string, maxBytes = TASK_DETAIL_LIMIT): Promise<string> {
	let handle;
	try {
		handle = await openFile(file, 'r');
		const stat = await handle.stat();
		if (!stat.isFile() || stat.size <= 0) {
			return '';
		}
		const length = Math.min(maxBytes, stat.size);
		const start = stat.size - length;
		const buffer = Buffer.alloc(length);
		const { bytesRead } = await handle.read(buffer, 0, length, start);
		const text = buffer.subarray(0, bytesRead).toString('utf8');
		return start > 0 ? `…\n${text}` : text;
	} catch {
		return '';
	} finally {
		await handle?.close().catch(() => undefined);
	}
}

/** The transcript or live output of one task row: what the phone opens from the session's panel. */
export async function taskDetailOfEntry(item: MobileTaskEntry): Promise<MobileTaskDetail> {
	if (item.transcript !== undefined && item.transcript.length > 0) {
		return { available: true, content: item.transcript.slice(0, TASK_DETAIL_LIMIT) };
	}
	if (item.kind === 'job' && item.outputFile !== undefined && item.outputFile.length > 0) {
		return { available: true, content: await readTaskOutput(item.outputFile) };
	}
	return { available: true, content: '' };
}

/** The transcript or live output of one task of a session: what its row opens on the phone. */
export async function taskDetailForSession(snapshot: MobileTasksSnapshot, file: string | undefined, taskId: string): Promise<MobileTaskDetail> {
	if (file === undefined) {
		return { available: false, content: '' };
	}
	const board = tasksForSession(snapshot, file);
	const item = [...board.running, ...board.finished].find(candidate => candidate.id === taskId);
	if (item === undefined) {
		return { available: false, content: '' };
	}
	return taskDetailOfEntry(item);
}

export interface MobileTasksSnapshot {
	/** Boards of the conversations open in PiCode, keyed by their normalized transcript path. */
	readonly boards: Readonly<Record<string, MobileTaskBoard>>;
}

export function emptyBoard(): MobileTaskBoard {
	return { running: [], finished: [] };
}

export function emptyTasks(): MobileTasksSnapshot {
	return { boards: {} };
}

/** Same comparison key as the editor (`phone-chat-sync.ts` `transcriptKeyOf`). */
export function transcriptKey(file: string): string {
	return resolve(file).replace(/\\/g, '/').toLowerCase();
}

/** The board of one session's transcript, or an empty board when PiCode has none for it. */
export function tasksForSession(snapshot: MobileTasksSnapshot, file: string | undefined): MobileTaskBoard {
	if (file === undefined) {
		return emptyBoard();
	}
	return snapshot.boards[transcriptKey(file)] ?? emptyBoard();
}

const KINDS: ReadonlySet<string> = new Set(['chat', 'job', 'agent']);
const STATES: ReadonlySet<string> = new Set(['queued', 'running', 'waiting', 'done', 'failed', 'stopped']);
const MAX_BOARDS = 100;
const MAX_RUNNING = 50;
const MAX_FINISHED = 20;
const MAX_TRANSCRIPT = 24_000;
const MAX_PATH = 1_000;

function clean(value: unknown, max: number): string | undefined {
	if (typeof value !== 'string') {
		return undefined;
	}
	const text = value.replace(/[\u0000-\u001F\u007F]+/g, ' ').replace(/\s+/g, ' ').trim();
	return text.length === 0 ? undefined : text.slice(0, max);
}

function multiline(value: unknown, max: number): string | undefined {
	if (typeof value !== 'string') {
		return undefined;
	}
	const text = value.replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]+/g, ' ').trim();
	return text.length === 0 ? undefined : text.slice(0, max);
}

function time(value: unknown): number | undefined {
	if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
		return undefined;
	}
	return Math.round(value);
}

function parseList(raw: unknown, limit: number, fallbackState: MobileTaskState, seen: Set<string>): MobileTaskEntry[] {
	if (!Array.isArray(raw)) {
		return [];
	}
	const out: MobileTaskEntry[] = [];
	for (const [index, entry] of raw.slice(0, limit).entries()) {
		if (typeof entry !== 'object' || entry === null) {
			continue;
		}
		const item = entry as Record<string, unknown>;
		const title = clean(item['title'], 160);
		if (title === undefined) {
			continue;
		}
		const kind: MobileTaskKind = typeof item['kind'] === 'string' && KINDS.has(item['kind']) ? item['kind'] as MobileTaskKind : 'job';
		const state: MobileTaskState = typeof item['state'] === 'string' && STATES.has(item['state']) ? item['state'] as MobileTaskState : fallbackState;
		const base = clean(item['id'], 160) ?? `${kind}:${index}`;
		let id = base;
		for (let n = 2; seen.has(id); n++) {
			id = `${base}#${n}`;
		}
		seen.add(id);
		const startedAt = time(item['startedAt']);
		const endedAt = time(item['endedAt']);
		const outputFile = clean(item['outputFile'], MAX_PATH);
		const transcript = multiline(item['transcript'], MAX_TRANSCRIPT);
		out.push({
			id,
			kind,
			state,
			title,
			activity: clean(item['activity'], 500) ?? '',
			...(startedAt === undefined ? {} : { startedAt }),
			...(endedAt === undefined ? {} : { endedAt }),
			...(outputFile === undefined ? {} : { outputFile }),
			...(transcript === undefined ? {} : { transcript }),
		});
	}
	return out;
}

function parseBoard(raw: unknown): MobileTaskBoard {
	if (typeof raw !== 'object' || raw === null) {
		return emptyBoard();
	}
	const value = raw as Record<string, unknown>;
	const seen = new Set<string>();
	return {
		running: parseList(value['running'], MAX_RUNNING, 'running', seen),
		finished: parseList(value['finished'], MAX_FINISHED, 'done', seen),
	};
}

/** Validate an untrusted snapshot from the window; malformed rows are dropped, never half-shown. */
export function parseTasksSnapshot(raw: unknown): MobileTasksSnapshot {
	if (typeof raw !== 'object' || raw === null) {
		return emptyTasks();
	}
	const boardsRaw = (raw as Record<string, unknown>)['boards'];
	if (typeof boardsRaw !== 'object' || boardsRaw === null || Array.isArray(boardsRaw)) {
		return emptyTasks();
	}
	const boards: Record<string, MobileTaskBoard> = {};
	let count = 0;
	for (const [key, value] of Object.entries(boardsRaw as Record<string, unknown>)) {
		if (count >= MAX_BOARDS) {
			break;
		}
		if (key.length === 0 || key.length > 1000) {
			continue;
		}
		boards[key] = parseBoard(value);
		count++;
	}
	return { boards };
}

export function sameTasks(a: MobileTasksSnapshot, b: MobileTasksSnapshot): boolean {
	return JSON.stringify(a) === JSON.stringify(b);
}
