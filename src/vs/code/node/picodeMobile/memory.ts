/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * What the phone can read of PiCode's memory (what it remembers from your conversations).
 *
 * Read only: the phone can look and search, never change or delete. The questions go to the memory
 * engine on this same computer (127.0.0.1) and nowhere else; the address cannot be set from outside.
 */

export const ENGRAM_DEFAULT_PORT = 7437;
const REQUEST_TIMEOUT_MS = 2500;
const PER_PROJECT_LIMIT = 20;
const SEARCH_PROJECTS = 10;
const MAX_ITEMS = 40;
const MAX_CONTENT_CHARS = 20_000;
const MAX_QUERY_CHARS = 200;

export interface MemoryProject { name: string; memories: number }

export interface MemoryItem {
	id: number;
	title: string;
	/** What kind of note it is, as the engine labels it (decision, bugfix, ...). */
	kind: string;
	project: string;
	/** ISO date text as the engine keeps it; empty when unknown. */
	updatedAt: string;
	/** A couple of plain lines of the body. */
	preview?: string;
}

export interface MemoryDetail extends MemoryItem {
	createdAt: string;
	content: string;
	/** True when the body was cut to fit the phone. */
	truncated: boolean;
}

export type MemoryOverview =
	| { state: 'ready'; total: number; projects: MemoryProject[] }
	/** The memory engine is not running, so there is nothing to read right now. */
	| { state: 'stopped' };

export type GetJson = (path: string) => Promise<unknown>;

export function engramBase(env: Readonly<Record<string, string | undefined>> = process.env): string {
	const port = Number((env['ENGRAM_PORT'] ?? '').trim());
	return `http://127.0.0.1:${Number.isInteger(port) && port > 0 && port < 65536 ? port : ENGRAM_DEFAULT_PORT}`;
}

export function httpGetJson(base: string = engramBase()): GetJson {
	return async (path) => {
		try {
			const response = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
			return response.ok ? await response.json() as unknown : undefined;
		} catch {
			return undefined;
		}
	};
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): string | undefined => typeof value === 'string' ? value : undefined;

function previewOf(content: string | undefined): string | undefined {
	const plain = (content ?? '').replace(/^\s{0,3}(#{1,6}|[-*+>]|\d+\.)\s+/gm, '').replace(/\*\*|__|`/g, '').replace(/\s+/g, ' ').trim();
	return plain === '' ? undefined : plain.length > 200 ? `${plain.slice(0, 200).trimEnd()}…` : plain;
}

function itemOf(value: unknown): MemoryItem | undefined {
	if (!isRecord(value)) return undefined;
	const id = value['id'];
	const title = text(value['title'])?.trim();
	if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 0 || title === undefined || title === '') return undefined;
	const preview = previewOf(text(value['content']));
	return {
		id,
		title,
		kind: text(value['type']) ?? 'memory',
		project: text(value['project']) ?? '',
		updatedAt: text(value['updated_at']) ?? text(value['last_seen_at']) ?? text(value['created_at']) ?? '',
		...(preview === undefined ? {} : { preview }),
	};
}

function itemsOf(value: unknown): MemoryItem[] | undefined {
	if (!Array.isArray(value)) return undefined;
	return value.map(itemOf).filter((item): item is MemoryItem => item !== undefined);
}

export async function memoryOverview(getJson: GetJson): Promise<MemoryOverview> {
	const answer = await getJson('/projects');
	const list = isRecord(answer) ? answer['projects'] : undefined;
	if (!Array.isArray(list)) return { state: 'stopped' };
	const projects: MemoryProject[] = [];
	for (const entry of list) {
		if (!isRecord(entry)) continue;
		const name = text(entry['name'])?.trim();
		const memories = entry['observation_count'];
		if (name === undefined || name === '' || typeof memories !== 'number' || !Number.isFinite(memories) || memories < 0) continue;
		projects.push({ name, memories });
	}
	projects.sort((a, b) => b.memories - a.memories || a.name.localeCompare(b.name));
	return { state: 'ready', total: projects.reduce((sum, p) => sum + p.memories, 0), projects };
}

const byNewest = (a: MemoryItem, b: MemoryItem): number => b.updatedAt.localeCompare(a.updatedAt);

/**
 * The memories of one project (newest first), or the ones matching a search. A search without a project
 * looks through the biggest projects, because the engine only searches one project at a time.
 */
export async function listMemories(getJson: GetJson, request: { project?: string; query?: string }): Promise<MemoryItem[] | undefined> {
	const query = request.query?.trim().slice(0, MAX_QUERY_CHARS);
	const project = request.project?.trim();
	if (project === undefined && (query === undefined || query === '')) return [];
	if (query === undefined || query === '') {
		const rows = itemsOf(await getJson(`/observations?project=${encodeURIComponent(project!)}&limit=${PER_PROJECT_LIMIT}`));
		return rows?.sort(byNewest);
	}
	let names: string[];
	if (project !== undefined) {
		names = [project];
	} else {
		const overview = await memoryOverview(getJson);
		if (overview.state !== 'ready') return undefined;
		names = overview.projects.slice(0, SEARCH_PROJECTS).map((p) => p.name);
	}
	const answers = await Promise.all(names.map((name) => getJson(`/search?q=${encodeURIComponent(query)}&project=${encodeURIComponent(name)}&limit=${PER_PROJECT_LIMIT}`)));
	if (answers.every((answer) => answer === undefined)) return undefined;
	const seen = new Set<number>();
	const merged: MemoryItem[] = [];
	for (const answer of answers) {
		for (const item of itemsOf(answer) ?? []) {
			if (!seen.has(item.id)) {
				seen.add(item.id);
				merged.push(item);
			}
		}
	}
	return merged.sort(byNewest).slice(0, MAX_ITEMS);
}

export async function readMemory(getJson: GetJson, id: number): Promise<MemoryDetail | undefined> {
	if (!Number.isSafeInteger(id) || id < 0) return undefined;
	const answer = await getJson(`/observations/${id}`);
	const item = itemOf(answer);
	if (item === undefined || !isRecord(answer)) return undefined;
	const body = text(answer['content']) ?? '';
	const { preview: _preview, ...rest } = item;
	return {
		...rest,
		createdAt: text(answer['created_at']) ?? '',
		content: body.length > MAX_CONTENT_CHARS ? body.slice(0, MAX_CONTENT_CHARS) : body,
		truncated: body.length > MAX_CONTENT_CHARS,
	};
}
