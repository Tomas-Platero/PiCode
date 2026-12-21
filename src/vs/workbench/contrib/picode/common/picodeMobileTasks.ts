/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Pure helpers for the per-conversation tasks list the editor sends to the phone bridge: it takes
 * what `picode.tasks.byTranscript` answers (boards keyed by transcript path) and keeps only the
 * plain fields the phone draws. No paths reach the phone: the bridge uses the keys to match a
 * session and sends only that session's board.
 */

export type MobileTaskKind = 'chat' | 'job' | 'agent';
export type MobileTaskState = 'queued' | 'running' | 'waiting' | 'done' | 'failed' | 'stopped';

export interface MobileTaskItem {
	readonly id: string;
	readonly kind: MobileTaskKind;
	readonly state: MobileTaskState;
	readonly title: string;
	readonly activity: string;
	readonly startedAt?: number;
	readonly endedAt?: number;
	/** Where a job writes its output; stays in the bridge and is never sent to a phone. */
	readonly outputFile?: string;
	/** An agent's transcript as plain text; stays in the bridge for the task detail request. */
	readonly transcript?: string;
}

export interface MobileTaskBoard {
	readonly running: readonly MobileTaskItem[];
	readonly finished: readonly MobileTaskItem[];
}

export interface MobileTasksSnapshot {
	readonly boards: Readonly<Record<string, MobileTaskBoard>>;
}

const KINDS: ReadonlySet<string> = new Set(['chat', 'job', 'agent']);
const STATES: ReadonlySet<string> = new Set(['queued', 'running', 'waiting', 'done', 'failed', 'stopped']);
const MAX_BOARDS = 100;
const MAX_RUNNING = 50;
const MAX_FINISHED = 20;

function text(value: unknown, max: number): string {
	return typeof value === 'string' ? value.replace(/[\u0000-\u001F\u007F]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

/** Long text (a transcript) keeps its line breaks; control characters other than newline and tab are flattened. */
function multiline(value: unknown, max: number): string {
	return typeof value === 'string'
		? value.replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]+/g, ' ').trim().slice(0, max)
		: '';
}

function stamp(value: unknown): number | undefined {
	return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : undefined;
}

const MAX_TRANSCRIPT = 24_000;
const MAX_PATH = 1_000;

function rows(raw: unknown, limit: number, fallbackState: MobileTaskState): MobileTaskItem[] {
	if (!Array.isArray(raw)) {
		return [];
	}
	const out: MobileTaskItem[] = [];
	const seen = new Set<string>();
	for (const [index, entry] of raw.slice(0, limit).entries()) {
		if (typeof entry !== 'object' || entry === null) {
			continue;
		}
		const item = entry as Record<string, unknown>;
		const title = text(item['title'], 160);
		if (title.length === 0) {
			continue;
		}
		const kind: MobileTaskKind = typeof item['kind'] === 'string' && KINDS.has(item['kind']) ? item['kind'] as MobileTaskKind : 'job';
		const state: MobileTaskState = typeof item['state'] === 'string' && STATES.has(item['state']) ? item['state'] as MobileTaskState : fallbackState;
		const agentId = text(item['agentId'], 160);
		const startedAt = stamp(item['startedAt']);
		const endedAt = stamp(item['endedAt']);
		const outputFile = text(item['outputFile'], MAX_PATH);
		const transcript = multiline(item['transcript'], MAX_TRANSCRIPT);
		const base = agentId.length > 0 ? `agent:${agentId}` : `${kind}:${index}:${startedAt ?? 0}:${title.slice(0, 40)}`;
		let id = base;
		for (let n = 2; seen.has(id); n++) {
			id = `${base}#${n}`;
		}
		seen.add(id);
		out.push({
			id,
			kind,
			state,
			title,
			activity: text(item['activity'], 500),
			...(startedAt === undefined ? {} : { startedAt }),
			...(endedAt === undefined ? {} : { endedAt }),
			...(outputFile.length === 0 ? {} : { outputFile }),
			...(transcript.length === 0 ? {} : { transcript }),
		});
	}
	return out;
}

function boardOf(raw: unknown): MobileTaskBoard {
	if (typeof raw !== 'object' || raw === null) {
		return { running: [], finished: [] };
	}
	const value = raw as Record<string, unknown>;
	return {
		running: rows(value['running'], MAX_RUNNING, 'running'),
		finished: rows(value['finished'], MAX_FINISHED, 'done'),
	};
}

/** The snapshot the bridge expects from the connector's per-transcript task boards. */
export function taskSnapshotOf(byTranscript: unknown): MobileTasksSnapshot {
	if (typeof byTranscript !== 'object' || byTranscript === null || Array.isArray(byTranscript)) {
		return { boards: {} };
	}
	const boards: Record<string, MobileTaskBoard> = {};
	let count = 0;
	for (const [key, value] of Object.entries(byTranscript as Record<string, unknown>)) {
		if (count >= MAX_BOARDS) {
			break;
		}
		if (key.length === 0 || key.length > 1000) {
			continue;
		}
		boards[key] = boardOf(value);
		count++;
	}
	return { boards };
}
