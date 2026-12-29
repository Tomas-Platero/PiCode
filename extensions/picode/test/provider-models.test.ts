/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Keeping a model list current, and taking a provider out.
 *
 * Two edits to `models.json` and `auth.json`, run here without an editor: the rules that matter
 * are the ones a mistake would be quiet about — a model swapped for a guess, a setting dropped
 * from a hand-written entry, a provider that stays in the file the panel reads and comes back
 * after the Remove.
 *
 * `node --test` runs this file directly (Node's own type stripping); `provider-models.ts` imports
 * `node:fs`, `node:path` and two pure modules, so nothing here needs `vscode`.
 */

import assert from 'assert';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { parseNanChatModels, refreshNanProviderModels, removeProviderFromProfile, refreshProviderModels, syncNanModels, nanProfileNeedsRefresh, refreshStaleNanProfile, withFetchedModels, withoutProvider } from '../src/provider-models.ts';
import { parseModels } from '../src/endpoint.ts';
import { NO_KEY_PLACEHOLDER } from '../src/declarations.ts';

const ENTRY = {
	baseUrl: 'http://192.168.1.65:20128/v1',
	api: 'openai-responses',
	authHeader: true,
	apiKey: 'local-key',
	models: [
		{ id: 'auto', name: 'auto', contextWindow: 128000, reasoning: false },
		{ id: 'auto/coding', name: 'auto/coding' },
	],
};

test('withFetchedModels adds what the endpoint named and leaves the rest untouched', () => {
	const merged = withFetchedModels(ENTRY, ['auto', 'auto/coding', 'auto/fast']);
	assert.deepStrictEqual(merged.added, ['auto/fast']);
	const models = merged.entry['models'] as Array<Record<string, unknown>>;
	assert.strictEqual(models.length, 3);
	// The entry that was there is the same object: a per-model setting pi reads is not rebuilt.
	assert.deepStrictEqual(models[0], ENTRY.models[0]);
	// With no label from the endpoint, the id is the only name; nothing is made up.
	assert.deepStrictEqual(models[2], { id: 'auto/fast' });
	// Nothing else about the provider moved.
	assert.strictEqual(merged.entry['apiKey'], 'local-key');
	assert.strictEqual(merged.entry['authHeader'], true);
});

test('withFetchedModels keeps the name the endpoint sent, and adds none when it did not', () => {
	const merged = withFetchedModels({ baseUrl: 'https://example.com/v1', api: 'openai-completions' }, [
		{ id: 'm1', name: 'Model One' },
		{ id: 'm2' },
	]);
	assert.deepStrictEqual(merged.entry['models'], [{ id: 'm1', name: 'Model One' }, { id: 'm2' }]);
});

test('parseModels reads the provider label from display_name or name, never inventing one', () => {
	assert.deepStrictEqual(
		parseModels({ data: [{ id: 'b', display_name: 'Bee' }, { id: 'a', name: 'Ay' }, { id: 'c' }] }),
		[{ id: 'a', name: 'Ay' }, { id: 'b', name: 'Bee' }, { id: 'c' }],
	);
});

test('withFetchedModels answers the entry itself when there is nothing new', () => {
	const merged = withFetchedModels(ENTRY, ['auto']);
	assert.deepStrictEqual(merged.added, []);
	assert.strictEqual(merged.entry, ENTRY);
});

test('withFetchedModels keeps models the endpoint stopped mentioning', () => {
	// A server that answers half a list — a slow start, a rate limit — must not take a model away
	// from a chat that is using it.
	const merged = withFetchedModels(ENTRY, ['auto/fast']);
	const ids = (merged.entry['models'] as Array<Record<string, unknown>>).map(model => model['id']);
	assert.deepStrictEqual(ids, ['auto', 'auto/coding', 'auto/fast']);
});

test('withFetchedModels gives an entry with no models its first list', () => {
	const merged = withFetchedModels({ baseUrl: 'https://example.com/v1', api: 'openai-completions' }, ['b', 'a']);
	assert.deepStrictEqual(merged.added, ['b', 'a']);
	assert.deepStrictEqual((merged.entry['models'] as Array<unknown>).length, 2);
});

test('withoutProvider removes one provider and keeps every other one', () => {
	const models = {
		providers: { omni: ENTRY, other: { baseUrl: 'https://other.example/v1', api: 'openai-completions' } },
		$schema: 'https://pi.dev/schema/models.json',
	};
	const next = withoutProvider(models, 'omni');
	assert.notStrictEqual(next, undefined);
	assert.deepStrictEqual(Object.keys(next!['providers'] as object), ['other']);
	// Anything else the file carried stays.
	assert.strictEqual(next!['$schema'], 'https://pi.dev/schema/models.json');
});

test('withoutProvider answers undefined when there is nothing to remove', () => {
	assert.strictEqual(withoutProvider({ providers: {} }, 'omni'), undefined);
	assert.strictEqual(withoutProvider({}, 'omni'), undefined);
	assert.strictEqual(withoutProvider({ providers: { omni: ENTRY } }, 'constructor'), undefined);
});

/** A profile with the two files pi reads, in its own directory. */
function profileWith(models: unknown, auth: unknown): string {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'picode-provider-models-'));
	fs.writeFileSync(path.join(dir, 'models.json'), `${JSON.stringify(models, null, 2)}\n`);
	fs.writeFileSync(path.join(dir, 'auth.json'), `${JSON.stringify(auth, null, 2)}\n`);
	return dir;
}

