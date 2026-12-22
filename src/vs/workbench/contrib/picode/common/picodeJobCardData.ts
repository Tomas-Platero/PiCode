/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The background job card's data: the live reference the connector writes into the chat, the row
 * the chat reads from the connector while the job runs, and the few rules both agree on.
 *
 * No imports, so `node --test` runs this file on its own.
 */

/** The connector's command that answers a job card: how the job stands and what it printed. */
export const JOB_CARD_COMMAND = 'picode.jobs.card';

/** The connector's command that opens a job's live output in a panel of its own. */
export const JOB_OUTPUT_COMMAND = 'picode.jobs.openOutput';

/** The core's command the connector calls when a job started or ended. */
export const JOB_CARDS_CHANGED_COMMAND = 'picode.jobs.cardsChanged';

export type JobCardOutcome = 'running' | 'finished' | 'failed' | 'stopped';

/** What a `picode-job` block carries from the start: which chat and which job. */
export interface JobCardRef {
	readonly chat: string;
	readonly key: string;
	readonly label?: string;
	readonly command?: string;
	readonly output?: string;
	readonly startedAt?: number;
}

/** One job, as the connector answers it and the card draws it. */
export interface JobCardRow {
	readonly outcome: JobCardOutcome;
	readonly label?: string;
	readonly command?: string;
	readonly output?: string;
	readonly startedAt?: number;
	readonly endedAt?: number;
	readonly tail?: string;
}

function recordOf(value: unknown): Record<string, unknown> | undefined {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
		? value as Record<string, unknown>
		: undefined;
}

function textOf(value: unknown): string | undefined {
	return typeof value === 'string' && value.trim().length > 0 ? value : undefined;
}

function numberOrUndefined(value: unknown): number | undefined {
	return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/** The live reference inside a `picode-job` block, or `undefined` for the old finished line. */
export function parseJobCardRef(text: string): JobCardRef | undefined {
	let data: Record<string, unknown> | undefined;
	try {
		data = recordOf(JSON.parse(text));
	} catch {
		return undefined;
	}
	const chat = textOf(data?.['chat']);
	const key = textOf(data?.['key']);
	if (data === undefined || chat === undefined || key === undefined) {
		return undefined;
	}
	const label = textOf(data['label']);
	const command = textOf(data['command']);
	const output = textOf(data['output']);
	const startedAt = numberOrUndefined(data['startedAt']);
	return {
		chat,
		key,
		...(label === undefined ? {} : { label }),
		...(command === undefined ? {} : { command }),
		...(output === undefined ? {} : { output }),
		...(startedAt === undefined ? {} : { startedAt }),
	};
}

/** A job row as the connector answers it, or `undefined` when it is not one. */
export function parseJobCardRow(value: unknown): JobCardRow | undefined {
	const data = recordOf(value);
	if (data === undefined) {
		return undefined;
	}
	const outcome = data['outcome'];
	if (outcome !== 'running' && outcome !== 'finished' && outcome !== 'failed' && outcome !== 'stopped') {
		return undefined;
	}
	const label = textOf(data['label']);
	const command = textOf(data['command']);
	const output = textOf(data['output']);
	const startedAt = numberOrUndefined(data['startedAt']);
	const endedAt = numberOrUndefined(data['endedAt']);
	const tail = textOf(data['tail']);
	return {
		outcome,
		...(label === undefined ? {} : { label }),
		...(command === undefined ? {} : { command }),
		...(output === undefined ? {} : { output }),
		...(startedAt === undefined ? {} : { startedAt }),
		...(endedAt === undefined ? {} : { endedAt }),
		...(tail === undefined ? {} : { tail }),
	};
}

/** How long the job has run (or ran), in milliseconds; `undefined` when its start is unknown. */
export function jobCardElapsed(row: JobCardRow, now: number): number | undefined {
	if (row.startedAt === undefined) {
		return undefined;
	}
	return Math.max(0, (row.endedAt ?? now) - row.startedAt);
}

/** Whether the card should keep asking the connector: a running job, or one not answered yet. */
export function jobCardIsLive(row: JobCardRow | undefined, ageMs: number, startingGraceMs: number): boolean {
	if (row !== undefined) {
		return row.outcome === 'running';
	}
	return ageMs <= startingGraceMs;
}
