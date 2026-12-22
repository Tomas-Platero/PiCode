/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/**
 * Live command output: what pi sends while a shell command runs is a cumulative snapshot, so the
 * channel only writes the part that grew since the last one.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	CommandDeltaTracker,
	CommandRunTracker,
	extractCommandText,
	extractStreamText,
	isStreamedCommand,
	streamDelta,
} from '../src/command-output.ts';

test('the command is read from args.command', () => {
	assert.equal(extractCommandText({ command: 'npm run build' }), 'npm run build');
	assert.equal(extractCommandText({ command: '' }), undefined);
	assert.equal(extractCommandText({ command: 42 }), undefined);
	assert.equal(extractCommandText({}), undefined);
	assert.equal(extractCommandText(undefined), undefined);
	assert.equal(extractCommandText('npm run build'), undefined);
});

test('the stream text joins only the text parts of the partial result', () => {
	assert.equal(extractStreamText({ content: [{ type: 'text', text: 'line 1\n' }] }), 'line 1\n');
	assert.equal(extractStreamText({
		content: [
			{ type: 'text', text: 'line 1\n' },
			{ type: 'image', text: 'not text' },
			{ type: 'text', text: 'line 2\n' },
		],
	}), 'line 1\nline 2\n');
	assert.equal(extractStreamText({ content: [] }), '');
	assert.equal(extractStreamText({ content: [{ type: 'text', text: 7 }] }), '');
	assert.equal(extractStreamText({}), '');
	assert.equal(extractStreamText(undefined), '');
});

test('the same snapshot twice gives an empty delta, and growth gives only the new tail', () => {
	const store = new Map<string, number>();
	assert.equal(streamDelta(store, 'call-1', 'step 1\n'), 'step 1\n');
	assert.equal(streamDelta(store, 'call-1', 'step 1\n'), '');
	assert.equal(streamDelta(store, 'call-1', 'step 1\nstep 2\n'), 'step 2\n');
	assert.equal(streamDelta(store, 'call-1', 'step 1\nstep 2\nstep 3\n'), 'step 3\n');
	assert.equal(streamDelta(store, 'call-1', 'step 1\nstep 2\n'), '');
});

test('each command call has its own accumulator and forget drops it', () => {
	const tracker = new CommandDeltaTracker();
	assert.equal(tracker.deltaOf('a', 'x'), 'x');
	assert.equal(tracker.deltaOf('b', 'x'), 'x');
	assert.equal(tracker.deltaOf('a', 'xy'), 'y');
	tracker.forget('a');
	assert.equal(tracker.deltaOf('a', 'x'), 'x');
});

test('only bash and powershell are streamed commands', () => {
	assert.equal(isStreamedCommand('bash'), true);
	assert.equal(isStreamedCommand('powershell'), true);
	assert.equal(isStreamedCommand('read'), false);
	assert.equal(isStreamedCommand('edit'), false);
	assert.equal(isStreamedCommand(''), false);
});

test('a command run streams its cumulative output, then keeps how it ended for its card', () => {
	const tracker = new CommandRunTracker();
	tracker.start('call-1', 'npm test', 1_000, 'chat-a');
	assert.deepEqual(tracker.get('chat-a', 'call-1'), { id: 'call-1', command: 'npm test', output: '', startedAt: 1_000, outcome: 'running' });

	tracker.update('call-1', 'running 1 test\n', 'chat-a');
	tracker.update('call-1', 'running 1 test\nok\n', 'chat-a');
	assert.equal(tracker.get('chat-a', 'call-1')?.output, 'running 1 test\nok\n');
	// Another chat cannot see it, and an unknown call is ignored.
	assert.equal(tracker.get('chat-b', 'call-1'), undefined);
	tracker.update('call-9', 'junk', 'chat-a');

	const finished = tracker.end('call-1', 'finished', 'running 1 test\nok\n', 4_000, 'chat-a');
	assert.equal(finished?.outcome, 'finished');
	assert.equal(finished?.endedAt, 4_000);
	assert.equal(tracker.get('chat-a', 'call-1')?.output, 'running 1 test\nok\n');
	assert.equal(tracker.end('call-1', 'failed', undefined, 5_000, 'chat-a'), undefined);
});

test('a command that ends with no final snapshot keeps the output it streamed', () => {
	const tracker = new CommandRunTracker();
	tracker.start('call-2', 'npm run lint', 1_000, 'chat-a');
	tracker.update('call-2', 'linting…\n', 'chat-a');
	const finished = tracker.end('call-2', 'failed', undefined, 2_000, 'chat-a');
	assert.equal(finished?.outcome, 'failed');
	assert.equal(finished?.output, 'linting…\n');
});

test('a command still open when its turn ends is closed as failed, only in its own chat', () => {
	const tracker = new CommandRunTracker();
	tracker.start('call-1', 'npm test', 1_000, 'chat-a');
	tracker.update('call-1', 'half way\n', 'chat-a');
	tracker.start('call-2', 'npm run lint', 1_000, 'chat-b');

	const left = tracker.endAll('chat-a', 3_000);

	assert.deepEqual(left, [{ id: 'call-1', command: 'npm test', output: 'half way\n', startedAt: 1_000, endedAt: 3_000, outcome: 'failed' }]);
	assert.equal(tracker.get('chat-a', 'call-1')?.outcome, 'failed');
	assert.equal(tracker.get('chat-b', 'call-2')?.outcome, 'running');
	assert.deepEqual(tracker.endAll('chat-a', 4_000), []);
});
