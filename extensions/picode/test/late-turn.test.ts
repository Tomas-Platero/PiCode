/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/**
 * What pi does on its own after the chat's turn ended, as one entry for the conversation.
 *
 * The events follow what a real gentle-pi 4.7.0 session did when a background job ended.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LateTurnCollector, lateTurnRequest, type LateTurnEvent } from '../src/late-turn.ts';
import { sessionReplay } from '../src/sessions-provider.ts';

/** The fenced cards in an answer, in order. */
function blocks(answer: string): Array<{ language: string; data: unknown }> {
	return [...answer.matchAll(/```(picode-[a-z]+)\n(.*)\n```/g)].map(match => ({ language: match[1], data: JSON.parse(match[2]) }));
}

const notice = (status: string, exitCode: number | null = 0): LateTurnEvent => ({
	type: 'message_end',
	message: { role: 'custom', customType: 'gentle-jobs.notice', display: true, content: 'text', details: { gentleJobs: { jobId: 'job-1', kind: 'command', label: 'UI job', status, exitCode, outputPath: 'D:/tmp/job-1.log' } } },
});
const say = (delta: string): LateTurnEvent => ({ type: 'message_update', assistantMessageEvent: { type: 'text_delta', delta } });
const tool = (toolName: string, args: unknown): LateTurnEvent => ({ type: 'tool_execution_start', toolName, args });

function run(collector: LateTurnCollector, events: readonly LateTurnEvent[], chatTurnOpen = false) {
	return events.map(event => collector.accept(event, chatTurnOpen)).find(turn => turn !== undefined);
}

test('a job that ends after the turn becomes one entry: what set it off and what pi said', () => {
	const turn = run(new LateTurnCollector(), [notice('exited'), { type: 'agent_start' }, say('OK, the job '), say('finished.'), { type: 'message_end', message: { role: 'assistant' } }, { type: 'agent_settled' }]);
	assert.equal(turn?.request, 'Continued on its own after "UI job" finished');
	// The job's own card lives where it started and reads its ending live; the late turn only says
	// what set it off and what pi wrote.
	assert.deepEqual(blocks(turn?.answer ?? ''), []);
	assert.match(turn?.answer ?? '', /OK, the job finished\.$/);
});

test('the steps pi took fold into one block, in order, before what it wrote', () => {
	const turn = run(new LateTurnCollector(), [{ type: 'agent_start' }, say('Reading.'), tool('read', { path: 'a.log' }), tool('bash', { command: 'npm test' }), say('Done.'), { type: 'agent_settled' }]);
	const answer = turn?.answer ?? '';
	const steps = blocks(answer).find(block => block.language === 'picode-steps')?.data as { steps: string[] } | undefined;
	assert.equal(steps?.steps.length, 2);
	assert.match(steps?.steps[0] ?? '', /a\.log/);
	assert.match(steps?.steps[1] ?? '', /npm test/);
	assert.ok(answer.indexOf('picode-steps') < answer.indexOf('Reading.'), answer);
	assert.ok(answer.indexOf('Reading.') < answer.indexOf('Done.'), answer);
	assert.doesNotMatch(answer, /^- /m);
});

test('agents get one card, not a step per call, and the card names its chat and start', () => {
	const started: number[] = [];
	const turn = run(new LateTurnCollector('chat-1', since => started.push(since), () => 42), [{ type: 'agent_start' }, tool('subagent_run', { agent: 'worker' }), tool('subagent_wait', {}), say('Waiting.'), { type: 'agent_settled' }]);
	assert.deepEqual(started, [42]);
	assert.deepEqual(blocks(turn?.answer ?? ''), [{ language: 'picode-agents', data: { chat: 'chat-1', since: 42 } }]);
	assert.doesNotMatch(turn?.answer ?? '', /subagent_/);
});

test('a turn the chat has open is never collected: that answer already shows it', () => {
	const collector = new LateTurnCollector();
	assert.equal(run(collector, [notice('exited'), { type: 'agent_start' }, say('hello'), tool('read', {}), { type: 'agent_settled' }], true), undefined);
	assert.equal(collector.running, false);
});

