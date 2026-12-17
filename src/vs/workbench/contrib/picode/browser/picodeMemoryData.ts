/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The Memory page's reading of its data, with no DOM in it: the summary the connector hands over
 * (`picode.memory.summary`), the check it runs (`picode.memory.checkSummary`), and the fingerprint
 * that keeps the page from redrawing while nothing changed.
 */

/** One memory row as the connector's summary lists it. */
export interface IMemoryRow {
	readonly id: number;
	readonly title: string;
	readonly when: string;
	readonly icon: string;
	readonly preview?: string;
}

/** One search hit, which also says which project it belongs to. */
export interface IMemoryHit extends IMemoryRow {
	readonly project: string;
}

export interface IMemoryProject {
	readonly name: string;
	readonly memories: number;
	readonly open?: boolean;
	readonly moreLabel?: string;
	readonly emptyLabel?: string;
	readonly rows?: readonly IMemoryRow[];
}

export interface IMemorySearch {
	readonly query: string;
	readonly total: number;
	readonly capped?: boolean;
	readonly emptyLabel?: string;
	readonly moreLabel?: string;
	readonly rows: readonly IMemoryHit[];
}

export interface IMemoryFilter {
	readonly label: string;
	readonly detail?: string;
	readonly clearLabel?: string;
}

/** What the connector's Memory block shows (`picode.memory.summary`). */
export interface IMemorySummary {
	readonly state: 'loading' | 'unavailable' | 'ready';
	readonly retried?: boolean;
	readonly heading?: string;
	readonly detail?: string;
	readonly projects?: readonly IMemoryProject[];
	readonly search?: IMemorySearch;
	readonly newerEngine?: string;
	readonly filter?: IMemoryFilter;
}

/** The memory check as the connector sums it up (`memory-client.ts`, `memoryDoctorSummary`). */
export interface IMemoryCheckSummary {
	readonly healthy: boolean;
	readonly headline: string;
	readonly passed: number;
	readonly issues: readonly { readonly severity: string; readonly title: string; readonly detail: string }[];
}

/** The kind of a memory, read from its icon: the card's badge and the kind filter both use it. */
export function memoryKindOf(icon: string): string {
	switch (icon) {
		case 'lightbulb': return 'decision';
		case 'history': return 'session';
		case 'bug': return 'bugfix';
		case 'note': return 'pattern';
		case 'settings-gear': return 'preference';
		case 'book': return 'learning';
		case 'search': return 'discovery';
		case 'symbol-structure': return 'architecture';
		default: return 'other';
	}
}

/** A hue per kind of memory, so each card's icon reads before its title. */
export function memoryIconHue(icon: string): number {
	switch (icon) {
		case 'lightbulb': return 38;
		case 'history': return 217;
		case 'bug': return 0;
		case 'note': return 258;
		case 'settings-gear': return 190;
		case 'book': return 142;
		case 'search': return 270;
		case 'symbol-structure': return 172;
		default: return 225;
	}
}

const rowsKey = (rows: readonly IMemoryRow[] | undefined): unknown => (rows ?? []).map(row => [row.id, row.title, row.when, row.icon, row.preview ?? '']);

/**
 * A stable string for the summary: equal summaries give equal fingerprints, any visible change
 * gives a different one. The page compares it before touching the DOM.
 */
export function memoryFingerprint(summary: IMemorySummary | undefined): string {
	if (!summary) {
		return '';
	}
	return JSON.stringify([
		summary.state,
		summary.retried ?? false,
		summary.heading ?? '',
		summary.detail ?? '',
		summary.newerEngine ?? '',
		summary.filter ? [summary.filter.label, summary.filter.detail ?? '', summary.filter.clearLabel ?? ''] : null,
		summary.search
			? [
				summary.search.query,
				summary.search.total,
				summary.search.capped ?? false,
				summary.search.emptyLabel ?? '',
				summary.search.moreLabel ?? '',
				summary.search.rows.map(hit => [hit.id, hit.title, hit.project, hit.when, hit.icon, hit.preview ?? '']),
			]
			: null,
		(summary.projects ?? []).map(project => [
			project.name,
			project.memories,
			project.open ?? false,
			project.moreLabel ?? '',
			project.emptyLabel ?? '',
			rowsKey(project.rows),
		]),
	]);
}
