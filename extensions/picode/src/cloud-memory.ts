/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * One round of "memory everywhere": bring in what other computers remembered, send ours if it
 * changed, and clear the copies nobody can need. The cloud, the memory engine and the saved state
 * come from outside (`cloud-copies.ts`), so the whole round is tested without any of them.
 * No `vscode` import.
 */

import { createHash } from 'node:crypto';
import { MAX_MEMORY_CHARS, openBundle, packBundle, partsBody, readParts, splitBody, unpackedFits, type PartRef } from './cloud-bundle.ts';

const MEMORY_RESOURCE = 'picodeMemory';
/** What the last round left: our memory's hash, and the copy in the cloud that matched it. */
export const MEMORY_SENT_KEY = 'picode.cloud.memorySent';
export const MEMORY_SEEN_KEY = 'picode.cloud.memorySeen';
/** The memory last sent again because the cloud had lost part of it: once is enough, or two computers that never agree would not stop. */
const MEMORY_RESENT_KEY = 'picode.cloud.memoryResent';

export interface StoredRef {
	readonly ref: string;
	/** In seconds, by the server's clock. */
	readonly created: number;
}

/** The resource store of PiCode Cloud. A call that fails throws an error with the server's `status`. */
export interface MemoryCloud {
	/** Newest first. */
	list(resource: string): Promise<StoredRef[]>;
	read(resource: string, ref: string): Promise<string>;
	send(resource: string, body: string): Promise<string>;
	remove(resource: string, ref: string): Promise<void>;
}

export interface MemoryEngine {
	export(): Promise<string>;
	/** Merges: what is already there is not duplicated. */
	import(content: string): Promise<void>;
}

export interface MemoryState {
	get(key: string): string | undefined;
	update(key: string, value: string): PromiseLike<void>;
}

