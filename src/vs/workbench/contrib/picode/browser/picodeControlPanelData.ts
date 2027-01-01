/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The control panel's reading of its data, apart from the page so it can run on its own: how the
 * robot should feel (resting, working, near a limit) and how numbers are said.
 */

export interface IPanelProcess {
	readonly pid: number;
	readonly kind: 'agent' | 'memory' | 'mcp' | 'job' | 'terminal' | 'editor' | 'other';
	readonly label: string;
	readonly cpu: number;
	readonly memory: number;
	readonly stoppable: boolean;
	readonly brand?: string;
	readonly detail?: string;
}

export interface IPanelPackage {
	readonly name: string;
	readonly version?: string;
	readonly bytes?: number;
}

export interface IPanelExtension {
	readonly id: string;
	readonly name: string;
	readonly version?: string;
	readonly active: boolean;
	readonly builtin: boolean;
	readonly bytes?: number;
}

export interface IPanelParts {
	readonly packages: readonly IPanelPackage[];
	readonly extensions: readonly IPanelExtension[];
}

export interface IPanelWindow {
	readonly label: string;
	readonly usedPercent: number;
	readonly resetAt: number | null;
}

export interface IPanelStatus {
	readonly model?: string;
	readonly ctxTokens?: number;
	readonly ctxWindow?: number;
	readonly cost?: number;
	readonly costEstimated?: boolean;
	readonly inputTokens?: number;
	readonly outputTokens?: number;
	readonly cacheRead?: number;
	readonly cacheWrite?: number;
	readonly mcpServers?: readonly { readonly name: string; readonly on: boolean; readonly signIn?: string; readonly failing?: boolean; readonly origin?: string; readonly internal?: boolean }[];
	readonly subscriptions?: readonly { readonly meter: string; readonly current?: boolean; readonly windows: readonly IPanelWindow[] }[];
}

export interface PanelMood {
	readonly kind: 'resting' | 'busy' | 'alert';
	/** Things running that the person would call work: not the editor itself. */
	readonly running: number;
	/** The plan window that is nearly full, when that is why the robot is alarmed. */
	readonly percent?: number;
	readonly resets?: string;
}

/** From here a plan window is worth a warning: the same line the usage ring turns orange on. */
export const PLAN_WARN_PERCENT = 80;

/** The tightest window of the plan in use, the one that runs out first: the chat's own meter, else the first. */
export function planWindowOf(status: IPanelStatus | undefined): { label: string; percent: number; resetAt: number | null } | undefined {
	const meters = status?.subscriptions ?? [];
	const meter = meters.find(candidate => candidate.current) ?? meters[0];
	const window = meter?.windows.reduce<IPanelWindow | undefined>((tightest, next) => !tightest || next.usedPercent > tightest.usedPercent ? next : tightest, undefined);
	return window ? { label: window.label, percent: window.usedPercent, resetAt: window.resetAt } : undefined;
}

export function moodOf(status: IPanelStatus | undefined, processes: readonly IPanelProcess[] | undefined, now = Date.now()): PanelMood {
	const listed = (processes ?? []).filter(process => process.kind !== 'editor');
	const running = listed.length;
	// An open terminal is listed but is not work: it alone leaves the robot resting.
	const working = listed.filter(process => process.kind !== 'terminal').length;
	const plan = planWindowOf(status);
	if (plan && plan.percent >= PLAN_WARN_PERCENT) {
		return { kind: 'alert', running, percent: plan.percent, resets: plan.resetAt ? resetsIn(plan.resetAt, now) : undefined };
	}
	return { kind: working > 0 ? 'busy' : 'resting', running };
}

/** `1h 20m`, `3 days`: how long until a window resets, said the short way. */
export function resetsIn(resetAt: number, now = Date.now()): string {
	if (resetAt - now < 60_000) {
		return 'under a minute';
	}
	const minutes = Math.round((resetAt - now) / 60_000);
	if (minutes < 60) {
		return `${minutes} min`;
	}
	const hours = Math.floor(minutes / 60);
	if (hours < 24) {
		const rest = minutes % 60;
		return rest ? `${hours} h ${rest} min` : `${hours} h`;
	}
	const days = Math.round(hours / 24);
	return days === 1 ? '1 day' : `${days} days`;
}

