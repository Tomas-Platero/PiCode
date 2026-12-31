/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * `picode.chat.summarizeAt`: a long chat is summarized once it holds that many tokens, not only when
 * the model's room is nearly full. These tests run against pi's own settings and its own threshold.
 */

import assert from 'assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { test } from 'node:test';
import { SettingsManager, shouldCompact } from '@earendil-works/pi-coding-agent';
import { limitCompaction, roomInUse, summarizeLimit } from '../src/compaction-limit.ts';

const big = { api: 'openai-completions', provider: 'p', id: 'big', contextWindow: 1_000_000 };
const small = { ...big, id: 'small', contextWindow: 128_000 };

function manager(limit: () => unknown, settings = {}) {
	return limitCompaction(SettingsManager.inMemory(settings), limit);
}
function compactsAt(settings: ReturnType<typeof manager>, model: typeof big, tokens: number): boolean {
	return shouldCompact(tokens, model.contextWindow, settings.getCompactionSettings(model as never));
}

test('a chat is summarized just past the limit, not before', () => {
	const settings = manager(() => 200_000);
	assert.strictEqual(compactsAt(settings, big, 200_000), false);
	assert.strictEqual(compactsAt(settings, big, 200_001), true);
});

test('without a limit pi decides as always', () => {
	const settings = manager(() => 0);
	assert.deepStrictEqual(settings.getCompactionSettings(big as never), SettingsManager.inMemory().getCompactionSettings(big as never));
	assert.strictEqual(compactsAt(settings, big, 900_000), false);
});

test('a model with less room than the limit keeps its own threshold', () => {
	const settings = manager(() => 200_000);
	assert.strictEqual(compactsAt(settings, small, 111_000), false);
	assert.strictEqual(compactsAt(settings, small, 112_000), true);
});

test('an earlier threshold and a switched off compaction in the profile are kept', () => {
	assert.strictEqual(compactsAt(manager(() => 200_000, { compaction: { reserveTokens: 900_000 } }), big, 100_001), true);
	assert.strictEqual(compactsAt(manager(() => 200_000, { compaction: { enabled: false } }), big, 900_000), false);
});

test('a model that hands the work to others keeps its own threshold', () => {
	// pi compares with the room of the model that answered, which can be far smaller.
	const settings = manager(() => 200_000);
	const virtual = { ...big, api: 'pi-virtual' };
	assert.deepStrictEqual(settings.getCompactionSettings(virtual as never), SettingsManager.inMemory().getCompactionSettings(virtual as never));
});

test('a change of the setting reaches a chat that is already open', () => {
	let limit = 0;
	const settings = manager(() => limit);
	assert.strictEqual(compactsAt(settings, big, 250_000), false);
	limit = 200_000;
	assert.strictEqual(compactsAt(settings, big, 250_000), true);
});

test('nothing is written to the profile', () => {
	const settings = manager(() => 200_000);
	settings.getCompactionSettings(big as never);
	assert.strictEqual(settings.getGlobalSettings().compaction, undefined);
});

test('a value that is not a sensible limit counts as none', () => {
	for (const value of [undefined, null, '200000', Number.NaN, -1, 5_000, Infinity]) {
		assert.strictEqual(summarizeLimit(value), 0, String(value));
	}
	assert.strictEqual(summarizeLimit(300_000), 300_000);
});

test('Status shows the limit as the room of the chat only while it is the one in force', () => {
	assert.deepStrictEqual(roomInUse(1_000_000, 800_000, 200_000), { contextWindow: 200_000, reserveTokens: 0 });
	assert.deepStrictEqual(roomInUse(128_000, 16_384, 200_000), { contextWindow: 128_000, reserveTokens: 16_384 });
	assert.deepStrictEqual(roomInUse(1_000_000, 16_384, 0), { contextWindow: 1_000_000, reserveTokens: 16_384 });
});

test('a chat is summarized at 200,000 tokens unless the owner chooses otherwise', () => {
	const source = fs.readFileSync(path.join(import.meta.dirname, '..', '..', '..', 'src', 'vs', 'workbench', 'contrib', 'picode', 'browser', 'picodeConfiguration.ts'), 'utf8');
	assert.match(source, /'picode\.chat\.summarizeAt': \{[^}]*default: 200_000,/);
});

test('every start of pi goes through the limit', () => {
	const source = fs.readFileSync(path.join(import.meta.dirname, '..', 'src', 'folder-trust.ts'), 'utf8');
	assert.match(source, /limitCompaction\(/);
});
