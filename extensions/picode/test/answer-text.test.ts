/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pieceSeparator } from '../src/answer-text.ts';

test('a piece after a sentence starts a new paragraph', () => {
	assert.equal('once it completes.' + pieceSeparator('once it completes.') + 'ATW-53', 'once it completes.\n\nATW-53');
});

test('the first piece gets nothing before it', () => {
	assert.equal(pieceSeparator(''), '');
	assert.equal(pieceSeparator('  \n'), '');
});

test('a paragraph break already there is not doubled', () => {
	assert.equal(pieceSeparator('done.\n\n'), '');
	assert.equal(pieceSeparator('done.\n'), '\n');
});
