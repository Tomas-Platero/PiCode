/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** A chat whose model fails goes on with a backup model, and one that lost the connection waits for it. */

import assert from 'assert';
import { test } from 'node:test';
import { backupModelRefs, ChatRecovery, chatRecoveryExtension, troubleOf, type ChatRecoveryOptions, type RecoveryNotice } from '../src/chat-recovery.ts';

const main = { provider: 'anthropic', id: 'main', baseUrl: 'https://main.example', contextWindow: 200_000, cost: { input: 3, output: 15 } };
const second = { provider: 'openai', id: 'second', baseUrl: 'https://second.example', contextWindow: 200_000, cost: { input: 5, output: 20 } };
const third = { provider: 'deepseek', id: 'third', baseUrl: 'https://third.example', contextWindow: 60_000, cost: { input: 1, output: 2 } };
const local = { provider: 'ollama', id: 'local', baseUrl: 'http://127.0.0.1:11434/v1', contextWindow: 200_000 };
const catalogue = [main, second, third, local];

function harness(options: Partial<ChatRecoveryOptions> & { tokens?: number; start?: typeof main | typeof local; refuses?: string[] } = {}) {
	const handlers = new Map<string, (event: any, ctx: any) => any>();
	const notices: RecoveryNotice[] = [];
	const slept: number[] = [];
	const state = { model: options.start ?? main as any, time: 1_000 };
	const recovery = new ChatRecovery(() => state.time);
	chatRecoveryExtension(recovery, {
		backups: () => ['openai/second', 'deepseek/third'],
		notify: notice => { notices.push(notice); },
		reachable: async () => true,
		sleep: async ms => { slept.push(ms); state.time += ms; },
		...options,
	}).factory({
		on: (event: string, handler: any) => { handlers.set(event, handler); return () => undefined; },
		setModel: async (model: any) => {
			if (options.refuses?.includes(model.id)) { return false; }
			state.model = model;
			return true;
		},
	} as any);
	const ctx = {
		get model() { return state.model; },
		modelRegistry: { find: (provider: string, id: string) => catalogue.find(model => model.provider === provider && model.id === id), isUsingOAuth: () => false },
		getContextUsage: () => ({ tokens: options.tokens ?? 1_000 }),
	};
	const fail = (errorMessage: string, outcome = 'error') => handlers.get('agent_before_settle')!({
		outcome,
		context: { contextMessages: [{ role: 'user' }, { role: 'assistant', stopReason: 'error', errorMessage, provider: state.model.provider, model: state.model.id }] },
	}, ctx);
	const begin = () => handlers.get('before_agent_start')!({}, ctx);
	return { recovery, notices, slept, state, fail, begin };
}

test('reads the list of backups, and ignores what is not a model', () => {
	assert.deepStrictEqual(backupModelRefs(['openai/a', '', 'x', 3, 'openai/a', 'openrouter/b/c']), ['openai/a', 'openrouter/b/c']);
	assert.deepStrictEqual(backupModelRefs('openai/a'), []);
});

test('tells a refusal, a broken provider and a lost connection from an error of the request itself', () => {
	assert.strictEqual(troubleOf('402: {"message":"Monthly cap reached"}'), 'refused');
	assert.strictEqual(troubleOf('429: too many requests'), 'refused');
	assert.strictEqual(troubleOf('529 {"type":"error","error":{"type":"overloaded_error"}}'), 'refused');
	assert.strictEqual(troubleOf('503 Service Unavailable'), 'refused');
	assert.strictEqual(troubleOf('Connection error.'), 'connection');
	assert.strictEqual(troubleOf('fetch failed'), 'connection');
	assert.strictEqual(troubleOf('400: messages.3: invalid image'), undefined);
	assert.strictEqual(troubleOf('prompt is too long: 250503 tokens > 200000 maximum'), undefined);
});

