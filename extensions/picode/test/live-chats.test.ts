/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chatsToRelease, goesOnInTranscript, needsNewTranscript, takeTurn } from '../src/live-chats.ts';

/** The live chats besides the one that just got a message; `lastUsed` doubles as the name. */
const chats = (...lastUsed: number[]) => lastUsed.map(value => ({ lastUsed: value }));
const released = (others: readonly { lastUsed: number }[], working: readonly number[], cap = 3) =>
	chatsToRelease(others, cap, chat => working.includes(chat.lastUsed)).map(chat => chat.lastUsed).toSorted((a, b) => a - b);

test('within the cap nobody lets go', () => {
	assert.deepEqual(released(chats(1, 2), []), []);
	assert.deepEqual(released([], []), []);
});

test('over the cap, the chats unused the longest let go', () => {
	assert.deepEqual(released(chats(4, 1, 3, 2), []), [1, 2]);
});

test('a working chat keeps its session and an idle one lets go instead', () => {
	assert.deepEqual(released(chats(1, 2, 3), [1]), [2]);
});

test('when every chat is working nobody lets go, whatever the cap', () => {
	assert.deepEqual(released(chats(1, 2, 3, 4), [1, 2, 3, 4]), []);
});

test('a chat that has spoken goes on in its transcript when a project is added, and a spare one does not', () => {
	assert.equal(needsNewTranscript({ answered: true, sessionFolder: '/web' }, '/web'), false);
	assert.equal(needsNewTranscript({ answered: true, sessionFolder: '/web' }, '/bot'), true);
	assert.equal(needsNewTranscript({ sessionFolder: '/web' }, '/web'), true);
});

test('a restored chat goes on in its transcript when it is filed here or ran in the same folder', () => {
	assert.equal(goesOnInTranscript({ dir: '/s/area', cwd: undefined }, { dir: '/s/area', cwd: '/web' }), true);
	assert.equal(goesOnInTranscript({ dir: '/s/web', cwd: '/web' }, { dir: '/s/area', cwd: '/web' }), true);
	assert.equal(goesOnInTranscript({ dir: '/s/bot', cwd: '/bot' }, { dir: '/s/area', cwd: '/web' }), false);
	assert.equal(goesOnInTranscript({ dir: '/s/bot', cwd: undefined }, { dir: '/s/area', cwd: '/web' }), false);
});

test('two messages of a chat decide about its session one after the other', async () => {
	const chat: { building?: Promise<void> } = {};
	const said: string[] = [];
	const decide = async (name: string) => {
		const done = await takeTurn(chat);
		said.push(`${name} in`);
		await new Promise(resolve => setTimeout(resolve, 5));
		said.push(`${name} out`);
		done();
		done();
	};
	const all = Promise.all([decide('a'), decide('b'), decide('c')]);
	assert.ok(chat.building);
	await all;
	assert.equal(chat.building, undefined, 'nobody holds the place any more');
	assert.deepEqual(said, ['a in', 'a out', 'b in', 'b out', 'c in', 'c out']);
});
