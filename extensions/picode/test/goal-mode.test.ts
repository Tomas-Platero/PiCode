/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** A goal keeps the chat working until it is met, within its limits. */

import assert from 'assert';
import { test } from 'node:test';
import { DEFAULT_GOAL_STEPS, GOAL_TOOL, goalExtension, goalOfTranscript, goalSteps, Goals, parseGoalArgs, previewShows, savedGoal, type GoalHooks } from '../src/goal-mode.ts';

const KEY = 'pi:/1';

function harness(options: Partial<GoalHooks> & { branch?: unknown[] } = {}) {
	const goals = new Goals();
	const handlers = new Map<string, (event: any, ctx: any) => any>();
	const entries: any[] = [];
	const asked: string[] = [];
	const state = { aborted: 0, time: 0, pending: false };
	let tool: any;
	goalExtension(KEY, {
		goals,
		ask: async risk => { asked.push(risk.what); return { allowed: true }; },
		yields: () => false,
		busy: () => ({ agents: false, jobs: false }),
		sleep: async ms => { state.time += ms; },
		now: () => state.time,
		...options,
	}).factory({
		on: (event: string, handler: any) => { handlers.set(event, handler); },
		appendEntry: (_type: string, data: unknown) => { entries.push(data); },
		registerTool: (registered: any) => { tool = registered; },
	} as any);
	const ctx = { abort: () => { state.aborted++; }, hasPendingMessages: () => state.pending, sessionManager: { getBranch: () => options.branch ?? [] } };
	const fire = (event: string, data: object = {}) => handlers.get(event)!(data, ctx);
	fire('session_start');
	return {
		goals, entries, asked, state, fire,
		/** One step: the model answers and, with a tool, acts. */
		step: (toolName?: string, isError = false) => {
			if (toolName !== undefined) {
				fire('tool_result', { toolName, isError });
			}
			return fire('turn_end', { outcome: 'completed', continue: false, toolResults: toolName === undefined ? [] : [{}] });
		},
		settle: (outcome = 'completed', already = false) => fire('agent_before_settle', { outcome, continue: already }),
		close: async (params: object) => (await tool.execute('1', params)).content[0].text as string,
	};
}

test('/goal starts, shows, continues, pauses and stops', () => {
	assert.deepStrictEqual(parseGoalArgs(' '), { kind: 'show' });
	assert.deepStrictEqual(parseGoalArgs('Continue'), { kind: 'continue' });
	assert.deepStrictEqual(parseGoalArgs('stop'), { kind: 'stop' });
	assert.deepStrictEqual(parseGoalArgs('stop the flaky test'), { kind: 'start', text: 'stop the flaky test' });
	assert.strictEqual(goalSteps(undefined), DEFAULT_GOAL_STEPS);
	assert.strictEqual(goalSteps(-1), DEFAULT_GOAL_STEPS);
	assert.strictEqual(goalSteps(100), 100);
});

test('it goes on while the goal is open and ends when it is met', async () => {
	const chat = harness();
	assert.strictEqual(chat.fire('before_agent_start'), undefined, 'a chat with no goal is left alone');
	assert.strictEqual(await chat.settle(), undefined);
	chat.goals.start(KEY, 'all tests pass', 10);
	assert.match(chat.fire('before_agent_start').message.content, /all tests pass/);
	chat.step('bash');
	chat.step();
	const next = await chat.settle();
	assert.strictEqual(next.continue, true);
	assert.match(next.entries[0].content, /Step 2 of 10/);
	assert.match(await chat.close({ status: 'done', proof: 'npm test: 12 passed' }), /closed/);
	assert.strictEqual(chat.goals.get(KEY)?.state, 'done');
	assert.strictEqual(await chat.settle(), undefined);
});

test('it cannot close with files changed and nothing checked, nor without proof', async () => {
	const chat = harness();
	chat.goals.start(KEY, 'x', 10);
	chat.fire('before_agent_start');
	assert.match(await chat.close({ status: 'done', proof: ' ' }), /Not closed/);
	chat.step('edit');
	assert.match(await chat.close({ status: 'done', proof: 'looks right' }), /changed files/);
	chat.step('bash');
	assert.match(await chat.close({ status: 'done', proof: 'ran it' }), /is closed/);
	assert.match(await chat.close({ status: 'done', proof: 'again' }), /No goal/);
});