test('removeProviderFromProfile takes the models and the stored key, and says so', () => {
	const dir = profileWith({ providers: { omni: ENTRY, other: { baseUrl: 'https://other.example/v1', api: 'openai-completions' } } }, { omni: { type: 'api_key', key: 'k' }, 'openai-codex': { type: 'oauth' } });
	assert.strictEqual(removeProviderFromProfile(dir, 'omni'), true);
	const models = JSON.parse(fs.readFileSync(path.join(dir, 'models.json'), 'utf8'));
	const auth = JSON.parse(fs.readFileSync(path.join(dir, 'auth.json'), 'utf8'));
	assert.deepStrictEqual(Object.keys(models.providers), ['other']);
	assert.deepStrictEqual(Object.keys(auth), ['openai-codex']);
});

test('removeProviderFromProfile leaves a profile it never touched alone', () => {
	const dir = profileWith({ providers: {} }, { 'openai-codex': { type: 'oauth' } });
	const before = fs.readFileSync(path.join(dir, 'auth.json'), 'utf8');
	assert.strictEqual(removeProviderFromProfile(dir, 'omni'), false);
	assert.strictEqual(fs.readFileSync(path.join(dir, 'auth.json'), 'utf8'), before);
});

test('refreshProviderModels writes nothing when no provider answers', async () => {
	// Port 1 on the loopback is closed, so `probeEndpoint` fails the way an unreachable service does.
	const dir = profileWith({ providers: { omni: { ...ENTRY, baseUrl: 'http://127.0.0.1:1/v1' } } }, {});
	const before = fs.readFileSync(path.join(dir, 'models.json'), 'utf8');
	const answer = await refreshProviderModels(dir);
	assert.strictEqual(answer.added, 0);
	assert.strictEqual(answer.providers.length, 1);
	assert.strictEqual(answer.providers[0].total, 2);
	assert.notStrictEqual(answer.providers[0].error, undefined);
	// The list on disk is the one it had: an endpoint that does not answer owns nothing.
	assert.strictEqual(fs.readFileSync(path.join(dir, 'models.json'), 'utf8'), before);
});

test('refreshProviderModels skips a provider with no address', async () => {
	// A built-in provider re-declared to move its address names no `api`; asking it would be a guess.
	const dir = profileWith({ providers: { openai: { baseUrl: 'https://api.openai.com/v1' } } }, {});
	const answer = await refreshProviderModels(dir);
	assert.deepStrictEqual(answer.providers, []);
	assert.strictEqual(answer.added, 0);
});

