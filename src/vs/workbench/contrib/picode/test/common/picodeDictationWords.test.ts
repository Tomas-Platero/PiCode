/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { suite, test } from 'node:test';
import { dictationWordsList, dictationWordsText } from '../../common/picodeDictationWords.js';

suite('PiCode dictation words', () => {
	test('what is typed becomes a list, and the list reads back the same', () => {
		const list = dictationWordsList(' PiCode,  Tomás   Platero ,,PiCode、東京; C#\n');
		assert.deepStrictEqual(list, ['PiCode', 'Tomás Platero', '東京', 'C#']);
		assert.deepStrictEqual(dictationWordsList(dictationWordsText(list)), list);
	});

	test('an empty field clears the list, and the limits hold', () => {
		assert.deepStrictEqual(dictationWordsList(' , '), []);
		assert.deepStrictEqual(dictationWordsList(`ok, ${'x'.repeat(41)}`), ['ok']);
		assert.strictEqual(dictationWordsList(Array.from({ length: 150 }, (_, i) => `w${i}`).join(',')).length, 100);
	});

	test('a settings file with anything else in it shows an empty field', () => {
		for (const raw of [undefined, null, 'PiCode', 3, {}]) {
			assert.strictEqual(dictationWordsText(raw), '');
		}
		assert.strictEqual(dictationWordsText(['a', 1, 'b']), 'a, b');
	});
});
