/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseControllerMessage } from '../childProtocol.js';
import { emptyBoard, emptyTasks, parseTasksSnapshot, publicTaskItem, readTaskOutput, sameTasks, taskDetailForSession, tasksForSession, transcriptKey } from '../tasks.js';

test('boards from the window keep only plain fields and drop broken rows', () => {
	const snapshot = parseTasksSnapshot({
		boards: {
			'c:/work/a.jsonl': {
				running: [
					{ id: 'job-1', kind: 'job', state: 'running', title: '  Build\nproject  ', activity: 'npm run build', startedAt: 1000.4 },
					{ kind: 'agent', title: 'Reviewer', activity: 'reading files', startedAt: 2000 },
					{ title: '' },
					null,
					{ title: 'Bad kind', kind: 'secret', state: 'weird' },
				],
				finished: [
					{ id: 'job-1', kind: 'job', state: 'done', title: 'Done job', endedAt: 5000 },
					{ id: 'job-2', kind: 'job', state: 'weird', title: 'Fallback state' },
				],
			},
		},
	});
	const board = snapshot.boards['c:/work/a.jsonl'];
	assert.deepEqual(board.running[0], { id: 'job-1', kind: 'job', state: 'running', title: 'Build project', activity: 'npm run build', startedAt: 1000 });
	assert.equal(board.running[1].id, 'agent:1');
	assert.equal(board.running[2].kind, 'job');
	assert.equal(board.running[2].state, 'running');
	assert.equal(board.running.length, 3);
	// Same id across lists is still unique for the phone's list keys.
	assert.equal(board.finished[0].id, 'job-1#2');
	assert.equal(board.finished[1].state, 'done');
	assert.equal(board.finished[1].activity, '');
});

test('a task detail keeps the job output file and agent transcript internal and serves only what the phone opens', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'tasks-detail-'));
	const output = join(dir, 'job.log');
	writeFileSync(output, 'line one\nline two\n');
	const snapshot = parseTasksSnapshot({
		boards: {
			'c:/work/a.jsonl': {
				running: [
					{ id: 'job-1', kind: 'job', state: 'running', title: 'Build', activity: 'npm run build', outputFile: output },
					{ id: 'agent:abc', kind: 'agent', state: 'running', title: 'Reviewer', transcript: 'Reviewer\n\nreading files\n▸ read a.ts\nok' },
				],
				finished: [],
			},
		},
	});
	const board = snapshot.boards['c:/work/a.jsonl'];
	// The phone's list never carries the file path or the transcript.
	assert.deepEqual(publicTaskItem(board.running[0]), { id: 'job-1', kind: 'job', state: 'running', title: 'Build', activity: 'npm run build' });
	assert.equal('outputFile' in publicTaskItem(board.running[0]), false);
	assert.equal('transcript' in publicTaskItem(board.running[1]), false);
	assert.equal(board.running[1].transcript?.includes('\n'), true);
	assert.deepEqual(await taskDetailForSession(snapshot, 'C:\\work\\a.jsonl', 'job-1'), { available: true, content: 'line one\nline two\n' });
	assert.deepEqual(await taskDetailForSession(snapshot, 'C:\\work\\a.jsonl', 'agent:abc'), { available: true, content: 'Reviewer\n\nreading files\n▸ read a.ts\nok' });
	assert.deepEqual(await taskDetailForSession(snapshot, 'C:\\work\\a.jsonl', 'missing'), { available: false, content: '' });
	assert.deepEqual(await taskDetailForSession(snapshot, 'C:\\work\\other.jsonl', 'job-1'), { available: false, content: '' });
	assert.deepEqual(await taskDetailForSession(snapshot, undefined, 'job-1'), { available: false, content: '' });
	assert.equal(await readTaskOutput(join(dir, 'missing.log')), '');
	const tail = await readTaskOutput(output, 5);
	assert.equal(tail.startsWith('…\n'), true);
	assert.equal(tail.endsWith('two\n'), true);
});

test('the snapshot caps boards and rows, and finds a board by transcript path', () => {
	const running = Array.from({ length: 80 }, (_, i) => ({ title: `task ${i}`, state: 'running' }));
	const finished = Array.from({ length: 40 }, (_, i) => ({ title: `done ${i}` }));
	const snapshot = parseTasksSnapshot({ boards: { 'c:/a.jsonl': { running, finished } } });
	const board = snapshot.boards['c:/a.jsonl'];
	assert.equal(board.running.length, 50);
	assert.equal(board.finished.length, 20);
	assert.equal(transcriptKey('C:\\Work\\Asking.JSONL'), 'c:/work/asking.jsonl');
	assert.deepEqual(tasksForSession(snapshot, 'C:\\a.jsonl'), board);
	assert.deepEqual(tasksForSession(snapshot, 'C:\\missing.jsonl'), emptyBoard());
	assert.deepEqual(tasksForSession(snapshot, undefined), emptyBoard());
});

test('empty or malformed snapshots are simply empty', () => {
	assert.deepEqual(parseTasksSnapshot(undefined), emptyTasks());
	assert.deepEqual(parseTasksSnapshot({ boards: 'no' }), emptyTasks());
	assert.deepEqual(parseTasksSnapshot({ running: [] }), emptyTasks());
	assert.equal(sameTasks(emptyTasks(), { boards: {} }), true);
	assert.equal(sameTasks(emptyTasks(), parseTasksSnapshot({ boards: { 'c:/a': { running: [{ title: 'x' }] } } })), false);
});

test('the bridge child accepts a validated tasks message and ignores a broken one', () => {
	const parsed = parseControllerMessage({ type: 'tasks', tasks: { boards: { 'c:/a': { running: [{ id: 'a', title: 'Working', kind: 'job', state: 'running' }], finished: [] } } } });
	assert.equal(parsed?.type, 'tasks');
	assert.equal(parsed?.type === 'tasks' ? parsed.tasks.boards['c:/a'].running[0].title : '', 'Working');
	assert.equal(parseControllerMessage({ type: 'tasks', tasks: 'no' }), undefined);
});
