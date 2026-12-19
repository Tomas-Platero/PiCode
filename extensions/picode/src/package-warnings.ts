/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Why a package of the agent will not do anything useful in PiCode, in words for the person.
 *
 * Two sources: packages known to work only in the terminal, and the extensions the agent really
 * failed to load in a chat (the same failures the chat's alert card says once). Both are shown on the
 * package's own card and in the import window, so the answer is there before and after installing.
 */

import { l10n } from './l10n.ts';
import { packageNameOf } from './left-behind-packages.ts';

/**
 * Packages whose whole job is the terminal. The reason is the sentence the card shows.
 *
 * Chosen by reading the catalog of the thousand most used pi packages (2026-12-18): only those whose
 * description says they restyle the terminal (footer, status line, editor, tool rows) and nothing
 * else. A package that mixes that with real tools or commands is left out on purpose.
 */
const TERMINAL_LOOK: readonly string[] = [
	'@heyhuynhgiabuu/pi-pretty',
	'pi-open-tui',
	'@narumitw/pi-statusline',
	'@narumitw/pi-starship',
	'@narumitw/pi-inline',
	'pi-zentui',
	'@accodev/hairline',
	'@juanbenjumea/pi-dynamic-footer',
	'pi-polish',
	'pi-claude-code-ui',
	'pi-compact-tools',
	'@moonqianqiu/pi-compact-tools',
	'@pi-kaush/pi-tool-call-markers',
	'pi-tidy',
	'pi-slate',
	'@arhen/pi-senja',
	'pi-jefferson',
	'@adeildo/pi-look',
	'@quandev104/pi-style',
	'@giladbarnea/pi-pretty-bash',
	'pi-zhipu-usage',
	'@anorebel/pi-ano-clipboard',
];
const TERMINAL_VIM: readonly string[] = ['pi-vim', 'pi-vimify'];

const TERMINAL_ONLY: ReadonlyMap<string, () => string> = new Map<string, () => string>([
	...TERMINAL_LOOK.map((name): [string, () => string] => [name, () => l10n.t('It only changes how the terminal looks, so it does nothing here.')]),
	...TERMINAL_VIM.map((name): [string, () => string] => [name, () => l10n.t('It adds Vim keys to the terminal editor, so it does nothing here.')]),
	['pi-btw', () => l10n.t('Its /btw side chat only works in the terminal.')],
	['@ellieyujin/pi-reopen', () => l10n.t('It reopens sessions as terminal tabs, so it does nothing here.')],
	['pi-copy-message', () => l10n.t('Its message picker only works in the terminal.')],
	['@howaboua/pi-unicode-charts', () => l10n.t('Its charts are drawn for the terminal; PiCode draws its own.')],
]);

/** The reason a package is known not to work here, or `undefined` when nothing says so. */
export function knownPackageWarning(entry: string): string | undefined {
	return TERMINAL_ONLY.get(packageNameOf(entry))?.();
}

/** The package a loaded file belongs to: the folder after the last `node_modules/`, scope included. */
export function packageOfPath(file: string): string | undefined {
	const parts = file.split(/[\\/]+/);
	const at = parts.lastIndexOf('node_modules');
	if (at < 0 || at + 1 >= parts.length) {
		return undefined;
	}
	return parts[at + 1].startsWith('@') && at + 2 < parts.length ? `${parts[at + 1]}/${parts[at + 2]}` : parts[at + 1];
}

/** What a failed load says, in words: a clash of tool names is by far the usual one. */
export function failureReason(error: string): string {
	const clash = /Tool "([^"]+)" conflicts with/.exec(error);
	return clash !== null
		? l10n.t('Its “{0}” tool clashes with another package’s, so it stays off.', clash[1])
		: l10n.t('It could not load, so it stays off.');
}

/** Package name → why, from the last chat that built its extensions. */
let loadFailures = new Map<string, string>();

/** Remembers the failures of one chat's build: the latest answer replaces the one before. */
export function recordLoadFailures(failures: readonly { readonly path: string; readonly error: string }[]): void {
	const next = new Map<string, string>();
	for (const failure of failures) {
		const name = packageOfPath(failure.path);
		if (name !== undefined && !next.has(name)) {
			next.set(name, failureReason(String(failure.error)));
		}
	}
	loadFailures = next;
}

/** One package's warning for its card: a real failure first, then what is known about it. */
export function packageWarning(name: string, source?: string): string | undefined {
	return loadFailures.get(name) ?? knownPackageWarning(source ?? name);
}
