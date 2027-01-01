/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The Library's reading of its data, with no DOM in it: what the connector hands over
 * (`picode.artifacts.list`), the shared links the cloud answers, what the person marked (favorites,
 * collections, hidden), and which items a place, a search, a date and a type leave on screen and in
 * what order. On screen this is the Library; inside, its items are still called artifacts.
 */

export type PicodeArtifactKind = 'image' | 'page' | 'document' | 'pdf' | 'sheet' | 'slides' | 'video' | 'audio' | 'link';

export interface IPicodeArtifact {
	readonly id: string;
	/** The file, or the address of a link. */
	readonly path: string;
	readonly name: string;
	readonly kind: PicodeArtifactKind;
	readonly sessionId: string;
	readonly sessionLabel: string;
	readonly createdAt: number;
	readonly size: number;
	readonly project?: string;
	/** What the person asked for in the message it came from. */
	readonly request?: string;
	/** Which message of the session it came from. */
	readonly turn?: number;
}

/** A link the account published, as `GET /v1/share` answers it. */
export interface IPicodeShare {
	readonly id: string;
	readonly name: string;
	readonly size: number;
	readonly createdAt: number;
}

/** Where the person is looking: one of the tabs, what they hid, or one of their collections. */
export type PicodeArtifactsTab = 'all' | 'session' | 'favorites' | 'shared' | 'hidden' | `collection:${string}`;

