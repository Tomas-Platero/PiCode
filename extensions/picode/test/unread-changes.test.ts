/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** What the AI changed and the person has not looked at yet, like unread mail. */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UnreadChanges, type UnreadStore } from '../src/unread-changes.ts';

function store(initial?: unknown): UnreadStore & { value: unknown } {
	return {
		value: initial,
		load() { return this.value; },
		save(value) { this.value = value; },
	};
}

test('a changed file is unread until it is looked at, newest first', () => {
	const unread = new UnreadChanges(store());
	unread.add([{ file: 'a.ts', before: 'h1' }], 'first', 1);
	unread.add([{ file: 'b.ts', before: null }], 'second', 2);
	assert.deepEqual(unread.list().map(entry => entry.file), ['b.ts', 'a.ts']);
	assert.equal(unread.has('a.ts'), true);
	assert.equal(unread.read('a.ts'), true);
	assert.equal(unread.read('a.ts'), false);
	assert.deepEqual(unread.list().map(entry => entry.file), ['b.ts']);
});

test('changed again before being read: it still compares with how it was the first time', () => {
	const unread = new UnreadChanges(store());
	unread.add([{ file: 'a.ts', before: 'h1' }], 'first', 1);
	unread.add([{ file: 'a.ts', before: 'h2' }], 'second', 2);
	assert.deepEqual(unread.list(), [{ file: 'a.ts', before: 'h1', label: 'second', at: 2 }]);
});

test('it survives a restart, and rubbish in storage is ignored', () => {
	const saved = store();
	new UnreadChanges(saved).add([{ file: 'a.ts', before: 'h1' }], 'first', 1);
	assert.equal(new UnreadChanges(saved).has('a.ts'), true);
	assert.deepEqual(new UnreadChanges(store([null, 3, { file: 5 }])).list(), []);
});

test('only the newest are kept, and all can be marked at once', () => {
	const unread = new UnreadChanges(store(), 2);
	unread.add([{ file: 'a', before: null }], 'x', 1);
	unread.add([{ file: 'b', before: null }], 'x', 2);
	unread.add([{ file: 'c', before: null }], 'x', 3);
	assert.deepEqual(unread.list().map(entry => entry.file), ['c', 'b']);
	unread.readAll();
	assert.deepEqual(unread.list(), []);
});
