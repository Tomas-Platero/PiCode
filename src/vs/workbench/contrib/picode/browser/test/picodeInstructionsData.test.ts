/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * "Your instructions" (docs/INSTRUCCIONES.md), run on their own: the counter, the one-click ideas
 * and when the empty chat points at the page.
 */

import assert from 'assert';
import { test } from 'node:test';
import { instructionCount, instructionsHintVisible, instructionTokens, withSuggestion } from '../picodeInstructionsData.js';

test('the counter follows pi\'s four characters a token', () => {
	assert.equal(instructionTokens(''), 0);
	assert.equal(instructionTokens('   \n'), 0);
	assert.equal(instructionTokens('Reply in Spanish.'), 5);
});

test('each written line is one instruction', () => {
	assert.equal(instructionCount(''), 0);
	assert.equal(instructionCount('Reply in Spanish.\r\n\r\nKeep answers short.\n'), 2);
});

test('an idea is added as its own line, once', () => {
	assert.equal(withSuggestion('', 'Keep answers short.'), 'Keep answers short.\n');
	assert.equal(withSuggestion('Reply in Spanish.  \n\n', 'Keep answers short.'), 'Reply in Spanish.\nKeep answers short.\n');
	assert.equal(withSuggestion('Keep answers short.\n', 'Keep answers short.'), 'Keep answers short.\n');
});

test('the empty chat points at the page only while there is nothing written', () => {
	assert.equal(instructionsHintVisible(false, { text: '', editable: true }), true);
	assert.equal(instructionsHintVisible(false, { text: 'Reply in Spanish.', editable: true }), false);
});

test('the pointer stays away once closed, with the agent installed on the computer, or without an answer', () => {
	assert.equal(instructionsHintVisible(true, { text: '', editable: true }), false);
	assert.equal(instructionsHintVisible(false, { text: '', editable: false }), false);
	assert.equal(instructionsHintVisible(false, undefined), false);
});
