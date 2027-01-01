/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The Library: the documents and media pi made in a session, and the links it gave, rebuilt from
 * the session's transcript. (Inside, everything is still called an artifact.)
 *
 * Nothing new is stored. A transcript already records every tool call with its arguments and
 * every result, so the list is read back from it: a file the `write` tool created, and a file
 * with a document or media extension that another tool's call or result names and that changed
 * after that call (a document a script produced, an image a generator saved). Source code is not
 * an artifact: it already shows in Changes. A file no longer on disk is left out. A link counts
 * only when pi wrote it in an answer, and not when it points at this computer.
 */

import { createHash } from 'node:crypto';
import { promises as fsp, statSync } from 'node:fs';
import { basename, extname, isAbsolute, relative, resolve } from 'node:path';
import { ownerPrompt } from './sessions-provider.ts';

export type ArtifactKind = 'image' | 'page' | 'document' | 'pdf' | 'sheet' | 'slides' | 'video' | 'audio' | 'link';

const KINDS: Readonly<Record<string, ArtifactKind>> = {
	'.png': 'image', '.jpg': 'image', '.jpeg': 'image', '.gif': 'image', '.webp': 'image', '.svg': 'image',
	'.html': 'page', '.htm': 'page',
	'.md': 'document', '.markdown': 'document', '.txt': 'document', '.docx': 'document',
	'.pdf': 'pdf',
	'.csv': 'sheet', '.xlsx': 'sheet',
	'.pptx': 'slides',
	'.mp4': 'video', '.webm': 'video',
	'.mp3': 'audio', '.wav': 'audio', '.ogg': 'audio',
};

/** One thing pi made, as the Library lists it. */
export interface Artifact {
	/** Stable across reads: derived from the path. */
	readonly id: string;
	/** The file, or the address of a link. */
	readonly path: string;
	readonly name: string;
	readonly kind: ArtifactKind;
	readonly sessionId: string;
	readonly sessionLabel: string;
	/** When the tool call that made it started, in epoch ms. */
	readonly createdAt: number;
	/** In bytes; 0 for a link. */
	readonly size: number;
	/** The name of the folder the session worked in. */
	readonly project?: string;
	/** What the person asked for in the message it came from, shortened. */
	readonly request?: string;
	/** Which message of the session it came from: items with the same one were made together. */
	readonly turn?: number;
}

export interface ArtifactFs {
	stat(path: string): { readonly size: number; readonly mtimeMs: number } | undefined;
}

export const nodeArtifactFs: ArtifactFs = {
	stat(path) {
		try {
			const info = statSync(path);
			return info.isFile() ? { size: info.size, mtimeMs: info.mtimeMs } : undefined;
		} catch {
			return undefined;
		}
	},
};

/** Tools that only look at files: naming one is never making it. */
const LOOKS_ONLY = new Set(['read', 'ls', 'grep', 'find', 'glob']);
/** Tools whose `path` argument is the file they create. */
const WRITES = new Set(['write']);
/** File clocks and transcript clocks are not the same clock: a little slack. */
const CLOCK_SLACK_MS = 2000;
const MAX_TEXT = 200_000;

const EXT = String.raw`\.(?:png|jpe?g|gif|webp|svg|html?|md|markdown|txt|docx|pdf|csv|xlsx|pptx|mp4|webm|mp3|wav|ogg)(?![\w-])`;
const WINDOWS_PATH = new RegExp(String.raw`(?<![\w])[A-Za-z]:[\\/][^\r\n<>"'\`|?*]*?` + EXT, 'gi');
const POSIX_PATH = new RegExp(String.raw`(?<![\w:/.%-])/(?!/)[^\s<>"'\`|?*]*?` + EXT, 'gi');
/** `out/brief.docx` in a command: resolved against the session's folder. */
const RELATIVE_PATH = new RegExp(String.raw`(?<![\w:/\\.%-])[\w][\w.-]*(?:[\\/][\w.-]+)*` + EXT, 'gi');

