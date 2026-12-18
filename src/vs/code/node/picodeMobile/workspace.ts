/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { createHash } from 'node:crypto';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, extname, isAbsolute, relative, resolve, win32 } from 'node:path';
import { listTranscripts, type HistoryItem, type StoredTranscript } from './history.js';

/**
 * What the phone's home screen, project list and artifact list are made of: the projects the
 * phone may use, and the things PiCode made in their conversations. Everything is derived from the
 * same transcripts as the history list, and a file is only ever offered or read when it lies
 * inside an allowed folder. The phone refers to an artifact by an id, never by a path.
 */

export type ArtifactKind = 'image' | 'page' | 'document' | 'pdf' | 'sheet' | 'slides' | 'video' | 'audio';

const KINDS: Readonly<Record<string, readonly [ArtifactKind, string]>> = {
	'.png': ['image', 'image/png'], '.jpg': ['image', 'image/jpeg'], '.jpeg': ['image', 'image/jpeg'], '.gif': ['image', 'image/gif'],
	'.webp': ['image', 'image/webp'], '.svg': ['image', 'image/svg+xml'],
	'.html': ['page', 'text/html'], '.htm': ['page', 'text/html'],
	'.md': ['document', 'text/markdown'], '.markdown': ['document', 'text/markdown'], '.txt': ['document', 'text/plain'],
	'.docx': ['document', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
	'.pdf': ['pdf', 'application/pdf'],
	'.csv': ['sheet', 'text/csv'], '.xlsx': ['sheet', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
	'.pptx': ['slides', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'],
	'.mp4': ['video', 'video/mp4'], '.webm': ['video', 'video/webm'],
	'.mp3': ['audio', 'audio/mpeg'], '.wav': ['audio', 'audio/wav'], '.ogg': ['audio', 'audio/ogg'],
};

/** Largest file the phone can fetch in one go. Bigger ones are listed but not sent. */
export const MAX_ARTIFACT_BYTES = 4 * 1024 * 1024;
const MAX_TRANSCRIPT_BYTES = 8 * 1024 * 1024;
const MAX_TRANSCRIPTS = 120;
const CLOCK_SLACK_MS = 2000;
const MAX_TEXT = 200_000;
const LOOKS_ONLY = new Set(['read', 'ls', 'grep', 'find', 'glob']);
const WRITES = new Set(['write']);
const WORKING_FOLDERS = new Set(['odd', 'openspec']);

const EXT = String.raw`\.(?:png|jpe?g|gif|webp|svg|html?|md|markdown|txt|docx|pdf|csv|xlsx|pptx|mp4|webm|mp3|wav|ogg)(?![\w-])`;
const WINDOWS_PATH = new RegExp(String.raw`(?<![\w])[A-Za-z]:[\\/][^\r\n<>"'\`|?*]*?` + EXT, 'gi');
const POSIX_PATH = new RegExp(String.raw`(?<![\w:/.%-])/(?!/)[^\s<>"'\`|?*]*?` + EXT, 'gi');
const RELATIVE_PATH = new RegExp(String.raw`(?<![\w:/\\.%-])[\w][\w.-]*(?:[\\/][\w.-]+)*` + EXT, 'gi');

export interface ArtifactItem {
	id: string;
	name: string;
	kind: ArtifactKind;
	size: number;
	/** Epoch ms. */
	createdAt: number;
	/** The conversation that made it. */
	sessionTitle: string;
	/** The allowed folder it belongs to. */
	project: string;
}

interface FoundArtifact extends ArtifactItem {
	path: string;
}

export interface ProjectItem {
	path: string;
	name: string;
	sessions: number;
	artifacts: number;
	/** Epoch ms of the newest conversation, or 0. */
	lastActive: number;
}

export interface HomeView {
	projects: ProjectItem[];
	recent: HistoryItem[];
	artifacts: ArtifactItem[];
}

export interface WorkspaceOptions {
	sessionsDir: string;
	/** The allowed folders, already resolved. */
	roots: readonly string[];
	isAllowedCwd(cwd: string): boolean;
}

export function artifactKindOf(path: string): ArtifactKind | undefined {
	return KINDS[extname(path).toLowerCase()]?.[0];
}

export function artifactMimeOf(path: string): string | undefined {
	return KINDS[extname(path).toLowerCase()]?.[1];
}

export function artifactIdOf(path: string): string {
	const key = process.platform === 'win32' ? path.toLowerCase() : path;
	return createHash('sha256').update(key).digest('hex').slice(0, 24);
}

const key = (p: string) => win32.normalize(p).replace(/[\\/]+$/, '').toLowerCase();

/** The allowed folder a path lies in (the deepest one), or undefined. */
export function projectOf(roots: readonly string[], path: string): string | undefined {
	const target = key(path);
	let best: string | undefined;
	for (const root of roots) {
		const r = key(root);
		if ((target === r || target.startsWith(r + '\\')) && (best === undefined || r.length > key(best).length)) {
			best = root;
		}
	}
	return best;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function* entries(text: string): Generator<Record<string, unknown>> {
	for (const line of text.split(/\r?\n/)) {
		const trimmed = line.trim();
		if (trimmed.length === 0) continue;
		try {
			const value: unknown = JSON.parse(trimmed);
			if (isRecord(value)) yield value;
		} catch {
			// a half-written line is not there yet
		}
	}
}

function textsOf(value: unknown, out: string[] = [], depth = 0): string[] {
	if (depth > 4) return out;
	if (typeof value === 'string') {
		if (value.length <= MAX_TEXT) out.push(value);
	} else if (Array.isArray(value)) {
		for (const item of value.slice(0, 64)) textsOf(item, out, depth + 1);
	} else if (isRecord(value)) {
		for (const item of Object.values(value)) textsOf(item, out, depth + 1);
	}
	return out;
}

function pathsIn(text: string): string[] {
	const absolute = process.platform === 'win32' ? [WINDOWS_PATH] : [POSIX_PATH, WINDOWS_PATH];
	return [...absolute.flatMap((pattern) => [...text.matchAll(pattern)].map((m) => m[0])), ...[...text.matchAll(RELATIVE_PATH)].map((m) => m[0])];
}

/** Pi's own working notes (its logbooks and hidden folders) are not things made for the person. */
function isWorkingNote(full: string, cwd: string | undefined): boolean {
	if (cwd === undefined) return false;
	const inside = relative(resolve(cwd), full);
	if (inside.length === 0 || inside.startsWith('..') || isAbsolute(inside)) return false;
	return inside.split(/[\\/]/).slice(0, -1).some((folder) => folder.startsWith('.') || WORKING_FOLDERS.has(folder.toLowerCase()));
}

function stampOf(entry: Record<string, unknown>): number | undefined {
	const stamp = entry['timestamp'];
	if (typeof stamp !== 'string' && typeof stamp !== 'number') return undefined;
	const ms = Date.parse(String(stamp));
	return Number.isFinite(ms) ? ms : undefined;
}

/** The files one transcript made, in the order it made them. */
function artifactsOf(text: string, title: string, roots: readonly string[]): FoundArtifact[] {
	const calls = new Map<string, { name: string; args: Record<string, unknown>; at: number | undefined }>();
	const found = new Map<string, FoundArtifact>();
	let cwd: string | undefined;

	const consider = (path: string, createdAt: number | undefined, mustBeNew: boolean): void => {
		const full = isAbsolute(path) ? resolve(path) : cwd === undefined ? undefined : resolve(cwd, path);
		if (full === undefined || artifactKindOf(full) === undefined || isWorkingNote(full, cwd)) return;
		let info;
		try {
			info = statSync(full);
		} catch {
			return;
		}
		if (!info.isFile()) return;
		if (mustBeNew && (createdAt === undefined || info.mtimeMs + CLOCK_SLACK_MS < createdAt)) return;
		const project = projectOf(roots, dirname(full));
		if (project === undefined) return;
		const id = artifactIdOf(full);
		found.delete(id);
		found.set(id, { id, path: full, name: basename(full), kind: artifactKindOf(full)!, size: info.size, createdAt: Math.round(createdAt ?? info.mtimeMs), sessionTitle: title, project });
	};

	for (const entry of entries(text)) {
		if (entry['type'] === 'session' && typeof entry['cwd'] === 'string') {
			cwd = entry['cwd'];
			continue;
		}
		const message = entry['message'];
		if (entry['type'] !== 'message' || !isRecord(message)) continue;
		if (message['role'] === 'assistant' && Array.isArray(message['content'])) {
			for (const part of message['content']) {
				if (isRecord(part) && part['type'] === 'toolCall' && typeof part['id'] === 'string' && typeof part['name'] === 'string') {
					calls.set(part['id'], { name: part['name'], args: isRecord(part['arguments']) ? part['arguments'] : {}, at: stampOf(entry) });
				}
			}
			continue;
		}
		if (message['role'] !== 'toolResult' || message['isError'] === true || typeof message['toolCallId'] !== 'string') continue;
		const made = calls.get(message['toolCallId']);
		calls.delete(message['toolCallId']);
		if (made === undefined || LOOKS_ONLY.has(made.name)) continue;
		if (WRITES.has(made.name)) {
			const target = made.args['path'];
			if (typeof target === 'string') consider(target, made.at, false);
			continue;
		}
		const callTexts = textsOf(made.args);
		for (const named of new Set([...callTexts.flatMap(pathsIn), ...textsOf(message['content']).flatMap(pathsIn)])) {
			consider(named, made.at, true);
		}
	}
	return [...found.values()];
}

function readTranscript(file: string): string {
	try {
		if (statSync(file).size > MAX_TRANSCRIPT_BYTES) return '';
		return readFileSync(file, 'utf8');
	} catch {
		return '';
	}
}

function allArtifacts(options: WorkspaceOptions, transcripts: readonly StoredTranscript[]): FoundArtifact[] {
	const byId = new Map<string, FoundArtifact>();
	for (const transcript of transcripts) {
		for (const artifact of artifactsOf(readTranscript(transcript.file), transcript.title, options.roots)) {
			const known = byId.get(artifact.id);
			if (known === undefined || known.createdAt <= artifact.createdAt) byId.set(artifact.id, artifact);
		}
	}
	return [...byId.values()].sort((a, b) => b.createdAt - a.createdAt);
}

function transcriptsOf(options: WorkspaceOptions): StoredTranscript[] {
	return listTranscripts({ sessionsDir: options.sessionsDir, isAllowedCwd: options.isAllowedCwd, limit: MAX_TRANSCRIPTS });
}

const strip = ({ path: _path, ...item }: FoundArtifact): ArtifactItem => item;

/** What PiCode made, newest first; limited to one project when `project` is given. */
export function listArtifacts(options: WorkspaceOptions, project?: string): ArtifactItem[] {
	const wanted = project === undefined ? undefined : projectOf(options.roots, project);
	if (project !== undefined && wanted === undefined) return [];
	return allArtifacts(options, transcriptsOf(options)).filter((a) => wanted === undefined || key(a.project) === key(wanted)).map(strip);
}

export function listProjects(options: WorkspaceOptions): ProjectItem[] {
	return projectsFrom(options, transcriptsOf(options), allArtifacts(options, transcriptsOf(options)));
}

function projectsFrom(options: WorkspaceOptions, transcripts: readonly StoredTranscript[], artifacts: readonly FoundArtifact[]): ProjectItem[] {
	return options.roots.map((root) => {
		const mine = transcripts.filter((t) => projectOf(options.roots, t.cwd) === root);
		return {
			path: root,
			name: basename(root) || root,
			sessions: mine.length,
			artifacts: artifacts.filter((a) => a.project === root).length,
			lastActive: mine.reduce((latest, t) => Math.max(latest, t.modified), 0),
		};
	}).sort((a, b) => b.lastActive - a.lastActive || a.name.localeCompare(b.name));
}

/** The phone's cover page: its projects, the latest conversations and the latest things made. One scan serves all three. */
export function homeView(options: WorkspaceOptions): HomeView {
	const transcripts = transcriptsOf(options);
	const artifacts = allArtifacts(options, transcripts);
	return {
		projects: projectsFrom(options, transcripts, artifacts),
		recent: transcripts.slice(0, 5).map(({ file: _file, ...item }) => item),
		artifacts: artifacts.slice(0, 6).map(strip),
	};
}

export interface ArtifactContent {
	id: string;
	name: string;
	mime: string;
	size: number;
	/** The file's bytes, base64. */
	data: string;
}

/**
 * The bytes of one artifact the phone asked for by id. The path is looked up on this side and
 * checked again against the allowed folders after symlinks are resolved, so an id can never be
 * turned into a file outside them.
 */
export function readArtifact(options: WorkspaceOptions, id: string): ArtifactContent {
	if (!/^[0-9a-f]{24}$/.test(id)) throw new Error('that file is not available');
	const artifact = allArtifacts(options, transcriptsOf(options)).find((a) => a.id === id);
	if (artifact === undefined) throw new Error('that file is not available');
	let real: string;
	try {
		real = realpathSync(artifact.path);
	} catch {
		throw new Error('that file is not available');
	}
	if (projectOf(options.roots, dirname(real)) === undefined) throw new Error('that file is not available');
	const info = statSync(real);
	if (!info.isFile()) throw new Error('that file is not available');
	if (info.size > MAX_ARTIFACT_BYTES) throw new Error('that file is too large to open on the phone');
	return { id, name: artifact.name, mime: artifactMimeOf(real) ?? 'application/octet-stream', size: info.size, data: readFileSync(real).toString('base64') };
}
