/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/** Private sign-ins: what opens, when nothing does, and what pi is told (`sign-in.ts`). */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_SIGN_IN_LABELS, SIGN_IN_TOOL, signInExtension, type SignInHooks, type SignInPi } from '../src/sign-in.ts';

type Tool = Parameters<SignInPi['registerTool']>[0];

function setup(answer: string | undefined, overrides: Partial<SignInHooks> = {}) {
	const asked: string[] = [];
	const opened: [string, string][] = [];
	let tool: Tool | undefined;
	signInExtension({
		target: async () => ({ origin: 'https://github.com', name: 'github.com' }),
		ask: async title => { asked.push(title); return answer; },
		isInFront: async () => true,
		signIn: async (pageId, origin) => { opened.push([pageId, origin]); return 'done'; },
		cancel: () => { },
		...overrides,
	}).factory({ registerTool: definition => { tool = definition; } });
	return { asked, opened, run: (params: unknown = { pageId: 'p1' }, signal?: AbortSignal) => tool!.execute('id', params, signal), tool: () => tool! };
}

const { signIn, notNow } = DEFAULT_SIGN_IN_LABELS;

test('the card names the website the editor read, and Sign in opens that one', async () => {
	const { asked, opened, run, tool } = setup(signIn);
	const { details } = await run();
	assert.equal(tool().name, SIGN_IN_TOOL);
	assert.match(asked[0], /github\.com/);
	assert.deepEqual(opened, [['p1', 'https://github.com']]);
	assert.deepEqual(details, { outcome: 'done', website: 'github.com' });
});

for (const [name, answer, outcome] of [['Not now', notNow, 'declined'], ['no answer', undefined, 'declined'], ['a written answer', 'my password is 1234', 'answered']] as const) {
	test(`${name} opens nothing`, async () => {
		const { opened, run } = setup(answer);
		assert.equal((await run()).details.outcome, outcome);
		assert.deepEqual(opened, []);
	});
}

test('nothing opens when the user is not at the computer', async () => {
	const { opened, run } = setup(signIn, { isInFront: async () => false });
	assert.equal((await run()).details.outcome, 'away');
	assert.deepEqual(opened, []);
});

test('without a website in the page there is no card', async () => {
	const { asked, run } = setup(signIn, { target: async () => undefined });
	assert.equal((await run()).details.outcome, 'unavailable');
	assert.equal((await run({})).details.outcome, 'unavailable');
	assert.deepEqual(asked, []);
});

test('stopping the turn closes the private tab', async () => {
	const controller = new AbortController();
	let finish: (outcome: 'closed') => void = () => { };
	const { run } = setup(signIn, { signIn: () => new Promise(resolve => { finish = resolve; queueMicrotask(() => controller.abort()); }), cancel: () => finish('closed') });
	assert.equal((await run({ pageId: 'p1' }, controller.signal)).details.outcome, 'closed');
});

test('a turn stopped while the card was up opens nothing', async () => {
	const controller = new AbortController();
	const { opened, run } = setup(signIn, { ask: async () => { controller.abort(); return signIn; } });
	await run({ pageId: 'p1' }, controller.signal);
	assert.deepEqual(opened, []);
});

test('a window that cannot say whether it is in front opens nothing', async () => {
	const { opened, run } = setup('Sign in', { isInFront: async () => { throw new Error('no window'); } });
	const outcome = await run();
	assert.equal(opened.length, 0);
	assert.match(JSON.stringify(outcome), /not at this computer/);
});