export function artifactKindOf(path: string): ArtifactKind | undefined {
	return KINDS[extname(path).toLowerCase()];
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stampOf(entry: Record<string, unknown>): number | undefined {
	const stamp = entry['timestamp'];
	if (typeof stamp !== 'string' && typeof stamp !== 'number') {
		return undefined;
	}
	const ms = Date.parse(String(stamp));
	return Number.isFinite(ms) ? ms : undefined;
}

function* entries(text: string): Generator<Record<string, unknown>> {
	for (const line of text.split(/\r?\n/)) {
		const trimmed = line.trim();
		if (trimmed.length === 0) {
			continue;
		}
		try {
			const value: unknown = JSON.parse(trimmed);
			if (isRecord(value)) {
				yield value;
			}
		} catch {
			// A half-written line is not there yet.
		}
	}
}

function textsOf(value: unknown, out: string[] = [], depth = 0): string[] {
	if (depth > 4) {
		return out;
	}
	if (typeof value === 'string') {
		if (value.length <= MAX_TEXT) {
			out.push(value);
		}
	} else if (Array.isArray(value)) {
		for (const item of value.slice(0, 64)) {
			textsOf(item, out, depth + 1);
		}
	} else if (isRecord(value)) {
		for (const item of Object.values(value)) {
			textsOf(item, out, depth + 1);
		}
	}
	return out;
}

function absolutePathsIn(text: string): string[] {
	const patterns = process.platform === 'win32' ? [WINDOWS_PATH] : [POSIX_PATH, WINDOWS_PATH];
	return patterns.flatMap(pattern => [...text.matchAll(pattern)].map(match => match[0]));
}

function relativePathsIn(text: string): string[] {
	return [...text.matchAll(RELATIVE_PATH)].map(match => match[0]);
}

/** Folders where pi keeps notes for itself (the method's logbooks, specs, skill registry), not work made for the owner. */
const WORKING_FOLDERS = new Set(['odd', 'openspec']);

/**
 * Whether a file inside the session's folder is one of pi's working notes: under a folder the
 * method keeps for itself, or under a hidden folder (`.atl`, `.pi`…). Files outside that folder
 * are judged by what they are, not where they are: the profile keeps generated images there.
 */
function isWorkingNote(full: string, cwd: string | undefined): boolean {
	if (cwd === undefined) {
		return false;
	}
	const inside = relative(resolve(cwd), full);
	if (inside.length === 0 || inside.startsWith('..') || isAbsolute(inside)) {
		return false;
	}
	const folders = inside.split(/[\\/]/).slice(0, -1);
	return folders.some(folder => folder.startsWith('.') || WORKING_FOLDERS.has(folder.toLowerCase()));
}

export function artifactId(path: string): string {
	const key = process.platform === 'win32' ? path.toLowerCase() : path;
	return createHash('sha256').update(key).digest('hex').slice(0, 24);
}

/** A link's id: its address, whose letter case counts on every system. */
function linkId(url: string): string {
	return createHash('sha256').update(url).digest('hex').slice(0, 24);
}

interface PendingCall {
	readonly name: string;
	readonly args: Record<string, unknown>;
	readonly at: number | undefined;
	readonly turn: number;
}

/** A file or link a transcript names, before looking at the disk. */
interface Candidate {
	readonly path: string;
	readonly at: number | undefined;
	/** The file has to have changed after the call, or the call only mentioned it. */
	readonly mustBeNew: boolean;
	readonly turn: number;
	readonly linkName?: string;
}

/** What one transcript says, with nothing read from the disk yet: this is what is kept between reads. */
export interface ReadTranscript {
	readonly project: string | undefined;
	readonly requests: readonly string[];
	readonly candidates: readonly Candidate[];
}

const MAX_REQUEST = 1200;
const MARKDOWN_LINK = /\[([^\]\n]{1,200})\]\((https?:\/\/[^\s<>"')]+)\)/gi;
const BARE_LINK = /https?:\/\/[^\s<>"'`)\]|]+/gi;
const MAX_LINK = 2000;

/** The address as the Library keeps it, or nothing when it is not one a person would want to keep. */
function usableLink(raw: string): URL | undefined {
	const trimmed = raw.replace(/[.,;:!?*_]+$/, '');
	if (trimmed.length > MAX_LINK) {
		return undefined;
	}
	try {
		const url = new URL(trimmed);
		const host = url.hostname.toLowerCase();
		const local = host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host === '[::1]' || /^(?:127|10|0)\.|^192\.168\.|^172\.(?:1[6-9]|2\d|3[01])\./.test(host);
		// An address with a user or a password in it is never listed.
		return local || !host.includes('.') || url.username.length > 0 || url.password.length > 0 ? undefined : url;
	} catch {
		return undefined;
	}
}

/** The links of an answer, each with the words it was written under. Code is not read. */
export function linksIn(answer: string): { readonly url: string; readonly name: string }[] {
	const text = answer.replace(/```[\s\S]*?(?:```|$)/g, ' ').replace(/`[^`\n]*`/g, ' ');
	const found = new Map<string, string>();
	const add = (raw: string, label: string | undefined): void => {
		const url = usableLink(raw);
		if (url !== undefined && !found.has(url.href)) {
			const words = label?.replace(/[*_`]/g, '').trim();
			found.set(url.href, words && !/^https?:/i.test(words) ? words : `${url.hostname.replace(/^www\./, '')}${url.pathname.replace(/\/$/, '')}`);
		}
	};
	const rest = text.replace(MARKDOWN_LINK, (_whole, label: string, raw: string) => { add(raw, label); return ' '; });
	for (const match of rest.matchAll(BARE_LINK)) {
		add(match[0], undefined);
	}
	return [...found].map(([url, name]) => ({ url, name }));
}

