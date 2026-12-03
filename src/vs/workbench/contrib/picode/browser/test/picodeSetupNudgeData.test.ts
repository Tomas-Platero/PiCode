/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** When the chat asks for a provider and a model, and how many models each provider has. */

import assert from 'assert';
import { test } from 'node:test';
import { nudgeState } from '../picodeSetupNudgeData.js';
import { modelCountsByProvider } from '../picodeModelCounts.js';

test('no provider and no model asks for a provider first', () => {
	assert.strictEqual(nudgeState(0, 0, false), 'needs-provider');
});

test('a provider with no models yet asks for a model', () => {
	assert.strictEqual(nudgeState(1, 0, false), 'needs-model');
});

test('models to choose from are enough: the chat picks one on its own', () => {
	assert.strictEqual(nudgeState(1, 4, false), 'ready');
	assert.strictEqual(nudgeState(0, 4, false), 'ready');
});

test('a provider and a model mean the chat is ready', () => {
	assert.strictEqual(nudgeState(1, 4, true), 'ready');
});

test('models are counted per provider', () => {
	const counts = modelCountsByProvider(['openai', 'anthropic', 'openai']);
	assert.strictEqual(counts.get('openai'), 2);
	assert.strictEqual(counts.get('anthropic'), 1);
	assert.strictEqual(counts.get('google'), undefined);
});
