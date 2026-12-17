/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseDiff, parseNumstatByPath, parseStatusCodes } from '../src/review-git.ts';

test('numbers the lines of each hunk on both sides', () => {
	const diff = parseDiff('diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -3,2 +3,2 @@ fn\n same\n-old\n+new\n');
	assert.deepEqual(diff.lines.slice(1), [
		{ kind: 'context', text: 'same', before: 3, after: 3 },
		{ kind: 'del', text: 'old', before: 4 },
		{ kind: 'add', text: 'new', after: 4 },
	]);
});

test('a binary diff says so', () => {
	assert.equal(parseDiff('diff --git a/x b/x\nBinary files a/x and b/x differ\n').binary, true);
});

test('reads renames from status and from numstat', () => {
	assert.deepEqual(parseStatusCodes('R  new.txt\0old.txt\0?? a b.txt\0'), [
		{ x: 'R', y: ' ', path: 'new.txt', from: 'old.txt' }, { x: '?', y: '?', path: 'a b.txt' },
	]);
	assert.deepEqual([...parseNumstatByPath('1\t2\t\0old.txt\0new.txt\0')], [['new.txt', { added: 1, removed: 2 }]]);
});
