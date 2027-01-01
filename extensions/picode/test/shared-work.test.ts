/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import test from 'node:test';
import { sharedWork } from '../src/shared-work.ts';

test('the same question asked twice at once is answered with one reading', async () => {
	const share = sharedWork<number>();
	let readings = 0;
	const read = async () => { await Promise.resolve(); return ++readings; };
	assert.deepEqual(await Promise.all([share('a', read), share('a', read), share('b', read)]), [1, 1, 2]);
	assert.equal(await share('a', read), 3, 'a later question reads again');
});

test('a failed reading is not kept', async () => {
	const share = sharedWork<number>();
	await assert.rejects(share('a', () => Promise.reject(new Error('no'))), /no/);
	assert.equal(await share('a', () => Promise.resolve(1)), 1);
});

test('asked later, while the first is still going, it reads again', async () => {
	let time = 0;
	const share = sharedWork<number>(() => time);
	let readings = 0;
	const slow = () => new Promise<number>(resolve => { const mine = ++readings; setTimeout(() => resolve(mine), 5); });
	const first = share('a', slow);
	time = 1000;
	const second = share('a', slow);
	assert.deepEqual(await Promise.all([first, second]), [1, 2]);
});
