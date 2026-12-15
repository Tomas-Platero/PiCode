/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The Memory page's reading of its data, run on its own: the same summary always produces the
 * same fingerprint, so the page is not redrawn while nothing changed, and a different one does.
 */

import assert from 'assert';
import { test } from 'node:test';
import { memoryFingerprint, type IMemorySummary } from '../picodeMemoryData.js';

const summary = (over: Partial<IMemorySummary> = {}): IMemorySummary => ({
	state: 'ready',
	heading: '12 memories',
	detail: 'in 2 projects',
	projects: [
		{
			name: 'PiCode',
			memories: 12,
			open: true,
			rows: [{ id: 1, title: 'Memory page follows Artifacts', when: '2 days ago', icon: 'lightbulb' }],
		},
	],
	...over,
});

test('the same summary gives the same fingerprint', () => {
	assert.strictEqual(memoryFingerprint(summary()), memoryFingerprint(summary()));
	assert.strictEqual(memoryFingerprint(undefined), memoryFingerprint(undefined));
});

test('a different summary gives a different fingerprint', () => {
	const base = memoryFingerprint(summary());
	assert.notStrictEqual(base, memoryFingerprint(summary({ heading: '13 memories' })));
	assert.notStrictEqual(base, memoryFingerprint(summary({
		projects: [{ name: 'PiCode', memories: 13, open: true }],
	})));
	assert.notStrictEqual(base, memoryFingerprint(summary({
		search: {
			query: 'page',
			total: 1,
			rows: [{ id: 1, title: 'Memory page follows Artifacts', project: 'PiCode', when: '2 days ago', icon: 'lightbulb' }],
		},
	})));
});
