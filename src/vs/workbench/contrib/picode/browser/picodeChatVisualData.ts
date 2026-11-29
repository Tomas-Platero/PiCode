/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The ` ```picode-visual ` block pi writes for figures, bars and tables in an answer, read and
 * checked apart from the drawing so it can be tested on its own. Only what can be drawn is kept;
 * text stays text (never HTML).
 */

export type Tone = 'good' | 'bad' | 'warning' | 'neutral';
const TONES: readonly Tone[] = ['good', 'bad', 'warning', 'neutral'];
const MAX_ITEMS = 24;
const MAX_ROWS = 50;
const MAX_TEXT = 400;

export interface IVisualMetric { readonly label: string; readonly value: string; readonly change?: string; readonly tone?: Tone }
export interface IVisualBadge { readonly label: string; readonly tone?: Tone }
export interface IVisualBar { readonly label: string; readonly value: number; readonly tone?: Tone }
export interface IVisualDetail { readonly summary: string; readonly text: string }

export interface IChatVisual {
	readonly title?: string;
	readonly metrics?: readonly IVisualMetric[];
	readonly badges?: readonly IVisualBadge[];
	readonly bars?: { readonly title?: string; readonly unit?: string; readonly items: readonly IVisualBar[] };
	readonly table?: { readonly columns: readonly string[]; readonly rows: readonly (readonly string[])[] };
	readonly details?: readonly IVisualDetail[];
}

function text(value: unknown): string | undefined {
	if (typeof value === 'number' && Number.isFinite(value)) {
		return String(value);
	}
	return typeof value === 'string' && value.trim() ? value.trim().slice(0, MAX_TEXT) : undefined;
}

function tone(value: unknown): Tone | undefined {
	return TONES.includes(value as Tone) ? value as Tone : undefined;
}

function list<T>(value: unknown, read: (item: Record<string, unknown>) => T | undefined, max = MAX_ITEMS): T[] {
	if (!Array.isArray(value)) {
		return [];
	}
	return value
		.map(item => typeof item === 'object' && item !== null ? read(item as Record<string, unknown>) : undefined)
		.filter((item): item is T => item !== undefined)
		.slice(0, max);
}

export function readVisual(raw: string): IChatVisual | undefined {
	let data: Record<string, unknown>;
	try {
		const parsed: unknown = JSON.parse(raw);
		if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
			return undefined;
		}
		data = parsed as Record<string, unknown>;
	} catch {
		return undefined;
	}
	const metrics = list(data['metrics'], item => {
		const label = text(item['label']);
		const value = text(item['value']);
		return label && value ? { label, value, ...(text(item['change']) ? { change: text(item['change'])! } : {}), ...(tone(item['tone']) ? { tone: tone(item['tone'])! } : {}) } : undefined;
	});
	const badges = list(data['badges'], item => {
		const label = text(item['label']);
		return label ? { label, ...(tone(item['tone']) ? { tone: tone(item['tone'])! } : {}) } : undefined;
	});
	const rawBars = typeof data['bars'] === 'object' && data['bars'] !== null ? data['bars'] as Record<string, unknown> : undefined;
	const barItems = list(rawBars?.['items'], item => {
		const label = text(item['label']);
		const value = item['value'];
		return label && typeof value === 'number' && Number.isFinite(value) ? { label, value, ...(tone(item['tone']) ? { tone: tone(item['tone'])! } : {}) } : undefined;
	});
	const rawTable = typeof data['table'] === 'object' && data['table'] !== null ? data['table'] as Record<string, unknown> : undefined;
	const columns = Array.isArray(rawTable?.['columns']) ? (rawTable['columns'] as unknown[]).map(column => text(column) ?? '').slice(0, 12) : [];
	const rows = columns.length > 0 && Array.isArray(rawTable?.['rows'])
		? (rawTable['rows'] as unknown[]).filter(Array.isArray).slice(0, MAX_ROWS).map(row => columns.map((_, index) => text((row as unknown[])[index]) ?? ''))
		: [];
	const details = list(data['details'], item => {
		const summary = text(item['summary']);
		const body = typeof item['text'] === 'string' ? item['text'].slice(0, 4000) : undefined;
		return summary && body ? { summary, text: body } : undefined;
	}, 8);

	const visual: IChatVisual = {
		...(text(data['title']) ? { title: text(data['title'])! } : {}),
		...(metrics.length ? { metrics } : {}),
		...(badges.length ? { badges } : {}),
		...(barItems.length ? { bars: { items: barItems, ...(text(rawBars?.['title']) ? { title: text(rawBars?.['title'])! } : {}), ...(text(rawBars?.['unit']) ? { unit: text(rawBars?.['unit'])! } : {}) } } : {}),
		...(columns.length && rows.length ? { table: { columns, rows } } : {}),
		...(details.length ? { details } : {}),
	};
	return visual.metrics || visual.badges || visual.bars || visual.table || visual.details ? visual : undefined;
}

/** Each bar's width in percent of the largest value. */
export function barWidths(values: readonly number[]): number[] {
	const max = Math.max(0, ...values);
	return values.map(value => max > 0 ? Math.round(Math.max(0, value) / max * 100) : 0);
}