/** The export carries the moment it was made; the memory inside is what counts. */
function hashOf(exported: string): string {
	return createHash('sha1').update(exported.replace(/"exported_at":\s*"[^"]*"/, '')).digest('hex');
}

function isStatus(error: unknown, status: number): boolean {
	return (error as { status?: unknown } | undefined)?.status === status;
}

/**
 * The memory another computer left, put back together when it went in parts. A part that is gone
 * leaves it without content: ours is sent then, or no computer would ever get past it.
 */
async function readMemory(cloud: MemoryCloud, ref: string): Promise<{ readonly parts: readonly PartRef[]; readonly exported?: string }> {
	let parts: readonly PartRef[] = [];
	try {
		let body = await cloud.read(MEMORY_RESOURCE, ref);
		parts = readParts(body) ?? [];
		if (parts.length > 0) {
			body = (await Promise.all(parts.map(part => cloud.read(part.resource, part.ref)))).join('');
		}
		const exported = (openBundle('memory', body) as { export?: unknown } | undefined)?.export;
		return { parts, exported: typeof exported === 'string' ? exported : undefined };
	} catch (error) {
		if (isStatus(error, 404)) {
			return { parts };
		}
		throw error;
	}
}

/** Sends the memory and answers the ref it is under. Each part has a resource of its own, so a full account never drops the latest of any of them. */
async function sendMemory(cloud: MemoryCloud, body: string): Promise<{ readonly ref: string; readonly parts: readonly PartRef[] }> {
	const pieces = splitBody(body);
	if (pieces.length === 1) {
		return { ref: await cloud.send(MEMORY_RESOURCE, body), parts: [] };
	}
	const parts: PartRef[] = [];
	for (const [index, piece] of pieces.entries()) {
		const resource = `${MEMORY_RESOURCE}-${index + 1}`;
		parts.push({ resource, ref: await cloud.send(resource, piece) });
	}
	// Last, so another computer never reads a list whose parts are not there yet.
	return { ref: await cloud.send(MEMORY_RESOURCE, partsBody(parts)), parts };
}

/**
 * Removes the memories older than the one that was there before this round, parts and list. The
 * server would keep the last twenty of each part, and a big memory would fill the account and push
 * out the history of everything else.
 *
 * Only what one of those old lists names is removed: a part no list names yet may belong to an
 * upload another computer has not finished, however long ago it started.
 */
async function clearOldMemories(cloud: MemoryCloud, sent: readonly PartRef[], previousRef: string, previous: readonly PartRef[]): Promise<void> {
	const keep = new Set([...sent, ...previous].map(part => part.ref));
	const stored = await cloud.list(MEMORY_RESOURCE);
	const previousAt = stored.find(entry => entry.ref === previousRef)?.created;
	if (previousAt === undefined) {
		return;
	}
	for (const old of stored.filter(entry => entry.created < previousAt)) {
		const parts = readParts(await cloud.read(MEMORY_RESOURCE, old.ref));
		if (parts === undefined) {
			return; // From here back the memory fitted in one upload, and the server limits those.
		}
		for (const part of parts) {
			if (!keep.has(part.ref)) {
				await cloud.remove(part.resource, part.ref).catch(error => {
					if (!isStatus(error, 404)) {
						throw error;
					}
				});
			}
		}
		await cloud.remove(MEMORY_RESOURCE, old.ref);
	}
}

/** What an export holds, by the names that are the same on every computer. */
function namesIn(exported: string): Set<string> {
	const names = new Set<string>();
	try {
		const data = JSON.parse(exported) as Record<string, unknown>;
		for (const kind of ['sessions', 'observations', 'prompts']) {
			for (const item of Array.isArray(data[kind]) ? data[kind] as { id?: unknown; sync_id?: unknown }[] : []) {
				names.add(`${kind} ${item.sync_id ?? item.id}`);
			}
		}
	} catch {
		// Not an export: it holds nothing we can name.
	}
	return names;
}

/** Whether the copy in the cloud misses something we have: another computer wrote over ours without having seen it. */
function lacksSomething(remote: string, ours: string): boolean {
	const there = namesIn(remote);
	return [...namesIn(ours)].some(name => !there.has(name));
}

export async function syncMemoryOnce(cloud: MemoryCloud, engine: MemoryEngine, state: MemoryState, log: (line: string) => void): Promise<'done' | 'too-big'> {
	const latest = (await cloud.list(MEMORY_RESOURCE)).at(0)?.ref;
	let exported = await engine.export();
	if (latest !== undefined && latest === state.get(MEMORY_SEEN_KEY) && hashOf(exported) === state.get(MEMORY_SENT_KEY)) {
		return 'done'; // Nothing new here or there: a big memory is not downloaded every half hour.
	}
	const remote = latest === undefined ? undefined : await readMemory(cloud, latest);
	if (remote?.exported !== undefined) {
		await engine.import(remote.exported);
		exported = await engine.export();
	}
	const hash = hashOf(exported);
	const resend = remote?.exported !== undefined && hash === state.get(MEMORY_SENT_KEY) && hash !== state.get(MEMORY_RESENT_KEY) && lacksSomething(remote.exported, exported);
	if (!resend && hash === state.get(MEMORY_SENT_KEY) && (latest === undefined || remote?.exported !== undefined)) {
		if (latest !== undefined) {
			await state.update(MEMORY_SEEN_KEY, latest);
		}
		return 'done';
	}
	const memory = { export: exported };
	const body = unpackedFits(memory) ? packBundle('memory', memory) : undefined;
	if (body === undefined || body.length > MAX_MEMORY_CHARS) {
		return 'too-big';
	}
	let sent;
	try {
		sent = await sendMemory(cloud, body);
	} catch (error) {
		if (isStatus(error, 413)) {
			return 'too-big'; // The account has no room left for it.
		}
		throw error;
	}
	await state.update(MEMORY_SENT_KEY, hash);
	await state.update(MEMORY_SEEN_KEY, sent.ref);
	if (resend) {
		await state.update(MEMORY_RESENT_KEY, hash);
	}
	try {
		if (latest !== undefined) {
			await clearOldMemories(cloud, sent.parts, latest, remote?.parts ?? []);
		}
	} catch (error) {
		log(`old memory copies not cleared: ${error instanceof Error ? error.message : String(error)}`);
	}
	return 'done';
}