test('it stops at the step limit with a last answer and no more actions', async () => {
	const chat = harness();
	chat.goals.start(KEY, 'x', 2);
	assert.strictEqual(chat.step('bash'), undefined);
	const last = chat.step('bash');
	assert.match(last.entries[0].content, /step limit/);
	assert.strictEqual(last.continue, undefined);
	assert.strictEqual(chat.goals.get(KEY)?.state, 'limit');
	const blocked = await chat.fire('tool_call', { toolName: 'read', input: {} });
	assert.deepStrictEqual([blocked.block, blocked.terminate], [true, true]);
	chat.step();
	assert.strictEqual(chat.goals.get(KEY)?.step, 2, 'the last answer is not a step');
	assert.strictEqual(await chat.settle(), undefined);
	assert.ok(chat.goals.resume(KEY, 50));
	assert.deepStrictEqual([chat.goals.get(KEY)?.step, chat.goals.get(KEY)?.limit], [2, 52]);
});

test('a pause lets the step end; continuing keeps the count', async () => {
	const chat = harness();
	chat.goals.start(KEY, 'x', 10);
	chat.goals.pause(KEY);
	assert.strictEqual(chat.goals.get(KEY)?.state, 'pausing');
	assert.strictEqual(chat.state.aborted, 0);
	chat.step('bash');
	assert.strictEqual(chat.state.aborted, 1);
	assert.deepStrictEqual([chat.goals.get(KEY)?.state, chat.goals.get(KEY)?.step], ['paused', 1]);
	assert.strictEqual(await chat.settle(), undefined);
	assert.strictEqual(await chat.fire('tool_call', { toolName: 'bash', input: { command: 'git push' } }), undefined, 'a paused goal does not change the chat');
	chat.goals.resume(KEY, 50);
	assert.deepStrictEqual([chat.goals.get(KEY)?.state, chat.goals.get(KEY)?.limit], ['running', 10]);
});

test('publishing and deleting ask; a no, a written answer and nobody there block', async () => {
	const push = { toolName: 'bash', input: { command: 'git push' } };
	const yes = harness();
	yes.goals.start(KEY, 'x', 10);
	assert.strictEqual(await yes.fire('tool_call', { toolName: 'bash', input: { command: 'npm test' } }), undefined);
	assert.deepStrictEqual(yes.asked, []);
	assert.strictEqual(await yes.fire('tool_call', push), undefined);
	assert.deepStrictEqual(yes.asked, ['git push']);
	yes.goals.pause(KEY);
	await yes.fire('tool_call', push);
	assert.strictEqual(yes.asked.length, 2, 'the step being finished still asks');

	const answers: [GoalHooks['ask'], RegExp][] = [
		[async () => ({ allowed: false }), /did not allow/],
		[async () => ({ allowed: false, said: 'use a PR' }), /use a PR/],
		[async () => undefined, /could not be asked/],
		[async () => { throw new Error('closed'); }, /could not be asked/],
	];
	for (const [ask, reason] of answers) {
		const no = harness({ ask });
		no.goals.start(KEY, 'x', 10);
		const result = await no.fire('tool_call', push);
		assert.strictEqual(result.block, true);
		assert.match(result.reason, reason);
	}

	const once = harness({ alreadyAllowed: risk => risk.what === 'git push' });
	once.goals.start(KEY, 'x', 10);
	assert.strictEqual(await once.fire('tool_call', push), undefined);
	assert.deepStrictEqual(once.asked, [], 'the same command is not asked twice');
});

test('it waits for its agents, and only a while for a command left running', async () => {
	let left = 3;
	const agents = harness({ busy: () => ({ agents: left-- > 0, jobs: false }) });
	agents.goals.start(KEY, 'x', 10);
	agents.step('subagent');
	assert.strictEqual((await agents.settle()).continue, true);
	assert.strictEqual(agents.state.time, 1500);

	const server = harness({ busy: () => ({ agents: false, jobs: true }) });
	server.goals.start(KEY, 'x', 10);
	server.step('bash_background');
	assert.strictEqual((await server.settle()).continue, true);
	assert.strictEqual(server.state.time, 60_000);

	const paused = harness({ busy: () => ({ agents: true, jobs: false }), sleep: async () => { paused.goals.pause(KEY); } });
	paused.goals.start(KEY, 'x', 10);
	assert.strictEqual(await paused.settle(), undefined, 'a pause ends the wait');
});