test('refreshProviderModels adds a model the endpoint started offering, keeping the old entries whole', async () => {
	const server = http.createServer((request, response) => {
		if (request.url === '/v1/models') {
			response.writeHead(200, { 'content-type': 'application/json' });
			response.end(JSON.stringify({ data: [{ id: 'auto' }, { id: 'auto/coding' }, { id: 'auto/new-model' }] }));
			return;
		}
		response.writeHead(404);
		response.end();
	});
	await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
	try {
		const address = server.address();
		assert.ok(address !== null && typeof address === 'object');
		const dir = profileWith({ providers: { omni: { ...ENTRY, baseUrl: `http://127.0.0.1:${address.port}/v1` } } }, {});
		const answer = await refreshProviderModels(dir);
		assert.strictEqual(answer.added, 1);
		assert.deepStrictEqual(answer.providers, [{ id: 'omni', added: ['auto/new-model'], total: 3 }]);
		const written = JSON.parse(fs.readFileSync(path.join(dir, 'models.json'), 'utf8'));
		const models = written.providers.omni.models as Array<Record<string, unknown>>;
		assert.deepStrictEqual(models.map(model => model['id']), ['auto', 'auto/coding', 'auto/new-model']);
		// The entries that were already there keep every field they had, not just id and name.
		assert.strictEqual(models[0]['contextWindow'], 128000);
		assert.strictEqual(models[0]['reasoning'], false);
	} finally {
		server.close();
	}
});

/* ------------------------------------------------------------------ NaN's own catalogue */

const NAN_PAYLOAD = {
	data: [
		{
			id: 'deepseek-v4-flash', mode: 'chat', display_name: 'DeepSeek V4 Flash',
			context_window: 1_048_576, max_output_tokens: 393_216,
			supports_vision: true, supports_reasoning: true,
			reasoning_effort_levels: ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
		},
		{ id: 'glm5.3', mode: 'chat', display_name: 'GLM 5.3', context_window: 1_048_576, max_output_tokens: 131_072, supports_vision: false, supports_reasoning: true },
		{ id: 'claude-opus-5-5', mode: 'chat', display_name: 'Claude Opus 5.5', context_window: 1_000_000, max_output_tokens: 128_000, supports_vision: true, reasoning_effort_levels: ['none', 'low', 'high'] },
		{ id: 'gpt-6-astra', mode: 'chat', display_name: 'GPT 6 Astra', context_window: 1_050_000, max_output_tokens: 128_000, supports_vision: true, supports_function_calling: false, function_calling_endpoints: ['/v1/responses'] },
		{ id: 'kokoro', mode: 'audio_speech' },
		{ id: 'qwen3-embedding', mode: 'embedding' },
		{ id: 'qwen-image-2.1', mode: 'image_generation' },
		{ id: 'minimax-h3', mode: 'video_generation' },
		{ id: 'legacy-model', display_name: 'Legacy' },
	],
};

test('parseNanChatModels keeps the chat rows and leaves the audio, image and video ones out', () => {
	const models = parseNanChatModels(NAN_PAYLOAD);
	assert.deepStrictEqual(models.map(model => model.id), ['deepseek-v4-flash', 'glm5.3', 'claude-opus-5-5', 'gpt-6-astra', 'legacy-model']);
	const flash = models[0];
	assert.strictEqual(flash.name, 'DeepSeek V4 Flash');
	assert.strictEqual(flash.contextWindow, 1_048_576);
	assert.strictEqual(flash.maxTokens, 393_216);
	assert.deepStrictEqual(flash.input, ['text', 'image']);
	assert.strictEqual(flash.toolCalling, true);
	// A level the service did not list is turned off instead of passed through.
	assert.deepStrictEqual(flash.thinkingLevelMap, {
		off: 'none', minimal: 'minimal', low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh', max: 'max',
	});
});

test('parseNanChatModels keeps any model that can chat, whatever else it does', () => {
	const models = parseNanChatModels({
		data: [
			{ id: 'deepseek-vision', mode: 'chat', supports_vision: true },
			{ id: 'by-responses', mode: 'responses' },
			{ id: 'new-kind', mode: 'multimodal', supports_vision: true },
			...['audio_speech', 'audio_transcription', 'embedding', 'image_generation', 'image_edit', 'video_generation', 'rerank', 'moderation', 'ocr'].map(mode => ({ id: mode, mode })),
		],
	});
	assert.deepStrictEqual(models.map(model => [model.id, model.input.join('+'), model.api]), [
		['deepseek-vision', 'text+image', undefined],
		['by-responses', 'text', 'openai-responses'],
		['new-kind', 'text+image', undefined],
	]);
});

