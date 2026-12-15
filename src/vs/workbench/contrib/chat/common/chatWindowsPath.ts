/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Pure helpers for spotting Windows drive and UNC file paths in chat answers. They only use
 * strings and native regular expressions, so they can be imported and tested outside the browser
 * workbench (no DOM, no base imports, no marked).
 */

export const WINDOWS_PATH_LINK_SCHEME = 'picode-winpath';

const windowsPathChars = `[^\\s<>"'\`*|?()\\[\\]{}]`;
const windowsDrivePathPattern = new RegExp(`^[A-Za-z]:\\\\${windowsPathChars}*`);
const windowsUncPathPattern = new RegExp(`^\\\\\\\\[^\\\\\\s<>"'\`*|?()\\[\\]{}]+(?:\\\\${windowsPathChars}+)+\\\\?`);
const windowsPathSearchPattern = new RegExp(`(?:[A-Za-z]:\\\\${windowsPathChars}*|\\\\\\\\[^\\\\\\s<>"'\`*|?()\\[\\]{}]+(?:\\\\${windowsPathChars}+)+\\\\?)`, 'g');

export function trimWindowsPath(path: string): string {
	const trimmed = path.replace(/[.,;:]+$/, '');
	if (windowsDrivePathPattern.test(trimmed) || windowsUncPathPattern.test(trimmed)) {
		return trimmed;
	}
	return path;
}

export function matchWindowsPathAt(source: string): string | undefined {
	const drive = windowsDrivePathPattern.exec(source);
	const unc = windowsUncPathPattern.exec(source);
	const match = drive && unc
		? (drive[0].length >= unc[0].length ? drive[0] : unc[0])
		: drive?.[0] ?? unc?.[0];
	return match ? trimWindowsPath(match) : undefined;
}

export function findNextWindowsPath(source: string): number | undefined {
	windowsPathSearchPattern.lastIndex = 0;
	let match: RegExpExecArray | null;
	while ((match = windowsPathSearchPattern.exec(source))) {
		const path = trimWindowsPath(match[0]);
		if (path) {
			return match.index;
		}
		if (match.index === windowsPathSearchPattern.lastIndex) {
			windowsPathSearchPattern.lastIndex++;
		}
	}
	return undefined;
}

export function getWindowsPathFromLinkHref(href: string | undefined): string | undefined {
	const prefix = `${WINDOWS_PATH_LINK_SCHEME}:`;
	if (!href || !href.startsWith(prefix)) {
		return undefined;
	}
	try {
		const path = decodeURIComponent(href.slice(prefix.length));
		return path || undefined;
	} catch {
		return undefined;
	}
}
