/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The gallery side of the Store: what is asked and how counts and colours read.
 */

import assert from 'assert';
import { test } from 'node:test';
import { galleryText, letterHue, shortCount } from '../../browser/picodeStoreGallery.js';

test('the gallery is asked for the category and the words, and quotes cannot break the query', () => {
	assert.strictEqual(galleryText('', undefined), '');
	assert.strictEqual(galleryText('  dark  "blue" ', undefined), 'dark blue');
	assert.strictEqual(galleryText('dark', 'Programming Languages'), 'category:"programming languages" dark');
});

test('counts read short', () => {
	assert.deepStrictEqual([0, 999, 1000, 1234, 99_950, 999_999, 3_400_000].map(shortCount), ['0', '999', '1K', '1.2K', '100K', '1M', '3.4M']);
});

test('an extension keeps its colour', () => {
	assert.strictEqual(letterHue('a.b'), letterHue('a.b'));
	assert.ok(letterHue('publisher.extension') >= 0 && letterHue('publisher.extension') < 360);
});
