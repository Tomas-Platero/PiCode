/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The live card of a shell command the agent runs: the reference the connector writes into the
 * chat, the row the chat reads from the connector while it runs, and the rules both share.
 *
 * No imports, so `node --test` runs this file on its own.
 */

/** The connector's command that answers a command card: how it stands and what it printed. */
export const COMMAND_CARD_COMMAND = 'picode.cmds.card';

export type CommandCardOutcome = 'running' | 'finished' | 'failed';

/** What a `picode-cmd` block carries: which chat and which tool call. */
export interface CommandCardRef {
	readonly chat: string;
	readonly id: string;
	readonly command?: string;
	readonly startedAt?: number;
}

/** One command, as the connector answers it and the card draws it. */
export interface CommandCardRow {
	readonly outcome: CommandCardOutcome;
	readonly command?: string;
	readonly output?: string;
	readonly startedAt?: number;
	readonly endedAt?: number;
}

function recordOf(value: unknown): Record<string, unknown> | undefined {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
		? value as Record<string, unknown>
		: undefined;
}

function textOf(value: unknown): string | undefined {
	return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function numberOrUndefined(value: unknown): number | undefined {
	return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/** The reference inside a `picode-cmd` block, or `undefined` when it is not one. */
export function parseCommandCardRef(text: string): CommandCardRef | undefined {
	let data: Record<string, unknown> | undefined;
	try {
		data = recordOf(JSON.parse(text));
	} catch {
		return undefined;
	}
	const chat = textOf(data?.['chat']);
	const id = textOf(data?.['id']);
	if (data === undefined || chat === undefined || id === undefined) {
		return undefined;
	}
	const command = textOf(data['command']);
	const startedAt = numberOrUndefined(data['startedAt']);
	return {
		chat,
		id,
		...(command === undefined ? {} : { command }),
		...(startedAt === undefined ? {} : { startedAt }),
	};
}

/** A command row as the connector answers it, or `undefined` when it is not one. */
export function parseCommandCardRow(value: unknown): CommandCardRow | undefined {
	const data = recordOf(value);
	if (data === undefined) {
		return undefined;
	}
	const outcome = data['outcome'];
	if (outcome !== 'running' && outcome !== 'finished' && outcome !== 'failed') {
		return undefined;
	}
	const command = textOf(data['command']);
	const output = textOf(data['output']);
	const startedAt = numberOrUndefined(data['startedAt']);
	const endedAt = numberOrUndefined(data['endedAt']);
	return {
		outcome,
		...(command === undefined ? {} : { command }),
		...(output === undefined ? {} : { output }),
		...(startedAt === undefined ? {} : { startedAt }),
		...(endedAt === undefined ? {} : { endedAt }),
	};
}

/** How long the command has run (or ran), in milliseconds; `undefined` when its start is unknown. */
export function commandCardElapsed(row: CommandCardRow, now: number): number | undefined {
	if (row.startedAt === undefined) {
		return undefined;
	}
	return Math.max(0, (row.endedAt ?? now) - row.startedAt);
}

/** Whether the card should keep asking the connector: a running command, or one not answered yet. */
export function commandCardIsLive(row: CommandCardRow | undefined, ageMs: number, startingGraceMs: number): boolean {
	if (row !== undefined) {
		return row.outcome === 'running';
	}
	return ageMs <= startingGraceMs;
}

/** A command's output as its card shows it: no terminal colours, and carriage returns as line breaks. */
export function plainCommandOutput(text: string): string {
	return text
		.replace(/\u001b\[[0-9;?]*[A-Za-z]|\u001b\][^\u0007]*(?:\u0007|\u001b\\)/g, '')
		.replace(/\r\n/g, '\n')
		.replace(/\r/g, '\n');
}
