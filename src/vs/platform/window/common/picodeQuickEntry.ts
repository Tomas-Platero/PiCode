/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

export const KEEP_RUNNING_SETTING = 'picode.background.keepRunning';
export const START_WITH_WINDOWS_SETTING = 'picode.background.startWithWindows';
export const QUICK_ENTRY_SETTING = 'picode.quickEntry.enabled';
export const QUICK_ENTRY_SHORTCUT_SETTING = 'picode.quickEntry.shortcut';
export const QUICK_ENTRY_DEFAULT_SHORTCUT = 'Ctrl+Alt+Space';

/** `taken`: another program, or Windows, owns the shortcut. */
export type QuickEntryStatus = 'off' | 'ready' | 'taken';

/** What the quick entry box hands to a window. */
export interface IQuickEntryMessage {
	readonly text: string;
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
