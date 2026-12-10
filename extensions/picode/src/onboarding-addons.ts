/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The setup's Add-ons step: search the two galleries and keep what the owner picks.
 *
 * Nothing is installed from the setup window. An agent package is **declared** in the profile's
 * `packages` list, which the editor installs when it opens (`ensureProfilePackages`); an editor
 * extension waits in the same queue file the Import window fills, which the editor window installs
 * when it is in front (`import-extensions.ts`). The setup stays fast and needs no npm or console.
 *
 * Only what this step added can be taken away again: a package PiCode itself declares (pinned to a
 * version) shows as included and is never removed from here.
 */

import { readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { searchPackages, type FetchFn } from './packages-registry';
import { packageNameOf } from './left-behind-packages';
import { pendingExtensionsFile, readPendingExtensions } from './import-catalog';
import { declaredPackageSources, setPackages, type SetupPaths } from './onboarding-settings';
import { PRODUCT_PACKAGES } from './product-packages';

/** One result row, the same shape for both galleries. */
export interface AddonRow {
	readonly id: string;
	readonly name: string;
	readonly description?: string;
	readonly publisher?: string;
	readonly downloads?: number;
	readonly icon?: string;
}

/** What the step shows as already there. */
export interface AddonsState {
	/** Agent packages this step added (and can remove). */
	readonly addedPackages: readonly string[];
	/** Agent packages the profile already has, PiCode's own included. */
	readonly includedPackages: readonly string[];
	/** Editor extensions waiting to be installed when the editor opens. */
	readonly queuedExtensions: readonly string[];
	/** Editor extensions already installed. */
	readonly installedExtensions: readonly string[];
}

const PACKAGE_NAME = /^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*$/i;
const EXTENSION_ID = /^[a-z0-9][\w-]*\.[a-z0-9][\w-]*$/i;
const RESULTS = 20;
const OPEN_VSX = 'https://open-vsx.org/api';
const SEARCH_TIMEOUT_MS = 8_000;

export function isPackageName(name: unknown): name is string {
	return typeof name === 'string' && name.length <= 214 && PACKAGE_NAME.test(name);
}

export function isExtensionId(id: unknown): id is string {
	return typeof id === 'string' && id.length <= 200 && EXTENSION_ID.test(id);
}

/** Extension ids found in the extensions folder (`publisher.name-1.2.3`), lowercased. */
function installedExtensionIds(paths: SetupPaths): string[] {
	if (paths.extensionsPath === undefined) {
		return [];
	}
	try {
		return readdirSync(paths.extensionsPath, { withFileTypes: true })
			.filter(entry => entry.isDirectory())
			.map(entry => entry.name.replace(/-\d+\.\d+\.\d+.*$/, '').toLowerCase())
			.filter(id => EXTENSION_ID.test(id));
	} catch {
		return [];
	}
}

export function addonsState(paths: SetupPaths): AddonsState {
	const declared = declaredPackageSources(paths);
	const added = declared.filter(entry => entry === `npm:${packageNameOf(entry)}` && isPackageName(entry.slice(4))).map(entry => entry.slice(4));
	// What PiCode ships counts as there even before the editor first writes it into the profile.
	const included = new Set([...PRODUCT_PACKAGES.map(pkg => pkg.name), ...declared.map(packageNameOf)]);
	return {
		addedPackages: added,
		includedPackages: [...included].filter(name => !added.includes(name)),
		queuedExtensions: readPendingExtensions(paths.userDataPath),
		installedExtensions: installedExtensionIds(paths),
	};
}

/** Adds or removes an agent package this step manages; PiCode's own declarations are left alone. */
export function setAddonPackage(paths: SetupPaths, name: unknown, on: boolean): AddonsState {
	if (!isPackageName(name)) {
		throw new Error('not a package name');
	}
	const declared = declaredPackageSources(paths);
	if (on) {
		if (!declared.some(entry => packageNameOf(entry) === name) && !PRODUCT_PACKAGES.some(pkg => pkg.name === name)) {
			setPackages(paths, { add: [`npm:${name}`] });
		}
	} else {
		setPackages(paths, { remove: [`npm:${name}`] });
	}
	return addonsState(paths);
}

/** Queues or unqueues an editor extension for the editor window to install. */
export function setAddonExtension(paths: SetupPaths, id: unknown, on: boolean): AddonsState {
	if (!isExtensionId(id)) {
		throw new Error('not an extension id');
	}
	const queue = new Set(readPendingExtensions(paths.userDataPath));
	if (on) {
		queue.add(id);
	} else {
		for (const queued of [...queue]) {
			if (queued.toLowerCase() === id.toLowerCase()) { queue.delete(queued); }
		}
	}
	const file = pendingExtensionsFile(paths.userDataPath);
	mkdirSync(path.dirname(file), { recursive: true });
	writeFileSync(file, `${JSON.stringify([...queue], undefined, '\t')}\n`);
	return addonsState(paths);
}

/** The setup's quick filters for agent packages: each one is a word the catalog is searched for. */
export const PACKAGE_FILTERS: Readonly<Record<string, string>> = { mcp: 'mcp', web: 'web', skills: 'skill', git: 'git' };

/** The setup's quick filters for editor extensions: each one is an Open VSX category. */
export const EXTENSION_FILTERS: Readonly<Record<string, string>> = {
	languages: 'Programming Languages', linters: 'Linters', debuggers: 'Debuggers', formatters: 'Formatters', snippets: 'Snippets', ai: 'AI',
};

/** Agent packages from pi's catalog (npm, `keywords:pi-package`), most used first; a known filter narrows it. */
export async function searchAgentPackages(query: string, fetchFn?: FetchFn, filter = ''): Promise<AddonRow[]> {
	const term = PACKAGE_FILTERS[filter];
	const text = [term, query.trim()].filter(Boolean).join(' ');
	const rows = await searchPackages(text, fetchFn ? { fetchFn } : {});
	return rows.slice(0, RESULTS).map(row => ({
		id: row.name,
		name: row.name,
		...(row.description ? { description: row.description } : {}),
		...(row.publisher ? { publisher: row.publisher } : {}),
		...(typeof row.downloads === 'number' ? { downloads: row.downloads } : {}),
	}));
}

/** Builds Open VSX's search URL: relevance for a query, most downloaded without one; a known filter adds its category. */
export function extensionSearchUrl(query: string, filter = ''): string {
	const text = query.trim();
	const order = text.length > 0 ? 'sortBy=relevance' : 'sortBy=downloadCount&sortOrder=desc';
	const category = EXTENSION_FILTERS[filter];
	const narrow = category ? `&category=${encodeURIComponent(category)}` : '';
	return `${OPEN_VSX}/-/search?query=${encodeURIComponent(text)}${narrow}&size=${RESULTS}&${order}&includeAllVersions=false`;
}

/** Turns Open VSX's answer into rows, skipping anything that is not a well-formed extension. */
export function parseExtensionSearch(payload: unknown): AddonRow[] {
	const list = typeof payload === 'object' && payload !== null ? (payload as { extensions?: unknown }).extensions : undefined;
	if (!Array.isArray(list)) {
		return [];
	}
	const rows: AddonRow[] = [];
	for (const item of list) {
		const entry = item as { namespace?: unknown; name?: unknown; displayName?: unknown; description?: unknown; downloadCount?: unknown; files?: { icon?: unknown } };
		if (typeof entry?.namespace !== 'string' || typeof entry.name !== 'string') { continue; }
		const id = `${entry.namespace}.${entry.name}`;
		if (!EXTENSION_ID.test(id)) { continue; }
		const icon = typeof entry.files?.icon === 'string' && entry.files.icon.startsWith('https://') ? entry.files.icon : undefined;
		rows.push({
			id,
			name: typeof entry.displayName === 'string' && entry.displayName.trim() ? entry.displayName : entry.name,
			publisher: entry.namespace,
			...(typeof entry.description === 'string' ? { description: entry.description } : {}),
			...(typeof entry.downloadCount === 'number' ? { downloads: entry.downloadCount } : {}),
			...(icon ? { icon } : {}),
		});
	}
	return rows;
}

/** Editor extensions from Open VSX, the gallery PiCode installs from. Empty when offline. */
export async function searchEditorExtensions(query: string, fetchFn?: FetchFn, filter = ''): Promise<AddonRow[]> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), SEARCH_TIMEOUT_MS);
	try {
		const run: FetchFn = fetchFn ?? ((url, init) => fetch(url, init));
		const response = await run(extensionSearchUrl(query, filter), { signal: controller.signal });
		return response.ok ? parseExtensionSearch(await response.json()) : [];
	} catch {
		return [];
	} finally {
		clearTimeout(timer);
	}
}
