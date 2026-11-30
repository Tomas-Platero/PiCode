/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The sessions column's *Needs attention* and *Drafts*, run on their own: a session seen stays out of
 * the inbox until something new happens in it, and drafts keep only what is worth coming back to.
 */

import assert from 'assert';
import { test } from 'node:test';
import { addDraft, inboxSessions, readDrafts, readSeen, type IDraft } from '../picodeInboxData.js';

test('a session that needs you is in the inbox until you mark it seen', () => {
	const sessions = [
		{ id: 'a', attention: true, lastActivity: 100 },
		{ id: 'b', attention: false, lastActivity: 200 },
		{ id: 'c', attention: true, lastActivity: 300 },
	];
	assert.deepStrictEqual(inboxSessions(sessions, {}).map(s => s.id), ['c', 'a'], 'newest first');
	assert.deepStrictEqual(inboxSessions(sessions, { c: 300 }).map(s => s.id), ['a']);
	assert.deepStrictEqual(inboxSessions(sessions, {}, new Set(['c'])).map(s => s.id), ['a'], 'the session you are in is not listed');
});

test('a seen session comes back when something new happens in it', () => {
	assert.deepStrictEqual(inboxSessions([{ id: 'c', attention: true, lastActivity: 400 }], { c: 300 }).map(s => s.id), ['c']);
});

test('the seen marks that are not well formed are dropped', () => {
	assert.deepStrictEqual(readSeen('{"a": 5, "b": "x"}'), { a: 5 });
	assert.deepStrictEqual(readSeen('nope'), {});
});

test('a draft is kept once per chat, newest first, and empty text is not a draft', () => {
	let drafts: IDraft[] = [];
	drafts = addDraft(drafts, { id: '1', chat: 'chat-a', text: 'first idea', savedAt: 1 });
	drafts = addDraft(drafts, { id: '2', chat: 'chat-b', text: 'second idea', savedAt: 2 });
	drafts = addDraft(drafts, { id: '3', chat: 'chat-a', text: 'first idea, better', savedAt: 3 });
	drafts = addDraft(drafts, { id: '4', chat: 'chat-c', text: '   ', savedAt: 4 });
	assert.deepStrictEqual(drafts.map(d => d.text), ['first idea, better', 'second idea']);
	assert.deepStrictEqual(readDrafts(JSON.stringify([...drafts, { id: 9 }])).length, 2);
});
