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

/** The server takes 4 MB a request; this leaves room for the wrapping. */
export const MAX_BUNDLE_BYTES = 3 * 1024 * 1024;
const MAX_UNPACKED_BYTES = 40 * 1024 * 1024;

export function packBundle(kind: BundleKind, data: unknown): string {
	return JSON.stringify({ picode: kind, version: 1, data: gzipSync(JSON.stringify(data)).toString('base64') });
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
	maxBytes: number = MAX_BUNDLE_BYTES,
): RestoreBundle | undefined {
	const kept: { path: string; content: string }[] = [];
	let skipped = 0;
	let size = 0;
	for (const file of files) {
		if (file.content === undefined) {
			continue; // Deleted by the answer: there is nothing to keep.
		}
		const cost = holdsSecrets(file.path) ? Infinity : gzipSync(file.content).length * 1.4;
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
