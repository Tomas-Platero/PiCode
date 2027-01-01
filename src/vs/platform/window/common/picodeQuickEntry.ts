/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

export const KEEP_RUNNING_SETTING = 'picode.background.keepRunning';
export const START_WITH_WINDOWS_SETTING = 'picode.background.startWithWindows';
export const QUICK_ENTRY_SETTING = 'picode.quickEntry.enabled';
export const QUICK_ENTRY_SHORTCUT_SETTING = 'picode.quickEntry.shortcut';
/** Not Ctrl+Alt+Space nor Alt+Space: other assistants already have those. */
export const QUICK_ENTRY_DEFAULT_SHORTCUT = 'Alt+Shift+Space';
export const SEARCH_ANYWHERE_SETTING = 'picode.search.anywhere';
export const SEARCH_ANYWHERE_SHORTCUT_SETTING = 'picode.search.shortcut';
/** The same keys the search has inside PiCode (`picodeAgentSearch.ts`). */
export const SEARCH_ANYWHERE_DEFAULT_SHORTCUT = 'Alt+Shift+K';

/** A shortcut that works over any program: what turns it on, where its keys are kept, and its first keys. */
export interface IGlobalShortcut {
	readonly enabledSetting: string;
	readonly shortcutSetting: string;
	readonly defaultShortcut: string;
}

export const GLOBAL_SHORTCUTS = {
	quickEntry: { enabledSetting: QUICK_ENTRY_SETTING, shortcutSetting: QUICK_ENTRY_SHORTCUT_SETTING, defaultShortcut: QUICK_ENTRY_DEFAULT_SHORTCUT },
	search: { enabledSetting: SEARCH_ANYWHERE_SETTING, shortcutSetting: SEARCH_ANYWHERE_SHORTCUT_SETTING, defaultShortcut: SEARCH_ANYWHERE_DEFAULT_SHORTCUT },
} satisfies Record<string, IGlobalShortcut>;
export type GlobalShortcutName = keyof typeof GLOBAL_SHORTCUTS;

/**
 * The keys to listen for, or `undefined` when the person turned the shortcut off. Both are on until
 * then, and the main process does not know the defaults the windows register: there, a setting
 * nobody has touched has no value.
 */
export function wantedShortcut(shortcut: IGlobalShortcut, read: (setting: string) => unknown): string | undefined {
	if (read(shortcut.enabledSetting) === false) {
		return undefined;
	}
	const keys = read(shortcut.shortcutSetting);
	return typeof keys === 'string' && keys !== '' ? keys : shortcut.defaultShortcut;
}

/** `taken`: another program, or Windows, owns the shortcut. */
export type GlobalShortcutStatus = 'off' | 'ready' | 'taken';

/** What the quick entry box hands to a window. */
export interface IQuickEntryMessage {
	readonly text: string;
}

/** The search over any program: what its box asks of the window that searches, and what comes back. */
export const FLOATING_SEARCH_CHANNEL = 'vscode:picodeFloatingSearch';
export const FLOATING_SEARCH_RESULTS_CHANNEL = 'vscode:picodeFloatingSearchResults';

export type FloatingSearchRequest =
	| { readonly type: 'search'; readonly query: string; readonly filter: string }
	| { readonly type: 'open'; readonly revision: number; readonly index: number }
	| { readonly type: 'close' };

/** Icons are characters of the editor's icon font. */
export interface IFloatingSearchResults {
	readonly revision: number;
	readonly query: string;
	readonly filter: string;
	readonly filters: readonly { readonly id: string; readonly label: string; readonly icon: string; readonly count?: number }[];
	readonly entries: readonly { readonly section: string; readonly icon: string; readonly label: string; readonly detail?: string; readonly open?: boolean }[];
	/** What to say in place of an empty list. */
	readonly empty?: string;
}

const NAMED_KEYS: Readonly<Record<string, string>> = {
	Space: 'Space', Enter: 'Enter', Tab: 'Tab', Backspace: 'Backspace', Delete: 'Delete', Insert: 'Insert',
	Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown',
	ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right',
};

export interface IShortcutKeys {
	readonly ctrlKey: boolean;
	readonly altKey: boolean;
	readonly shiftKey: boolean;
	readonly metaKey: boolean;
	/** The physical key, as `KeyboardEvent.code` names it. */
	readonly code: string;
}

/**
 * The shortcut for a key press, written the way Electron registers it, or `undefined` when it cannot
 * work everywhere: it needs Ctrl, Alt or Windows (Shift alone types), and a letter, number, F key or
 * named key. Function keys work on their own.
 */
export function shortcutFromKeys(keys: IShortcutKeys): string | undefined {
	const key = /^Key([A-Z])$/.exec(keys.code)?.[1]
		?? /^Digit([0-9])$/.exec(keys.code)?.[1]
		?? /^(F(?:[1-9]|1[0-9]|2[0-4]))$/.exec(keys.code)?.[1]
		?? (Object.hasOwn(NAMED_KEYS, keys.code) ? NAMED_KEYS[keys.code] : undefined);
	if (!key || (!keys.ctrlKey && !keys.altKey && !keys.metaKey && !/^F\d+$/.test(key))) {
		return undefined;
	}
	return [keys.ctrlKey && 'Ctrl', keys.altKey && 'Alt', keys.shiftKey && 'Shift', keys.metaKey && 'Super', key].filter(Boolean).join('+');
}

/** The shortcut as it is shown: "Ctrl + Alt + Space". */
export function shortcutLabel(shortcut: string): string {
	return shortcut.split('+').map(part => part === 'Super' ? 'Win' : part).join(' + ');
}
