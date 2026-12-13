/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The Extensions page's arithmetic, run on its own: what is asked of the gallery, which installed
 * extensions a search and a category leave, and how counts read.
 */

import assert from 'assert';
import { test } from 'node:test';
import { galleryText, letterHue, matchingInstalled, shortCount, type IPicodeExtensionFacts } from '../picodeExtensionsData.js';

const facts = (displayName: string, categories: string[], description = ''): IPicodeExtensionFacts => ({
	id: `pub.${displayName.toLowerCase()}`, displayName, publisher: 'Pub', description, categories,
});
const all = [facts('Prettier', ['Formatters'], 'Formats code'), facts('Dracula', ['Themes']), facts('ESLint', ['Linters', 'Other'])];
const names = (query: string, category?: string) => matchingInstalled(all, f => f, query, category).map(f => f.displayName);

test('the gallery is asked for the category and the words, and quotes cannot break the query', () => {
	assert.strictEqual(galleryText('', undefined), '');
	assert.strictEqual(galleryText('  dark  "blue" ', undefined), 'dark blue');
	assert.strictEqual(galleryText('dark', 'Programming Languages'), 'category:"programming languages" dark');
});

test('installed extensions are sorted by name and narrowed by every word and the category', () => {
	assert.deepStrictEqual(names(''), ['Dracula', 'ESLint', 'Prettier']);
	assert.deepStrictEqual(names('formats pre'), ['Prettier']);
	assert.deepStrictEqual(names('', 'themes'), ['Dracula']);
	assert.deepStrictEqual(names('eslint', 'Themes'), []);
});

test('counts read short', () => {
	assert.deepStrictEqual([0, 999, 1000, 1234, 99_950, 999_999, 3_400_000].map(shortCount), ['0', '999', '1K', '1.2K', '100K', '1M', '3.4M']);
});

test('an extension keeps its colour', () => {
	assert.strictEqual(letterHue('a.b'), letterHue('a.b'));
	assert.ok(letterHue('publisher.extension') >= 0 && letterHue('publisher.extension') < 360);
});
