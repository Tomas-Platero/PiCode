/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Replacing a file another process is reading, which Windows refuses while it is open.
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { replaceFile } from '../src/replace-file.ts';

test('a file in use for a moment is replaced all the same', async t => {
	const dir = mkdtempSync(join(tmpdir(), 'picode-replace-'));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const file = join(dir, 'models.json');
	writeFileSync(file, 'old');
	const reader = spawn(process.execPath, ['-e', 'require("fs").openSync(process.argv[1], "r"); console.log("open"); setTimeout(() => process.exit(), 400)', file], { stdio: ['ignore', 'pipe', 'ignore'] });
	await once(reader.stdout!, 'data');
	replaceFile(file, 'new');
	assert.equal(readFileSync(file, 'utf8'), 'new');
	assert.deepEqual(readdirSync(dir), ['models.json']);
});

test('a file that cannot be replaced is an error and leaves nothing behind', t => {
	const dir = mkdtempSync(join(tmpdir(), 'picode-replace-'));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const folder = join(dir, 'a-folder');
	mkdirSync(folder);
	assert.throws(() => replaceFile(folder, 'text'));
	assert.deepEqual(readdirSync(dir), ['a-folder']);
});
