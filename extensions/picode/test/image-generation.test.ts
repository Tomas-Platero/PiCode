/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/**
 * Image generation: the tool shows only with a ChatGPT (openai-codex) model, asks the Codex
 * endpoint for the image tool with pi's sign-in, never sets the service tier, and saves the image
 * inside the profile unless the user names a folder.
 *
 * `image-generation.ts` has no `vscode` import, so `node --test` runs it directly.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { IMAGE_TOOL, imageGenerationExtension, imageOfStream, responsesUrl, usageOfStream, type ImageGenerationPi, type ImageModel, type ImageToolContext } from '../src/image-generation.ts';

const CODEX: ImageModel = { provider: 'openai-codex', id: 'gpt-6.1-terra', api: 'openai-codex-responses', baseUrl: 'https://chatgpt.com/backend-api' };
const OTHER: ImageModel = { provider: 'anthropic', id: 'claude', baseUrl: 'https://api.anthropic.com' };
// A PNG signature followed by filler, base64 encoded.
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]).toString('base64');
const TOKEN = `x.${Buffer.from(JSON.stringify({ 'https://api.openai.com/auth': { chatgpt_account_id: 'acct-1' } })).toString('base64url')}.y`;

type Handler = (event: never, ctx: never) => unknown;

function setup(answer: { status?: number; body: string }) {
	const handlers = new Map<string, Handler>();
	let tool: Parameters<ImageGenerationPi['registerTool']>[0] | undefined;
	let active = ['read', 'bash'];
	const requests: { url: string; init: RequestInit }[] = [];
	const usages: unknown[] = [];
	const pi = {
		appendUsage: (record: unknown) => { usages.push(record); },
		on: (event: string, handler: Handler) => { handlers.set(event, handler); },
		getActiveTools: () => [...active],
		setActiveTools: (names: string[]) => { active = names; },
		registerTool: (definition: typeof tool) => { tool = definition; },
	} as unknown as ImageGenerationPi;
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'picode-images-'));
	const fakeFetch = (async (url: string, init: RequestInit) => {
		requests.push({ url, init });
		return new Response(answer.body, { status: answer.status ?? 200 });
	}) as unknown as typeof fetch;
	imageGenerationExtension({ imagesDir: path.join(dir, 'profile-images'), fetch: fakeFetch, now: () => 42 }).factory(pi);
	const ctx: ImageToolContext = {
		cwd: dir,
		model: CODEX,
		modelRegistry: { getApiKeyAndHeaders: async () => ({ ok: true, apiKey: TOKEN }) },
	};
	return { handlers, tool: () => tool!, active: () => active, requests, usages, dir, ctx };
}

const imageStream = `event: response.output_item.done\ndata: ${JSON.stringify({ type: 'response.output_item.done', item: { type: 'image_generation_call', result: PNG } })}\n\n`;

test('the tool is offered only while a ChatGPT model is selected', () => {
	const t = setup({ body: imageStream });
	(t.handlers.get('session_start') as Function)({}, { model: CODEX });
	assert.ok(t.active().includes(IMAGE_TOOL));
	(t.handlers.get('model_select') as Function)({ model: OTHER });
	assert.ok(!t.active().includes(IMAGE_TOOL));
	assert.deepEqual(t.active(), ['read', 'bash']);
});

test('generates through the Codex endpoint with the sign-in, and saves inside the profile', async () => {
	const t = setup({ body: imageStream });
	const result = await t.tool().execute('call-1', { prompt: 'a red fox', size: '1536x1024' }, undefined, undefined, t.ctx);
	assert.equal(t.requests.length, 1);
	assert.equal(t.requests[0].url, 'https://chatgpt.com/backend-api/codex/responses');
	const headers = t.requests[0].init.headers as Headers;
	assert.equal(headers.get('authorization'), `Bearer ${TOKEN}`);
	assert.equal(headers.get('chatgpt-account-id'), 'acct-1');
	const body = JSON.parse(t.requests[0].init.body as string);
	assert.deepEqual(body.tools, [{ type: 'image_generation', size: '1536x1024' }]);
	assert.equal('service_tier' in body, false);
	const file = path.join(t.dir, 'profile-images', 'image-42.png');
	assert.deepEqual(result.details, { file, size: '1536x1024' });
	assert.equal(fs.readFileSync(file).toString('base64'), PNG);
	assert.deepEqual(result.content[1], { type: 'image', data: PNG, mimeType: 'image/png' });
	assert.equal(result.content[0].type === 'text' && result.content[0].text, `Image saved to ${file}`);
});

test('a folder the user names is relative to the project', async () => {
	const t = setup({ body: imageStream });
	const result = await t.tool().execute('call-1', { prompt: 'a fox', folder: 'assets' }, undefined, undefined, t.ctx);
	assert.equal(result.details.file, path.join(t.dir, 'assets', 'image-42.png'));
});

test('attached images go along as references', async () => {
	const t = setup({ body: imageStream });
	(t.handlers.get('before_agent_start') as Function)({ images: [{ data: PNG, mimeType: 'image/png' }] });
	await t.tool().execute('call-1', { prompt: 'make it blue' }, undefined, undefined, t.ctx);
	const content = JSON.parse(t.requests[0].init.body as string).input[0].content;
	assert.equal(content[1].image_url, `data:image/png;base64,${PNG}`);
});

test('without a ChatGPT model, nothing is sent', async () => {
	const t = setup({ body: imageStream });
	const result = await t.tool().execute('call-1', { prompt: 'a fox' }, undefined, undefined, { ...t.ctx, model: OTHER });
	assert.equal(t.requests.length, 0);
	assert.equal(result.details.file, undefined);
});

test('a refusal from ChatGPT is reported and nothing is saved', async () => {
	const t = setup({ status: 429, body: 'usage limit reached' });
	const result = await t.tool().execute('call-1', { prompt: 'a fox' }, undefined, undefined, t.ctx);
	assert.match(result.content[0].type === 'text' ? result.content[0].text : '', /429.*usage limit reached/);
	assert.equal(fs.existsSync(path.join(t.dir, 'profile-images')), false);
});

test('the stream reader finds the image or the reason', () => {
	assert.deepEqual(imageOfStream(imageStream), { data: PNG });
	const done = `data: ${JSON.stringify({ type: 'response.completed', response: { output: [{ type: 'image_generation_call', result: PNG }] } })}\n\n`;
	assert.deepEqual(imageOfStream(done), { data: PNG });
	const failedStream = `data: ${JSON.stringify({ type: 'response.failed', response: { error: { code: 'content_policy', message: 'blocked' } } })}\n\n`;
	assert.deepEqual(imageOfStream(failedStream), { error: 'content_policy: blocked' });
});

test('the endpoint follows pi', () => {
	assert.equal(responsesUrl('https://chatgpt.com/backend-api/'), 'https://chatgpt.com/backend-api/codex/responses');
	assert.equal(responsesUrl('https://x/codex'), 'https://x/codex/responses');
	assert.equal(responsesUrl('https://x/codex/responses'), 'https://x/codex/responses');
});

test('the image tokens go into the session usage, at no cost on the plan', async () => {
	const completed = `data: ${JSON.stringify({ type: 'response.completed', response: { usage: { input_tokens: 120, input_tokens_details: { cached_tokens: 20 }, output_tokens: 300 } } })}\n\n`;
	const t = setup({ body: imageStream + completed });
	await t.tool().execute('call-1', { prompt: 'a fox' }, undefined, undefined, t.ctx);
	assert.deepEqual(t.usages, [{
		kind: 'image', provider: 'openai-codex', model: 'gpt-6.1-terra', note: 'Image',
		usage: { input: 100, output: 300, cacheRead: 20, cacheWrite: 0, totalTokens: 420, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
	}]);
});

test('an answer that does not say what it took records nothing', async () => {
	const t = setup({ body: imageStream });
	await t.tool().execute('call-1', { prompt: 'a fox' }, undefined, undefined, t.ctx);
	assert.deepEqual(t.usages, []);
	assert.equal(usageOfStream('data: [DONE]\n\n'), undefined);
});