test('parseNanChatModels turns off the levels a model does not take, and keeps its own when the service is silent', () => {
	const models = parseNanChatModels(NAN_PAYLOAD);
	const opus = models.find(model => model.id === 'claude-opus-5-5')!;
	assert.deepStrictEqual(opus.thinkingLevelMap, {
		off: 'none', minimal: null, low: 'low', medium: null, high: 'high', xhigh: null, max: null,
	});
	// GLM 5.3 publishes no effort levels: pi keeps its own defaults rather than a guess.
	const glm = models.find(model => model.id === 'glm5.3')!;
	assert.strictEqual(glm.thinkingLevelMap, undefined);
	assert.deepStrictEqual(glm.input, ['text']);
});

test('parseNanChatModels falls back on the documented defaults for a row with no numbers', () => {
	const [model] = parseNanChatModels({ data: [{ id: 'bare' }] });
	assert.deepStrictEqual(model, { id: 'bare', name: 'bare', reasoning: true, input: ['text'], contextWindow: 128_000, maxTokens: 16_384, toolCalling: true });
});

test('parseNanChatModels reads what a model takes from the service: images and tools', () => {
	const models = parseNanChatModels(NAN_PAYLOAD);
	// GLM 5.3 is text-only; everything else takes images.
	assert.deepStrictEqual(models.find(model => model.id === 'glm5.3')!.input, ['text']);
	// NaN's GPT models report no function calling on Chat Completions, but take tools on
	// /v1/responses; they stay tool-capable through that API.
	const gpt = models.find(model => model.id === 'gpt-6-astra')!;
	assert.strictEqual(gpt.toolCalling, true);
	assert.strictEqual(gpt.api, 'openai-responses');
	assert.deepStrictEqual(gpt.input, ['text', 'image']);
	// A model that does not take tools and is not a GPT model stays without tools.
	const [plain] = parseNanChatModels({ data: [{ id: 'vision-only', mode: 'chat', supports_function_calling: false }] });
	assert.strictEqual(plain.toolCalling, false);
	assert.strictEqual(plain.api, undefined);
	// The endpoint the service lists is what decides the API, whatever the model is called.
	const [anyModel] = parseNanChatModels({ data: [{ id: 'any-new-model', mode: 'chat', supports_function_calling: false, function_calling_endpoints: ['/v1/responses'] }] });
	assert.strictEqual(anyModel.toolCalling, true);
	assert.strictEqual(anyModel.api, 'openai-responses');
});

test('syncNanModels writes every chat model with the service facts, keeping other providers', () => {
	const dir = profileWith({ providers: { omni: ENTRY } }, {});
	const models = parseNanChatModels(NAN_PAYLOAD);
	const first = syncNanModels(dir, models);
	assert.deepStrictEqual(first.added, ['deepseek-v4-flash', 'glm5.3', 'claude-opus-5-5', 'gpt-6-astra', 'legacy-model']);
	assert.strictEqual(first.changed, true);
	const written = JSON.parse(fs.readFileSync(path.join(dir, 'models.json'), 'utf8'));
	assert.strictEqual(written.providers.nan.baseUrl, 'https://api.nan.builders/v1');
	assert.strictEqual(written.providers.nan.api, 'openai-completions');
	const stored = written.providers.nan.models as Array<Record<string, unknown>>;
	assert.strictEqual(stored.length, 5);
	const glm = stored.find(model => model['id'] === 'glm5.3')!;
	assert.deepStrictEqual(glm['input'], ['text']);
	assert.strictEqual(glm['maxTokens'], 131_072);
	const gpt = stored.find(model => model['id'] === 'gpt-6-astra')!;
	assert.strictEqual(gpt['api'], 'openai-responses');
	assert.strictEqual(gpt['toolCalling'], undefined);
	// A model that takes tools carries no flag at all.
	assert.strictEqual(stored[0]['toolCalling'], undefined);
	assert.strictEqual(stored[0]['api'], undefined);
	assert.strictEqual(stored[0]['name'], 'DeepSeek V4 Flash');
	// The other provider is untouched.
	assert.deepStrictEqual(written.providers.omni, ENTRY);
	// Asked again, there is nothing to write.
	assert.deepStrictEqual(syncNanModels(dir, models), { added: [], changed: false });
});

