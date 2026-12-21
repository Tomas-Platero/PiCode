/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { taskSnapshotOf } from '../../common/picodeMobileTasks.js';

test('each conversation board becomes the plain snapshot the phone draws', () => {
	const snapshot = taskSnapshotOf({
		'c:/work/session.jsonl': {
			summary: '1 en marcha',
			running: [
				{ kind: 'job', state: 'running', title: 'Tarea', detail: 'en marcha · 2 s', activity: 'sleep 30', icon: 'terminal', outputFile: 'C:\\temp\\job-1.log', tooltip: 'sleep 30', startedAt: 1000, facts: [{ label: 'x' }] },
				{ kind: 'agent', state: 'waiting', title: 'Reviewer', detail: 'esperando', activity: 'asking', icon: 'bell', agentId: 'abc123', transcript: 'Reviewer\n\nreading files\n▸ read a.ts\nok', tooltip: 'hold', startedAt: 2000 },
			],
			finished: [
				{ kind: 'job', state: 'done', title: 'Tarea', detail: 'hecho · 6 s', activity: 'echo hi', startedAt: 500, endedAt: 6500 },
			],
		},
	});
	const board = snapshot.boards['c:/work/session.jsonl'];
	assert.deepEqual(board.running[0], { id: 'job:0:1000:Tarea', kind: 'job', state: 'running', title: 'Tarea', activity: 'sleep 30', startedAt: 1000, outputFile: 'C:\\temp\\job-1.log' });
	assert.deepEqual(board.running[1], { id: 'agent:abc123', kind: 'agent', state: 'waiting', title: 'Reviewer', activity: 'asking', startedAt: 2000, transcript: 'Reviewer\n\nreading files\n▸ read a.ts\nok' });
	assert.deepEqual(board.finished[0], { id: 'job:0:500:Tarea', kind: 'job', state: 'done', title: 'Tarea', activity: 'echo hi', startedAt: 500, endedAt: 6500 });
	assert.equal('tooltip' in board.running[1], false);
});

test('a missing or odd board sends an empty snapshot instead of failing', () => {
	assert.deepEqual(taskSnapshotOf(undefined), { boards: {} });
	assert.deepEqual(taskSnapshotOf({ 'c:/a': { running: 'nope', finished: [] } }), { boards: { 'c:/a': { running: [], finished: [] } } });
	const rows = taskSnapshotOf({ 'c:/a': { running: Array.from({ length: 60 }, (_, i) => ({ title: `t${i}` })), finished: [{ title: 'x', kind: 'odd' }] } });
	const board = rows.boards['c:/a'];
	assert.equal(board.running.length, 50);
	assert.equal(board.running[0].state, 'running');
	assert.equal(board.finished[0].state, 'done');
	assert.equal(board.finished[0].kind, 'job');
});