test('a refused model hands over to the first backup and the work goes on', async () => {
	const chat = harness();
	const result = await chat.fail('402: allowance used up');
	assert.strictEqual(result.continue, true);
	assert.strictEqual(result.entries[0].display, false);
	assert.strictEqual(chat.state.model, second);
	assert.deepStrictEqual(chat.notices.map(notice => notice.kind), ['switched']);
	assert.strictEqual((chat.notices[0] as any).pricier, true);
});

test('goes down the list, never repeats a model, and gives up when it ends', async () => {
	const chat = harness();
	await chat.fail('402: allowance');
	await chat.fail('402: allowance');
	assert.strictEqual(chat.state.model, third);
	assert.strictEqual(await chat.fail('402: allowance'), undefined);
	chat.begin();
	assert.strictEqual((await chat.fail('402: allowance')).continue, true, 'a new message may use the list again');
});

test('skips a backup the chat does not fit in, or that has no sign-in', async () => {
	assert.strictEqual(await harness({ backups: () => ['deepseek/third'], tokens: 90_000 }).fail('402: allowance'), undefined);
	const chat = harness({ refuses: ['second'] });
	await chat.fail('402: allowance');
	assert.strictEqual(chat.state.model, third);
});

test('does nothing without backups, after Stop, or for an error another model would repeat', async () => {
	assert.strictEqual(await harness({ backups: () => [] }).fail('402: allowance'), undefined);
	assert.strictEqual(await harness().fail('402: allowance', 'aborted'), undefined);
	assert.strictEqual(await harness().fail('400: invalid image'), undefined);
});

test('without a connection it waits, says so once, and goes on with the same model', async () => {
	let tries = 0;
	const chat = harness({ reachable: async () => ++tries > 6 });
	assert.strictEqual((await chat.fail('fetch failed')).continue, true);
	assert.strictEqual(chat.state.model, main);
	assert.ok(chat.slept.length > 0);
	assert.deepStrictEqual(chat.notices.map(notice => notice.kind), ['waiting', 'back']);
});

test('when only the main provider is down it uses a backup instead of waiting', async () => {
	const chat = harness({ reachable: async url => url !== main.baseUrl });
	await chat.fail('fetch failed');
	assert.strictEqual(chat.state.model, second);
	assert.deepStrictEqual(chat.slept, []);
});

test('a connection that keeps dropping with the provider reachable does not repeat for ever', async () => {
	const chat = harness({ backups: () => [] });
	for (let attempt = 0; attempt < 3; attempt++) {
		assert.strictEqual((await chat.fail('fetch failed')).continue, true);
	}
	assert.strictEqual(await chat.fail('fetch failed'), undefined);
});

test('Stop ends the wait at once', async () => {
	const chat: ReturnType<typeof harness> = harness({ reachable: async () => false, sleep: () => new Promise(() => undefined) });
	const pending = chat.fail('fetch failed');
	await new Promise(resolve => setTimeout(resolve, 5));
	chat.recovery.stop();
	assert.strictEqual(await pending, undefined);
});

test('the wait has an end, and a model on this computer is not waited for', async () => {
	const chat = harness({ reachable: async () => false });
	assert.strictEqual(await chat.fail('fetch failed'), undefined);
	assert.ok(chat.slept.reduce((sum, ms) => sum + ms, 0) >= 6 * 3_600_000);
	const own = harness({ start: local, backups: () => [], reachable: async () => false });
	assert.strictEqual(await own.fail('fetch failed'), undefined);
	assert.deepStrictEqual(own.slept, []);
});

test('the next messages stay on the backup for a while, then the chosen model comes back', async () => {
	const chat = harness();
	await chat.fail('402: allowance');
	assert.strictEqual(chat.recovery.standIn('anthropic/main', 'openai/second'), true);
	assert.strictEqual(chat.recovery.standIn('google/other', 'openai/second'), false, 'another model picked by hand wins');
	assert.strictEqual(chat.recovery.returningTo('anthropic/main'), true);
	chat.state.time += 11 * 60_000;
	assert.strictEqual(chat.recovery.standIn('anthropic/main', 'openai/second'), false);
	assert.strictEqual(chat.recovery.returningTo('anthropic/main'), true);
});