test('syncNanModels moves the old NaN GPT entries to the Responses API once', () => {
	const dir = profileWith({ providers: { nan: { baseUrl: 'https://api.nan.builders/v1', api: 'openai-completions', models: [
		{ id: 'gpt-6-astra', name: 'GPT 6 Astra', reasoning: true, input: ['text', 'image'], contextWindow: 1_050_000, maxTokens: 128_000, toolCalling: false },
	] } } }, {});
	const first = syncNanModels(dir, parseNanChatModels(NAN_PAYLOAD));
	assert.deepStrictEqual(first.added, ['deepseek-v4-flash', 'glm5.3', 'claude-opus-5-5', 'legacy-model']);
	const stored = JSON.parse(fs.readFileSync(path.join(dir, 'models.json'), 'utf8')).providers.nan.models as Array<Record<string, unknown>>;
	const gpt = stored.find(model => model['id'] === 'gpt-6-astra')!;
	assert.strictEqual(gpt['api'], 'openai-responses');
	assert.strictEqual(gpt['toolCalling'], undefined);
	// A second pass has nothing left to write.
	assert.deepStrictEqual(syncNanModels(dir, parseNanChatModels(NAN_PAYLOAD)), { added: [], changed: false });
});

test('syncNanModels rewrites a stale definition in place and keeps pi fields the service does not say', () => {
	const dir = profileWith({ providers: { nan: { baseUrl: 'https://api.nan.builders/v1', api: 'openai-completions', models: [
		{ id: 'deepseek-v4-flash', name: 'old', contextWindow: 1, input: ['text'] },
		{ id: 'glm5.3', name: 'GLM 5.3', maxTokens: 32_768 },
	] } } }, {});
	// What pi had for the model: a thinking-level map the service does not repeat, and a compat.
	const base = [{ id: 'deepseek-v4-flash', thinkingLevelMap: { off: null, xhigh: 'xhigh', max: 'max' }, compat: { maxTokensField: 'max_tokens' } }];
	const result = syncNanModels(dir, parseNanChatModels(NAN_PAYLOAD), base);
	assert.deepStrictEqual(result.added, ['claude-opus-5-5', 'gpt-6-astra', 'legacy-model']);
	const stored = JSON.parse(fs.readFileSync(path.join(dir, 'models.json'), 'utf8')).providers.nan.models as Array<Record<string, unknown>>;
	const flash = stored[0];
	// The old story there is replaced by the service's numbers…
	assert.strictEqual(flash['id'], 'deepseek-v4-flash');
	assert.strictEqual(flash['contextWindow'], 1_048_576);
	assert.strictEqual(flash['name'], 'DeepSeek V4 Flash');
	// …and what pi knew that the service does not say stays.
	assert.deepStrictEqual(flash['compat'], { maxTokensField: 'max_tokens' });
	// The service does say the levels for this one, so its map wins over pi's old one.
	assert.deepStrictEqual((flash['thinkingLevelMap'] as Record<string, unknown>)['off'], 'none');
	// The stale GLM entry keeps its place and is overwritten with the service facts.
	const glm = stored.find(model => model['id'] === 'glm5.3')!;
	assert.strictEqual(glm['maxTokens'], 131_072);
});

test('nanProfileNeedsRefresh spots the old tool-less shape and leaves a current profile alone', () => {
	const old = profileWith({ providers: { nan: { baseUrl: 'https://api.nan.builders/v1', api: 'openai-completions', models: [
		{ id: 'gpt-6.1-sol', name: 'GPT 6.1 Sol', toolCalling: false },
	] } } }, {});
	assert.strictEqual(nanProfileNeedsRefresh(old), true);
	const current = profileWith({ providers: { nan: { baseUrl: 'https://api.nan.builders/v1', api: 'openai-completions', models: [
		{ id: 'gpt-6-astra', name: 'GPT 6 Astra', api: 'openai-responses' },
		{ id: 'vision-only', name: 'Vision Only', api: 'openai-completions', toolCalling: false },
	] } } }, {});
	assert.strictEqual(nanProfileNeedsRefresh(current), false);
});

