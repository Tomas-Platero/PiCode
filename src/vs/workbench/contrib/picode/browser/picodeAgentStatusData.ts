/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License. See License.txt
 *--------------------------------------------------------------------------------------------*/

/**
 * The agent-status pill, read as data.
 *
 * The pill above the chat input answers, in one line each: what the agent is doing right
 * now, how many requests of this window are waiting for their slot (with the way to cancel
 * them), and which background jobs are still running (`background-jobs.ts` keeps them).
 * What the core draws from a push is decided here, so the shapes stay honest without a
 * chat window: a job with no label names itself by its number, a push that is not a status
 * reads as nothing, and the elapsed time is computed on the reader's own clock — a row
 * never carries a stale "5m" with it.
 *
 * No `vscode` import, so `node --test` runs this file directly.
 */

/** One row as the connector pushes it (`background-jobs.ts` `BackgroundJobRow`). */
export interface PillJobRow {
	readonly jobNumber: string;
	readonly label?: string;
	readonly command?: string;
	readonly startedAt: number;
}

/** The whole status the connector pushes (`agent.ts` `AgentStatusPush`). */
export interface PillStatus {
	readonly jobs: readonly PillJobRow[];
	readonly running: boolean;
	readonly activity?: string;
	readonly queued: number;
	/** How many agents are at work; an older connector does not say. */
	readonly agents?: number;
	/** The same facts chat by chat; an older connector does not send them. */
	readonly chats?: readonly PillChatStatus[];
}

/** What one chat is doing now. */
export interface PillChatStatus {
	readonly chat: string;
	readonly running: boolean;
	readonly activity?: string;
	readonly queued: number;
}

/** A non-empty string from an unknown value, or `undefined`. */
function textOf(value: unknown): string | undefined {
	return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

/** Whether an unknown value is the list of rows the pill was told about. */
function isPillJobRows(value: unknown): value is readonly PillJobRow[] {
	if (!Array.isArray(value)) {
		return false;
	}
	return value.every(row => {
		const record = typeof row === 'object' && row !== null ? row as Record<string, unknown> : undefined;
		return record !== undefined && typeof record['jobNumber'] === 'string' && record['jobNumber'].length > 0;
	});
}

/** The rows actually usable by the pill: well-formed rows in, junk dropped. */
export function pillRowsOf(value: unknown): readonly PillJobRow[] {
	if (!isPillJobRows(value)) {
		return [];
	}
	const rows: PillJobRow[] = [];
	for (const row of value) {
		if (!Number.isFinite(row.startedAt)) {
			continue;
		}
		const label = textOf(row.label);
		const command = textOf(row.command);
		rows.push({
			jobNumber: row.jobNumber,
			...(label === undefined ? {} : { label }),
			...(command === undefined ? {} : { command }),
			startedAt: row.startedAt,
		});
	}
	return rows;
}

/**
 * The push the connector sent, as the pill reads it.
 *
 * A push that is not a status object — an older connector carrying the old background-only
 * shape, or junk — yields jobs only when they are readable, and never invents running or
 * queued facts. The status is only replaced by a push that is understood.
 */
export function agentStatusOf(raw: unknown): PillStatus | undefined {
	if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
		return undefined;
	}
	const record = raw as Record<string, unknown>;
	const running = record['running'] === true;
	const queued = countOf(record['queued']);
	const activity = textOf(record['activity']);
	const agents = countOf(record['agents']);
	const jobs = pillRowsOf(record['backgroundJobs']);
	if (!running && queued === 0 && agents === 0 && activity === undefined && jobs.length === 0) {
		return undefined;
	}
	return {
		jobs,
		running,
		...(activity === undefined ? {} : { activity }),
		queued,
		...(agents === 0 ? {} : { agents }),
		...(Array.isArray(record['chats']) ? { chats: record['chats'].flatMap(chatStatusOf) } : {}),
	};
}

/** A count from an unknown value: junk is none. */
function countOf(value: unknown): number {
	return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : 0;
}

/** One chat's part of the push, or nothing when it is not readable. */
function chatStatusOf(raw: unknown): PillChatStatus[] {
	const record = typeof raw === 'object' && raw !== null ? raw as Record<string, unknown> : {};
	const chat = textOf(record['chat']);
	const activity = textOf(record['activity']);
	return chat === undefined ? [] : [{ chat, running: record['running'] === true, ...(activity === undefined ? {} : { activity }), queued: countOf(record['queued']) }];
}

