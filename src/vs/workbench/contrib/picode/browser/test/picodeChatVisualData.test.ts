/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Charts and figures in pi's answers (` ```picode-visual ` blocks), read on their own: what pi writes
 * is checked and anything unusable is dropped, so a bad block shows as its text and never as a
 * broken drawing.
 */

import assert from 'assert';
import { test } from 'node:test';
import { barWidths, readVisual } from '../picodeChatVisualData.js';

test('a full visual is read with its parts', () => {
	const visual = readVisual(JSON.stringify({
		title: 'Build times',
		metrics: [{ label: 'Full build', value: '4m 12s', change: '-30%', tone: 'good' }],
		badges: [{ label: 'Tests passing', tone: 'good' }],
		bars: { title: 'By step', unit: 's', items: [{ label: 'Compile', value: 120 }, { label: 'Bundle', value: 60, tone: 'warning' }] },
		table: { columns: ['Step', 'Before', 'After'], rows: [['Compile', '180s', '120s']] },
		details: [{ summary: 'How it was measured', text: 'Five runs on a clean cache.' }],
	}));
	assert.ok(visual);
	assert.strictEqual(visual.title, 'Build times');
	assert.deepStrictEqual(visual.metrics, [{ label: 'Full build', value: '4m 12s', change: '-30%', tone: 'good' }]);
	assert.strictEqual(visual.bars?.items.length, 2);
	assert.deepStrictEqual(visual.table?.rows, [['Compile', '180s', '120s']]);
	assert.strictEqual(visual.details?.[0].summary, 'How it was measured');
});

test('anything that is not usable is dropped, and nothing usable means no visual', () => {
	const visual = readVisual(JSON.stringify({ metrics: [{ label: 'Ok', value: 3 }, { label: 5 }], tone: 'x', bars: { items: [{ label: 'NaN', value: 'a' }] } }));
	assert.deepStrictEqual(visual?.metrics, [{ label: 'Ok', value: '3' }]);
	assert.strictEqual(visual?.bars, undefined);
	assert.strictEqual(readVisual('not json'), undefined);
	assert.strictEqual(readVisual(JSON.stringify({ title: 'Only a title' })), undefined);
	assert.strictEqual(readVisual(JSON.stringify({ metrics: [{ label: 'x', value: '1', tone: 'shiny' }] }))?.metrics?.[0].tone, undefined);
});

test('rows are cut to the number of columns and long lists are capped', () => {
	const visual = readVisual(JSON.stringify({ table: { columns: ['A', 'B'], rows: [['1', '2', '3'], ['x']] }, bars: { items: Array.from({ length: 40 }, (_, i) => ({ label: `#${i}`, value: i })) } }));
	assert.deepStrictEqual(visual?.table?.rows, [['1', '2'], ['x', '']]);
	assert.strictEqual(visual?.bars?.items.length, 24);
});

test('bars are sized against the largest, and negative values count as nothing', () => {
	assert.deepStrictEqual(barWidths([10, 5, 0, -3]), [100, 50, 0, 0]);
	assert.deepStrictEqual(barWidths([0, 0]), [0, 0]);
});
