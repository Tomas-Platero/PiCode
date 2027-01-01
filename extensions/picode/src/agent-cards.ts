/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/**
 * The chat's own cards for work pi hands off: the agents it launches, a background job that ended,
 * and the steps of a turn it ran on its own.
 *
 * Each card travels in the answer as a fenced block the chat draws itself (` ```picode-agents `,
 * ` ```picode-job `, ` ```picode-steps `, see `chatNativeCodeBlocks.ts`), so it stays in the
 * transcript. The agents card only carries which chat and when: its rows are read live from the
 * agents' published state, and kept once every agent has finished so a reopened chat still has them.
 *
 * No `vscode` import, so `node --test` runs this file directly.
 */

import type { AnswerFile } from './artifacts.ts';
import type { AgentTaskRow } from './gentle-agents-store.ts';
import type { GentleJob, JobOutcome } from './background-jobs.ts';
import type { JobCardRef } from './background-cards.ts';
import { l10n } from './l10n.ts';

export const AGENTS_BLOCK = 'picode-agents';
export const JOB_BLOCK = 'picode-job';
export const CMD_BLOCK = 'picode-cmd';
export const STEPS_BLOCK = 'picode-steps';
export const FILES_BLOCK = 'picode-files';

/** gentle-pi's subagent tools: launching, waiting for and listing agents. The agents card shows them all. */
export function isSubagentTool(toolName: string): boolean {
	return toolName.startsWith('subagent_');
}

/** A fenced block of JSON. Backticks are escaped so a label can never close the fence early. */
export function fencedBlock(language: string, data: unknown): string {
	const json = JSON.stringify(data).replace(/`/g, '\\u0060');
	return `\n\n\`\`\`${language}\n${json}\n\`\`\`\n\n`;
}

/** The files an answer made, as cards that open them (`picodeChatFileCards.ts`). Empty when it made none. */
export function filesBlock(files: readonly AnswerFile[]): string {
	return files.length === 0 ? '' : fencedBlock(FILES_BLOCK, { files });
}

/** Which chat's agents a card shows, and from when. */
export interface AgentsCardRef {
	readonly chat: string;
	readonly since: number;
}

export function agentsBlock(ref: AgentsCardRef): string {
	return fencedBlock(AGENTS_BLOCK, { chat: ref.chat, since: ref.since });
}

/** One row of the agents card, in the words the person reads. */
export interface AgentCardRow {
	readonly id: string;
	readonly title: string;
	/** The role that runs it, shortened: `gentle-ai-worker` reads as `worker`. */
	readonly role: string;
	readonly state: 'queued' | 'running' | 'waiting' | 'done' | 'failed' | 'stopped';
	/** What it is doing now, or what it came to. */
	readonly activity: string;
	readonly startedAt?: number;
	readonly endedAt?: number;
}

/** A row whose start is a moment before the card's still belongs to it: the call and the push race. */
const START_SLACK_MS = 2_000;

/** The agents a card shows: those started inside its window, in the order they started. */
export function agentCardRows(rows: readonly AgentTaskRow[], since: number, until?: number): AgentCardRow[] {
	return rows
		.filter(row => row.startedAt !== undefined && row.startedAt >= since - START_SLACK_MS && (until === undefined || row.startedAt <= until))
		.sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0))
		.map(agentCardRow);
}

function agentCardRow(row: AgentTaskRow): AgentCardRow {
	return {
		id: row.id,
		title: row.label.length > 0 ? row.label : row.agent.length > 0 ? row.agent : l10n.t('Agent {0}', row.id),
		role: shortRole(row.agent),
		state: cardState(row),
		activity: agentActivity(row),
		...(row.startedAt === undefined ? {} : { startedAt: row.startedAt }),
		...(row.endedAt === undefined ? {} : { endedAt: row.endedAt }),
	};
}

/** `gentle-ai-worker` → `worker`; any other role as it is. */
export function shortRole(agent: string): string {
	return agent.replace(/^gentle-ai-/, '');
}

