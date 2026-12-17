/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/**
 * The Tasks block's rows.
 *
 * `tasks-rows.ts` is pure (no `vscode`), so `node --test` runs it directly: the list it builds
 * is the shape the pill already answers.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AgentTaskRow } from '../src/gentle-agents-store.ts';
import type { BackgroundJobStatus } from '../src/status-contract.ts';
import { FINISHED_AGENTS_SHOWN, elapsedLabel, rowIcon, taskBoard, taskLine, taskDetail, taskFacts, taskState, taskSummary, taskTitle } from '../src/tasks-rows.ts';

const job = (jobNumber: string, label?: string): BackgroundJobStatus =>
	({ jobNumber, ...(label === undefined ? {} : { label }), startedAt: 1_000 });

test('every open job is a running row, in the order the tracker gave them', () => {
	const board = taskBoard([job('1', 'lint'), job('2')]);
	assert.deepEqual(board.running.map(row => taskTitle(row)), ['lint', 'Background job 2']);
	assert.equal(board.total, 2);
});

test('no jobs is an empty board, not an error', () => {
	const board = taskBoard([]);
	assert.equal(board.total, 0);
	assert.equal(board.running.length, 0);
});

test('the title is the label, or the job number when it has none', () => {
	assert.equal(taskTitle({ kind: 'job', job: job('2', 'web lint') }), 'web lint');
	assert.equal(taskTitle({ kind: 'job', job: job('2') }), 'Background job 2');
});

test('a job is running by definition and counts time', () => {
	assert.equal(taskState({ kind: 'job', job: job('1') }), 'running');
	assert.equal(taskDetail({ kind: 'job', job: job('1') }, 1_000 + 90_000), 'running · 1m');
});

test('elapsed time is the shortest true wording', () => {
	assert.equal(elapsedLabel(0, 5_000), '5s');
	assert.equal(elapsedLabel(0, 59_000), '59s');
	assert.equal(elapsedLabel(0, 60_000), '1m');
	assert.equal(elapsedLabel(0, 3_600_000), '1h 0m');
	assert.equal(elapsedLabel(0, 90_000_000), '1d 1h');
	assert.equal(elapsedLabel(5_000, 1_000), '0s');
});

const agent = (id: string, status: AgentTaskRow['status'], extra: Partial<AgentTaskRow> = {}): AgentTaskRow =>
	({ id, agent: 'review-risk', label: 'check the diff', status, startedAt: 1_000, endedAt: undefined, lastStep: 'read', turns: 1, toolCalls: 2, error: undefined, ...extra });

test('an agent detail shows its live tool, model and usage when available', () => {
	const facts = taskFacts({ kind: 'agent', agent: agent('a', 'running', { activeTool: 'read', model: 'openai/model', usedTokens: 120 }) }, 2_000);
	assert.ok(facts.some(fact => fact.label === 'Now' && fact.detail === 'read'));
	assert.ok(facts.some(fact => fact.label === 'Model' && fact.detail === 'openai/model'));
	assert.ok(facts.some(fact => fact.label === 'Tokens' && fact.detail === '120'));
});

test('agents still going are running rows, after the jobs; the ones that ended are listed apart', () => {
	const board = taskBoard([job('1', 'lint')], [agent('a', 'running'), agent('b', 'queued'), agent('c', 'waiting'), agent('d', 'completed', { endedAt: 4_000 }), agent('e', 'failed', { endedAt: 3_000 })]);
	assert.deepEqual(board.running.map(row => row.kind === 'job' ? row.job.jobNumber : row.kind === 'agent' ? row.agent.id : ''), ['1', 'a', 'b', 'c']);
	assert.deepEqual(board.finished.map(row => row.kind === 'agent' ? row.agent.id : ''), ['d', 'e']);
	assert.equal(board.total, 6);
});

test('finished agents are capped, newest first as gentle-pi ordered them', () => {
	const many = Array.from({ length: FINISHED_AGENTS_SHOWN + 3 }, (_, index) => agent(String(index), 'completed'));
	const board = taskBoard([], many);
	assert.equal(board.finished.length, FINISHED_AGENTS_SHOWN);
	assert.equal(board.finished[0]?.kind === 'agent' && board.finished[0].agent.id, '0');
});

test('an agent is titled by its label, then its role, then its id', () => {
	assert.equal(taskTitle({ kind: 'agent', agent: agent('1', 'running') }), 'check the diff');
	assert.equal(taskTitle({ kind: 'agent', agent: agent('1', 'running', { label: '' }) }), 'review-risk');
	assert.equal(taskTitle({ kind: 'agent', agent: agent('7', 'running', { label: '', agent: '' }) }), 'Agent 7');
});

test('an agent says its state in words a person uses', () => {
	const state = (status: AgentTaskRow['status']) => taskState({ kind: 'agent', agent: agent('1', status) });
	assert.deepEqual((["queued", "running", "waiting", "completed", "failed", "cancelled", "timed_out"] as const).map(state), ['queued', 'running', 'waiting for you', 'done', 'failed', 'stopped', 'timed out']);
});

test('an agent counts its role and its time: running until now, finished until it ended', () => {
	assert.equal(taskDetail({ kind: 'agent', agent: agent('1', 'running') }, 1_000 + 90_000), 'running · review-risk · 1m');
	assert.equal(taskDetail({ kind: 'agent', agent: agent('1', 'completed', { endedAt: 1_000 + 5_000 }) }, 1_000 + 90_000_000), 'done · review-risk · 5s');
	assert.equal(taskDetail({ kind: 'agent', agent: agent('1', 'running', { label: '', startedAt: undefined }) }, 0), 'running');
});

test('a job that ended is listed among the finished, newest first, with its own time', () => {
	const ended = { ...job('1', 'lint'), endedAt: 1_000 + 90_000 };
	const board = taskBoard([job('2')], [agent('d', 'completed', { endedAt: 50_000 })], [ended]);
	assert.deepEqual(board.running.map(row => taskTitle(row)), ['Background job 2']);
	assert.deepEqual(board.finished.map(row => taskTitle(row)), ['lint', board.finished[1].kind === 'agent' ? taskTitle(board.finished[1]) : '']);
	assert.equal(taskState(board.finished[0]), 'done');
	assert.equal(taskDetail(board.finished[0], 9_999_999), 'done · 1m');
});

const failedAgent: AgentTaskRow = { id: 'a1', agent: 'gentle-ai-worker', label: 'Fix it', status: 'failed', startedAt: 1_000, endedAt: 61_000, lastStep: 'assistant reported an error', turns: 1, toolCalls: 2, error: 'assistant reported an error' };

test('the summary says what is out, and both surfaces read it', () => {
	assert.equal(taskSummary(taskBoard([])), 'Nothing running');
	assert.equal(taskSummary(taskBoard([job('1'), job('2')])), '2 running');
});

test('a job opens to how long it ran, its command and its live output', () => {
	const [row] = taskBoard([{ jobNumber: '1', startedAt: 1_000, command: 'npm test', outputPath: 'C:/tmp/job.log' }]).running;
	assert.equal(rowIcon(row), 'terminal');
	assert.deepEqual(taskFacts(row, 61_000).map(fact => [fact.label, fact.detail, fact.openFile]), [
		['Running for', '1m', undefined],
		['Command', 'npm test', undefined],
		['Live output', 'Open', 'C:/tmp/job.log'],
	]);
});

test('an agent opens to its state, role, time and steps, and a failure says one reason', () => {
	const [row] = taskBoard([], [failedAgent]).finished;
	assert.deepEqual(taskFacts(row, 100_000, () => 'The provider refused the key').map(fact => [fact.label, fact.detail]), [
		['State', 'failed'],
		['Agent', 'gentle-ai-worker'],
		['Took', '1m'],
		['Steps', '1 turn · 2 tool calls'],
		['Problem', 'The provider refused the key'],
	]);
	assert.equal(taskFacts(row, 100_000).at(-1)?.detail, 'assistant reported an error');
});

test('chats answering show only when several answer at once, first, by name, branch and what they do', () => {
	const one = taskBoard([], [], [], [{ name: 'Fix login', startedAt: 1_000 }]);
	assert.equal(one.running.length, 0);
	const two = taskBoard([job('1', 'lint')], [], [], [{ name: 'Fix login', startedAt: 1_000, activity: 'read a.ts', branch: 'picode/fix-login' }, { name: 'Docs', startedAt: 2_000 }]);
	assert.deepEqual(two.running.map(row => row.kind), ['chat', 'chat', 'job']);
	const [first, second] = two.running;
	assert.equal(taskTitle(first), 'Fix login');
	assert.equal(taskDetail(first, 61_000), 'read a.ts · 1m');
	assert.equal(taskDetail(second, 61_000), 'answering · 59s');
	assert.equal(rowIcon(first), 'comment-discussion');
	assert.deepEqual(taskFacts(first, 61_000).map(fact => fact.detail), ['1m', 'read a.ts', 'picode/fix-login']);
	assert.equal(taskSummary(two), '3 running');
});

const agentRow = (status: AgentTaskRow['status'], extra: Partial<AgentTaskRow> = {}): AgentTaskRow =>
	({ id: 'a1', agent: 'gentle-ai-worker', label: 'Write the tests', status, startedAt: 1_000, turns: 1, toolCalls: 2, lastStep: '', ...extra }) as AgentTaskRow;

test('a running agent says what it is doing in words, not the tool name', () => {
	assert.deepEqual(taskLine({ kind: 'agent', agent: agentRow('running', { activeTool: 'grep' }) }, 61_000),
		{ kind: 'agent', state: 'running', activity: 'Searching the code', time: '1m', startedAt: 1_000 });
});

test('a failed agent says why, in the provider\'s words when there are some', () => {
	const failed = agentRow('failed', { error: 'No API key', endedAt: 31_000 });
	assert.deepEqual(taskLine({ kind: 'agent', agent: failed }, 90_000),
		{ kind: 'agent', state: 'failed', activity: 'No API key', time: '30s', startedAt: 1_000, endedAt: 31_000 });
});

test('a job with a name shows its command under it; a nameless one does not repeat it', () => {
	const named = { jobNumber: '1', label: 'Build', command: 'npm run build', startedAt: 1_000 };
	assert.equal(taskLine({ kind: 'job', job: named }, 61_000).activity, 'npm run build');
	assert.equal(taskLine({ kind: 'job', job: { jobNumber: '2', command: 'npm test', startedAt: 1_000 } }, 61_000).activity, '');
});
