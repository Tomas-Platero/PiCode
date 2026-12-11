/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** Pulse and savings: which AI the person keeps the work of, and what reusing the cache saved. */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cacheSavings, PulseBook, switchCost, type PulseStore } from '../src/pulse.ts';

const NOW = Date.parse('2026-12-11T12:00:00Z');
const message = (model: string, usage: Record<string, unknown>, ago = 60_000) => ({
	type: 'message', timestamp: new Date(NOW - ago).toISOString(), message: { role: 'assistant', provider: 'p', model, usage },
});

test('savings are what the reused tokens would have cost as new ones', () => {
	const entries = [
		message('m', { input: 1000, cacheRead: 0, cost: { input: 0.01, cacheRead: 0 } }),
		message('m', { input: 0, cacheRead: 10_000, cost: { input: 0, cacheRead: 0.01 } }),
		{ type: 'message', message: { role: 'user' } },
	];
	const saved = cacheSavings([entries], 0);
	assert.equal(saved.tokens, 10_000);
	assert.ok(Math.abs(saved.money - 0.09) < 1e-9);
});

test('without a known price the tokens count and the money does not', () => {
	assert.deepEqual(cacheSavings([[message('m', { input: 10, cacheRead: 500 })]], 0), { tokens: 500, money: 0 });
});

test('old answers are outside the period', () => {
	assert.equal(cacheSavings([[message('m', { cacheRead: 500 }, 40 * 86_400_000)]], NOW - 30 * 86_400_000).tokens, 0);
});

test('switching AI warns only while a large cache is still warm', () => {
	const entries = [message('old', { cacheRead: 60_000, cacheWrite: 1_000 })];
	assert.equal(switchCost(entries, 'p/new', NOW), 61_000);
	assert.equal(switchCost(entries, 'p/old', NOW), undefined);
	assert.equal(switchCost([message('old', { cacheRead: 2_000 })], 'p/new', NOW), undefined);
	assert.equal(switchCost([message('old', { cacheRead: 60_000 }, 20 * 60_000)], 'p/new', NOW), undefined);
	assert.equal(switchCost([], 'p/new', NOW), undefined);
});

test('the pulse counts answers and how many were undone, once each', () => {
	let value: unknown;
	const store: PulseStore = { load: () => value, save: saved => { value = saved; } };
	const book = new PulseBook(store);
	book.answered('a', 't1', NOW);
	book.answered('a', 't2', NOW);
	book.answered('b', 't3', NOW);
	book.undone(['t2', 't2', 'unknown']);
	assert.deepEqual(new PulseBook(store).models(0), [
		{ model: 'b', answers: 1, undone: 0 },
		{ model: 'a', answers: 2, undone: 1 },
	]);
});