/** What the push says about one chat: another chat's answer and waiting messages are not its own. */
export function statusOfChat(status: PillStatus | undefined, chat: string | undefined): Omit<PillStatus, 'jobs' | 'chats'> | undefined {
	return status?.chats === undefined ? status : status.chats.find(entry => entry.chat === chat);
}

/** Milliseconds as a short human sentence: "45s", "5m", "2h". */
export function elapsedLabel(startedAt: number, now: number): string {
	const seconds = Math.max(0, Math.floor((now - startedAt) / 1000));
	if (seconds < 60) {
		return `${seconds}s`;
	}
	const minutes = Math.floor(seconds / 60);
	if (minutes < 60) {
		return `${minutes}m`;
	}
	const hours = Math.floor(minutes / 60);
	return `${hours}h`;
}

/** What the pill's jobs row shows: the count, and the oldest job's name when there is one. */
export function pillFace(rows: readonly PillJobRow[], now: number): { count: number; detail?: string } {
	if (rows.length === 0) {
		return { count: 0 };
	}
	// The oldest job is found, not assumed to be first: the push's order is not a contract.
	const oldest = rows.reduce((a, b) => (b.startedAt < a.startedAt ? b : a));
	const name = textOf(oldest.label) ?? textOf(oldest.command) ?? `job ${oldest.jobNumber}`;
	const shown = name.length > 40 ? `${name.slice(0, 39)}…` : name;
	return { count: rows.length, detail: `${shown} · ${elapsedLabel(oldest.startedAt, now)}` };
}

/** The line one job's tooltip carries: what it is called, what it runs, how long. */
export function pillTooltipLine(row: PillJobRow, now: number): string {
	const name = textOf(row.label) ?? textOf(row.command) ?? `job ${row.jobNumber}`;
	const command = textOf(row.command);
	const suffix = command !== undefined && command !== name ? ` — ${command}` : '';
	return `${name}${suffix} · ${elapsedLabel(row.startedAt, now)}`;
}

/** One row of the connector's task board (`picode.tasks.data`), as much of it as the tray draws. */
export interface TrayRow {
	readonly kind: 'chat' | 'job' | 'agent';
	readonly state: 'queued' | 'running' | 'waiting' | 'done' | 'failed' | 'stopped';
	readonly title: string;
	readonly activity: string;
	readonly time: string;
	readonly startedAt?: number;
	readonly endedAt?: number;
	readonly tooltip?: string;
	readonly agentId?: string;
	readonly outputFile?: string;
}

export interface TrayBoard {
	readonly running: readonly TrayRow[];
	readonly finished: readonly TrayRow[];
	readonly todos?: { readonly progress: string; readonly rows: readonly { readonly title: string; readonly status: string; readonly working?: boolean }[] };
}

export interface Tray {
	readonly plan?: { readonly done: number; readonly total: number; readonly step: string };
	readonly chats: number;
	readonly agents: number;
	readonly jobs: number;
	/** What is running, then the agents that failed since the oldest of it started. */
	readonly rows: readonly TrayRow[];
}

/** What the tray above the input shows, or nothing when there is no work to speak of. */
export function trayOf(board: TrayBoard | undefined, turnRunning: boolean): Tray | undefined {
	if (board === undefined) {
		return undefined;
	}
	const running = board.running;
	const since = Math.min(...running.map(row => row.startedAt ?? Infinity));
	const failed = board.finished.filter(row => row.kind === 'agent' && row.state === 'failed' && (row.endedAt ?? 0) >= since);
	const steps = board.todos?.rows ?? [];
	const current = steps.find(step => step.working) ?? steps.find(step => step.status === 'in_progress')
		?? steps.find(step => step.status !== 'done' && step.status !== 'dropped');
	const plan = current !== undefined && (turnRunning || running.length > 0)
		? { done: steps.filter(step => step.status === 'done').length, total: steps.filter(step => step.status !== 'dropped').length, step: current.title }
		: undefined;
	if (plan === undefined && running.length === 0) {
		return undefined;
	}
	const count = (kind: TrayRow['kind']) => running.filter(row => row.kind === kind).length;
	return { ...(plan === undefined ? {} : { plan }), chats: count('chat'), agents: count('agent'), jobs: count('job'), rows: [...running, ...failed] };
}

