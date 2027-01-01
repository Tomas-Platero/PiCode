/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert';
import { test } from 'node:test';
// @ts-ignore node:test runs the TypeScript source, which needs the extension.
import { pickVoice, readSpokenParts, speechPieces, textLanguage } from '../../common/picodeReadAloud.ts';

test('the text is read when the connector has nothing usable', () => {
	assert.deepStrictEqual(readSpokenParts(undefined, 'hi'), [{ text: 'hi', tone: 'neutral' }]);
	assert.deepStrictEqual(readSpokenParts([{ text: 'a', tone: 'calm' }, 3], 'hi'), [{ text: 'a', tone: 'calm' }]);
});

test('pieces keep every word and stay short', () => {
	const text = `${'A sentence with several words in it. '.repeat(20)}\n${'word '.repeat(120)}`;
	const pieces = speechPieces(text);
	assert.ok(pieces.every(piece => piece.length <= 220));
	assert.strictEqual(pieces.join(' ').replace(/\s+/g, ' '), text.trim().replace(/\s+/g, ' '));
	assert.deepStrictEqual(speechPieces('  \n '), []);
});

test('the voice follows the language of the text', () => {
	assert.strictEqual(textLanguage('He cambiado el archivo y las pruebas pasan en la rama que me diste.', 'en'), 'es');
	assert.strictEqual(textLanguage('I changed the file and the tests pass in the branch.', 'es'), 'en');
	assert.strictEqual(textLanguage('テストは成功しました', 'en'), 'ja');
	assert.strictEqual(textLanguage('OK', 'pt-br'), 'pt-br');
	const voices = [{ lang: 'en-US', localService: true }, { lang: 'es-MX', localService: true }, { lang: 'es-ES', localService: false }];
	assert.strictEqual(pickVoice(voices, 'es-ES'), voices[2]);
	assert.strictEqual(pickVoice(voices, 'es'), voices[1]);
	assert.strictEqual(pickVoice(voices, 'ko'), undefined);
});
