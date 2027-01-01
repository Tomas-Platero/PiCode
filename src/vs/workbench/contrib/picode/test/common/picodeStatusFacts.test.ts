/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as assert from 'node:assert/strict';
import { test } from 'node:test';
import { isConnectorWorking, type IStatusReading, type IStatusSources, statusFacts } from '../../common/picodeStatusFacts.js';

const facts = (reading: IStatusReading, more: Partial<IStatusSources> = {}) =>
	Object.fromEntries(statusFacts({ reading, sync: 'off', editor: 'unknown', outdatedExtensions: 0, ...more }).map(({ id, ...fact }) => [id, fact]));

test('a new PiCode: the model is missing and the rest is quiet', () => {
	assert.deepEqual(facts({}), {
		model: { tone: 'attention', kind: 'modelMissing' },
		mcp: { tone: 'quiet', kind: 'none' },
		sync: { tone: 'quiet', kind: 'syncOff' },
		updates: { tone: 'quiet', kind: 'notChecked' },
	});
});

test('the model of the chat wins over the default one, without its provider', () => {
	assert.equal(facts({ model: 'omni/deepseek/v4', defaultModel: 'gpt' }).model.text, 'v4');
	assert.equal(facts({ defaultModel: 'gpt' }).model.text, 'gpt');
});

test('the card names the model the chat shows, even with none saved', () => {
	assert.deepEqual(facts({}, { chatModel: 'Main model' }).model, { tone: 'ok', kind: 'model', text: 'Main model' });
	assert.equal(facts({ model: 'omni/v4' }, { chatModel: 'A/B model' }).model.text, 'A/B model');
});

test('usage says the window that runs out first', () => {
	const windows = [{ usedPercent: 12 }, { usedPercent: 41.6 }];
	assert.deepEqual(facts({ subscription: { windows, limitReached: false } }).usage, { tone: 'ok', kind: 'used', count: 42 });
	assert.equal(facts({ subscription: { windows: [{ usedPercent: 93 }], limitReached: false } }).usage.tone, 'attention');
	assert.equal(facts({ subscription: { windows, limitReached: true } }).usage.kind, 'limitReached');
	assert.equal(facts({ subscription: { windows: [], limitReached: false } }).usage, undefined);
});

test('servers: only the ones turned on, never PiCode\'s own, and a pending sign-in first', () => {
	const on = { on: true, signIn: 'ok' };
	assert.deepEqual(facts({ mcpServers: [on, on, { on: false }, { on: true, internal: true }] }).mcp, { tone: 'ok', kind: 'servers', count: 2 });
	assert.deepEqual(facts({ mcpServers: [on, { on: true, signIn: 'needed' }] }).mcp, { tone: 'attention', kind: 'serversSignIn', count: 1 });
	assert.equal(facts({ mcpServers: [{ on: false, signIn: 'needed' }] }).mcp.kind, 'none');
});

test('servers: one that did not answer is not counted as on, and is said after a pending sign-in', () => {
	const on = { on: true, signIn: 'ok' };
	const failing = { ...on, failing: true };
	assert.deepEqual(facts({ mcpServers: [on, failing, failing] }).mcp, { tone: 'attention', kind: 'serversFailing', count: 2 });
	assert.equal(facts({ mcpServers: [failing, { on: true, signIn: 'needed' }] }).mcp.kind, 'serversSignIn');
	assert.deepEqual([on, failing].map(isConnectorWorking), [true, false]);
});

test('connectors: apps, servers and Pro apps in one figure', () => {
	const mcpServers = [{ on: true, signIn: 'ok' }, { on: true, signIn: 'unknown' }, { on: false }];
	assert.deepEqual(facts({ mcpServers }, { proApps: 2 }).mcp, { tone: 'ok', kind: 'servers', count: 4 });
	assert.deepEqual(facts({}, { proApps: 1 }).mcp, { tone: 'ok', kind: 'servers', count: 1 });
	assert.equal(facts({ mcpServers: [{ on: true, signIn: 'needed' }] }, { proApps: 1 }).mcp.kind, 'serversSignIn');
});

test('sync says off, under way, done or waiting for the person', () => {
	assert.equal(facts({}, { sync: 'syncing' }).sync.kind, 'syncing');
	assert.equal(facts({}, { sync: 'synced' }).sync.kind, 'synced');
	assert.equal(facts({}, { sync: 'attention' }).sync.tone, 'attention');
});

test('updates adds up PiCode, its agent and the extensions', () => {
	assert.deepEqual(facts({ updates: { targets: [1, 2] } }, { editor: 'available', outdatedExtensions: 3 }).updates, { tone: 'attention', kind: 'available', count: 6 });
	assert.equal(facts({ updates: { targets: [] } }).updates.kind, 'upToDate');
	assert.equal(facts({ updates: { targets: [1] } }, { editor: 'restart' }).updates.kind, 'restart');
	assert.equal(facts({ runtime: 'external', updates: { targets: [1] } }).updates.kind, 'upToDate');
});
