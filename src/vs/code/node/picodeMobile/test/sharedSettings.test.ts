/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseControllerMessage } from '../childProtocol.js';
import { newSessionDefaults, normalizeLanguage, normalizeSharedSettings, normalizeThinking, parseModelRef, sharedSettingsWire } from '../sharedSettings.js';

test('a model reference is provider and model id split at the first slash', () => {
	assert.deepEqual(parseModelRef('omni/deepseek/deepseek-v4-flash'), { provider: 'omni', modelId: 'deepseek/deepseek-v4-flash' });
	assert.equal(parseModelRef(''), undefined);
	assert.equal(parseModelRef('   '), undefined);
	assert.equal(parseModelRef('just-a-model'), undefined);
	assert.equal(parseModelRef('/leading'), undefined);
	assert.equal(parseModelRef('provider/'), undefined);
	assert.equal(parseModelRef('bad provider/model'), undefined);
});

test('thinking and language only accept their known shapes', () => {
	assert.equal(normalizeThinking('High'), 'high');
	assert.equal(normalizeThinking('max'), 'max');
	assert.equal(normalizeThinking('default'), undefined);
	assert.equal(normalizeThinking('ultra'), undefined);
	assert.equal(normalizeLanguage('es'), 'es');
	assert.equal(normalizeLanguage('pt-BR'), 'pt-BR');
	assert.equal(normalizeLanguage('spanish please'), undefined);
	assert.equal(normalizeLanguage(''), undefined);
});

test('flat config and nested settings normalize to the same shared shape', () => {
	const flat = normalizeSharedSettings({
		defaultModel: ' omni/deepseek/deepseek-v4-flash ',
		defaultThinking: 'medium',
		defaultPlan: true,
		voiceEnabled: false,
		voiceLanguage: 'es',
		voiceInterim: false,
	});
	assert.deepEqual(flat, {
		defaultModel: 'omni/deepseek/deepseek-v4-flash',
		defaultThinking: 'medium',
		defaultPlan: true,
		voice: { enabled: false, language: 'es', interim: false },
	});
	assert.deepEqual(normalizeSharedSettings(flat), flat);
});

test('bad or missing shared settings fall back to the safe defaults', () => {
	assert.deepEqual(normalizeSharedSettings(undefined), { defaultPlan: false, voice: { enabled: true, interim: true } });
	assert.deepEqual(normalizeSharedSettings({ defaultModel: 'broken', defaultThinking: 'nope', defaultPlan: 'yes', voiceEnabled: 'no' }), {
		defaultPlan: false,
		voice: { enabled: true, interim: true },
	});
});

test('wire settings follow the phone protocol', () => {
	assert.deepEqual(sharedSettingsWire({
		defaultModel: 'omni/deepseek/deepseek-v4-flash',
		defaultPlan: true,
		voice: { enabled: false, language: 'es', interim: false },
	}), {
		defaultModel: 'omni/deepseek/deepseek-v4-flash',
		defaultPlan: true,
		voiceEnabled: false,
		voiceLanguage: 'es',
		voiceInterim: false,
	});
	assert.deepEqual(sharedSettingsWire({ defaultPlan: false, voice: { enabled: true, interim: true } }), {
		defaultPlan: false,
		voiceEnabled: true,
		voiceInterim: true,
	});
});

test('the controller can push shared settings to a running child', () => {
	const parsed = parseControllerMessage({
		type: 'shared_settings',
		settings: { defaultModel: 'omni/deepseek/deepseek-v4-flash', defaultPlan: true, voice: { enabled: false, language: 'es', interim: false } },
	});
	assert.deepEqual(parsed, {
		type: 'shared_settings',
		settings: { defaultModel: 'omni/deepseek/deepseek-v4-flash', defaultPlan: true, voice: { enabled: false, language: 'es', interim: false } },
	});
});

test('new session defaults carry only usable values', () => {
	assert.deepEqual(newSessionDefaults({
		defaultModel: 'omni/deepseek/deepseek-v4-flash',
		defaultThinking: 'high',
		defaultPlan: true,
		voice: { enabled: true, interim: true },
	}), {
		model: { provider: 'omni', modelId: 'deepseek/deepseek-v4-flash' },
		thinking: 'high',
		plan: true,
	});
	assert.deepEqual(newSessionDefaults({ defaultModel: 'nope', defaultPlan: false, voice: { enabled: true, interim: true } }), { plan: false });
});
