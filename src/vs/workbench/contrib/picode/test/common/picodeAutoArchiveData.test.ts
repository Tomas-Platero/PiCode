/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { suite, test } from 'node:test';
import { chatsToArchive, chatsToBringBack, type PicodeArchiveCandidate, readChatDates } from '../../common/picodeAutoArchiveData.js';

suite('PiCode auto archive', () => {
	const day = 86_400_000;
	const now = 100 * day;
	const chat = (key: string, age: number, extra: Partial<PicodeArchiveCandidate> = {}): PicodeArchiveCandidate => ({ key, lastActivity: now - age * day, pinned: false, needsAttention: false, open: false, ...extra });
	const none = new Map<string, number>();

	test('only chats past the limit go', () => {
		assert.deepStrictEqual(chatsToArchive([chat('old', 31), chat('edge', 30), chat('new', 1)], 30, none, now), ['old']);
	});

	test('off, or a value that is not days, archives nothing', () => {
		for (const days of [0, -1, undefined, '30', NaN]) {
			assert.deepStrictEqual(chatsToArchive([chat('old', 99)], days, none, now), []);
		}
	});

	test('pinned, unread, running, open and undated chats stay', () => {
		assert.deepStrictEqual(chatsToArchive([
			chat('pinned', 60, { pinned: true }), chat('attention', 60, { needsAttention: true }), chat('open', 60, { open: true }), chat('undated', 60, { lastActivity: 0 }),
		], 30, none, now), []);
	});

	test('one brought back starts counting again', () => {
		assert.deepStrictEqual(chatsToArchive([chat('back', 60)], 30, new Map([['back', now - day]]), now), []);
		assert.deepStrictEqual(chatsToArchive([chat('back', 60)], 30, new Map([['back', now - 31 * day]]), now), ['back']);
	});

	test('one that moves after being archived comes back, and one archived by hand stays', () => {
		const archived = [{ key: 'moved', lastActivity: now }, { key: 'still', lastActivity: now - 40 * day }, { key: 'by hand', lastActivity: now }];
		assert.deepStrictEqual(chatsToBringBack(archived, new Map([['moved', now - day], ['still', now - day]])), ['moved']);
	});

	test('the record survives odd contents', () => {
		assert.deepStrictEqual([...readChatDates('{"a":5,"b":"x"}')], [['a', 5]]);
		for (const raw of [undefined, 'null', '{', '3']) {
			assert.strictEqual(readChatDates(raw).size, 0);
		}
	});
});
