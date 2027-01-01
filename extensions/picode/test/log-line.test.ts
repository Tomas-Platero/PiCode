/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import test from 'node:test';
import { logLine } from '../src/log-line.ts';

test('news goes to the log as news, and a problem as a warning', t => {
	const said: string[] = [];
	t.mock.method(console, 'info', (line: string) => { said.push(`info ${line}`); });
	t.mock.method(console, 'warn', (line: string) => { said.push(`warn ${line}`); });
	t.mock.method(console, 'error', (line: string) => { said.push(`error ${line}`); });
	logLine('pi', 'sessions: 66 conversations listed');
	logLine('memory', 'memory: Memory: ready · nothing saved yet');
	logLine('pi', 'updates: the lookup for quickjs-wasi failed (This operation was aborted)');
	assert.deepEqual(said, [
		'info [pi] sessions: 66 conversations listed',
		'info [memory] memory: Memory: ready · nothing saved yet',
		'warn [pi] updates: the lookup for quickjs-wasi failed (This operation was aborted)',
	]);
});
