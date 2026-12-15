/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/**
 * Plan mode: nothing is written while planning, the plan is saved beside its conversation inside
 * the profile, and approving turns the mode off.
 *
 * `plan-mode.ts` has no `vscode` import, so `node --test` runs it directly.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import {
	APPROVE_CHOICE, EXIT_PLAN_TOOL, KEEP_PLANNING_CHOICE, PLAN_CONTEXT_TYPE, PRESENT_PLAN_TOOL, existingPlan, isPlanning, isReadOnlyCommand,
	planDocument, planFileName, planFolderOf, planModeBlock, planModeExtension, setPlanning, type PlanModePi,
} from '../src/plan-mode.ts';

type Handler = (event: never) => unknown;

/** A pi stand-in that records what the extension registers. */
function fakePi() {
	const handlers = new Map<string, Handler>();
	let tool: Parameters<PlanModePi['registerTool']>[0] | undefined;
	const pi = {
		on: (event: string, handler: Handler) => { handlers.set(event, handler); },
		registerTool: (definition: Parameters<PlanModePi['registerTool']>[0]) => { tool = definition; },
	} as unknown as PlanModePi;
	return { pi, handlers, tool: () => tool! };
}

function scratch(): string {
	return fs.mkdtempSync(path.join(os.tmpdir(), 'picode-plan-'));
}

test('read-only commands pass and anything that writes is refused', () => {
	assert.equal(isReadOnlyCommand('git status'), true);
	assert.equal(isReadOnlyCommand('cat src/a.ts | grep foo'), true);
	assert.equal(isReadOnlyCommand('ls -la'), true);
	assert.equal(isReadOnlyCommand('rm -rf out'), false);
	assert.equal(isReadOnlyCommand('echo hi > a.txt'), false);
	assert.equal(isReadOnlyCommand('git commit -m x'), false);
	assert.equal(isReadOnlyCommand('ls; npm test'), false);
	assert.equal(isReadOnlyCommand('npm install'), false);
	assert.equal(isReadOnlyCommand('node build.js'), false);
});

test('while planning, edit and write are blocked and bash only reads', () => {
	assert.match(planModeBlock('edit', {})!, /Plan mode is on/);
	assert.match(planModeBlock('write', {})!, /Plan mode is on/);
	assert.match(planModeBlock('bash', { command: 'rm a' })!, /rm a/);
	assert.equal(planModeBlock('bash', { command: 'git diff' }), undefined);
	assert.equal(planModeBlock('read', { path: 'a' }), undefined);
	assert.equal(planModeBlock(PRESENT_PLAN_TOOL, {}), undefined);
});

test('the extension blocks only while the chat is planning', () => {
	const { pi, handlers } = fakePi();
	planModeExtension('chat-a', { plansDir: scratch(), open: () => {} }).factory(pi);
	const toolCall = handlers.get('tool_call')! as (event: { toolName: string; input: unknown }) => unknown;
	assert.equal(toolCall({ toolName: 'edit', input: {} }), undefined);
	setPlanning('chat-a', true);
	assert.deepEqual(toolCall({ toolName: 'edit', input: {} }), { block: true, reason: planModeBlock('edit', {}) });
	setPlanning('chat-a', false);
	assert.equal(toolCall({ toolName: 'edit', input: {} }), undefined);
});

test('the planning instruction is added to user prompts and dropped once the mode is off', () => {
	const { pi, handlers } = fakePi();
	planModeExtension('chat-b', { plansDir: scratch(), open: () => {} }).factory(pi);
	const start = handlers.get('before_agent_start')! as (event: { messageType?: string }) => { message: { customType: string } } | undefined;
	const context = handlers.get('context')! as (event: { messages: unknown[] }) => { messages: unknown[] } | undefined;
	assert.equal(start({ messageType: 'user' }), undefined);
	setPlanning('chat-b', true);
	assert.equal(start({ messageType: 'user' })!.message.customType, PLAN_CONTEXT_TYPE);
	assert.equal(start({ messageType: 'custom' }), undefined);
	const messages = [{ role: 'user' }, { customType: PLAN_CONTEXT_TYPE }];
	assert.equal(context({ messages }), undefined);
	setPlanning('chat-b', false);
	assert.deepEqual(context({ messages })!.messages, [{ role: 'user' }]);
});

