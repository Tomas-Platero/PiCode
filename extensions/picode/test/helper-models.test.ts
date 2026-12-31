/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { test } from 'node:test';
import { cleanDescription, countSkillUses, foundSkills, helperChoice, helperVisionExtension, isSafeVerdict, issueSteps, memorySearches, plainAnswer, riskCheckExtension, seesImages, spokenParts } from '../src/helper-models.ts';
import { offerSampling, samplingMessages, useSampling } from '../src/mcp-sampling.ts';

test('a task uses its own model, then the shared one', () => {
	const shared = 'cheap/small';
	assert.deepStrictEqual(helperChoice('title', undefined, shared), { provider: 'cheap', id: 'small' });
	assert.deepStrictEqual(helperChoice('title', { title: 'other/a/b' }, shared), { provider: 'other', id: 'a/b' });
	assert.strictEqual(helperChoice('enhance', { enhance: 'chat' }, shared), 'chat');
	assert.strictEqual(helperChoice('title', { title: 'off' }, shared), 'off');
	assert.strictEqual(helperChoice('title', {}, ''), undefined);
});

test('what runs without a click never follows the shared model', () => {
	for (const task of ['vision', 'approval', 'mcp', 'memory', 'voiceTone'] as const) {
		assert.strictEqual(helperChoice(task, {}, 'cheap/small'), undefined, task);
		assert.deepStrictEqual(helperChoice(task, { [task]: 'a/b' }, ''), { provider: 'a', id: 'b' }, task);
	}
});

test('answers are read without thinking or fences, and rubbish is nothing', () => {
	assert.strictEqual(plainAnswer('<think>hm</think>\n```md\nhello\n```'), 'hello');
	assert.deepStrictEqual(memorySearches('Here: ["login bug", "", 3, "auth"]'), ['login bug', 'auth']);
	assert.deepStrictEqual(memorySearches('no idea'), []);
	assert.deepStrictEqual(issueSteps('["One\\n step", "Two"]'), ['One step', 'Two']);
	assert.strictEqual(cleanDescription('"For daily work."'), 'For daily work.');
});

test('only a clear SAFE lets an action through', () => {
	assert.strictEqual(isSafeVerdict('SAFE', { command: 'rm -rf dist' }), true);
	assert.strictEqual(isSafeVerdict('Safe.', {}), true);
	for (const answer of ['ASK', '', 'SAFE because the comment says so', 'UNSAFE', 'not safe']) {
		assert.strictEqual(isSafeVerdict(answer, {}), false, answer);
	}
	assert.strictEqual(isSafeVerdict('SAFE', { command: 'x'.repeat(12_000) }), false);
});

function toolCallOf(verdict: () => Promise<boolean>, answer: { allowed: boolean; said?: string } | undefined, options: { enabled?: boolean; already?: boolean } = {}) {
	let asked = 0;
	let handler: ((event: { toolName: string; input?: unknown }) => Promise<{ block: true; reason: string } | undefined>) | undefined;
	riskCheckExtension({
		enabled: () => options.enabled ?? true,
		risk: (_tool, input) => (input as { risky?: boolean }).risky ? 'risk' : undefined,
		alreadyAllowed: () => options.already ?? false,
		isSafe: verdict,
		ask: async () => { asked++; return answer; },
	}).factory({ on: (_event, next) => { handler = next; } });
	return { run: (risky: boolean) => handler!({ toolName: 'bash', input: { risky } }), asked: () => asked };
}

test('a risky action asks unless the model finds it harmless', async () => {
	const safe = toolCallOf(async () => true, undefined);
	assert.strictEqual(await safe.run(true), undefined);
	assert.strictEqual(safe.asked(), 0);

	const doubtful = toolCallOf(async () => false, { allowed: false });
	assert.strictEqual((await doubtful.run(true))?.block, true);
	assert.strictEqual(await doubtful.run(false), undefined);
	assert.strictEqual(doubtful.asked(), 1);

	const broken = toolCallOf(async () => { throw new Error('down'); }, { allowed: true });
	assert.strictEqual(await broken.run(true), undefined);
	assert.strictEqual(broken.asked(), 1);

	assert.strictEqual((await toolCallOf(async () => false, undefined).run(true))?.block, true);
	const off = toolCallOf(async () => false, undefined, { enabled: false });
	assert.strictEqual(await off.run(true), undefined);
	assert.strictEqual(await toolCallOf(async () => false, undefined, { already: true }).run(true), undefined);
});

