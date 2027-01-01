/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import { afterEach, suite, test } from 'node:test';
import { closingHidesWindow, hiddenWindows, isPlainStart, setPicodeKeepsRunning } from '../../../../../platform/window/electron-main/picodeBackground.js';

suite('PiCode next to the clock', () => {
	afterEach(() => setPicodeKeepsRunning(false));

	const last = { windowCount: 1, quitRequested: false, crashed: false };

	test('closing the last window hides it only while there is an icon to come back from', () => {
		assert.strictEqual(closingHidesWindow(last), false);
		setPicodeKeepsRunning(true);
		assert.strictEqual(closingHidesWindow(last), true);
	});

	test('quitting, closing one of several windows and a crashed window close as always', () => {
		setPicodeKeepsRunning(true);
		assert.deepStrictEqual([
			closingHidesWindow({ ...last, quitRequested: true }),
			closingHidesWindow({ ...last, windowCount: 2 }),
			closingHidesWindow({ ...last, crashed: true }),
		], [false, false, false]);
	});

	test('the start at sign-in counts as opening PiCode with nothing else', () => {
		assert.strictEqual(isPlainStart(['PiCode.exe']), true);
		assert.strictEqual(isPlainStart(['PiCode.exe', '--picode-background']), true);
		assert.strictEqual(isPlainStart(['PiCode.exe', '--picode-background', 'D:\\project']), false);
	});

	test('a minimized window is not one of the hidden ones', () => {
		const window = (visible: boolean, minimized = false, destroyed = false) => ({ win: { isVisible: () => visible, isMinimized: () => minimized, isDestroyed: () => destroyed } });
		const hidden = window(false);
		assert.deepStrictEqual(hiddenWindows([window(true), hidden, window(false, true), window(false, false, true), { win: null }]), [hidden]);
	});
});