function cardState(row: AgentTaskRow): AgentCardRow['state'] {
	switch (row.status) {
		case 'queued': return 'queued';
		case 'running': return 'running';
		case 'waiting': return 'waiting';
		case 'completed': return 'done';
		case 'failed':
		case 'timed_out': return 'failed';
		case 'cancelled': return 'stopped';
	}
}

/** The line under an agent's name: what it is doing now, or how it ended. */
export function agentActivity(row: AgentTaskRow): string {
	switch (row.status) {
		case 'queued': return l10n.t('Waiting to start');
		case 'waiting': return l10n.t('Waiting for your answer');
		case 'running': return row.activeTool === undefined ? l10n.t('Working') : toolActivity(row.activeTool);
		case 'completed': return row.toolCalls === 1 ? l10n.t('Finished in 1 step') : row.toolCalls > 1 ? l10n.t('Finished in {0} steps', row.toolCalls) : l10n.t('Finished');
		case 'failed': return row.error !== undefined && row.error.length > 0 ? firstLine(row.error) : l10n.t('Failed');
		case 'timed_out': return l10n.t('Ran out of time');
		case 'cancelled': return l10n.t('Stopped');
	}
}

/** What a tool is for, said as an activity: `read` is "Reading files", not a tool name. */
export function toolActivity(toolName: string): string {
	const name = toolName.toLowerCase();
	if (/^(read|read_file|view|cat)$/.test(name)) { return l10n.t('Reading files'); }
	if (/(^|_)(edit|write|patch|multi_edit|apply_patch|create)/.test(name)) { return l10n.t('Editing files'); }
	if (/^(bash|bash_background|powershell|shell|exec|run|monitor)/.test(name)) { return l10n.t('Running a command'); }
	if (/^(grep|find|ls|glob|search|codegraph)/.test(name)) { return l10n.t('Searching the code'); }
	if (/web|fetch|browser|url/.test(name)) { return l10n.t('Looking on the web'); }
	if (isSubagentTool(name)) { return l10n.t('Working with another agent'); }
	if (/^mem_|memory|engram/.test(name)) { return l10n.t('Checking memory'); }
	if (/review/.test(name)) { return l10n.t('Reviewing the changes'); }
	return l10n.t('Working');
}

/** The file a path names: a step reads "Read job-5.log", not a whole temporary folder. */
function fileName(value: string): string {
	return value.split(/[\\/]/).filter(part => part.length > 0).pop() ?? value;
}