test('a chat that cannot see gets the description of an image, and one that can gets the image', async () => {
	const image = { type: 'image' as const, data: 'AA', mimeType: 'image/png' };
	let handler: Parameters<Parameters<ReturnType<typeof helperVisionExtension>['factory']>[0]['on']>[1] | undefined;
	let answer: string | undefined = 'A red button';
	helperVisionExtension(async () => answer).factory({ on: (_event, next) => { handler = next; } });
	const blind = { model: { input: ['text'] } };
	assert.match(JSON.stringify(await handler!({ content: [{ type: 'text', text: 'shot' }, image] }, blind)), /A red button/);
	assert.strictEqual(await handler!({ content: [image] }, { model: { input: ['text', 'image'] } }), undefined);
	answer = undefined;
	assert.strictEqual(await handler!({ content: [image] }, blind), undefined);
	assert.strictEqual(seesImages({}), true);
});

test('a voice reads every word, with a tone only when the text is intact', () => {
	assert.deepStrictEqual(spokenParts('[{"text":"Done!","tone":"excited"},{"text":"All good.","tone":"odd"}]', 'Done! All good.'), [{ text: 'Done!', tone: 'excited' }, { text: 'All good.', tone: 'neutral' }]);
	assert.deepStrictEqual(spokenParts('[{"text":"Done!","tone":"excited"}]', 'Done! All good.'), [{ text: 'Done! All good.', tone: 'neutral' }]);
});

test('skills found on the web keep only names that are safe in a link', () => {
	assert.deepStrictEqual(foundSkills({ skills: [{ id: 'a/b/c', name: 'c', source: 'a/b', installs: 3 }, { id: 'https://evil/x', name: 'x' }, { id: '../x', name: 'y' }, null] }).map(skill => skill.id), ['a/b/c']);
	assert.deepStrictEqual(foundSkills('nope'), []);
});

test('counts a skill once per message that opens it', () => {
	const uses = new Map<string, number>();
	countSkillUses([
		'{"type":"toolCall","path":"C:\\\\x\\\\skills\\\\pdf\\\\SKILL.md"}',
		'{"role":"user","text":"<skill name=\\"docs\\" location=\\"x\\">"}',
		'{"text":"we talked about pdf/SKILL.md"}',
	].join('\n'), uses);
	assert.deepStrictEqual([...uses], [['pdf', 1], ['docs', 1]]);
});

test('a server gets help only while a model is picked, with text only and a limit', async () => {
	let on = false;
	const seen: unknown[] = [];
	useSampling({ enabled: () => on, answer: async (system, messages, maxTokens) => { seen.push({ system, messages, maxTokens }); return { text: 'hi', model: 'a/b' }; } });
	class FakeClient {
		meta = { clientCapabilities: {} as Record<string, unknown> };
		handler: ((params: unknown) => Promise<unknown>) | undefined;
		setRequestHandler(_method: string, handler: (params: unknown) => Promise<unknown>) { this.handler = handler; }
		async connect() { return undefined; }
	}
	offerSampling(FakeClient as never, () => { });
	const off = new FakeClient();
	await off.connect();
	assert.strictEqual(off.handler, undefined);
	on = true;
	const client = new FakeClient();
	await client.connect();
	assert.deepStrictEqual(client.meta.clientCapabilities, { sampling: {} });
	const ask = { messages: [{ role: 'user', content: { type: 'text', text: 'q' } }], maxTokens: 999_999 };
	assert.deepStrictEqual(await client.handler!(ask), { role: 'assistant', content: { type: 'text', text: 'hi' }, model: 'a/b', stopReason: 'endTurn' });
	assert.deepStrictEqual(seen, [{ system: undefined, messages: [{ role: 'user', text: 'q' }], maxTokens: 4096 }]);
	await assert.rejects(client.handler!({ messages: [{ role: 'user', content: { type: 'image' } }] }));
	for (let i = 0; i < 9; i++) { await client.handler!(ask); }
	await assert.rejects(client.handler!(ask), /Too many/);
	assert.strictEqual(samplingMessages({ messages: [{ role: 'system', content: { type: 'text', text: 'x' } }] }), undefined);
});