function writtenText(content: unknown): string {
	if (typeof content === 'string') {
		return content;
	}
	return Array.isArray(content)
		? content.map(part => isRecord(part) && part['type'] === 'text' && typeof part['text'] === 'string' ? part['text'] : '').filter(text => text.length > 0).join('\n\n').trim()
		: '';
}

/** Reads one transcript: what it names, which message asked for it, and the folder it worked in. */
export function readTranscript(text: string): ReadTranscript {
	return readEntries(entries(text));
}

/** {@link readTranscript}, from entries already read (a live session holds its own). */
export function readEntries(all: Iterable<unknown>): ReadTranscript {
	const calls = new Map<string, PendingCall>();
	const candidates: Candidate[] = [];
	const requests: string[] = [];
	let cwd: string | undefined;

	const consider = (path: string, call: PendingCall, mustBeNew: boolean): void => {
		const full = isAbsolute(path) ? resolve(path) : cwd === undefined ? undefined : resolve(cwd, path);
		if (full !== undefined && artifactKindOf(full) !== undefined && !isWorkingNote(full, cwd)) {
			candidates.push({ path: full, at: call.at, mustBeNew, turn: call.turn });
		}
	};

	for (const entry of all) {
		if (!isRecord(entry)) {
			continue;
		}
		if (entry['type'] === 'session' && typeof entry['cwd'] === 'string') {
			cwd = entry['cwd'];
			continue;
		}
		const message = entry['message'];
		if (entry['type'] !== 'message' || !isRecord(message)) {
			continue;
		}
		if (message['role'] === 'user') {
			requests.push(ownerPrompt(writtenText(message['content'])).slice(0, MAX_REQUEST));
			continue;
		}
		if (message['role'] === 'assistant' && Array.isArray(message['content'])) {
			for (const part of message['content']) {
				if (!isRecord(part)) {
					continue;
				}
				if (part['type'] === 'toolCall' && typeof part['id'] === 'string' && typeof part['name'] === 'string') {
					calls.set(part['id'], { name: part['name'], args: isRecord(part['arguments']) ? part['arguments'] : {}, at: stampOf(entry), turn: requests.length - 1 });
				} else if (part['type'] === 'text' && typeof part['text'] === 'string' && part['text'].length <= MAX_TEXT) {
					for (const link of linksIn(part['text'])) {
						candidates.push({ path: link.url, at: stampOf(entry), mustBeNew: false, turn: requests.length - 1, linkName: link.name });
					}
				}
			}
			continue;
		}
		if (message['role'] !== 'toolResult' || message['isError'] === true || typeof message['toolCallId'] !== 'string') {
			continue;
		}
		const made = calls.get(message['toolCallId']);
		calls.delete(message['toolCallId']);
		if (made === undefined || LOOKS_ONLY.has(made.name)) {
			continue;
		}
		if (WRITES.has(made.name)) {
			const target = made.args['path'];
			if (typeof target === 'string') {
				consider(target, made, false);
			}
			continue;
		}
		const callTexts = textsOf(made.args);
		for (const named of new Set([
			...callTexts.flatMap(absolutePathsIn),
			...callTexts.flatMap(relativePathsIn),
			...textsOf(message['content']).flatMap(absolutePathsIn),
		])) {
			consider(named, made, true);
		}
	}
	return { project: cwd === undefined ? undefined : basename(cwd), requests, candidates };
}

/** One file an answer made, as its card in the chat shows it. */
export interface AnswerFile {
	readonly path: string;
	readonly name: string;
	readonly kind: Exclude<ArtifactKind, 'link'>;
}

/** Whether what a candidate names is really there and, when it has to be, newer than its call. */
function infoOf(candidate: Candidate, fs: ArtifactFs): ReturnType<ArtifactFs['stat']> {
	const info = fs.stat(candidate.path);
	return info === undefined || candidate.mustBeNew && (candidate.at === undefined || info.mtimeMs + CLOCK_SLACK_MS < candidate.at) ? undefined : info;
}

/**
 * The files each answer made, by the number of the message it answers. Links are already in the
 * answer's text, and a photo or drawing already shows as a picture: neither gets a card.
 */
export function filesByTurn(read: ReadTranscript, fs: ArtifactFs = nodeArtifactFs): Map<number, AnswerFile[]> {
	const turns = new Map<number, Map<string, AnswerFile>>();
	for (const candidate of read.candidates) {
		const kind = candidate.linkName === undefined ? artifactKindOf(candidate.path) : undefined;
		if (kind === undefined || kind === 'link' || kind === 'image' && extname(candidate.path).toLowerCase() !== '.svg' || infoOf(candidate, fs) === undefined) {
			continue;
		}
		const files = turns.get(candidate.turn) ?? new Map<string, AnswerFile>();
		files.set(artifactId(candidate.path), { path: candidate.path, name: basename(candidate.path), kind });
		turns.set(candidate.turn, files);
	}
	return new Map([...turns].map(([turn, files]) => [turn, [...files.values()]]));
}