test('syncNanModels writes a model with no tools with its API stated, so it is not refreshed again', () => {
	const dir = profileWith({ providers: {} }, {});
	syncNanModels(dir, parseNanChatModels({ data: [{ id: 'vision-only', mode: 'chat', supports_function_calling: false }] }));
	const stored = JSON.parse(fs.readFileSync(path.join(dir, 'models.json'), 'utf8')).providers.nan.models as Array<Record<string, unknown>>;
	assert.deepStrictEqual(stored, [{ id: 'vision-only', name: 'vision-only', reasoning: true, input: ['text'], contextWindow: 128_000, maxTokens: 16_384, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, api: 'openai-completions', toolCalling: false }]);
	assert.strictEqual(nanProfileNeedsRefresh(dir), false);
});

test('refreshStaleNanProfile asks the service once and moves the old entries to their API', async () => {
	const server = http.createServer((request, response) => {
		if (request.url === '/v1/models' && request.headers.authorization === 'Bearer nan-key') {
			response.writeHead(200, { 'content-type': 'application/json' });
			response.end(JSON.stringify(NAN_PAYLOAD));
			return;
		}
		response.writeHead(401);
		response.end();
	});
	await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
	try {
		const address = server.address();
		assert.ok(address !== null && typeof address === 'object');
		const dir = profileWith({ providers: { nan: { baseUrl: 'https://api.nan.builders/v1', api: 'openai-completions', models: [
			{ id: 'deepseek-v4-flash', name: 'DeepSeek V4 Flash' },
			{ id: 'gpt-6-astra', name: 'GPT 6 Astra', toolCalling: false },
		] } } }, { nan: { type: 'api_key', key: 'nan-key' } });
		const row = await refreshStaleNanProfile(dir, { baseUrl: `http://127.0.0.1:${address.port}/v1` });
		assert.strictEqual(row?.id, 'nan');
		const stored = JSON.parse(fs.readFileSync(path.join(dir, 'models.json'), 'utf8')).providers.nan.models as Array<Record<string, unknown>>;
		const gpt = stored.find(model => model['id'] === 'gpt-6-astra')!;
		assert.strictEqual(gpt['api'], 'openai-responses');
		assert.strictEqual(gpt['toolCalling'], undefined);
		assert.strictEqual(stored.find(model => model['id'] === 'deepseek-v4-flash')!['name'], 'DeepSeek V4 Flash');
		assert.strictEqual(nanProfileNeedsRefresh(dir), false);
		// A current profile makes no request at all.
		assert.strictEqual(await refreshStaleNanProfile(dir, { baseUrl: `http://127.0.0.1:${address.port}/v1` }), undefined);
	} finally {
		server.close();
	}
});

test('refreshNanProviderModels asks the service and reports what pi did not know', async () => {
	const server = http.createServer((request, response) => {
		if (request.url === '/v1/models' && request.headers.authorization === 'Bearer nan-key') {
			response.writeHead(200, { 'content-type': 'application/json' });
			response.end(JSON.stringify(NAN_PAYLOAD));
			return;
		}
		response.writeHead(401);
		response.end();
	});
	await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
	try {
		const address = server.address();
		assert.ok(address !== null && typeof address === 'object');
		const dir = profileWith({ providers: {} }, { nan: { type: 'api_key', key: 'nan-key' } });
		const row = await refreshNanProviderModels(dir, [{ id: 'deepseek-v4-flash' }, { id: 'glm5.3' }], {
			baseUrl: `http://127.0.0.1:${address.port}/v1`,
		});
		assert.deepStrictEqual(row, {
			id: 'nan', added: ['claude-opus-5-5', 'gpt-6-astra', 'legacy-model'], total: 5,
		});
		const written = JSON.parse(fs.readFileSync(path.join(dir, 'models.json'), 'utf8'));
		// Every chat model is written with the service's facts, not only the new ones.
		assert.deepStrictEqual(
			(written.providers.nan.models as Array<Record<string, unknown>>).map(model => model['id']),
			['deepseek-v4-flash', 'glm5.3', 'claude-opus-5-5', 'gpt-6-astra', 'legacy-model'],
		);
	} finally {
		server.close();
	}
});

