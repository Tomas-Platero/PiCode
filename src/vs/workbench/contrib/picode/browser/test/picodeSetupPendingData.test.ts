/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** Which unfinished setup steps the editor reminds of. */

import assert from 'assert';
import { test } from 'node:test';
import { reminderSteps } from '../picodeSetupPendingData.js';

test('names the unfinished steps in the setup order, without provider and model', () => {
	assert.deepStrictEqual(reminderSteps(['look', 'agent', 'memory', 'provider', 'gentle']), ['gentle', 'memory', 'look']);
});

test('nothing to remind when nothing was recorded or the value is not a list', () => {
	assert.deepStrictEqual(reminderSteps(undefined), []);
	assert.deepStrictEqual(reminderSteps('memory'), []);
	assert.deepStrictEqual(reminderSteps(['welcome', 'done', 'other']), []);
});
