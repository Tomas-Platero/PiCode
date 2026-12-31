/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { suite, test } from 'node:test';
import { asGoalMessage, asLearnMessage, goalOf } from '../../common/picodeGoalData.js';

suite('PiCode goal bar', () => {
	test('only a whole goal is drawn', () => {
		const goal = { text: 'x', step: 0, limit: 50, state: 'running' };
		assert.deepStrictEqual(goalOf(goal), goal);
		for (const raw of [undefined, null, 'x', {}, { ...goal, text: '' }, { ...goal, limit: 0 }, { ...goal, state: 'odd' }]) {
			assert.strictEqual(goalOf(raw), undefined);
		}
	});

	test('what is written becomes the goal, and a command is left alone', () => {
		assert.strictEqual(asGoalMessage(''), '/goal ');
		assert.strictEqual(asGoalMessage(' fix the tests '), '/goal fix the tests');
		assert.strictEqual(asGoalMessage('/plan x'), '/plan x');
	});

	test('what is written says what to learn, and a command is left alone', () => {
		assert.deepStrictEqual(['', ' how we deploy ', '/learn x'].map(asLearnMessage), ['/learn ', '/learn how we deploy', '/learn x']);
	});
});
