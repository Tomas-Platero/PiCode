/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BridgeTaskTracker, mergeTaskBoards } from '../bridgeTasks.js';
import { emptyBoard } from '../tasks.js';

const agentWidget = (status: string, threadText: string) => ({
	type: 'extension_ui_request',
	method: 'setWidget',
	widgetKey: 'gentle-agents',
	widgetLines: [JSON.stringify({
		schema: 'gentle-agents.activity/v1',
		tasks: [{
			summary: { id: 't1', agent: 'gentle-ai-worker', label: 'Fix it', status, startedAt: 100, endedAt: status === 'running' ? null : 900, lastStep: 'edited a file' },
			thread: { items: [{ kind: 'text', text: threadText }, { kind: 'tool', name: 'edit', args: { file: 'a.ts' }, output: 'ok', isError: false }], dropped: 0 },
		}],
	})],
});

test('a phone session tracks its background jobs from gentle-jobs events', () => {
	const tracker = new BridgeTaskTracker();
	tracker.handle('s1', { type: 'tool_execution_start', toolCallId: 'c1', toolName: 'bash_background', args: { command: 'sleep 30', label: 'Long job' } });
	const start = {
		type: 'tool_execution_end', toolCallId: 'c1', toolName: 'bash_background', isError: false,
		result: { content: [], details: { gentleJobs: { jobId: 'job-1', kind: 'command', label: 'Long job', status: 'running', exitCode: null, outputPath: 'C:\\tmp\\job-1.log' } } },
	};
	tracker.handle('s1', start);
	tracker.handle('s1', { type: 'message_end', message: { role: 'toolResult', toolName: 'bash_background', details: start.result.details } });
	let board = tracker.board('s1');
	assert.equal(board.running.length, 1);
	assert.deepEqual(board.running[0], {
		id: 'job:job-1', kind: 'job', state: 'running', title: 'Long job', activity: 'sleep 30',
		startedAt: board.running[0].startedAt, outputFile: 'C:\\tmp\\job-1.log',
	});
	assert.equal(tracker.board('other').running.length, 0);
	tracker.handle('s1', {
		type: 'message_end',
		message: { role: 'custom', customType: 'gentle-jobs.notice', details: { gentleJobs: { jobId: 'job-1', status: 'exited', exitCode: 0, outputPath: 'C:\\tmp\\job-1.log' } } },
	});
	board = tracker.board('s1');
	assert.equal(board.running.length, 0);
	assert.equal(board.finished.length, 1);
	assert.equal(board.finished[0].state, 'done');
	assert.equal(typeof board.finished[0].endedAt, 'number');
});

test('a phone session follows its subagents and their live transcript from the activity widget', () => {
	const tracker = new BridgeTaskTracker();
	tracker.handle('s1', agentWidget('running', 'working on it'));
	let board = tracker.board('s1');
	assert.equal(board.running.length, 1);
	assert.equal(board.running[0].id, 'agent:t1');
	assert.equal(board.running[0].kind, 'agent');
	assert.equal(board.running[0].title, 'Fix it');
	assert.match(board.running[0].transcript ?? '', /gentle-ai-worker · Fix it/);
	assert.match(board.running[0].transcript ?? '', /working on it/);
	assert.match(board.running[0].transcript ?? '', /▸ edit/);
	tracker.handle('s1', agentWidget('completed', 'all done'));
	board = tracker.board('s1');
	assert.equal(board.running.length, 0);
	assert.equal(board.finished.length, 1);
	assert.equal(board.finished[0].state, 'done');
	assert.match(board.finished[0].transcript ?? '', /all done/);
	tracker.handle('s1', { type: 'extension_ui_request', method: 'setWidget', widgetKey: 'gentle-agents' });
	assert.equal(tracker.board('s1').finished.length, 0);
});

test('the window board and the bridge board merge without repeating a task', () => {
	const editor = { running: [{ id: 'job:job-1', kind: 'job' as const, state: 'running' as const, title: 'From editor', activity: '' }], finished: [] };
	const bridge = { running: [], finished: [{ id: 'job:job-2', kind: 'job' as const, state: 'done' as const, title: 'From bridge', activity: '' }] };
	assert.deepEqual(mergeTaskBoards(emptyBoard(), bridge), bridge);
	assert.deepEqual(mergeTaskBoards(editor, emptyBoard()), editor);
	const merged = mergeTaskBoards(editor, bridge);
	assert.deepEqual(merged.running.map(item => item.id), ['job:job-1']);
	assert.deepEqual(merged.finished.map(item => item.id), ['job:job-2']);
});
