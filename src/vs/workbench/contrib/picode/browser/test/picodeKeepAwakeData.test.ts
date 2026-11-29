/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * When the computer is kept awake for pi, run on its own: only while pi has work (an answer, a
 * queued message or a background job), and as the setting says about the battery.
 */

import assert from 'assert';
import { test } from 'node:test';
import { isPiWorking, keepAwakeMode, shouldKeepAwake } from '../picodeKeepAwakeData.js';

test('pi is working while it answers, has messages waiting or jobs running', () => {
	assert.strictEqual(isPiWorking(undefined), false);
	assert.strictEqual(isPiWorking({ running: false, queued: 0, jobs: [] }), false);
	assert.strictEqual(isPiWorking({ running: true, queued: 0, jobs: [] }), true);
	assert.strictEqual(isPiWorking({ running: false, queued: 2, jobs: [] }), true);
	assert.strictEqual(isPiWorking({ running: false, queued: 0, jobs: [{ jobNumber: '1' }] }), true);
});

test('the setting decides about the battery; an unknown value is the default', () => {
	assert.strictEqual(shouldKeepAwake('whenPluggedIn', true, false), true);
	assert.strictEqual(shouldKeepAwake('whenPluggedIn', true, true), false);
	assert.strictEqual(shouldKeepAwake('always', true, true), true);
	assert.strictEqual(shouldKeepAwake('never', true, false), false);
	assert.strictEqual(shouldKeepAwake('always', false, false), false, 'nothing to do, nothing held');
	assert.strictEqual(keepAwakeMode('always'), 'always');
	assert.strictEqual(keepAwakeMode('sometimes'), 'whenPluggedIn');
	assert.strictEqual(keepAwakeMode(undefined), 'whenPluggedIn');
});
