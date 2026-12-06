/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The subscription-usage reader, run on its own.
 *
 * `node --test` runs this file directly (Node's own type stripping), which is why
 * `usage-data.ts` carries no local imports and no `vscode`: the parsing, the meter selection
 * and the cache lifetime are the parts worth exercising, and none of them needs an editor.
 */

import assert from 'assert';
import { test } from 'node:test';
import {
	fetchNanUsage,
	firstNanProvider,
	getCachedNanUsage,
	isNanProvider,
	matchedNanProvider,
	nanAccountMeters,
	nanModelUsage,
	nanUsageSummary,
	parseNanUsage,
	resolveNanApiKey,
	NAN_USAGE_URL,
	NAN_SHARED_METER,
	type NanFetch,
	type NanUsage,
} from '../src/usage-data.ts';

/** A fixed instant, so reset math never depends on the day the test runs. */
const NOW = 1_800_000_000_000;

/**
 * The usage report `GET /v1/usage` answers with, reduced to the fields this reader uses. Shaped on a
 * real answer read on 2026-12-06: NaN bills chat in credits, one allowance for the whole account.
 */
function usagePayload(credits: Record<string, unknown> | undefined): Record<string, unknown> {
	return {
		object: 'usage.report',
		totals: { total_tokens: 3_084_978_265, credits: 2671.3, by_model: [] },
		...(credits === undefined ? {} : { credits }),
	};
}

/** The account's credits block, with the real answer's figures unless a test says otherwise. */
function credits(overrides: Record<string, unknown> = {}): Record<string, unknown> {
	return {
		period_start: '2026-11-19T08:45:32Z',
		period_end: new Date(NOW + 25 * 3_600_000).toISOString(),
		allowance: 14000,
		used: 2224.8,
		remaining: 11775.2,
		pack_credits: 0,
		frozen: false,
		model_limits: [
			{ model: 'deepseek-v4-flash', used_credits: 1463, limit_credits: null, limit_reached: false },
			{ model: 'glm5.3', used_credits: 308.1, limit_credits: null, limit_reached: false },
		],
		...overrides,
	};
}

test('parseNanUsage reads the account credits as one shared billing-period meter', () => {
	const usage = parseNanUsage(usagePayload(credits()), NOW);

	// Models without a limit of their own add no meter: the allowance is the account's.
	assert.strictEqual(usage.limits.length, 1);
	const [account] = usage.limits;
	assert.strictEqual(account.shared, true);
	assert.strictEqual(account.limitReached, false);
	assert.strictEqual(account.windows.length, 1);

	const [period] = account.windows;
	// 2224.8 of 14000 credits is 15.9%.
	assert.ok(Math.abs(period.usedPercent - 15.891_428) < 0.001);
	assert.strictEqual(period.used, 2224.8);
	assert.strictEqual(period.budget, 14000);
	assert.strictEqual(period.unit, 'credits');
	assert.strictEqual(period.label, '');
	assert.strictEqual(period.windowSeconds, 25 * 3_600);
	assert.strictEqual(usage.periodStart, Date.parse('2026-11-19T08:45:32Z'));
});

test('parseNanUsage counts pack credits as part of what can be spent', () => {
	const usage = parseNanUsage(usagePayload(credits({ used: 1500, allowance: 1000, pack_credits: 1000 })), NOW);

	assert.strictEqual(usage.limits[0].windows[0].budget, 2000);
	assert.strictEqual(usage.limits[0].windows[0].usedPercent, 75);
	assert.strictEqual(usage.limits[0].limitReached, false);
});

test('parseNanUsage marks the account spent when it runs out or NaN freezes it', () => {
	assert.strictEqual(parseNanUsage(usagePayload(credits({ used: 14000 })), NOW).limits[0].limitReached, true);
	assert.strictEqual(parseNanUsage(usagePayload(credits({ frozen: true })), NOW).limits[0].limitReached, true);
});

test('parseNanUsage adds a meter for a model with a credit limit of its own', () => {
	const usage = parseNanUsage(usagePayload(credits({
		model_limits: [
			{ model: 'glm5.3', used_credits: 300, limit_credits: 400, limit_reached: false },
			{ model: 'deepseek-v4-pro', used_credits: 50, limit_credits: 50, limit_reached: true },
			{ model: 'deepseek-v4-flash', used_credits: 1463, limit_credits: null, limit_reached: false },
		],
	})), NOW);

	assert.deepStrictEqual(usage.limits.map(limit => limit.name), [NAN_SHARED_METER, 'glm5.3', 'deepseek-v4-pro']);
	const glm = usage.limits[1];
	assert.strictEqual(glm.shared, undefined);
	assert.strictEqual(glm.windows[0].usedPercent, 75);
	assert.strictEqual(glm.windows[0].unit, 'credits');
	assert.strictEqual(glm.limitReached, false);
	assert.strictEqual(usage.limits[2].limitReached, true);
});

test('parseNanUsage refuses a report without a readable credits block', () => {
	assert.deepStrictEqual(parseNanUsage(undefined, NOW).limits, []);
	assert.deepStrictEqual(parseNanUsage(usagePayload(undefined), NOW).limits, []);
	assert.deepStrictEqual(parseNanUsage(usagePayload(credits({ allowance: 'lots' })), NOW).limits, []);
	assert.deepStrictEqual(parseNanUsage(usagePayload(credits({ used: undefined })), NOW).limits, []);
	// The frozen per-model token counters of the old dashboard answer are not read at all.
	assert.deepStrictEqual(parseNanUsage({ models: [{ model: 'glm5.3', tokensUsed: 668_141, cap: 3_000_000_000 }] }, NOW).limits, []);
});

test('nanModelUsage picks the model own meter, else the shared account meter', () => {
	const shared = parseNanUsage(usagePayload(credits()), NOW);
	const withOwn = parseNanUsage(usagePayload(credits({
		model_limits: [{ model: 'glm5.3', used_credits: 300, limit_credits: 400, limit_reached: false }],
	})), NOW);

	assert.strictEqual(nanModelUsage(shared, 'deepseek-v4-flash')?.shared, true);
	assert.strictEqual(nanModelUsage(shared, undefined)?.shared, true);
	assert.strictEqual(nanModelUsage(withOwn, 'glm5.3')?.name, 'glm5.3');
	// A model with no limit of its own spends the shared allowance.
	assert.strictEqual(nanModelUsage(withOwn, 'deepseek-v4-flash')?.shared, true);
	assert.strictEqual(nanModelUsage({ fetchedAt: 0, limits: [] }, 'glm5.3'), undefined);
});

test('nanUsageSummary speaks of the shared allowance in credits', () => {
	const usage = parseNanUsage(usagePayload(credits({ used: 1750 })), NOW);

	assert.strictEqual(nanUsageSummary(usage, 'deepseek-v4-flash'), 'All models: 13% of the billing period');
	assert.strictEqual(nanUsageSummary({ fetchedAt: 0, limits: [] }, 'deepseek-v4-flash'), undefined);
});

test('isNanProvider recognizes NaN by id or by address', () => {
	assert.strictEqual(isNanProvider({ id: 'nan', baseUrl: 'https://anything.example/v1' }), true);
	assert.strictEqual(isNanProvider({ id: 'my-nan', baseUrl: 'https://api.nan.builders/v1' }), true);
	assert.strictEqual(isNanProvider({ id: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1' }), false);
});

test('matchedNanProvider requires the session provider and the declaration to agree', () => {
	const refs = [
		{ id: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1', key: 'sk-openrouter' },
		{ id: 'my-nan', baseUrl: 'https://api.nan.builders/v1', key: 'sk-nan' },
		{ id: 'nan', baseUrl: 'https://openrouter.ai/api/v1', key: 'sk-by-id' },
	];

	// Endpoint says NaN, and the session's provider id is the one declared for it.
	assert.strictEqual(matchedNanProvider(refs, 'my-nan')?.key, 'sk-nan');
	// Id says NaN even though the address does not.
	assert.strictEqual(matchedNanProvider(refs, 'nan')?.key, 'sk-by-id');
	// A NaN entry exists, but the session is on somebody else: no meter of ours to draw.
	assert.strictEqual(matchedNanProvider(refs, 'openrouter'), undefined);
	assert.strictEqual(matchedNanProvider(refs, 'unconfigured'), undefined);
	assert.strictEqual(matchedNanProvider(refs, undefined), undefined);
	assert.strictEqual(matchedNanProvider(refs, ''), undefined);
});

test('resolveNanApiKey prefers a literal, then the environment, then auth.json', () => {
	// A literal in the settings entry wins outright.
	assert.strictEqual(resolveNanApiKey({ declared: 'sk-literal', environment: { NAN_KEY: 'sk-env' }, stored: 'sk-stored' }), 'sk-literal');

	// `$NAME` and `$env:NAME` (any case) read the environment.
	assert.strictEqual(resolveNanApiKey({ declared: '$NAN_KEY', environment: { NAN_KEY: 'sk-env' }, stored: 'sk-stored' }), 'sk-env');
	assert.strictEqual(resolveNanApiKey({ declared: '$env:NAN_KEY', environment: { NAN_KEY: 'sk-env' }, stored: 'sk-stored' }), 'sk-env');
	assert.strictEqual(resolveNanApiKey({ declared: '$ENV:nan_key', environment: { nan_key: 'sk-env' }, stored: 'sk-stored' }), 'sk-env');

	// An unset variable is not a key: the stored credential still gets its turn.
	assert.strictEqual(resolveNanApiKey({ declared: '$NAN_KEY', environment: {}, stored: 'sk-stored' }), 'sk-stored');
	assert.strictEqual(resolveNanApiKey({ declared: '$NAN_KEY', environment: { NAN_KEY: '   ' }, stored: 'sk-stored' }), 'sk-stored');

	// A `!command` key is never the credential, and never something to run.
	assert.strictEqual(resolveNanApiKey({ declared: '!op read secret/nan', environment: { NAN_KEY: 'sk-env' }, stored: 'sk-stored' }), 'sk-stored');
	assert.strictEqual(resolveNanApiKey({ declared: '!op read secret/nan' }), undefined);

	// Nothing declared: the stored credential, or nothing at all.
	assert.strictEqual(resolveNanApiKey({ stored: 'sk-stored' }), 'sk-stored');
	assert.strictEqual(resolveNanApiKey({}), undefined);
	assert.strictEqual(resolveNanApiKey({ declared: '  ', stored: '  ' }), undefined);
});

test('fetchNanUsage sends the key, refuses redirects and reads nothing from the store', async () => {
	let seen: { url: string; init: Parameters<NanFetch>[1] } | undefined;
	const fetchFn: NanFetch = async (url, init) => {
		seen = { url, init };
		return { ok: true, json: async () => usagePayload(credits()) };
	};

	const usage = await fetchNanUsage('secret-key', fetchFn, NOW);

	assert.strictEqual(seen?.url, NAN_USAGE_URL);
	assert.strictEqual(seen?.init.headers['Authorization'], 'Bearer secret-key');
	assert.strictEqual(seen?.init.redirect, 'error');
	assert.strictEqual(seen?.init.cache, 'no-store');
	assert.strictEqual(usage?.limits[0].shared, true);
});

test('fetchNanUsage answers undefined for every failure, and never throws', async () => {
	const notOk: NanFetch = async () => ({ ok: false, json: async () => ({}) });
	const throws: NanFetch = async () => { throw new Error('offline'); };
	const empty: NanFetch = async () => ({ ok: true, json: async () => usagePayload(undefined) });

	assert.strictEqual(await fetchNanUsage('k', notOk, NOW), undefined);
	assert.strictEqual(await fetchNanUsage('k', throws, NOW), undefined);
	// A payload with no readable meter is a broken snapshot, not a snapshot of zero.
	assert.strictEqual(await fetchNanUsage('k', empty, NOW), undefined);
	assert.strictEqual(await fetchNanUsage('', notOk, NOW), undefined);
});

test('the cache reuses a good snapshot for 60s and refetches after it', async () => {
	let calls = 0;
	const fetchFn: NanFetch = async () => {
		calls += 1;
		return { ok: true, json: async () => usagePayload(credits()) };
	};

	const first = await getCachedNanUsage('ttl-key', NOW, fetchFn);
	assert.strictEqual(calls, 1);
	assert.strictEqual(first.fresh, true);
	assert.strictEqual(first.value?.limits.length, 1);

	// Still inside the lifetime: the endpoint is not asked again.
	const second = await getCachedNanUsage('ttl-key', NOW + 59_000, fetchFn);
	assert.strictEqual(calls, 1);
	assert.strictEqual(second.fresh, true);
	assert.strictEqual(second.value, first.value);

	// Past the lifetime: one more read.
	await getCachedNanUsage('ttl-key', NOW + 60_001, fetchFn);
	assert.strictEqual(calls, 2);
});

test('a failed refresh keeps the last good snapshot and says it is stale', async () => {
	let calls = 0;
	let failedCalls = 0;
	const good: NanFetch = async () => {
		calls += 1;
		return { ok: true, json: async () => usagePayload(credits()) };
	};
	const bad: NanFetch = async () => {
		failedCalls += 1;
		throw new Error('offline');
	};

	const fresh = await getCachedNanUsage('stale-key', NOW, good);
	assert.strictEqual(calls, 1);

	const stale = await getCachedNanUsage('stale-key', NOW + 60_001, bad);
	assert.strictEqual(stale.fresh, false);
	assert.deepStrictEqual(stale.value, fresh.value);

	// The failed attempt is itself rate-limited: the next five-second refresh does not
	// hammer an endpoint that is down.
	const again = await getCachedNanUsage('stale-key', NOW + 65_000, bad);
	assert.strictEqual(failedCalls, 1);
	assert.strictEqual(again.fresh, false);
});

test('the cache keeps providers apart by their key', async () => {
	const fetchFn: NanFetch = async () => ({ ok: true, json: async () => usagePayload(credits()) });

	const one = await getCachedNanUsage('provider-one', NOW, fetchFn);
	const other = await getCachedNanUsage('provider-two', NOW, fetchFn);

	assert.notStrictEqual(one.value, other.value);
});

test('a fetch that outlives its budget resolves without a value', async () => {
	const hanging: NanFetch = () => new Promise(() => { /* never answers */ });

	const cached: NanUsage | undefined = (await getCachedNanUsage('timeout-key', NOW, hanging)).value;
	assert.strictEqual(cached, undefined);
});

test('the account meters list every metered model, the one in use first', () => {
	const usage: NanUsage = {
		fetchedAt: 0,
		limits: [
			{ name: 'a-model', windows: [], limitReached: false },
			{ name: 'b-model', windows: [], limitReached: false },
			{ name: 'c-model', windows: [], limitReached: false },
		],
	};
	assert.deepStrictEqual(nanAccountMeters(usage, 'b-model').map(limit => limit.name), ['b-model', 'a-model', 'c-model']);
	// A model with no meter of its own (another provider's) leaves the provider's order alone.
	assert.deepStrictEqual(nanAccountMeters(usage, 'claude-sonnet-5').map(limit => limit.name), ['a-model', 'b-model', 'c-model']);
	assert.deepStrictEqual(nanAccountMeters(usage, undefined).map(limit => limit.name), ['a-model', 'b-model', 'c-model']);
	assert.deepStrictEqual(nanAccountMeters({ fetchedAt: 0, limits: [] }, 'b-model'), []);
});

test('the account meters lead with the shared meter for a model without its own', () => {
	const usage: NanUsage = {
		fetchedAt: 0,
		limits: [
			{ name: 'glm5.3', windows: [], limitReached: false },
			{ name: NAN_SHARED_METER, windows: [], limitReached: false, shared: true },
		],
	};
	assert.deepStrictEqual(nanAccountMeters(usage, 'deepseek-v4-flash').map(limit => limit.name), [NAN_SHARED_METER, 'glm5.3']);
	assert.deepStrictEqual(nanAccountMeters(usage, 'glm5.3').map(limit => limit.name), ['glm5.3', NAN_SHARED_METER]);
});

test('the first NaN provider is found whichever model is active', () => {
	const refs = [
		{ id: 'omni', baseUrl: 'http://192.168.1.5:20128/v1' },
		{ id: 'work', baseUrl: 'https://api.nan.builders/v1' },
		{ id: 'nan', baseUrl: '' },
	];
	assert.strictEqual(firstNanProvider(refs)?.id, 'work');
	assert.strictEqual(firstNanProvider([{ id: 'omni', baseUrl: 'http://x/v1' }]), undefined);
	assert.strictEqual(firstNanProvider([]), undefined);
});