function shorten(value: string, max = 80): string {
	const line = value.split(/\r?\n/, 1)[0].trim();
	return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

function argument(args: unknown, keys: readonly string[]): string | undefined {
	if (typeof args !== 'object' || args === null) {
		return undefined;
	}
	for (const key of keys) {
		const value = (args as Record<string, unknown>)[key];
		if (typeof value === 'string' && value.trim().length > 0) {
			return value.trim();
		}
	}
	return undefined;
}

/**
 * One step of a turn pi ran on its own, said as what it did: "Ran npm test", "Read job-5.log",
 * "Started "Build" in the background". A tool with nothing to name says what it is for.
 */
export function stepLabel(toolName: string, args: unknown): string {
	const name = toolName.toLowerCase();
	const path = argument(args, ['path', 'file_path', 'filePath']);
	if (/^(bash_background|monitor)$/.test(name)) {
		const label = argument(args, ['label', 'description']);
		return label === undefined ? l10n.t('Started a job in the background') : l10n.t('Started "{0}" in the background', shorten(label));
	}
	if (name === 'job_stop') {
		return l10n.t('Stopped a background job');
	}
	if (/^(read|read_file|view)$/.test(name) && path !== undefined) {
		return l10n.t('Read {0}', fileName(path));
	}
	if (/^(edit|write|multi_edit|apply_patch)$/.test(name) && path !== undefined) {
		return l10n.t('Edited {0}', fileName(path));
	}
	if (/^(bash|powershell|shell)$/.test(name)) {
		const command = argument(args, ['command']);
		if (command !== undefined) {
			return l10n.t('Ran {0}', shorten(command));
		}
	}
	if (/^(grep|find|glob|search)$/.test(name)) {
		const pattern = argument(args, ['pattern', 'query']);
		if (pattern !== undefined) {
			return l10n.t('Searched for {0}', shorten(pattern, 60));
		}
	}
	return toolActivity(toolName);
}

function firstLine(text: string): string {
	const line = text.split(/\r?\n/, 1)[0].trim();
	return line.length > 120 ? `${line.slice(0, 117)}…` : line;
}

/** Where cards are kept between windows: the extension's memento, or a map in tests. */
export interface CardStorage {
	get(): Record<string, readonly AgentCardRow[]> | undefined;
	set(value: Record<string, readonly AgentCardRow[]>): void;
}

/** How many finished cards are kept; older ones fall off first. */
const KEPT_CARDS = 200;

/**
 * The cards this window opened, the window of time each covers, and the finished ones kept.
 *
 * A card covers from its own start to the start of the next card in the same chat, or to the end of
 * the turn that drew it; an agent started later belongs to a later card.
 */
export class AgentCardBook {
	private readonly windows = new Map<string, { since: number; until?: number }[]>();
	private readonly storage: CardStorage;

	constructor(storage: CardStorage) {
		this.storage = storage;
	}

	/** A card was drawn: it closes the one before it in the same chat. */
	open(chat: string, since: number): void {
		const cards = this.windows.get(chat) ?? [];
		const last = cards[cards.length - 1];
		if (last !== undefined && last.until === undefined) {
			last.until = since;
		}
		cards.push({ since });
		this.windows.set(chat, cards);
	}

	/** The turn that drew the chat's last card ended: agents launched from now on are not its. */
	close(chat: string, at: number): void {
		const last = this.windows.get(chat)?.at(-1);
		if (last !== undefined && last.until === undefined) {
			last.until = at;
		}
	}

	/**
	 * The rows of one card: live while this window has its agents, kept once all have finished.
	 * `liveOwner` is the chat whose agents `live` are.
	 */
	rows(chat: string, since: number, live: readonly AgentTaskRow[], liveOwner: string | undefined): readonly AgentCardRow[] {
		const key = `${chat}|${since}`;
		const window = this.windows.get(chat)?.find(card => card.since === since);
		if (window !== undefined && liveOwner === chat) {
			const rows = agentCardRows(live, since, window.until);
			if (rows.length > 0) {
				if (rows.every(row => row.state !== 'running' && row.state !== 'queued' && row.state !== 'waiting')) {
					this.keep(key, rows);
				}
				return rows;
			}
		}
		return this.storage.get()?.[key] ?? [];
	}

	private keep(key: string, rows: readonly AgentCardRow[]): void {
		const kept = { ...(this.storage.get() ?? {}) };
		if (JSON.stringify(kept[key]) === JSON.stringify(rows)) {
			return;
		}
		delete kept[key];
		kept[key] = rows;
		const keys = Object.keys(kept);
		for (const old of keys.slice(0, Math.max(0, keys.length - KEPT_CARDS))) {
			delete kept[old];
		}
		this.storage.set(kept);
	}
}

/** The one-line card of a background job that ended. */
export function jobBlock(job: GentleJob): string {
	return fencedBlock(JOB_BLOCK, {
		label: job.label ?? l10n.t('Background job'),
		outcome: job.outcome,
		...(job.outputPath === undefined ? {} : { output: job.outputPath }),
	});
}

/**
 * The live card of a background job: the block the chat draws itself from the job's start until it
 * ends. It only names the chat and the job — the rows are read from the connector as the job runs
 * (`picode.jobs.card`), so the same card goes from running to done, with the output it printed.
 */
export function jobCardBlock(ref: JobCardRef): string {
	return fencedBlock(JOB_BLOCK, {
		chat: ref.chat,
		key: ref.key,
		...(ref.label === undefined ? {} : { label: ref.label }),
		...(ref.command === undefined ? {} : { command: ref.command }),
		...(ref.output === undefined ? {} : { output: ref.output }),
		...(ref.startedAt === undefined ? {} : { startedAt: ref.startedAt }),
	});
}

/** A background job card's row, as the connector answers it and the chat draws it. */
export interface JobCardRow {
	readonly outcome: 'running' | JobOutcome;
	readonly label?: string;
	readonly command?: string;
	readonly output?: string;
	readonly startedAt?: number;
	readonly endedAt?: number;
	readonly tail?: string;
}

/** Where finished job cards are kept between windows: the extension's memento, or a map in tests. */
export interface JobCardStorage {
	get(): Record<string, JobCardRow> | undefined;
	set(value: Record<string, JobCardRow>): void;
}

/** How many finished job cards are kept; older ones fall off first. */
const KEPT_JOB_CARDS = 200;

/** The finished states of the job cards this window showed, so a reopened chat still draws them done. */
export class JobCardBook {
	private readonly storage: JobCardStorage;

	constructor(storage: JobCardStorage) {
		this.storage = storage;
	}

	/** The job card for one chat and job, when its ending was kept. */
	get(chat: string, key: string): JobCardRow | undefined {
		return this.storage.get()?.[`${chat}|${key}`];
	}

	/** The kept ending of the job that writes to this output file, whichever chat started it. */
	byOutput(file: string): JobCardRow | undefined {
		return Object.values(this.storage.get() ?? {}).find(row => row.output === file);
	}

	/** Keeps a job's ending for its card, capping how many are remembered. */
	keep(chat: string, key: string, row: JobCardRow): void {
		const kept = { ...(this.storage.get() ?? {}) };
		const id = `${chat}|${key}`;
		if (JSON.stringify(kept[id]) === JSON.stringify(row)) {
			return;
		}
		delete kept[id];
		kept[id] = row;
		const keys = Object.keys(kept);
		for (const old of keys.slice(0, Math.max(0, keys.length - KEPT_JOB_CARDS))) {
			delete kept[old];
		}
		this.storage.set(kept);
	}
}

/** The live card of a shell command the agent runs: which chat and which tool call it is. */
export interface CommandCardRef {
	readonly chat: string;
	readonly id: string;
	readonly command?: string;
	readonly startedAt?: number;
}

export function commandCardBlock(ref: CommandCardRef): string {
	return fencedBlock(CMD_BLOCK, {
		chat: ref.chat,
		id: ref.id,
		...(ref.command === undefined ? {} : { command: ref.command }),
		...(ref.startedAt === undefined ? {} : { startedAt: ref.startedAt }),
	});
}

/** A shell command's row, as the connector answers it and the chat draws it. */
export interface CommandCardRow {
	readonly outcome: 'running' | 'finished' | 'failed';
	readonly command?: string;
	readonly output?: string;
	readonly startedAt?: number;
	readonly endedAt?: number;
}

/** How much of a finished command's output is kept. */
const KEPT_OUTPUT_CHARS = 4_000;

/** Where finished command cards are kept between windows, one entry per card. */
export interface CommandCardStorage {
	get(key: string): CommandCardRow | undefined;
	set(key: string, row: CommandCardRow): void;
}

/** The ending of each command card this window showed, so a reopened chat still has its output. */
export class CommandCardBook {
	private readonly storage: CommandCardStorage;

	constructor(storage: CommandCardStorage) {
		this.storage = storage;
	}

	get(chat: string, id: string): CommandCardRow | undefined {
		return this.storage.get(`${chat}|${id}`);
	}

	/** Keeps a command's ending for its card, with the end of its output so each entry stays small. */
	keep(chat: string, id: string, row: CommandCardRow): void {
		this.storage.set(`${chat}|${id}`, {
			...row,
			...(row.output === undefined || row.output.length <= KEPT_OUTPUT_CHARS ? {} : { output: `…\n${row.output.slice(row.output.length - KEPT_OUTPUT_CHARS + 2)}` }),
		});
	}
}

/** The steps of a turn, folded into one line that opens. */
export function stepsBlock(steps: readonly string[]): string {
	return fencedBlock(STEPS_BLOCK, { steps });
}
