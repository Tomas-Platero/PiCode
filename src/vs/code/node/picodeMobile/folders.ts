/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { win32 } from 'node:path';

export interface FolderRules {
	/** The user's profile folder, e.g. `C:\Users\ana`. */
	readonly homeDir: string;
	/** Folders a phone must never work inside, nor in a folder that contains them (system folders). */
	readonly systemDirs: readonly string[];
	/** PiCode's own data (user data, pi profile). A phone must not work in them nor in a folder holding them. */
	readonly privateDirs: readonly string[];
	isDirectory(path: string): boolean;
}

export interface RejectedFolder {
	readonly path: string;
	readonly reason: string;
}

export interface FolderCheck {
	readonly accepted: string[];
	readonly rejected: RejectedFolder[];
}

const key = (p: string) => win32.normalize(p).replace(/[\\/]+$/, '').toLowerCase();

/** `inner` is `outer` or lies under it. */
function isInside(inner: string, outer: string): boolean {
	const i = key(inner);
	const o = key(outer);
	return i === o || i.startsWith(o + '\\');
}

/**
 * Which of these folders a phone may be given. A list, never a pattern: wildcards are refused, and
 * so are drive roots, the user's profile folder or any folder above it, system folders, and PiCode's
 * own data. Anything that is not an existing folder is refused too. Order is kept; duplicates drop.
 */
export function checkFolders(candidates: readonly unknown[], rules: FolderRules): FolderCheck {
	const accepted: string[] = [];
	const rejected: RejectedFolder[] = [];
	const seen = new Set<string>();
	for (const candidate of candidates) {
		const path = typeof candidate === 'string' ? candidate.trim() : '';
		const reason = reasonToRefuse(path, rules);
		if (reason !== undefined) {
			rejected.push({ path: typeof candidate === 'string' ? candidate : String(candidate), reason });
		} else if (!seen.has(key(path))) {
			seen.add(key(path));
			accepted.push(win32.normalize(path).replace(/[\\/]+$/, ''));
		}
	}
	return { accepted, rejected };
}

function reasonToRefuse(path: string, rules: FolderRules): string | undefined {
	if (path.length === 0) {
		return 'The folder is empty.';
	}
	if (/[*?<>|"]/.test(path)) {
		return 'Choose one folder, not a pattern.';
	}
	if (!win32.isAbsolute(path) || path.startsWith('\\\\')) {
		return 'Choose a folder on this computer.';
	}
	const normalized = win32.normalize(path);
	if (win32.parse(normalized).root.toLowerCase() === normalized.toLowerCase()) {
		return 'A whole drive is too much to share. Choose a project folder.';
	}
	if (isInside(rules.homeDir, path)) {
		return 'Your whole user folder is too much to share. Choose a project folder inside it.';
	}
	if (rules.systemDirs.some(dir => isInside(path, dir) || isInside(dir, path))) {
		return 'System folders cannot be shared.';
	}
	if (rules.privateDirs.some(dir => isInside(path, dir) || isInside(dir, path))) {
		return 'This folder holds PiCode\u2019s own data, so it cannot be shared.';
	}
	if (!rules.isDirectory(path)) {
		return 'This folder does not exist.';
	}
	return undefined;
}
