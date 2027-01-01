/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { copyMissingItems } from '../../../../../base/common/picodeStorageItems.js';

test('a new workspace gets everything the window knew', () => {
	const entered = new Map<string, string>();
	copyMissingItems(new Map([['chats', 'a'], ['views', 'b']]), entered);
	assert.deepEqual([...entered], [['chats', 'a'], ['views', 'b']]);
});

test('a workspace that already keeps something does not lose it', () => {
	const before = new Map([['chats', 'mine'], ['empty', '']]);
	const old = new Map([['chats', 'other'], ['empty', 'other'], ['views', 'b']]);
	copyMissingItems(old, before);
	assert.deepEqual([...before], [['chats', 'mine'], ['empty', ''], ['views', 'b']]);
	assert.equal(old.size, 3);
});