const KINDS: ReadonlySet<string> = new Set(['image', 'page', 'document', 'pdf', 'sheet', 'slides', 'video', 'audio', 'link']);

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The connector's answer, keeping only rows that can be drawn. */
export function artifactsOf(value: unknown): IPicodeArtifact[] {
	if (!Array.isArray(value)) {
		return [];
	}
	return value.filter((row): row is IPicodeArtifact => isRecord(row)
		&& typeof row['id'] === 'string' && typeof row['path'] === 'string' && typeof row['name'] === 'string'
		&& typeof row['kind'] === 'string' && KINDS.has(row['kind'])
		&& typeof row['sessionId'] === 'string' && typeof row['sessionLabel'] === 'string'
		&& typeof row['createdAt'] === 'number' && typeof row['size'] === 'number'
		&& (row['project'] === undefined || typeof row['project'] === 'string')
		&& (row['request'] === undefined || typeof row['request'] === 'string')
		&& (row['turn'] === undefined || typeof row['turn'] === 'number')
		// Only a web address is ever opened as a link.
		&& (row['kind'] !== 'link' || /^https?:\/\//i.test(row['path'])));
}

/** A file an answer made, as the chat's card shows it. */
export interface IPicodeAnswerFile {
	readonly path: string;
	readonly name: string;
	readonly kind: Exclude<PicodeArtifactKind, 'link'>;
}

/** The files of a `picode-files` block, keeping only the ones a card can open. */
export function answerFilesOf(text: string): IPicodeAnswerFile[] {
	try {
		const value: unknown = JSON.parse(text);
		const files = isRecord(value) ? value['files'] : undefined;
		return Array.isArray(files) ? files.filter((file): file is IPicodeAnswerFile => isRecord(file)
			&& typeof file['path'] === 'string' && typeof file['name'] === 'string'
			&& typeof file['kind'] === 'string' && file['kind'] !== 'link' && KINDS.has(file['kind'])) : [];
	} catch {
		return [];
	}
}

/** The cloud's list of links, keeping only well-formed ones. */
export function sharesOf(value: unknown): IPicodeShare[] {
	const shares = isRecord(value) ? value['shares'] : undefined;
	if (!Array.isArray(shares)) {
		return [];
	}
	return shares.filter((row): row is IPicodeShare => isRecord(row)
		&& typeof row['id'] === 'string' && /^[A-Za-z0-9_-]{22}$/.test(row['id'])
		&& typeof row['name'] === 'string' && typeof row['size'] === 'number' && typeof row['createdAt'] === 'number');
}

/**
 * Which link belongs to which artifact. The cloud knows only a file's name and size, so a link
 * matches the artifact with the same name and size; the newest link wins when there are several.
 */
export function shareOfArtifact(artifact: IPicodeArtifact, shares: readonly IPicodeShare[]): IPicodeShare | undefined {
	if (artifact.kind === 'link') {
		return undefined;
	}
	return shares
		.filter(share => share.name === artifact.name && share.size === artifact.size)
		.sort((a, b) => b.createdAt - a.createdAt)[0];
}

// -- What the person marked ----------------------------------------------------------------------

export type PicodeLibraryView = 'grid' | 'grouped' | 'list';
export type PicodeLibrarySort = 'newest' | 'oldest' | 'name';
export type PicodeLibraryRange = 'any' | 'day' | 'week' | 'month';

export interface IPicodeCollection {
	readonly id: string;
	readonly name: string;
	readonly items: readonly string[];
}

/** Everything the Library remembers on this computer. The files themselves are never touched. */
export interface IPicodeLibrarySaved {
	readonly favorites: readonly string[];
	readonly hidden: readonly string[];
	readonly collections: readonly IPicodeCollection[];
	readonly view: PicodeLibraryView;
	readonly sort: PicodeLibrarySort;
}

export const EMPTY_LIBRARY: IPicodeLibrarySaved = { favorites: [], hidden: [], collections: [], view: 'grid', sort: 'newest' };

const strings = (value: unknown): string[] => Array.isArray(value) ? [...new Set(value.filter((one): one is string => typeof one === 'string'))] : [];

/** What was stored, with anything unreadable left out. */
export function librarySavedOf(raw: string | undefined): IPicodeLibrarySaved {
	let value: unknown;
	try {
		value = raw ? JSON.parse(raw) : undefined;
	} catch {
		// Starts empty.
	}
	if (!isRecord(value)) {
		return EMPTY_LIBRARY;
	}
	const view = value['view'], sort = value['sort'];
	return {
		favorites: strings(value['favorites']),
		hidden: strings(value['hidden']),
		collections: (Array.isArray(value['collections']) ? value['collections'] : [])
			.filter((one): one is Record<string, unknown> & { id: string; name: string } => isRecord(one) && typeof one['id'] === 'string' && typeof one['name'] === 'string' && one['name'].length > 0)
			.map(one => ({ id: one.id, name: one.name, items: strings(one['items']) })),
		view: view === 'grouped' || view === 'list' ? view : 'grid',
		sort: sort === 'oldest' || sort === 'name' ? sort : 'newest',
	};
}

/** `list` with the ids added, or taken out. */
export function withIds(list: readonly string[], ids: readonly string[], present: boolean): string[] {
	const rest = list.filter(id => !ids.includes(id));
	return present ? [...rest, ...ids] : rest;
}

// -- What is on screen ---------------------------------------------------------------------------

export interface IPicodeArtifactsFilter {
	readonly tab: PicodeArtifactsTab;
	/** The session the chat has open, for the "This session" tab. */
	readonly sessionId?: string;
	readonly query: string;
	readonly kind?: PicodeArtifactKind;
	readonly saved?: IPicodeLibrarySaved;
	/** Nothing older than this, in epoch ms. */
	readonly since?: number;
	/** Files whose text has the words searched: they stay even if their name does not match. */
	readonly inside?: ReadonlyMap<string, string>;
}

export function visibleArtifacts(artifacts: readonly IPicodeArtifact[], shares: readonly IPicodeShare[], filter: IPicodeArtifactsFilter): IPicodeArtifact[] {
	const words = filter.query.toLowerCase().split(/\s+/).filter(word => word.length > 0);
	const saved = filter.saved ?? EMPTY_LIBRARY;
	const favorites = new Set(saved.favorites), hidden = new Set(saved.hidden);
	const collected = new Set(filter.tab.startsWith('collection:') ? saved.collections.find(one => `collection:${one.id}` === filter.tab)?.items : []);
	return artifacts.filter(artifact => {
		if (hidden.has(artifact.id) !== (filter.tab === 'hidden')) {
			return false;
		}
		if (filter.tab === 'session' && artifact.sessionId !== filter.sessionId
			|| filter.tab === 'favorites' && !favorites.has(artifact.id)
			|| filter.tab === 'shared' && shareOfArtifact(artifact, shares) === undefined
			|| filter.tab.startsWith('collection:') && !collected.has(artifact.id)) {
			return false;
		}
		if (filter.kind !== undefined && artifact.kind !== filter.kind || filter.since !== undefined && artifact.createdAt < filter.since) {
			return false;
		}
		if (filter.inside?.has(artifact.id)) {
			return true;
		}
		const haystack = `${artifact.name} ${artifact.sessionLabel} ${artifact.project ?? ''} ${artifact.path}`.toLowerCase();
		return words.every(word => haystack.includes(word));
	});
}

export function sortedArtifacts(artifacts: readonly IPicodeArtifact[], sort: PicodeLibrarySort): IPicodeArtifact[] {
	return [...artifacts].sort((a, b) => sort === 'name'
		? a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }) || b.createdAt - a.createdAt
		: sort === 'oldest' ? a.createdAt - b.createdAt : b.createdAt - a.createdAt);
}

