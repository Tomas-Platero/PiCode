/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * What PiCode sends to the cloud for safe copies and for memory: how it is packed, what never
 * goes, and what may be written back. The server stores the bytes encrypted and never opens them.
 * No `vscode` import.
 */

import * as path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

export type BundleKind = 'restore' | 'memory';

/**
 * The most one memory may weigh packed; it travels in as many parts as it needs. The account's
 * space is shared with everything else that syncs, and two copies of the memory are kept in it.
 */
export const MAX_MEMORY_CHARS = 10 * 1024 * 1024;
/** One upload is one stored record, and the server's records hold just under 1 MiB. */
const MAX_PART_CHARS = 1_000_000;
/** A restore point is a single upload, with room left for names and the wrapping. */
const MAX_RESTORE_BYTES = 950_000;
const MAX_UNPACKED_BYTES = 40 * 1024 * 1024;

export function packBundle(kind: BundleKind, data: unknown): string {
	return JSON.stringify({ picode: kind, version: 1, data: gzipSync(JSON.stringify(data)).toString('base64') });
}

/** Whether what goes into a bundle can be opened again: every version refuses to unpack more than this. */
export function unpackedFits(data: unknown, max: number = MAX_UNPACKED_BYTES): boolean {
	return Buffer.byteLength(JSON.stringify(data)) <= max;
}

export function openBundle(kind: BundleKind, body: string): unknown {
	try {
		const wrapper = JSON.parse(body) as { picode?: unknown; data?: unknown };
		if (wrapper.picode !== kind || typeof wrapper.data !== 'string') {
			return undefined;
		}
		return JSON.parse(gunzipSync(Buffer.from(wrapper.data, 'base64'), { maxOutputLength: MAX_UNPACKED_BYTES }).toString('utf8'));
	} catch {
		return undefined;
	}
}

/** A packed bundle (plain ASCII) cut into uploads the server takes. Joined, it is the bundle again. */
export function splitBody(body: string): string[] {
	const parts: string[] = [];
	for (let offset = 0; offset < body.length; offset += MAX_PART_CHARS) {
		parts.push(body.slice(offset, offset + MAX_PART_CHARS));
	}
	return parts;
}

export interface PartRef {
	readonly resource: string;
	readonly ref: string;
}

/** What is uploaded in place of a bundle that went in parts: where each one is, in order. */
export function partsBody(parts: readonly PartRef[]): string {
	return JSON.stringify({ picode: 'parts', version: 1, parts });
}

export function readParts(body: string): PartRef[] | undefined {
	try {
		const wrapper = JSON.parse(body) as { picode?: unknown; parts?: unknown };
		const plain = (value: unknown) => typeof value === 'string' && /^[A-Za-z0-9_-]+$/.test(value);
		return wrapper.picode === 'parts' && Array.isArray(wrapper.parts) && wrapper.parts.every((part: PartRef) => plain(part?.resource) && plain(part?.ref))
			? wrapper.parts as PartRef[]
			: undefined;
	} catch {
		return undefined;
	}
}

const SECRET_FILE = /^(\.env(\..*)?|\.npmrc|\.netrc|\.pypirc|auth\.json|id_(rsa|dsa|ecdsa|ed25519)|(credentials|secrets?)(\..*)?|.*\.(pem|key|pfx|p12|keystore|jks))$/i;

/** Files that hold keys or passwords by their name. They stay on this computer. */
export function holdsSecrets(file: string): boolean {
	return SECRET_FILE.test(path.posix.basename(file.replace(/\\/g, '/')));
}

export interface RestoreBundle {
	readonly label: string;
	readonly createdAt: number;
	/** The project folder's name, to tell copies apart. */
	readonly project: string;
	readonly files: ReadonlyArray<{ readonly path: string; readonly content: string }>;
	/** Files left out because they hold secrets or do not fit. */
	readonly skipped: number;
}

export function restoreBundle(
	about: { readonly label: string; readonly createdAt: number; readonly project: string },
	files: ReadonlyArray<{ readonly path: string; readonly content: Buffer | undefined }>,
	maxBytes: number = MAX_RESTORE_BYTES,
): RestoreBundle | undefined {
	const kept: { path: string; content: string }[] = [];
	let skipped = 0;
	let size = 0;
	for (const file of files) {
		if (file.content === undefined) {
			continue; // Deleted by the answer: there is nothing to keep.
		}
		// Weighed as it travels: in base64, compressed, and in base64 again.
		const cost = holdsSecrets(file.path) ? Infinity : gzipSync(file.content.toString('base64')).length * 1.35;
		if (size + cost > maxBytes) {
			skipped++;
			continue;
		}
		size += cost;
		kept.push({ path: file.path, content: file.content.toString('base64') });
	}
	return kept.length === 0 ? undefined : { ...about, files: kept, skipped };
}

/** The path as it may be written under a folder, or `undefined` when it would leave it. */
export function safeRelativePath(file: string): string | undefined {
	const parts = file.replace(/\\/g, '/').split('/');
	return parts.some(part => part === '' || part === '.' || part === '..' || part.includes(':')) ? undefined : parts.join('/');
}
