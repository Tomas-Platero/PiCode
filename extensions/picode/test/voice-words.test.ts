/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** The person's words: what of the settings file reaches the speech engine, and in what shape. */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dictationWords, joinWords, piecesVocabulary, withWords } from '../src/voice-words.ts';

test('names and terms go through as written, once each', () => {
	assert.deepEqual(dictationWords([' Tomás  Platero ', 'PiCode', 'PiCode', 'C#', '.NET', '東京']), ['Tomás Platero', 'PiCode', 'C#', '.NET', '東京']);
});

test('nothing the engine would read as an instruction gets through', () => {
	assert.deepEqual(dictationWords(['CI/CD', 'PiCode :9', '@home #0.5', 'a\u0000b', '/', ':', '😀']), ['CI CD', 'PiCode 9', 'home 0.5', 'a b']);
	assert.equal(joinWords(dictationWords(['CI/CD', 'PiCode'])), 'CI CD/PiCode');
});

test('a settings file with anything else in it is harmless', () => {
	assert.deepEqual(dictationWords(undefined), []);
	assert.deepEqual(dictationWords('PiCode'), []);
	assert.deepEqual(dictationWords([1, null, '', 'x'.repeat(41), 'ok']), ['ok']);
	assert.equal(dictationWords(Array.from({ length: 150 }, (_, i) => `word${i}`)).length, 100);
});

test('the model\'s pieces are taken from its tokens, without the special ones', () => {
	assert.equal(piecesVocabulary('<unk> 0\n▁the 1\r\ns 2\n<blk> 3\n\n'), '▁the\t-1\ns\t-2\n');
});

test('the words add to the recogniser\'s settings and change none of them', () => {
	const config = withWords({ modelConfig: { tokens: 't', numThreads: 4 } }, 'file');
	assert.deepEqual(config.modelConfig, { tokens: 't', numThreads: 4, modelingUnit: 'bpe', bpeVocab: 'file' });
	assert.equal(config['decodingMethod'], 'modified_beam_search');
});
