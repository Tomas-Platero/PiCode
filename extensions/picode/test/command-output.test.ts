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
