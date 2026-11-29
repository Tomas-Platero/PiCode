/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * pi's `schedule_message` tool, run on its own: it hands what pi asked for to the editor and says
 * in words what happened, also when the editor fails or does not answer.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SCHEDULE_TOOL, scheduleMessageTool } from '../src/schedule-tool.ts';

const textOf = (value: { content: readonly { text?: string }[] }) => value.content.map(part => part.text).join('');

test('the tool passes the request to the editor and returns its answer', async () => {
	const seen: unknown[] = [];
	const tool = scheduleMessageTool(async request => {
		seen.push(request);
		return 'Scheduled for later.';
	});
	assert.equal(tool.name, SCHEDULE_TOOL);
	const answer = await tool.execute('call-1', { message: 'Check the build', inMinutes: 10 });
	assert.deepEqual(seen, [{ message: 'Check the build', inMinutes: 10 }]);
	assert.equal(textOf(answer), 'Scheduled for later.');
});

test('a failure or no answer is said, not thrown', async () => {
	const failing = scheduleMessageTool(async () => { throw new Error('boom'); });
	assert.equal(textOf(await failing.execute('call-2', {})), 'Not scheduled: boom');
	const silent = scheduleMessageTool(async () => undefined);
	assert.match(textOf(await silent.execute('call-3', {})), /did not answer/);
});
