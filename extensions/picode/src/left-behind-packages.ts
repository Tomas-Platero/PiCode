/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The packages an import from an external pi leaves behind.
 *
 * When this product carries an integration that its owner decided against, an import must not
 * drag those packages into PiCode's own profile. Today that is `@earendil-works/pi-durable`, the
 * durable agent's own package: the durable agent left the product (ADR-030), so an import does not
 * bring it, nothing installs it, and the update check does not offer to update it. gentle-pi and
 * gentle-engram, which this list held after their first integration was removed (commit
 * `2ac4e68d`), entered the product again as pinned packages (`product-packages.ts`). The refusal has to happen twice, because a declaration left in the copied
 * `settings.json` is an instruction: the next `pi install` reads that list and installs
 * whatever it names. The import therefore neither installs these packages nor copies their
 * declarations.
 *
 * This module is the one place that knows which names count, so adding a package later is
 * one line in the list below.
 */

/** The package names this editor does not carry, spelled as npm knows them. */
export const LEFT_BEHIND_PACKAGE_NAMES: readonly string[] = [
	'@earendil-works/pi-durable',
	// Other subagents and another memory, next to gentle-pi's and gentle-engram's (ADR-031 addendum).
	'@tintinweb/pi-subagents',
	'github.com/HazAT/pi-interactive-subagents',
	'pi-memory',
	// Its `web_search` clashes with pi-web-access's (ADR-031, addendum 7).
	'pi-deepseek-search',
	// Terminal-only, and its read/find/grep clash with gentle-pi's in every chat.
	'@heyhuynhgiabuu/pi-pretty',
	// gentle-pi's own session messaging takes its place (ADR-033, addendum 4).
	'pi-intercom',
];

/**
 * A package entry's bare name, from any of the spellings a `packages` entry uses: the
 * `npm:` / `git:` prefix comes off, and so does an `@version` suffix. A scoped name
 * (`@scope/pkg`) keeps its leading `@` — only the version's `@` is cut — and an exact
 * name never grows or shrinks: `x-extras` is not `x`.
 */
export function packageNameOf(entry: string): string {
	let value = entry.trim();
	const lowered = value.toLowerCase();
	for (const prefix of ['npm:', 'git:'] as const) {
		if (lowered.startsWith(prefix)) {
			value = value.slice(prefix.length);
			break;
		}
	}
	const at = value.indexOf('@', 1);
	return at > 0 ? value.slice(0, at) : value;
}

/** What a `packages` entry names as its source: the string itself, or the object's `source`. */
function sourceOf(entry: unknown): string | undefined {
	if (typeof entry === 'string') {
		return entry;
	}
	if (typeof entry === 'object' && entry !== null) {
		const source = (entry as { source?: unknown })['source'];
		if (typeof source === 'string') {
			return source;
		}
	}
	return undefined;
}

/** Whether a `packages` entry — a string or an object with a `source` — names a left-behind package. */
export function isLeftBehindPackage(entry: unknown, names: readonly string[] = LEFT_BEHIND_PACKAGE_NAMES): boolean {
	const source = sourceOf(entry);
	return source !== undefined && names.includes(packageNameOf(source));
}

/** The reference a log line can quote: what the profile actually declared, verbatim. */
export function leftBehindReference(entry: unknown, names: readonly string[] = LEFT_BEHIND_PACKAGE_NAMES): string | undefined {
	return isLeftBehindPackage(entry, names) ? sourceOf(entry) : undefined;
}

/**
 * Splits a profile's `packages` list in two: the entries that survive, in their original
 * order and untouched, and the references of the ones the import leaves behind. A list
 * that is not a list leaves nothing behind and keeps nothing.
 */
export function splitLeftBehindPackages(packages: unknown, names: readonly string[] = LEFT_BEHIND_PACKAGE_NAMES): { kept: unknown[]; leftBehind: string[] } {
	if (!Array.isArray(packages)) {
		return { kept: [], leftBehind: [] };
	}
	const kept: unknown[] = [];
	const leftBehind: string[] = [];
	for (const entry of packages) {
		const reference = leftBehindReference(entry, names);
		if (reference === undefined) {
			kept.push(entry);
		} else {
			leftBehind.push(reference);
		}
	}
	return { kept, leftBehind };
}
