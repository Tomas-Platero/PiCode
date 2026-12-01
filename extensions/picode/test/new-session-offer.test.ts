/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/**
 * New session offers: the card only shows for a later message, with the setting on and once per
 * message; "New session" starts a chat with the brief, "Do it here" carries on in place.
 *
 * `new-session-offer.ts` has no `vscode` import, so `node --test` runs it directly.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	DO_IT_HERE_CHOICE, NEW_SESSION_CHOICE, PROPOSE_NEW_SESSION_TOOL, briefMessage, newSessionOfferExtension, offerBlock, offerTitle,
	userMessageCount, type NewSessionOfferHooks, type NewSessionOfferPi,
} from '../src/new-session-offer.ts';

type Handler = (event: never) => unknown;
type Tool = Parameters<NewSessionOfferPi['registerTool']>[0];

function fakePi() {
	const handlers = new Map<string, Handler>();
	let tool: Tool | undefined;
	const pi = {
		on: (event: string, handler: Handler) => { handlers.set(event, handler); },
		registerTool: (definition: Tool) => { tool = definition; },
	} as unknown as NewSessionOfferPi;
	return { pi, handlers, tool: () => tool! };
}

const user = { type: 'message', message: { role: 'user' } };
const assistant = { type: 'message', message: { role: 'assistant' } };
const laterTurn = [user, assistant, user];

function setup(overrides: Partial<NewSessionOfferHooks> = {}) {
	const started: { title: string; brief: string }[] = [];
	const hooks: NewSessionOfferHooks = {
		enabled: () => true,
		start: async (title, brief) => { started.push({ title, brief }); return 'vscode-chat-session://local/new'; },
		...overrides,
	};
	const fake = fakePi();
	newSessionOfferExtension(hooks).factory(fake.pi);
	return { ...fake, started };
}

function ctx(answer: string | undefined, entries: unknown[] = laterTurn) {
	const asked: { title: string; options: string[] }[] = [];
	return {
		asked,
		value: {
			hasUI: true,
			sessionManager: { getBranch: () => entries },
			ui: { select: async (title: string, options: string[]) => { asked.push({ title, options }); return answer; } },
		},
	};
}

const params = { title: 'Fix the login page', brief: 'The login button does nothing. Fix it in src/login.ts.' };

test('the tool is registered under its name', () => {
	const { tool } = setup();
	assert.equal(tool().name, PROPOSE_NEW_SESSION_TOOL);
	assert.match(tool().description, /When unsure, do not call it/);
});

test('titles are one short line', () => {
	assert.equal(offerTitle('  Fix\n the   login '), 'Fix the login');
	assert.equal(offerTitle(''), 'New task');
	assert.equal(offerTitle(42), 'New task');
	assert.equal(offerTitle('x'.repeat(100)).length, 60);
});

test('user messages are counted from pi entries', () => {
	assert.equal(userMessageCount(laterTurn), 2);
	assert.equal(userMessageCount([{ type: 'model_change' }, assistant, null]), 0);
	assert.equal(userMessageCount(undefined), 0);
});

test('the offer is blocked when off, on the first message and when already asked', () => {
	assert.equal(offerBlock({ enabled: true, userMessages: 2, askedThisTurn: false }), undefined);
	assert.match(offerBlock({ enabled: false, userMessages: 2, askedThisTurn: false })!, /turned off/);
	assert.match(offerBlock({ enabled: true, userMessages: 1, askedThisTurn: false })!, /first request/);
	assert.match(offerBlock({ enabled: true, userMessages: 3, askedThisTurn: true })!, /already asked/);
});

test('the brief carries its title unless it already has a heading', () => {
	assert.equal(briefMessage('Fix login', 'Do it.'), 'Fix login\n\nDo it.');
	assert.equal(briefMessage('Fix login', '# Fix\nDo it.'), '# Fix\nDo it.');
});

test('"New session" starts a chat with the brief and tells pi to stop here', async () => {
	const { tool, started } = setup();
	const c = ctx(NEW_SESSION_CHOICE);
	const result = await tool().execute('1', params, undefined, undefined, c.value);
	assert.deepEqual(c.asked[0].options, [NEW_SESSION_CHOICE, DO_IT_HERE_CHOICE]);
	assert.match(c.asked[0].title, /Fix the login page/);
	assert.equal(started.length, 1);
	assert.equal(started[0].brief, `Fix the login page\n\n${params.brief}`);
	assert.deepEqual(result.details, { title: 'Fix the login page', outcome: 'new', session: 'vscode-chat-session://local/new' });
	assert.match(result.content[0].text, /Do not do the task here/);
});

test('"Do it here" carries on in this conversation without starting anything', async () => {
	const { tool, started } = setup();
	const result = await tool().execute('1', params, undefined, undefined, ctx(DO_IT_HERE_CHOICE).value);
	assert.equal(started.length, 0);
	assert.equal(result.details.outcome, 'here');
	assert.match(result.content[0].text, /Do the task here/);
});

test('with the setting off, nothing is asked and the task stays here', async () => {
	const { tool, started } = setup({ enabled: () => false });
	const c = ctx(NEW_SESSION_CHOICE);
	const result = await tool().execute('1', params, undefined, undefined, c.value);
	assert.equal(c.asked.length, 0);
	assert.equal(started.length, 0);
	assert.equal(result.details.outcome, 'skipped');
});

test('the first message of a conversation is never offered elsewhere', async () => {
	const { tool } = setup();
	const c = ctx(NEW_SESSION_CHOICE, [user]);
	const result = await tool().execute('1', params, undefined, undefined, c.value);
	assert.equal(c.asked.length, 0);
	assert.equal(result.details.outcome, 'skipped');
});

test('one question per message: a new message allows another', async () => {
	const { tool, handlers } = setup();
	await tool().execute('1', params, undefined, undefined, ctx(DO_IT_HERE_CHOICE).value);
	const again = ctx(NEW_SESSION_CHOICE);
	assert.equal((await tool().execute('2', params, undefined, undefined, again.value)).details.outcome, 'skipped');
	assert.equal(again.asked.length, 0);
	(handlers.get('before_agent_start') as (event: { messageType?: string }) => unknown)({ messageType: 'user' });
	assert.equal((await tool().execute('3', params, undefined, undefined, again.value)).details.outcome, 'new');
});

test('a new session that cannot start keeps the task here', async () => {
	const { tool } = setup({ start: async () => undefined });
	const result = await tool().execute('1', params, undefined, undefined, ctx(NEW_SESSION_CHOICE).value);
	assert.equal(result.details.outcome, 'here');
	assert.match(result.content[0].text, /could not be started/);
});

test('an empty brief or no chat to ask in never starts a session', async () => {
	const { tool, started } = setup();
	assert.equal((await tool().execute('1', { title: 'x', brief: ' ' }, undefined, undefined, ctx(NEW_SESSION_CHOICE).value)).details.outcome, 'skipped');
	assert.equal((await tool().execute('2', params, undefined, undefined, { hasUI: false })).details.outcome, 'skipped');
	assert.equal(started.length, 0);
});

test('a written answer stays here and is passed to pi', async () => {
	const { tool, started } = setup();
	const result = await tool().execute('1', params, undefined, undefined, ctx('later, finish this first').value);
	assert.equal(started.length, 0);
	assert.equal(result.details.outcome, 'here');
	assert.match(result.content[0].text, /later, finish this first/);
});
