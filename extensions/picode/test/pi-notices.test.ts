/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { firstCacheMiss, piNotice } from '../src/pi-notices.ts';

test('reports cache warming and compaction costs only when enabled', () => {
	const event = { type: 'entry_appended', entry: { type: 'usage', kind: 'cache_warm', usage: { cost: { total: 0.03 } } } };
	assert.equal(piNotice(event, {}, []), undefined);
	assert.match(piNotice(event, { cacheWarming: true }, [])!, /0\.0300/);
	assert.match(piNotice({ type: 'compaction_end', result: { usage: { cost: { total: 0.12 } } } }, { compactionCosts: true }, [])!, /0\.1200/);
});

test('reports new provider reasoning drops without repeating earlier ones', () => {
	const message = { role: 'assistant', diagnostics: [{ type: 'openai_input_transformations', details: { transformations: [{ type: 'reasoning' }] } }] };
	assert.match(piNotice({ type: 'message_end', message }, { reasoningDrops: true }, [])!, /reasoning/i);
	assert.equal(piNotice({ type: 'message_end', message }, { reasoningDrops: true }, [{ type: 'message', message }]), undefined);
});

test('reports significant cache misses only after a previous cached request', () => {
	const usage = (input: number, cacheRead: number) => ({ input, cacheRead, cacheWrite: 0 });
	const previous = { type: 'message', message: { role: 'assistant', usage: usage(1000, 40000) } };
	const event = { type: 'message_end', message: { role: 'assistant', usage: usage(40000, 1000) } };
	assert.equal(piNotice(event, { cacheMisses: true }, []), undefined);
	assert.match(piNotice(event, { cacheMisses: true }, [previous])!, /cache/i);
});

test('does not report a cache miss after switching to another model', () => {
	const usage = (input: number, cacheRead: number) => ({ input, cacheRead, cacheWrite: 0 });
	const earlier = { type: 'message', message: { role: 'assistant', provider: 'omni', model: 'deepseek/deepseek-v4-flash', usage: usage(248, 61056) } };
	const switched = { type: 'message_end', message: { role: 'assistant', provider: 'openai-codex', model: 'gpt-5.6-terra', usage: usage(90855, 0) } };
	assert.equal(piNotice(switched, { cacheMisses: true }, [earlier]), undefined);
	const same = { type: 'message_end', message: { role: 'assistant', provider: 'omni', model: 'deepseek/deepseek-v4-flash', usage: usage(61304, 0) } };
	assert.match(piNotice(same, { cacheMisses: true }, [earlier])!, /cache/i);
});

test('does not report the small uncached tail a provider leaves on each request', () => {
	const usage = (input: number, cacheRead: number) => ({ input, cacheRead, cacheWrite: 0 });
	const earlier = { type: 'message', message: { role: 'assistant', usage: usage(2897, 90624) } };
	const next = { type: 'message_end', message: { role: 'assistant', usage: usage(3000, 92446) } };
	assert.equal(piNotice(next, { cacheMisses: true }, [earlier]), undefined);
});

test('the cache notice is said once per conversation', () => {
	assert.equal(firstCacheMiss('one'), true);
	assert.equal(firstCacheMiss('one'), false);
	assert.equal(firstCacheMiss('two'), true);
});