export function formatBytes(bytes: number): string {
	if (bytes < 1024 * 1024) {
		return `${Math.max(1, Math.round(bytes / 1024))} KB`;
	}
	if (bytes < 1024 * 1024 * 1024) {
		return `${Math.round(bytes / (1024 * 1024))} MB`;
	}
	return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

export function formatTokens(tokens: number): string {
	if (tokens < 1000) {
		return String(Math.round(tokens));
	}
	if (tokens < 1_000_000) {
		return `${(tokens / 1000).toFixed(tokens < 10_000 ? 1 : 0)}K`;
	}
	return `${(tokens / 1_000_000).toFixed(2)}M`;
}

/** The `points` of a line chart: the values spread across the width, the largest at the top. */
export function sparklinePoints(values: readonly number[], width: number, height: number, max?: number): string {
	if (values.length < 2) {
		return '';
	}
	const top = Math.max(max ?? Math.max(...values), 1);
	const step = width / (values.length - 1);
	return values.map((value, index) => `${(index * step).toFixed(1)},${(height - Math.min(value, top) / top * height).toFixed(1)}`).join(' ');
}

/** The stroke dash of a ring gauge: how much of the circle is filled for a percentage. */
export function ringDash(percent: number, radius: number): { readonly dash: number; readonly circumference: number } {
	const circumference = 2 * Math.PI * radius;
	return { dash: circumference * Math.max(0, Math.min(100, percent)) / 100, circumference };
}

/** Pieces of a whole as shares of it that add up to 100: a stacked bar. Empty when nothing was counted. */
export function shares(values: readonly number[]): number[] {
	const total = values.reduce((sum, value) => sum + Math.max(0, value), 0);
	return total === 0 ? values.map(() => 0) : values.map(value => Math.max(0, value) / total * 100);
}

/** The last readings the page keeps for its charts: five minutes at one reading every five seconds. */
export const HISTORY_LENGTH = 60;

export function pushHistory(history: number[], value: number): void {
	history.push(value);
	if (history.length > HISTORY_LENGTH) {
		history.splice(0, history.length - HISTORY_LENGTH);
	}
}

// -- The detailed list: everything PiCode runs or has installed ---------------------------------------------

export type RowKind = IPanelProcess['kind'] | 'plugin' | 'extension' | 'builtin';

export interface IPanelRow {
	readonly key: string;
	readonly kind: RowKind;
	/** What the person reads: already in their language. */
	readonly name: string;
	readonly type: string;
	readonly detail?: string;
	readonly brand?: string;
	readonly pid?: number;
	readonly stoppable?: boolean;
	readonly cpu?: number;
	readonly memory?: number;
	readonly disk?: number;
}

export type PanelFilter = 'all' | 'running' | 'tools' | 'plugins' | 'extensions' | 'builtin';
export type SortKey = 'name' | 'type' | 'cpu' | 'memory' | 'disk';
export type SortDirection = 'asc' | 'desc';

export const PANEL_FILTERS: readonly PanelFilter[] = ['all', 'running', 'tools', 'plugins', 'extensions', 'builtin'];

export function matchesFilter(row: IPanelRow, filter: PanelFilter): boolean {
	switch (filter) {
		case 'running': return row.pid !== undefined;
		case 'tools': return row.kind === 'mcp';
		case 'plugins': return row.kind === 'plugin';
		case 'extensions': return row.kind === 'extension';
		case 'builtin': return row.kind === 'builtin';
		default: return true;
	}
}

export function filterRows(rows: readonly IPanelRow[], filter: PanelFilter, query: string): IPanelRow[] {
	const needle = query.trim().toLowerCase();
	return rows.filter(row => matchesFilter(row, filter) && (!needle || `${row.name} ${row.type} ${row.detail ?? ''}`.toLowerCase().includes(needle)));
}

/** Biggest first by default for the numbers; a row with no number for that column always goes last. */
export function sortRows(rows: readonly IPanelRow[], key: SortKey, direction: SortDirection): IPanelRow[] {
	const sign = direction === 'asc' ? 1 : -1;
	return [...rows].sort((a, b) => {
		if (key === 'name' || key === 'type') {
			return sign * (key === 'name' ? a.name.localeCompare(b.name) : a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
		}
		const left = a[key];
		const right = b[key];
		if (left === undefined || right === undefined) {
			return left === right ? a.name.localeCompare(b.name) : left === undefined ? 1 : -1;
		}
		return sign * (left - right) || a.name.localeCompare(b.name);
	});
}
