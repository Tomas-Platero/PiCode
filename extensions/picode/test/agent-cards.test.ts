/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/** The chat's agents card: which agents it shows, how it says what they do, and what it keeps. */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { commandCardFiles } from '../src/command-card-files.ts';
import { AgentCardBook, agentActivity, agentCardRows, commandCardBlock, CommandCardBook, fencedBlock, isSubagentTool, jobCardBlock, JobCardBook, shortRole, stepLabel, toolActivity, type AgentCardRow, type CommandCardRow, type JobCardRow } from '../src/agent-cards.ts';
import type { AgentTaskRow } from '../src/gentle-agents-store.ts';

const row = (id: string, startedAt: number, extra: Partial<AgentTaskRow> = {}): AgentTaskRow => ({
	id, agent: 'gentle-ai-worker', label: `Task ${id}`, status: 'running', startedAt, endedAt: undefined,
	lastStep: '', turns: 1, toolCalls: 0, error: undefined, ...extra,
});

function memoryStorage() {
	let value: Record<string, readonly AgentCardRow[]> | undefined;
	return { get: () => value, set: (next: Record<string, readonly AgentCardRow[]>) => { value = next; } };
}

test('only gentle-pi subagent tools belong to the card', () => {
	assert.equal(isSubagentTool('subagent_run'), true);
	assert.equal(isSubagentTool('subagent_wait'), true);
	assert.equal(isSubagentTool('bash'), false);
});

test('a card shows the agents started inside its window, oldest first', () => {
	const rows = agentCardRows([row('late', 5_000), row('b', 3_200), row('a', 3_100), row('before', 10)], 3_000, 4_000);
	assert.deepEqual(rows.map(r => r.id), ['a', 'b']);
});

test('an agent started a moment before the card still belongs to it', () => {
	assert.deepEqual(agentCardRows([row('a', 9_000)], 10_000).map(r => r.id), ['a']);
});

test('what an agent does is said in words, never as a tool name', () => {
	assert.equal(toolActivity('read'), 'Reading files');
	assert.equal(toolActivity('edit'), 'Editing files');
	assert.equal(toolActivity('bash'), 'Running a command');
	assert.equal(toolActivity('grep'), 'Searching the code');
	assert.equal(toolActivity('subagent_wait'), 'Working with another agent');
	assert.equal(toolActivity('something_new'), 'Working');
	assert.equal(agentActivity(row('a', 1, { activeTool: 'read' })), 'Reading files');
	assert.equal(agentActivity(row('a', 1, { status: 'completed', toolCalls: 66 })), 'Finished in 66 steps');
	assert.equal(agentActivity(row('a', 1, { status: 'completed', toolCalls: 1 })), 'Finished in 1 step');
	assert.equal(agentActivity(row('a', 1, { status: 'failed', error: 'No API key\nstack' })), 'No API key');
	assert.equal(agentActivity(row('a', 1, { status: 'waiting' })), 'Waiting for your answer');
});

test('roles read short', () => {
	assert.equal(shortRole('gentle-ai-worker'), 'worker');
	assert.equal(shortRole('review-risk'), 'review-risk');
});

test('a card only shows its own chat, and the next card ends the window of the one before', () => {
	const book = new AgentCardBook(memoryStorage());
	book.open('chat', 10_000);
	book.open('chat', 30_000);
	const live = [row('a', 15_000), row('b', 35_000)];
	assert.deepEqual(book.rows('chat', 10_000, live, 'chat').map(r => r.id), ['a']);
	assert.deepEqual(book.rows('chat', 30_000, live, 'chat').map(r => r.id), ['b']);
	assert.deepEqual(book.rows('chat', 10_000, live, 'other chat'), []);
});

test('a card whose agents all finished is kept, so a reopened chat still shows it', () => {
	const storage = memoryStorage();
	const book = new AgentCardBook(storage);
	book.open('chat', 100);
	book.close('chat', 1_000);
	assert.equal(book.rows('chat', 100, [row('a', 150)], 'chat').length, 1);
	assert.equal(storage.get(), undefined, 'a running agent is not kept yet');
	book.rows('chat', 100, [row('a', 150, { status: 'completed', toolCalls: 3 })], 'chat');
	const reopened = new AgentCardBook(storage);
	assert.deepEqual(reopened.rows('chat', 100, [], undefined).map(r => [r.id, r.state, r.activity]), [['a', 'done', 'Finished in 3 steps']]);
});

