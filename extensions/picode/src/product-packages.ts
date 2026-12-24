/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The packages the product itself puts in PiCode's profile, at the versions it ships.
 *
 * PiCode is pi plus Gentle AI (ADR-030): gentle-pi brings the method, the roles and the review
 * tools; gentle-engram brings pi its memory; pi-intercom lets pi sessions talk to each other
 * (`intercom-config.ts` starts its broker on the editor's binary); pi-web-access gives gentle-pi's
 * explorer the web tools it asks for (ADR-031, addendum 6). They are declared at **exact
 * versions**, so a profile never floats on its own, and every run of the package installer puts
 * the declaration back the way the product wants it — an import, an old profile or a hand edit
 * cannot leave it ranged, unpinned or filtered differently.
 *
 * The version here is the **floor**, not a ceiling (ADR-035, addendum 1): the owner can update a
 * package from the app (`withProductPackageVersion`), and a declaration at an exact version newer
 * than the floor is kept. A PiCode update only ever raises a package, never lowers it. A newer
 * upstream release may bring features the editor does not show yet; it still brings its fixes.
 *
 * gentle-pi is also **narrowed**: it ships a terminal experience (a banner, sounds, a pretty
 * printer, a prompt history, the Herdr integration, usage statistics, its shell and its usage
 * metrics) that has no place in an editor, so those extensions are excluded by pi's own package
 * filter. What stays is the method, the roles, the tools and the review.
 *
 * No `vscode` import, so `node --test` runs this file directly.
 */

import { isLeftBehindPackage, packageNameOf } from './left-behind-packages';

/** One package the product pins. */
export interface ProductPackage {
	/** The npm name. */
	readonly name: string;
	/** The exact version the product ships. */
	readonly version: string;
	/** pi's package filter for extensions (`!pattern` excludes); omitted loads everything. */
	readonly extensions?: readonly string[];
	/** pi's package filter for themes; `[]` loads none. */
	readonly themes?: readonly string[];
}

/**
 * gentle-pi's terminal-only extensions, as pi's filter spells them (paths inside the package).
 * The banner, the sounds, the pretty printer, the prompt history, the Herdr integration, the
 * statistics, the shell, the usage metrics (which also report usage), the resume hint, the music
 * player, voice dictation and the design canvas (a terminal player, a microphone and a browser tab).
 */
export const GENTLE_PI_TERMINAL_EXTENSIONS: readonly string[] = [
	'!extensions/startup-banner.ts',
	'!extensions/gentle-notifications.ts',
	'!extensions/pi-pretty.ts',
	'!extensions/history/**',
	'!extensions/gentle-herdr-activity.ts',
	'!extensions/gentle-stats.ts',
	'!extensions/gentle-shell.ts',
	'!extensions/runtime-metrics.ts',
	'!extensions/resume-hint.ts',
	'!extensions/gentle-music.ts',
	'!extensions/gentle-voice.ts',
	'!extensions/gentle-design.ts',
	// New in 4.6.0: the Gentle Shell tour, its Herdr agent report, the terminal title widget and the
	// star request (a terminal overlay that opens the browser).
	'!extensions/gentle-guide.ts',
	'!extensions/gentle-herdr-agent.ts',
	'!extensions/gentle-program-identity.ts',
	'!extensions/gentle-star-prompt.ts',
	// New in 4.7.0: the agent-status file for other terminal tools (Herdr and the like) and the
	// tokens-per-second notice after every turn, which would be noise in the editor chat.
	'!extensions/gentle-agent-status.ts',
	'!extensions/gentle-tps.ts',
	// New in 4.8.0: the control channel for Gentle Desktop. It turns on in any interactive RPC host,
	// PiCode included, and then pushes every job, subagent and usage change as a widget line the
	// editor does not read, plus a `/gentle:desktop` command nobody should type. The editor already
	// reads those from gentle-pi's own events.
	'!extensions/gentle-desktop-rpc.ts',
	// New in 4.9.0: the session feed for Gentle Shell Desktop, Herdr's desktop status lines and Gentle
	// Tower, a local web view of the sessions that keeps a snapshot file per session. All three serve
	// apps outside the editor, which shows the same sessions, tasks and changes itself.
	'!extensions/gentle-desktop-feed.ts',
	'!extensions/gentle-herdr-desktop-status.ts',
	'!extensions/gentle-tower.ts',
	// Not a terminal one, but written for one session per process: it gives the session a scratch folder,
	// points TEMP at it and deletes it when the next session starts. Every chat of a window shares this
	// process, so a new chat deleted the folder the others were still using (ADR-031, addendum 8).
	// Subagents keep theirs: gentle-pi's runner makes it, not this extension.
	'!extensions/session-scratch.ts',
];

/**
 * Packages that do what Gentle AI already does here, and so are switched off in the profile.
 *
 * PiCode is pi plus Gentle AI: one set of subagents (gentle-pi's `subagent_run`) and one memory
 * (gentle-engram). An imported profile can carry others — `@tintinweb/pi-subagents` registers an
 * `Agent` tool, and the model picks whichever tool it likes, so the chat's Tasks block, which
 * draws gentle-pi's agents, would see nothing of the work the other one ran. These are named as
 * `packageNameOf` reads them (`left-behind-packages.ts`).
 */
export const DISPLACED_PACKAGE_NAMES: readonly string[] = [
	'@tintinweb/pi-subagents',
	'github.com/HazAT/pi-interactive-subagents',
	'pi-memory',
];

/**
 * Packages that left the product and are taken out of the profile's declarations.
 *
 * The durable agent left (ADR-030): a profile created before that still declares its package, and
 * pi would keep loading it next to Gentle AI. Unlike a displaced package, nothing here is kept
 * declared — the entry is removed, so the package list and pi both stop seeing it.
 */
export const REMOVED_PACKAGE_NAMES: readonly string[] = [
	'@earendil-works/pi-durable',
	// Registers `web_search`, the name pi-web-access (a product package) uses: pi reports the clash
	// in every chat. pi-web-access already searches through DeepSeek (ADR-031, addendum 7).
	'pi-deepseek-search',
	// A terminal prettifier: it re-registers read, find and grep, which gentle-pi's quiet-tools already
	// own, so pi reports the clash in every chat, and the editor draws its own tool rows anyway.
	'@heyhuynhgiabuu/pi-pretty',
];

/** What the product pins, in the order it declares them. */
export const PRODUCT_PACKAGES: readonly ProductPackage[] = [
	{ name: 'gentle-pi', version: '5.4.0', extensions: GENTLE_PI_TERMINAL_EXTENSIONS, themes: [] },
	{ name: 'gentle-engram', version: '0.10.0' },
	{ name: 'pi-intercom', version: '0.19.0' },
	// Gentle AI installs it next to gentle-pi: gentle-pi's explorer asks for its web tools
	// (`web_search`, `fetch_content`...) and silently goes without them when it is missing.
	{ name: 'pi-web-access', version: '0.49.0' },
];

/** The `packages` entry for one pinned package: a plain spec, or the filtered object form. */
export function productEntry(pkg: ProductPackage): string | Record<string, unknown> {
	const source = `npm:${pkg.name}@${pkg.version}`;
	if (pkg.extensions === undefined && pkg.themes === undefined) {
		return source;
	}
	return {
		source,
		...(pkg.extensions === undefined ? {} : { extensions: [...pkg.extensions] }),
		...(pkg.themes === undefined ? {} : { themes: [...pkg.themes] }),
	};
}

/** The npm name and spec an existing `packages` entry points at, or `undefined` when it is not an npm one. */
function npmSpecOf(entry: unknown): { readonly name: string; readonly version?: string } | undefined {
	const source = typeof entry === 'string'
		? entry
		: typeof entry === 'object' && entry !== null && typeof (entry as { source?: unknown })['source'] === 'string'
			? (entry as { source: string })['source']
			: undefined;
	if (source === undefined || !source.toLowerCase().startsWith('npm:')) {
		return undefined;
	}
	const spec = source.slice('npm:'.length).trim();
	const at = spec.indexOf('@', 1);
	return at > 0 ? { name: spec.slice(0, at), version: spec.slice(at + 1) } : { name: spec };
}

/** `1.2.3` as numbers, or `undefined` for anything that is not an exact release (a range, a tag, a prerelease). */
function exactRelease(version: string | undefined): readonly number[] | undefined {
	const match = version === undefined ? null : /^(\d+)\.(\d+)\.(\d+)$/.exec(version.trim());
	return match === null ? undefined : [Number(match[1]), Number(match[2]), Number(match[3])];
}

/** Whether `version` is an exact release newer than `floor`. */
export function isNewerRelease(version: string | undefined, floor: string): boolean {
	const a = exactRelease(version);
	const b = exactRelease(floor);
	if (a === undefined || b === undefined) {
		return false;
	}
	for (let index = 0; index < 3; index++) {
		if (a[index] !== b[index]) {
			return a[index] > b[index];
		}
	}
	return false;
}

/** Whether `name` is one of the packages the product declares itself. */
export function isProductPackage(name: string, products: readonly ProductPackage[] = PRODUCT_PACKAGES): boolean {
	return products.some(pkg => pkg.name === name);
}

/** The entry that keeps a displaced package declared and loads nothing from it. */
export function switchedOff(source: string): { readonly source: string; readonly extensions: readonly string[]; readonly skills: readonly string[]; readonly prompts: readonly string[]; readonly themes: readonly string[] } {
	return { source, extensions: [], skills: [], prompts: [], themes: [] };
}

/** What one reconciliation answered. */
export interface ProductPackagesResult {
	/** The settings text to keep: the original when nothing had to change. */
	readonly text: string | undefined;
	readonly changed: boolean;
}

/**
 * Makes the settings declare every product package the way the product wants it.
 *
 * Other entries stay where they are, untouched. A product package already declared keeps its
 * position and is rewritten to the product's entry — at the version it already names when that
 * is an exact release newer than the floor (an update the owner took from the app), at the floor
 * otherwise; a duplicate declaration is dropped; a missing one is appended. A settings file that is not a JSON object is left alone — the owner's file
 * is never replaced by a guess.
 *
 * A displaced package written as a plain declaration is switched off (`switchedOff`): still
 * declared, nothing loaded. One already written as an object is the owner's own choice of what to
 * load from it, and is left as it is — which is also how it is switched back on.
 */
export function withProductPackages(
	settingsText: string | undefined,
	products: readonly ProductPackage[] = PRODUCT_PACKAGES,
	displaced: readonly string[] = DISPLACED_PACKAGE_NAMES,
	removed: readonly string[] = REMOVED_PACKAGE_NAMES,
): ProductPackagesResult {
	if (products.length === 0 && displaced.length === 0 && removed.length === 0) {
		return { text: settingsText, changed: false };
	}
	let settings: Record<string, unknown>;
	if (settingsText === undefined || settingsText.trim().length === 0) {
		settings = {};
	} else {
		try {
			const parsed: unknown = JSON.parse(settingsText);
			if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
				return { text: settingsText, changed: false };
			}
			settings = parsed as Record<string, unknown>;
		} catch {
			return { text: settingsText, changed: false };
		}
	}
	const declared = Array.isArray(settings['packages']) ? settings['packages'] as unknown[] : [];
	const wanted = new Map(products.map(pkg => [pkg.name, pkg] as const));
	const placed = new Set<string>();
	const next: unknown[] = [];
	for (const entry of declared) {
		if (isLeftBehindPackage(entry, removed)) {
			continue;
		}
		const spec = npmSpecOf(entry);
		const pkg = spec === undefined ? undefined : wanted.get(spec.name);
		if (spec === undefined || pkg === undefined) {
			next.push(typeof entry === 'string' && displaced.includes(packageNameOf(entry)) ? switchedOff(entry) : entry);
			continue;
		}
		if (!placed.has(spec.name)) {
			placed.add(spec.name);
			next.push(productEntry(isNewerRelease(spec.version, pkg.version) ? { ...pkg, version: spec.version!.trim() } : pkg));
		}
	}
	for (const [name, pkg] of wanted) {
		if (!placed.has(name)) {
			next.push(productEntry(pkg));
		}
	}
	if (JSON.stringify(next) === JSON.stringify(declared) && (Array.isArray(settings['packages']) || next.length === 0)) {
		return { text: settingsText, changed: false };
	}
	const text = `${JSON.stringify({ ...settings, packages: next }, undefined, '\t')}\n`;
	return { text, changed: true };
}

/**
 * The settings with one product package declared at `version` — the update the owner takes from
 * the app. Only an exact release newer than the floor is written; anything else answers the
 * settings unchanged, so the floor can never be undercut from here.
 */
export function withProductPackageVersion(
	settingsText: string | undefined,
	name: string,
	version: string,
	products: readonly ProductPackage[] = PRODUCT_PACKAGES,
): ProductPackagesResult {
	const pkg = products.find(candidate => candidate.name === name);
	if (pkg === undefined || !isNewerRelease(version, pkg.version)) {
		return { text: settingsText, changed: false };
	}
	return withProductPackages(settingsText, products.map(candidate => candidate === pkg ? { ...pkg, version: version.trim() } : candidate));
}