/** The files made since a moment, for the answer that is ending now. */
export function filesMadeSince(all: readonly unknown[], cwd: string, since: number, fs: ArtifactFs = nodeArtifactFs): AnswerFile[] {
	const read = readEntries([{ type: 'session', cwd }, ...all]);
	const recent = read.candidates.filter(candidate => candidate.at !== undefined && candidate.at >= since).map(candidate => ({ ...candidate, turn: 0 }));
	return filesByTurn({ ...read, candidates: recent }, fs).get(0) ?? [];
}

/** What of a transcript is still there, in the order it was made. */
export function artifactsOfRead(read: ReadTranscript, session: { readonly id: string; readonly label: string }, fs: ArtifactFs = nodeArtifactFs): Artifact[] {
	const found = new Map<string, Artifact>();
	for (const candidate of read.candidates) {
		const isLink = candidate.linkName !== undefined;
		const info = isLink ? { size: 0, mtimeMs: candidate.at ?? 0 } : infoOf(candidate, fs);
		if (info === undefined) {
			continue;
		}
		const id = isLink ? linkId(candidate.path) : artifactId(candidate.path);
		const request = read.requests[candidate.turn];
		found.delete(id);
		found.set(id, {
			id,
			path: candidate.path,
			name: candidate.linkName ?? basename(candidate.path),
			kind: isLink ? 'link' : artifactKindOf(candidate.path)!,
			sessionId: session.id,
			sessionLabel: session.label,
			createdAt: candidate.at ?? info.mtimeMs,
			size: info.size,
			...(read.project ? { project: read.project } : {}),
			...(request ? { request, turn: candidate.turn } : {}),
		});
	}
	return [...found.values()];
}

/** The artifacts one transcript records, in the order they were made. */
export function artifactsOfTranscript(text: string, session: { readonly id: string; readonly label: string }, fs: ArtifactFs = nodeArtifactFs): Artifact[] {
	return artifactsOfRead(readTranscript(text), session, fs);
}

export interface ArtifactSource {
	readonly id: string;
	readonly label: string;
	readonly text: string;
}

/** One row per file or link (the latest session that made it), newest first. */
function latestOfEach(lists: Iterable<readonly Artifact[]>): Artifact[] {
	const byId = new Map<string, Artifact>();
	for (const list of lists) {
		for (const artifact of list) {
			const known = byId.get(artifact.id);
			if (known === undefined || known.createdAt <= artifact.createdAt) {
				byId.set(artifact.id, artifact);
			}
		}
	}
	return [...byId.values()].sort((a, b) => b.createdAt - a.createdAt);
}

/** Every session's artifacts, one row per file (the latest session that made it), newest first. */
export function collectArtifacts(sessions: readonly ArtifactSource[], fs: ArtifactFs = nodeArtifactFs): Artifact[] {
	return latestOfEach(sessions.map(session => artifactsOfTranscript(session.text, session, fs)));
}

/** A transcript as the sessions walk lists it. */
export interface ArtifactTranscript {
	readonly id: string;
	readonly file: string;
	readonly label: string;
	readonly mtime: number;
}

/** Only what each transcript names is kept, never its text. */
const transcriptCache = new Map<string, { readonly mtime: number; readonly read: ReadTranscript }>();
const MAX_CACHED = 2000;

/**
 * Every artifact of the given transcripts. A transcript is read again only when it changed: the
 * page asks again while it is open, and pi appends to one file at a time. Files are read one after
 * another without holding the rest of PiCode, since "all projects" can be hundreds of them.
 */
export async function artifactsOfTranscripts(files: readonly ArtifactTranscript[], fs: ArtifactFs = nodeArtifactFs): Promise<Artifact[]> {
	const lists: Artifact[][] = [];
	for (const file of files) {
		let cached = transcriptCache.get(file.file);
		if (cached === undefined || cached.mtime !== file.mtime) {
			try {
				cached = { mtime: file.mtime, read: readTranscript(await fsp.readFile(file.file, 'utf8')) };
			} catch {
				continue;
			}
		}
		// Put back last, so the ones dropped first are those nobody has asked for lately.
		transcriptCache.delete(file.file);
		transcriptCache.set(file.file, cached);
		lists.push(artifactsOfRead(cached.read, file, fs));
	}
	for (const known of transcriptCache.keys()) {
		if (transcriptCache.size <= MAX_CACHED) {
			break;
		}
		transcriptCache.delete(known);
	}
	return latestOfEach(lists);
}