test('a label with backticks cannot break out of its block', () => {
	const block = fencedBlock('picode-job', { label: 'run ```npm```' });
	assert.equal(block.match(/```/g)?.length, 2);
	assert.equal(JSON.parse(block.split('\n')[3]).label, 'run ```npm```');
});

test('a live job card names its chat and job, and its ending is kept for a reopened chat', () => {
	const block = jobCardBlock({ chat: 'pi:/chat-1', key: 'C:/tmp/job-1.log', label: 'npm update', command: 'npm update', output: 'C:/tmp/job-1.log', startedAt: 5_000 });
	assert.equal(block.match(/```/g)?.length, 2);
	assert.deepEqual(JSON.parse(block.split('\n')[3]), { chat: 'pi:/chat-1', key: 'C:/tmp/job-1.log', label: 'npm update', command: 'npm update', output: 'C:/tmp/job-1.log', startedAt: 5_000 });

	let value: Record<string, JobCardRow> | undefined;
	const book = new JobCardBook({ get: () => value, set: next => { value = next; } });
	const row: JobCardRow = { outcome: 'finished', label: 'npm update', startedAt: 5_000, endedAt: 9_000, tail: 'done' };
	book.keep('pi:/chat-1', 'C:/tmp/job-1.log', row);
	const reopened = new JobCardBook({ get: () => value, set: next => { value = next; } });
	assert.deepEqual(reopened.get('pi:/chat-1', 'C:/tmp/job-1.log'), row);
	assert.equal(reopened.get('pi:/chat-1', 'another'), undefined);
});

test('a command block names its chat, call and command, and its ending is kept for a reopened chat', () => {
	const block = commandCardBlock({ chat: 'pi:/chat-1', id: 'call-7', command: 'npm test', startedAt: 2_000 });
	assert.equal(block.match(/```/g)?.length, 2);
	assert.deepEqual(JSON.parse(block.split('\n')[3]), { chat: 'pi:/chat-1', id: 'call-7', command: 'npm test', startedAt: 2_000 });

	const stored = new Map<string, CommandCardRow>();
	const storage = { get: (key: string) => stored.get(key), set: (key: string, next: CommandCardRow) => { stored.set(key, next); } };
	const book = new CommandCardBook(storage);
	book.keep('pi:/chat-1', 'call-7', { outcome: 'finished', command: 'npm test', output: 'ok', startedAt: 2_000, endedAt: 5_000 });
	const reopened = new CommandCardBook(storage);
	assert.equal(reopened.get('pi:/chat-1', 'call-7')?.output, 'ok');
	assert.equal(reopened.get('pi:/chat-1', 'other'), undefined);
});

test('an old command card keeps its ending however many commands ran after it', () => {
	const directory = mkdtempSync(join(tmpdir(), 'picode-cards-'));
	try {
		const book = new CommandCardBook(commandCardFiles(directory));
		for (let n = 0; n < 500; n++) {
			book.keep('pi:/chat-1', `call-${n}`, { outcome: n === 0 ? 'failed' : 'finished', output: `out ${n}` });
		}
		book.keep('pi:/chat-2', 'call-0', { outcome: 'finished', output: 'x'.repeat(10_000) });
		const reopened = new CommandCardBook(commandCardFiles(directory));
		assert.deepEqual(reopened.get('pi:/chat-1', 'call-0'), { outcome: 'failed', output: 'out 0' });
		assert.equal(reopened.get('pi:/chat-2', 'call-0')?.output?.length, 4_000);
		assert.equal(reopened.get('pi:/chat-1', 'missing'), undefined);
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});

test('the steps of a turn are said as what pi did, never as a bare tool name', () => {
	assert.equal(stepLabel('bash_background', { command: 'npm run build', label: 'Final build' }), 'Started "Final build" in the background');
	assert.equal(stepLabel('bash_background', {}), 'Started a job in the background');
	assert.equal(stepLabel('read', { path: String.raw`C:\Users\tapla\Temp\gentle-jobs\job-5.log` }), 'Read job-5.log');
	assert.equal(stepLabel('edit', { path: 'src/a.ts' }), 'Edited a.ts');
	assert.equal(stepLabel('bash', { command: 'npm test\n--watch' }), 'Ran npm test');
	assert.equal(stepLabel('grep', { pattern: 'TODO' }), 'Searched for TODO');
	assert.equal(stepLabel('gentle_review', {}), 'Reviewing the changes');
	assert.equal(stepLabel('job_stop', {}), 'Stopped a background job');
});
