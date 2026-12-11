/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Pulse: which AI works best for this person, judged by how much of its work they keep. And what
 * reusing the prompt cache has saved, plus what switching AI mid-conversation would throw away.
 * Everything is worked out on this computer. No `vscode` import.
 */

/** Below this, reading everything again is not worth a question. */
const BIG_CACHE_TOKENS = 50_000;
/** Providers drop a prompt cache a few minutes after its last use. */
const CACHE_WARM_MS = 5 * 60_000;
const MAX_ANSWERS = 2000;

function record(value: unknown): Record<string, unknown> {
	return typeof value === 'object' && value !== null ? value as Record<string, unknown> : {};
}

function amount(value: unknown): number {
	return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

function assistantOf(entry: unknown): { readonly model: string; readonly usage: Record<string, unknown>; readonly at: number } | undefined {
	const item = record(entry);
	const message = record(item['message']);
	if (item['type'] !== 'message' || message['role'] !== 'assistant' || typeof message['model'] !== 'string') {
		return undefined;
	}
	const at = Date.parse(String(item['timestamp'] ?? ''));
	return { model: `${String(message['provider'] ?? '')}/${message['model']}`, usage: record(message['usage']), at: Number.isFinite(at) ? at : 0 };
}

export interface Savings {
	/** Tokens reused from the cache instead of being sent as new. */
	readonly tokens: number;
	/** What that saved, in dollars, where the provider gave prices. */
	readonly money: number;
}

export function cacheSavings(transcripts: ReadonlyArray<readonly unknown[]>, since: number): Savings {
	const models = new Map<string, { input: number; inputCost: number; read: number; readCost: number }>();
	for (const entries of transcripts) {
		for (const entry of entries) {
			const answer = assistantOf(entry);
			if (answer === undefined || answer.at < since) {
				continue;
			}
			const total = models.get(answer.model) ?? { input: 0, inputCost: 0, read: 0, readCost: 0 };
			models.set(answer.model, total);
			const cost = record(answer.usage['cost']);
			total.input += amount(answer.usage['input']);
			total.inputCost += amount(cost['input']);
			total.read += amount(answer.usage['cacheRead']);
			total.readCost += amount(cost['cacheRead']);
		}
	}
	let tokens = 0;
	let money = 0;
	for (const total of models.values()) {
		tokens += total.read;
		if (total.input > 0 && total.inputCost > 0) {
			money += Math.max(0, total.read * (total.inputCost / total.input) - total.readCost);
		}
	}
	return { tokens, money };
}

/**
 * How many cached tokens a switch to `next` (`provider/model`) would make the new AI read from
 * scratch, or `undefined` when it is not worth saying.
 */
export function switchCost(entries: readonly unknown[], next: string, now: number): number | undefined {
	for (let i = entries.length - 1; i >= 0; i--) {
		const answer = assistantOf(entries[i]);
		if (answer === undefined) {
			continue;
		}
		const cached = amount(answer.usage['cacheRead']) + amount(answer.usage['cacheWrite']);
		return answer.model !== next && cached >= BIG_CACHE_TOKENS && now - answer.at <= CACHE_WARM_MS ? cached : undefined;
	}
	return undefined;
}

interface Answer {
	readonly id: string;
	readonly model: string;
	readonly at: number;
	undone?: boolean;
}

export interface PulseStore {
	load(): unknown;
	save(value: unknown): void;
}

export interface ModelPulse {
	readonly model: string;
	/** Answers that changed files. */
	readonly answers: number;
	/** Of those, how many were taken back. */
	readonly undone: number;
}

export class PulseBook {
	private readonly store: PulseStore;

	constructor(store: PulseStore) {
		this.store = store;
	}

	private all(): Answer[] {
		const saved = this.store.load();
		return Array.isArray(saved) ? saved.filter((entry): entry is Answer => typeof record(entry)['id'] === 'string' && typeof record(entry)['model'] === 'string') : [];
	}

	answered(model: string, id: string, at: number): void {
		this.store.save([...this.all(), { id, model, at }].slice(-MAX_ANSWERS));
	}

	undone(ids: readonly string[]): void {
		this.store.save(this.all().map(entry => ids.includes(entry.id) ? { ...entry, undone: true } : entry));
	}

	/** The AIs used since `since`, the one whose work is kept most first. */
	models(since: number): ModelPulse[] {
		const totals = new Map<string, { answers: number; undone: number }>();
		for (const entry of this.all()) {
			if (entry.at < since) {
				continue;
			}
			const total = totals.get(entry.model) ?? { answers: 0, undone: 0 };
			totals.set(entry.model, total);
			total.answers++;
			total.undone += entry.undone ? 1 : 0;
		}
		return [...totals].map(([model, total]) => ({ model, ...total }))
			.sort((a, b) => a.undone / a.answers - b.undone / b.answers || b.answers - a.answers);
	}
}
