/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Artifacts: the documents and media pi made in a session, rebuilt from its transcript.
 *
 * Nothing new is stored. A transcript already records every tool call with its arguments and
 * every result, so the list is read back from it: a file the `write` tool created, and a file
 * with a document or media extension that another tool's call or result names and that changed
 * after that call (a document a script produced, an image a generator saved). Source code is not
 * an artifact: it already shows in Changes. A file no longer on disk is left out.
 */

import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { basename, extname, isAbsolute, relative, resolve } from 'node:path';

export type ArtifactKind = 'image' | 'page' | 'document' | 'pdf' | 'sheet' | 'slides' | 'video' | 'audio';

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

/** One thing pi made, as the Artifacts page lists it. */
export interface Artifact {
	/** Stable across reads: derived from the path. */
	readonly id: string;
	readonly path: string;
	readonly name: string;
	readonly kind: ArtifactKind;
	readonly sessionId: string;
	readonly sessionLabel: string;
	/** When the tool call that made it started, in epoch ms. */
	readonly createdAt: number;
	readonly size: number;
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

interface PendingCall {
	readonly name: string;
	readonly args: Record<string, unknown>;
	readonly at: number | undefined;
}

/** The artifacts one transcript records, in the order they were made. */
export function artifactsOfTranscript(text: string, session: { readonly id: string; readonly label: string }, fs: ArtifactFs = nodeArtifactFs): Artifact[] {
	const calls = new Map<string, PendingCall>();
	const found = new Map<string, Artifact>();
	let cwd: string | undefined;

	const consider = (path: string, createdAt: number | undefined, mustBeNew: boolean): void => {
		const full = isAbsolute(path) ? resolve(path) : cwd === undefined ? undefined : resolve(cwd, path);
		if (full === undefined || artifactKindOf(full) === undefined || isWorkingNote(full, cwd)) {
			return;
		}
		const info = fs.stat(full);
		if (info === undefined) {
			return;
		}
		if (mustBeNew && (createdAt === undefined || info.mtimeMs + CLOCK_SLACK_MS < createdAt)) {
			return;
		}
		const id = artifactId(full);
		found.delete(id);
		found.set(id, {
			id,
			path: full,
			name: basename(full),
			kind: artifactKindOf(full)!,
			sessionId: session.id,
			sessionLabel: session.label,
			createdAt: createdAt ?? info.mtimeMs,
			size: info.size,
		});
	};

	for (const entry of entries(text)) {
		if (entry['type'] === 'session' && typeof entry['cwd'] === 'string') {
			cwd = entry['cwd'];
			continue;
		}
		const message = entry['message'];
		if (entry['type'] !== 'message' || !isRecord(message)) {
			continue;
		}
		if (message['role'] === 'assistant' && Array.isArray(message['content'])) {
			for (const part of message['content']) {
				if (isRecord(part) && part['type'] === 'toolCall' && typeof part['id'] === 'string' && typeof part['name'] === 'string') {
					calls.set(part['id'], { name: part['name'], args: isRecord(part['arguments']) ? part['arguments'] : {}, at: stampOf(entry) });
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
				consider(target, made.at, false);
			}
			continue;
		}
		const callTexts = textsOf(made.args);
		for (const named of new Set([
			...callTexts.flatMap(absolutePathsIn),
			...callTexts.flatMap(relativePathsIn),
			...textsOf(message['content']).flatMap(absolutePathsIn),
		])) {
			consider(named, made.at, true);
		}
	}
	return [...found.values()];
}

export interface ArtifactSource {
	readonly id: string;
	readonly label: string;
	readonly text: string;
}

/** Every session's artifacts, one row per file (the latest session that made it), newest first. */
export function collectArtifacts(sessions: readonly ArtifactSource[], fs: ArtifactFs = nodeArtifactFs): Artifact[] {
	const byId = new Map<string, Artifact>();
	for (const session of sessions) {
		for (const artifact of artifactsOfTranscript(session.text, session, fs)) {
			const known = byId.get(artifact.id);
			if (known === undefined || known.createdAt <= artifact.createdAt) {
				byId.set(artifact.id, artifact);
			}
		}
	}
	return [...byId.values()].sort((a, b) => b.createdAt - a.createdAt);
}

/** A transcript as the sessions walk lists it. */
export interface ArtifactTranscript {
	readonly id: string;
	readonly file: string;
	readonly label: string;
	readonly mtime: number;
}

const transcriptCache = new Map<string, { readonly mtime: number; readonly text: string }>();

/**
 * Every artifact of the given transcripts. A transcript is read again only when it changed: the
 * page asks again while it is open, and pi appends to one file at a time.
 */
export function artifactsOfTranscripts(files: readonly ArtifactTranscript[], fs: ArtifactFs = nodeArtifactFs): Artifact[] {
	const sources: ArtifactSource[] = [];
	const seen = new Set<string>();
	for (const file of files) {
		seen.add(file.file);
		let cached = transcriptCache.get(file.file);
		if (cached === undefined || cached.mtime !== file.mtime) {
			try {
				cached = { mtime: file.mtime, text: readFileSync(file.file, 'utf8') };
			} catch {
				continue;
			}
			transcriptCache.set(file.file, cached);
		}
		sources.push({ id: file.id, label: file.label, text: cached.text });
	}
	for (const known of [...transcriptCache.keys()]) {
		if (!seen.has(known)) {
			transcriptCache.delete(known);
		}
	}
	return collectArtifacts(sources, fs);
}