test('present_plan saves the plan in the plans folder, opens it, and approving ends plan mode', async () => {
	const dir = scratch();
	const opened: string[] = [];
	const { pi, tool } = fakePi();
	planModeExtension('chat-c', { plansDir: dir, open: file => { opened.push(file); } }).factory(pi);
	setPlanning('chat-c', true);
	const ctx = { sessionManager: { getSessionId: () => 'abc-123' }, ui: { select: async () => APPROVE_CHOICE } };
	const result = await tool().execute('t1', { title: 'Add login', plan: '1. Do it' }, undefined, undefined, ctx);
	const file = path.join(dir, 'abc-123', 'Add login.md');
	assert.deepEqual(opened, [file]);
	assert.equal(fs.readFileSync(file, 'utf8'), '# Add login\n\n1. Do it\n');
	assert.deepEqual(result.details, { file, title: 'Add login', approved: true });
	assert.equal(isPlanning('chat-c'), false);
	assert.equal(existingPlan(dir, 'abc-123'), file);
});

test('keeping on planning leaves the mode on and the next plan replaces the saved one', async () => {
	const dir = scratch();
	const { pi, tool } = fakePi();
	planModeExtension('chat-d', { plansDir: dir, open: () => {} }).factory(pi);
	setPlanning('chat-d', true);
	const ctx = { sessionManager: { getSessionId: () => 's1' }, ui: { select: async () => KEEP_PLANNING_CHOICE } };
	await tool().execute('t1', { title: 'First', plan: 'one' }, undefined, undefined, ctx);
	const result = await tool().execute('t2', { title: 'Second', plan: 'two' }, undefined, undefined, ctx);
	assert.equal((result.details as { approved: boolean }).approved, false);
	assert.equal(isPlanning('chat-d'), true);
	assert.equal(fs.readFileSync(existingPlan(dir, 's1')!, 'utf8'), '# Second\n\ntwo\n');
	assert.deepEqual(fs.readdirSync(path.join(dir, 's1')), ['Second.md'], 'the new plan replaces the old one');
	setPlanning('chat-d', false);
});

test('an empty plan is refused and nothing is saved', async () => {
	const dir = scratch();
	const { pi, tool } = fakePi();
	planModeExtension('chat-e', { plansDir: dir, open: () => {} }).factory(pi);
	const result = await tool().execute('t1', { title: 'x', plan: '  ' }, undefined, undefined, { sessionManager: { getSessionId: () => 's2' } });
	assert.match(result.content[0].text, /empty/);
	assert.equal(existingPlan(dir, 's2'), undefined);
});

test('present_plan names the reason when it cannot save the plan', async () => {
	const dir = scratch();
	const { pi, tool } = fakePi();
	planModeExtension('chat-no-session', { plansDir: dir, open: () => {} }).factory(pi);
	setPlanning('chat-no-session', true);
	// No `sessionManager` in the tool context: there is no id to file the plan under.
	const result = await tool().execute('t1', { title: 'T', plan: 'p' }, undefined, undefined, {});
	const details = result.details as { file?: string; saveError?: string };
	assert.equal(details.file, undefined);
	assert.equal(details.saveError, 'no session id to file the plan under');
	setPlanning('chat-no-session', false);
});

test('a plan file never leaves the plans folder', () => {
	const dir = path.join(os.tmpdir(), 'plans');
	assert.equal(path.dirname(planFolderOf(dir, '../../evil')!), dir);
	assert.equal(planFolderOf(dir, '..'), undefined);
	assert.equal(planFileName('a/b: c?'), 'a b c.md');
	assert.equal(planFileName('x\\y'), 'x y.md');
	assert.equal(planFileName('   '), 'Plan.md');
	assert.equal(planDocument('T', '# Own heading\nbody'), '# Own heading\nbody\n');
});

test('a written approval lets the model leave plan mode, and only then', async () => {
	const dir = scratch();
	const { pi, handlers } = fakePi();
	const tools: Record<string, Parameters<PlanModePi['registerTool']>[0]> = {};
	(pi as unknown as { registerTool: (t: Parameters<PlanModePi['registerTool']>[0]) => void }).registerTool = t => { tools[t.name] = t; };
	planModeExtension('chat-f', { plansDir: dir, open: () => {} }).factory(pi);
	assert.ok(handlers.size > 0);
	setPlanning('chat-f', true);
	const early = await tools[EXIT_PLAN_TOOL].execute('t0', {}, undefined, undefined, {});
	assert.equal((early.details as { approved: boolean }).approved, false);
	assert.equal(isPlanning('chat-f'), true);
	const ctx = { sessionManager: { getSessionId: () => 's3' }, ui: { select: async () => 'claro' } };
	const answer = await tools[PRESENT_PLAN_TOOL].execute('t1', { title: 'T', plan: 'p' }, undefined, undefined, ctx);
	assert.match(answer.content[0].text, /"claro"/);
	assert.equal(isPlanning('chat-f'), true);
	const exit = await tools[EXIT_PLAN_TOOL].execute('t2', {}, undefined, undefined, {});
	assert.equal((exit.details as { approved: boolean }).approved, true);
	assert.equal(isPlanning('chat-f'), false);
});
