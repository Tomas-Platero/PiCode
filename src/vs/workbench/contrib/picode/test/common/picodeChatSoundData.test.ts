/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { suite, test } from 'node:test';
import { chatMoment, chatSoundStyle, type PicodeChatProgress, soundAllowed } from '../../common/picodeChatSoundData.js';

suite('PiCode chat sound', () => {
	const idle: PicodeChatProgress = { active: false, needsInput: false, stopped: false };
	const working = { ...idle, active: true };
	const asking = { ...working, needsInput: true };

	test('it sounds when an answer ends and when a question appears', () => {
		assert.strictEqual(chatMoment(working, idle, 5_000), 'finished');
		assert.strictEqual(chatMoment(working, asking, 5_000), 'needsYou');
	});

	test('nothing else sounds', () => {
		assert.strictEqual(chatMoment(idle, working, 5_000), undefined);
		assert.strictEqual(chatMoment(asking, working, 5_000), undefined);
		assert.strictEqual(chatMoment(asking, asking, 5_000), undefined);
		assert.strictEqual(chatMoment(working, { ...idle, stopped: true }, 5_000), undefined);
		assert.strictEqual(chatMoment(idle, { ...idle, needsInput: true }, 5_000), undefined, 'an old chat reopened');
	});

	test('opening an old chat is silent', () => {
		assert.strictEqual(chatMoment({ active: true, needsInput: false, stopped: false }, { active: false, needsInput: false, stopped: false }, 3), undefined);
	});

	test('an unknown sound is the bell', () => {
		assert.deepStrictEqual(['glass', 'gone', undefined].map(chatSoundStyle), ['glass', 'bell', 'bell']);
	});

	test('the setting decides with the window', () => {
		assert.deepStrictEqual(['off', 'windowNotFocused', 'always', undefined].map(mode => [soundAllowed(mode, true), soundAllowed(mode, false)]),
			[[false, false], [false, true], [true, true], [false, false]]);
	});
});
