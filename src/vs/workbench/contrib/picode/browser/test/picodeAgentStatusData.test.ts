/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The background-jobs pill's reading of the pushed rows, run on its own.
 *
 * What matters: a push that is not a row list yields nothing, junk rows are dropped
 * (a row without a start time cannot show an elapsed time), the face names the oldest job
 * without inventing a name, and the elapsed label says what a person reads.
 */

import assert from 'assert';
import { test } from 'node:test';
import { agentStatusOf, elapsedLabel, trayOf, pillFace, pillRowsOf, pillTooltipLine, statusOfChat, type TrayRow } from '../picodeAgentStatusData.js';

const T0 = 1_000_000_000;

const row = {
	jobNumber: '3',
	label: 'web lint',
	command: 'npm run lint',
	startedAt: T0,
};

test('a push that is not a row list reads as nothing', () => {
	assert.deepStrictEqual(pillRowsOf(undefined), []);
	assert.deepStrictEqual(pillRowsOf('jobs'), []);
	assert.deepStrictEqual(pillRowsOf([{ nope: true }]), []);
});

test('a row without a start time is dropped: no elapsed, no pill row', () => {
	assert.deepStrictEqual(pillRowsOf([{ jobNumber: '1' }, row]), [row]);
});

test('the face shows the count and names the oldest job by its label', () => {
	const face = pillFace([{ ...row, startedAt: T0 + 5 }, { jobNumber: '1', label: 'first', startedAt: T0 }], T0 + 60_000);

	assert.strictEqual(face.count, 2);
	assert.strictEqual(face.detail, 'first · 1m');
});

test('a job without a label names itself by its job number, not by nothing', () => {
	const face = pillFace([{ jobNumber: '12', startedAt: T0 }], T0 + 45_000);

	assert.strictEqual(face.count, 1);
	assert.strictEqual(face.detail, 'job 12 · 45s');
});

test('the elapsed label reads like a person reads time', () => {
	assert.strictEqual(elapsedLabel(T0, T0 + 45_000), '45s');
	assert.strictEqual(elapsedLabel(T0, T0 + 5 * 60_000), '5m');
	assert.strictEqual(elapsedLabel(T0, T0 + 3 * 3_600_000), '3h');
	// A clock that jumped backwards shows no negative time.
	assert.strictEqual(elapsedLabel(T0 + 10_000, T0), '0s');
});

test('the tooltip line says the name, the command when it differs, and the elapsed time', () => {
	assert.strictEqual(pillTooltipLine(row, T0 + 60_000), 'web lint — npm run lint · 1m');
	assert.strictEqual(pillTooltipLine({ jobNumber: '4', startedAt: T0 }, T0), 'job 4 · 0s');
});

test('a push that is not a status object is not a status', () => {
	assert.strictEqual(agentStatusOf(undefined), undefined);
	assert.strictEqual(agentStatusOf('working'), undefined);
	assert.strictEqual(agentStatusOf([row]), undefined);
});

test('a status push is read as what the pill draws', () => {
	const status = agentStatusOf({
		backgroundJobs: [row],
		running: true,
		activity: 'Reading src/app.ts',
		queued: 2,
	});

	assert.ok(status !== undefined);
	assert.strictEqual(status.jobs.length, 1);
	assert.ok(status.running);
	assert.strictEqual(status.activity, 'Reading src/app.ts');
	assert.strictEqual(status.queued, 2);
});

test('a status with nothing happening is not a status: the pill hides', () => {
	assert.strictEqual(agentStatusOf({ backgroundJobs: [], running: false, queued: 0 }), undefined);
});

test('junk in the optional fields is dropped, not guessed', () => {
	const status = agentStatusOf({ backgroundJobs: [], running: true, activity: '   ', queued: -3 });

	assert.ok(status !== undefined);
	assert.ok(status.running);
	assert.strictEqual(status.activity, undefined);
	assert.strictEqual(status.queued, 0);
});

test('the old background-only shape still carries its jobs', () => {
	const status = agentStatusOf({ backgroundJobs: [row] });

	assert.ok(status !== undefined);
	assert.strictEqual(status.jobs.length, 1);
	assert.ok(!status.running);
	assert.strictEqual(status.queued, 0);
});

const line = (kind: TrayRow['kind'], state: TrayRow['state'], extra: Partial<TrayRow> = {}): TrayRow => ({ kind, state, title: kind, activity: '', time: '', ...extra });

test('the tray counts what is running and keeps the failures of this round in sight', () => {
	const tray = trayOf({
		running: [line('agent', 'running', { startedAt: T0 }), line('job', 'running', { startedAt: T0 + 5 })],
		finished: [line('agent', 'failed', { endedAt: T0 + 10 }), line('agent', 'failed', { endedAt: T0 - 10 }), line('agent', 'done', { endedAt: T0 + 10 })],
	}, false);

	assert.strictEqual(tray?.agents, 1);
	assert.strictEqual(tray?.jobs, 1);
	assert.strictEqual(tray?.rows.length, 3);
	assert.strictEqual(tray?.plan, undefined);
});

test('an unfinished plan shows while a turn works on it, with the step in hand', () => {
	const todos = { progress: '1/3', rows: [{ title: 'a', status: 'done' }, { title: 'b', status: 'in_progress' }, { title: 'c', status: 'pending' }] };

	assert.deepStrictEqual(trayOf({ running: [], finished: [], todos }, true)?.plan, { done: 1, total: 3, step: 'b' });
});

test('nothing running and no turn: no tray', () => {
	const todos = { progress: '1/2', rows: [{ title: 'a', status: 'done' }, { title: 'b', status: 'pending' }] };

	assert.strictEqual(trayOf({ running: [], finished: [], todos }, false), undefined);
	assert.strictEqual(trayOf(undefined, true), undefined);
});

test('each chat is told its own turn and waiting messages, never another chat\u2019s', () => {
	const status = agentStatusOf({
		running: true, activity: 'read a.ts', queued: 1, backgroundJobs: [],
		chats: [{ chat: 'one', running: true, activity: 'read a.ts', queued: 0 }, { chat: 'two', running: true, queued: 1 }, { chat: 7 }, null],
	});
	assert.deepStrictEqual(statusOfChat(status, 'one'), { chat: 'one', running: true, activity: 'read a.ts', queued: 0 });
	assert.deepStrictEqual(statusOfChat(status, 'two'), { chat: 'two', running: true, queued: 1 });
	assert.strictEqual(statusOfChat(status, 'idle'), undefined);
	// A connector from before says nothing per chat: its one answer stands.
	const older = agentStatusOf({ running: true, queued: 0, backgroundJobs: [] });
	assert.strictEqual(statusOfChat(older, 'one'), older);
});

test('agents still at work are a status of their own, so nothing restarts under them', () => {
	assert.strictEqual(agentStatusOf({ running: false, queued: 0, backgroundJobs: [], agents: 2 })?.agents, 2);
	assert.strictEqual(agentStatusOf({ running: false, queued: 0, backgroundJobs: [], agents: 0 }), undefined);
});