test('refreshNanProviderModels does nothing when NaN is not connected here', async () => {
	const dir = profileWith({ providers: {} }, {});
	// No runtime knows the provider: never write an entry for something that is not here.
	assert.strictEqual(await refreshNanProviderModels(dir, []), undefined);
	// Known, but no key anywhere: nothing to ask the service with.
	const previous = process.env['NAN_API_KEY'];
	delete process.env['NAN_API_KEY'];
	try {
		assert.strictEqual(await refreshNanProviderModels(dir, [{ id: 'deepseek-v4-flash' }]), undefined);
	} finally {
		if (previous !== undefined) {
			process.env['NAN_API_KEY'] = previous;
		}
	}
});

test('a provider that refuses the key says so, and the placeholder key is said as no key at all', async () => {
	const server = http.createServer((_request, response) => {
		response.writeHead(401, { 'content-type': 'application/json' });
		response.end(JSON.stringify({ error: 'unauthorized' }));
	});
	await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
	try {
		const address = server.address();
		assert.ok(address !== null && typeof address === 'object');
		const baseUrl = `http://127.0.0.1:${address.port}/v1`;
		const dir = profileWith({
			providers: {
				refused: { ...ENTRY, baseUrl, apiKey: 'wrong-key' },
				placeholder: { ...ENTRY, baseUrl, apiKey: NO_KEY_PLACEHOLDER },
			},
		}, {});
		const answer = await refreshProviderModels(dir);
		const refused = answer.providers.find(row => row.id === 'refused');
		const placeholder = answer.providers.find(row => row.id === 'placeholder');
		assert.strictEqual(refused?.reason, 'refused');
		assert.strictEqual(placeholder?.reason, 'no-key');
		assert.strictEqual(answer.added, 0);
	} finally {
		server.close();
	}
});

test('a NaN key the service refuses is said as refused', async () => {
	const server = http.createServer((_request, response) => {
		response.writeHead(401);
		response.end();
	});
	await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
	try {
		const address = server.address();
		assert.ok(address !== null && typeof address === 'object');
		const dir = profileWith({ providers: {} }, { nan: { type: 'api_key', key: 'bad-key' } });
		const row = await refreshNanProviderModels(dir, [{ id: 'deepseek-v4-flash' }], { baseUrl: `http://127.0.0.1:${address.port}/v1` });
		assert.strictEqual(row?.reason, 'refused');
		assert.deepStrictEqual(row?.added, []);
	} finally {
		server.close();
	}
});

test('the stored key in auth.json wins over the one models.json carries', async () => {
	const server = http.createServer((request, response) => {
		if (request.url === '/v1/models' && request.headers.authorization === 'Bearer stored-key') {
			response.writeHead(200, { 'content-type': 'application/json' });
			response.end(JSON.stringify({ data: [{ id: 'auto' }, { id: 'auto/coding' }, { id: 'auto/fresh' }] }));
			return;
		}
		response.writeHead(401);
		response.end();
	});
	await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
	try {
		const address = server.address();
		assert.ok(address !== null && typeof address === 'object');
		const dir = profileWith(
			{ providers: { omni: { ...ENTRY, baseUrl: `http://127.0.0.1:${address.port}/v1`, apiKey: NO_KEY_PLACEHOLDER } } },
			{ omni: { type: 'api_key', key: 'stored-key' } },
		);
		const answer = await refreshProviderModels(dir);
		const omni = answer.providers.find(row => row.id === 'omni');
		assert.deepStrictEqual(omni?.added, ['auto/fresh']);
		const written = JSON.parse(fs.readFileSync(path.join(dir, 'models.json'), 'utf8'));
		assert.strictEqual((written.providers.omni.models as Array<Record<string, unknown>>).length, 3);
	} finally {
		server.close();
	}
});
