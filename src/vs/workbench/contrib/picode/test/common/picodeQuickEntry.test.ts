/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import { suite, test } from 'node:test';
import { GLOBAL_SHORTCUTS, shortcutFromKeys, shortcutLabel, wantedShortcut } from '../../../../../platform/window/common/picodeQuickEntry.js';

suite('PiCode quick entry shortcut', () => {
	const press = (code: string, modifiers = '') => shortcutFromKeys({
		code,
		ctrlKey: modifiers.includes('c'), altKey: modifiers.includes('a'), shiftKey: modifiers.includes('s'), metaKey: modifiers.includes('w'),
	});

	test('writes the keys the way Electron registers them', () => {
		assert.deepStrictEqual(
			[press('Space', 'ca'), press('KeyP', 'cs'), press('Digit1', 'a'), press('ArrowUp', 'w'), press('F9')],
			['Ctrl+Alt+Space', 'Ctrl+Shift+P', 'Alt+1', 'Super+Up', 'F9']);
	});

	test('refuses keys that would stop the person from typing, or that are not a whole shortcut', () => {
		assert.deepStrictEqual(
			[press('KeyA'), press('KeyA', 's'), press('Space'), press('ControlLeft', 'c'), press('AltLeft', 'ca'), press('toString', 'c')],
			[undefined, undefined, undefined, undefined, undefined, undefined]);
	});

	test('quick entry and search listen until they are turned off, each with its own keys', () => {
		const wanted = (settings: Record<string, unknown>) => Object.values(GLOBAL_SHORTCUTS).map(shortcut => wantedShortcut(shortcut, setting => settings[setting]));
		assert.deepStrictEqual(wanted({}), ['Alt+Shift+Space', 'Alt+Shift+K']);
		assert.deepStrictEqual(wanted({ 'picode.quickEntry.enabled': false, 'picode.search.shortcut': 'Ctrl+F9' }), [undefined, 'Ctrl+F9']);
		assert.deepStrictEqual(wanted({ 'picode.quickEntry.shortcut': '', 'picode.search.anywhere': false }), ['Alt+Shift+Space', undefined]);
	});

	test('is shown with the names on the keyboard', () => {
		assert.strictEqual(shortcutLabel('Ctrl+Alt+Space'), 'Ctrl + Alt + Space');
		assert.strictEqual(shortcutLabel('Super+K'), 'Win + K');
	});
});