const DAY = 24 * 60 * 60 * 1000;

function startOfDay(now: number): number {
	const day = new Date(now);
	day.setHours(0, 0, 0, 0);
	return day.getTime();
}

/** The oldest moment a date choice lets in. Today counts from midnight. */
export function sinceOf(range: PicodeLibraryRange, now: number): number | undefined {
	return range === 'day' ? startOfDay(now) : range === 'week' ? startOfDay(now) - 6 * DAY : range === 'month' ? startOfDay(now) - 29 * DAY : undefined;
}

export type PicodeLibraryDay = 'today' | 'yesterday' | 'week' | 'month' | 'older';

/** The heading an item goes under in the list. */
export function dayOf(createdAt: number, now: number): PicodeLibraryDay {
	const today = startOfDay(now);
	return createdAt >= today ? 'today' : createdAt >= startOfDay(today - 1) ? 'yesterday' : createdAt >= today - 6 * DAY ? 'week' : createdAt >= today - 29 * DAY ? 'month' : 'older';
}

/** Runs of items with the same heading, keeping the order they come in. */
export function groupedBy<K>(artifacts: readonly IPicodeArtifact[], keyOf: (artifact: IPicodeArtifact) => K): { readonly key: K; readonly items: IPicodeArtifact[] }[] {
	const groups = new Map<K, IPicodeArtifact[]>();
	for (const artifact of artifacts) {
		const key = keyOf(artifact);
		const group = groups.get(key);
		if (group) {
			group.push(artifact);
		} else {
			groups.set(key, [artifact]);
		}
	}
	return [...groups].map(([key, items]) => ({ key, items }));
}

/** What else came out of the same request. */
export function createdTogether(artifacts: readonly IPicodeArtifact[], one: IPicodeArtifact): IPicodeArtifact[] {
	return one.turn === undefined ? [] : artifacts.filter(other => other.id !== one.id && other.sessionId === one.sessionId && other.turn === one.turn);
}

/** Everything between two items, both included: what Shift and a click select. */
export function idsBetween(order: readonly string[], from: string | undefined, to: string): string[] {
	const end = order.indexOf(to), start = from === undefined ? end : order.indexOf(from);
	return end < 0 ? [] : start < 0 ? [to] : order.slice(Math.min(start, end), Math.max(start, end) + 1);
}

// -- Searching inside ----------------------------------------------------------------------------

/** One search reads the newest files only, and stops at this much text. */
export const MAX_INSIDE_FILES = 200;
export const MAX_INSIDE_BYTES = 64 * 1024 * 1024;
export const MAX_INSIDE_FILE_BYTES = 8 * 1024 * 1024;

/** The files a search can read: plain text on this computer, newest first. */
export function searchableInside(artifacts: readonly IPicodeArtifact[]): IPicodeArtifact[] {
	return sortedArtifacts(artifacts.filter(one => one.kind !== 'link' && /\.(md|markdown|txt|html?|csv)$/i.test(one.name) && !/^[\\/]{2}/.test(one.path)), 'newest').slice(0, MAX_INSIDE_FILES);
}

/** The piece of text around the words searched, in one line; nothing when they are not there. */
export function passageOf(text: string, query: string): string | undefined {
	const phrase = query.trim().replace(/\s+/g, ' ');
	if (phrase.length === 0) {
		return undefined;
	}
	const pattern = phrase.split(' ').map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
	const match = new RegExp(pattern, 'i').exec(text);
	if (!match) {
		return undefined;
	}
	const from = Math.max(0, match.index - 50), to = Math.min(text.length, match.index + match[0].length + 90);
	return `${from > 0 ? '…' : ''}${text.slice(from, to).replace(/\s+/g, ' ').trim()}${to < text.length ? '…' : ''}`;
}

/** `512 B`, `12 KB`, `3.4 MB`. */
export function sizeLabel(bytes: number): string {
	if (bytes < 1024) {
		return `${bytes} B`;
	}
	if (bytes < 1024 * 1024) {
		return `${Math.round(bytes / 1024)} KB`;
	}
	return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Shared files have a ceiling (the cloud's `MAX_SHARE_BYTES`); bigger ones are told before uploading. */
export const PICODE_MAX_SHARE_BYTES = 4 * 1024 * 1024;

/** The public address of a link. */
export function shareUrl(siteUrl: string, id: string): string {
	return `${siteUrl.replace(/\/$/, '')}/s/${id}`;
}
