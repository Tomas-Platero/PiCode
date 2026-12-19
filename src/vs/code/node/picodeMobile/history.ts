/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { closeSync, openSync, readdirSync, readSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** One stored pi conversation the phone may reopen. Never carries a file path: the phone refers to it by id. */
export interface HistoryItem {
	id: string;
	cwd: string;
	title: string;
	/** Epoch ms of the last write to the transcript. */
	modified: number;
}

/** A listed conversation with the transcript it lives in. Stays inside the bridge: the phone only ever sees `HistoryItem`. */
export interface StoredTranscript extends HistoryItem {
	file: string;
}

export interface HistoryOptions {
	sessionsDir: string;
	/** Only sessions of folders this returns true for are listed. */
	isAllowedCwd(cwd: string): boolean;
	limit?: number;
}

const MAX_TITLE = 80;
const MAX_READ_BYTES = 512 * 1024;
const MAX_FILES_SCANNED = 400;

/** A plain id: it ends up as an argument to pi, so nothing but letters, digits and dashes gets through. */
export function isSessionId(value: string): boolean {
	return /^[0-9A-Za-z][0-9A-Za-z-]{6,62}$/.test(value);
}

export function listHistory(options: HistoryOptions): HistoryItem[] {
	return listTranscripts(options).map(({ file: _file, ...item }) => item);
}

export function listTranscripts(options: HistoryOptions): StoredTranscript[] {
	const limit = options.limit ?? 30;
	const files: { path: string; modified: number }[] = [];
	try {
		for (const folder of readdirSync(options.sessionsDir, { withFileTypes: true })) {
			if (!folder.isDirectory()) continue;
			const dir = join(options.sessionsDir, folder.name);
			for (const file of readdirSync(dir)) {
				if (!file.endsWith('.jsonl')) continue;
				const path = join(dir, file);
				try {
					files.push({ path, modified: statSync(path).mtimeMs });
				} catch {
					// vanished while listing
				}
			}
		}
	} catch {
		return [];
	}
	files.sort((a, b) => b.modified - a.modified);

	const items: StoredTranscript[] = [];
	for (const file of files.slice(0, MAX_FILES_SCANNED)) {
		const item = summarize(file.path, file.modified, options.isAllowedCwd);
		if (item) items.push(item);
		if (items.length >= limit) break;
	}
	return items;
}

function summarize(path: string, modified: number, isAllowedCwd: (cwd: string) => boolean): StoredTranscript | undefined {
	let text: string;
	try {
		text = readHead(path);
	} catch {
		return undefined;
	}
	let id: string | undefined;
	let cwd: string | undefined;
	let named: string | undefined;
	let firstAsk: string | undefined;
	for (const line of text.split("\n")) {
		if (!line.trim()) continue;
		let record: any;
		try {
			record = JSON.parse(line);
		} catch {
			continue; // a torn last line from the size cap, or garbage
		}
		if (record?.type === 'session' && typeof record.id === 'string' && typeof record.cwd === 'string') {
			id = record.id;
			cwd = record.cwd;
		} else if (record?.type === 'session_info' && typeof record.name === 'string' && record.name.trim()) {
			named = record.name;
		} else if (record?.type === 'message' && record.message?.role === 'user' && firstAsk === undefined) {
			firstAsk = textOf(record.message.content);
		}
	}
	if (!id || !cwd || !isSessionId(id) || !isAllowedCwd(cwd)) return undefined;
	const title = shortenTitle(named ?? firstAsk ?? '');
	if (!title) return undefined;
	return { id, cwd, title, modified: Math.round(modified), file: path };
}

function readHead(path: string): string {
	const fd = openSync(path, 'r');
	try {
		const buffer = Buffer.alloc(MAX_READ_BYTES);
		const read = readSync(fd, buffer, 0, MAX_READ_BYTES, 0);
		return buffer.subarray(0, read).toString('utf8');
	} finally {
		closeSync(fd);
	}
}

export function textOf(content: unknown): string | undefined {
	if (typeof content === 'string') return content;
	if (Array.isArray(content)) {
		const parts = content.flatMap((part) => (part?.type === 'text' && typeof part.text === 'string' ? [part.text] : []));
		return parts.length ? parts.join(' ') : undefined;
	}
	return undefined;
}

export function shortenTitle(text: string): string {
	const clean = text.replace(/\s+/g, ' ').trim();
	return clean.length <= MAX_TITLE ? clean : `${clean.slice(0, MAX_TITLE - 1)}…`;
}