test('a message of the person gets in, and the goal goes on with it', async () => {
	const chat = harness({ yields: () => true });
	chat.goals.start(KEY, 'x', 10);
	chat.step('bash');
	assert.strictEqual(chat.state.aborted, 1);
	assert.strictEqual(chat.goals.get(KEY)?.state, 'running');
	assert.strictEqual(await chat.settle(), undefined);
});

test('a failed answer, another continuation or no actions do not loop', async () => {
	const chat = harness();
	chat.goals.start(KEY, 'x', 10);
	assert.strictEqual(await chat.settle('error'), undefined);
	assert.strictEqual(await chat.settle('aborted'), undefined);
	assert.strictEqual(await chat.settle('completed', true), undefined);
	assert.strictEqual((await chat.settle()).continue, true);
	assert.strictEqual((await chat.settle()).continue, true);
	assert.strictEqual(await chat.settle(), undefined);
	assert.strictEqual(chat.goals.get(KEY)?.state, 'stuck');
	assert.ok(chat.goals.resume(KEY, 50));
	chat.goals.halt(KEY);
	assert.strictEqual(chat.goals.get(KEY)?.state, 'paused');
});

test('what the model needs from the person stops it', async () => {
	const chat = harness();
	chat.goals.start(KEY, 'x', 10);
	await chat.close({ status: 'needs_user', proof: 'the API key' });
	assert.strictEqual(chat.goals.get(KEY)?.state, 'needsYou');
	assert.strictEqual(await chat.settle(), undefined);
	const messages = [{ customType: 'picode-goal-context' }, { role: 'user' }];
	assert.strictEqual(chat.fire('context', { messages }).messages.length, 1);
	chat.goals.resume(KEY, 1);
	assert.strictEqual(chat.fire('context', { messages }), undefined);
});

test('the goal lives in the conversation and comes back paused', () => {
	const chat = harness();
	chat.goals.start(KEY, 'x', 10);
	chat.step('bash');
	assert.strictEqual(chat.entries.length, 1, 'steps are not written');
	chat.goals.halt(KEY);
	const saved = chat.entries.at(-1);
	assert.deepStrictEqual(saved, { text: 'x', step: 1, limit: 10, state: 'paused' });
	chat.goals.clear(KEY);
	assert.strictEqual(savedGoal(chat.entries.at(-1)), undefined, 'a stopped goal does not come back');
	const again = harness({ branch: [{ customType: 'picode-goal', data: { ...saved, state: 'running' } }] });
	assert.deepStrictEqual(again.goals.get(KEY), saved);
	assert.strictEqual(savedGoal({ text: 'x', step: 1, limit: 10, state: 'odd' }), undefined);
});

test('the tool has the name the instructions use', () => {
	const chat = harness();
	chat.goals.start(KEY, 'x', 10);
	assert.ok(chat.fire('before_agent_start').message.content.includes(GOAL_TOOL));
});

test('a yes to another guard counts only when it showed the same action', () => {
	const push = { kind: 'publish', what: 'git push origin main' } as const;
	assert.ok(previewShows('Allow guarded command?\nnpm test && git push  origin main', push));
	assert.ok(!previewShows('Allow guarded command?\ngit rebase main', push));
	assert.ok(!previewShows('Allow git push origin main?', push));
});

test('a goal is found in a conversation nobody opened yet, unless it was ended', () => {
	const line = (data: object) => JSON.stringify({ type: 'custom', customType: 'picode-goal', data });
	const goal = { text: 'x', step: 3, limit: 50, state: 'paused' } as const;
	const file = [line({ ...goal, step: 1 }), '{"type":"message"}', line(goal), ''].join('\n');
	assert.deepStrictEqual(goalOfTranscript(file), goal);
	assert.strictEqual(goalOfTranscript(`${file}${line({})}\n`), undefined);
	assert.strictEqual(goalOfTranscript(''), undefined);

	let kept: readonly string[] = [];
	const goals = new Goals([], ended => { kept = ended; });
	goals.restore(KEY, goal);
	goals.clear(KEY);
	const later = new Goals(kept);
	later.restore(KEY, goal);
	assert.strictEqual(later.get(KEY), undefined);
	later.restore('pi:/2', goal);
	assert.deepStrictEqual(later.get('pi:/2'), goal);
});