test('a turn that said and did nothing leaves no entry', () => {
	assert.equal(run(new LateTurnCollector(), [notice('exited'), { type: 'agent_start' }, { type: 'agent_settled' }]), undefined);
});

test('one turn does not leak into the next', () => {
	const collector = new LateTurnCollector();
	run(collector, [notice('exited'), { type: 'agent_start' }, say('first'), { type: 'agent_settled' }]);
	assert.deepEqual(run(collector, [{ type: 'agent_start' }, say('second'), { type: 'agent_settled' }]), { request: 'Continued on its own', answer: 'second' });
});

test('it knows when a late turn is running and what it is doing', () => {
	const collector = new LateTurnCollector();
	run(collector, [{ type: 'agent_start' }, tool('bash', { command: 'npm test' })]);
	assert.equal(collector.running, true);
	assert.match(collector.activity ?? '', /npm test/);
	run(collector, [{ type: 'agent_settled' }]);
	assert.equal(collector.running, false);
	assert.equal(collector.activity, undefined);
});

test('the line says pi carried on, and how the job that set it off ended', () => {
	const job = { key: 'k', label: 'UI job', running: false };
	assert.equal(lateTurnRequest({ ...job, outcome: 'finished' }), 'Continued on its own after "UI job" finished');
	assert.equal(lateTurnRequest({ ...job, outcome: 'failed' }), 'Continued on its own after "UI job" failed');
	assert.equal(lateTurnRequest({ ...job, outcome: 'stopped' }), 'Continued on its own after "UI job" was stopped');
	assert.equal(lateTurnRequest({ ...job, running: true, outcome: 'running' }), 'Continued on its own after an update from "UI job"');
	assert.equal(lateTurnRequest({ key: 'k', running: false, outcome: 'finished' }), 'Continued on its own after "Background job" finished');
	assert.equal(lateTurnRequest(undefined), 'Continued on its own');
});

test('a job that exits with an error is told apart from one that went well', () => {
	const turn = run(new LateTurnCollector(), [notice('exited', 1), { type: 'agent_start' }, say('It broke.'), { type: 'agent_settled' }]);
	assert.equal(turn?.request, 'Continued on its own after "UI job" failed');
});

test('a message from another chat is shown with what it said and what pi answered', () => {
	const collector = new LateTurnCollector('chat');
	collector.accept({ type: 'message_end', message: { role: 'custom', customType: 'gentle-agents.orchestrator-message', content: 'Session message from 01a2-b (correlation e157): Reply PING\nplease' } }, false);
	collector.accept({ type: 'agent_start' }, false);
	collector.accept({ type: 'message_update', assistantMessageEvent: { type: 'text_delta', delta: 'PING' } }, false);
	const turn = collector.accept({ type: 'agent_settled' }, false);
	assert.deepEqual(turn, { request: 'A message from another chat', answer: '> Reply PING\n> please\n\nPING' });
	collector.accept({ type: 'agent_start' }, false);
	collector.accept({ type: 'message_update', assistantMessageEvent: { type: 'text_delta', delta: 'later' } }, false);
	assert.deepEqual(collector.accept({ type: 'agent_settled' }, false), { request: 'Continued on its own', answer: 'later' });
});

test('a reopened conversation keeps what another chat sent, before the answer to it', () => {
	const lines = [
		{ type: 'custom_message', customType: 'gentle-agents.orchestrator-message', content: 'Session message from a (correlation b): Reply PING' },
		{ type: 'message', message: { role: 'assistant', content: [{ type: 'text', text: 'PING' }] } },
	];
	const replay = sessionReplay(lines.map(line => JSON.stringify(line)).join('\n'), 'Received');
	assert.deepEqual(replay.map(turn => [turn.role, turn.text]), [['assistant', '\n\n*Received*\n\n> Reply PING\n\n'], ['assistant', 'PING']]);
});
