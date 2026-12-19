/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

import * as assert from 'assert';
import { test } from 'node:test';
import { findVoiceModel, recognizerConfig } from '../src/voice-model.ts';
import { voiceManifestFor } from '../src/voice-install.ts';

const WHISPER = ['small-encoder.int8.onnx', 'small-decoder.int8.onnx', 'small-tokens.txt', 'small-encoder.onnx', 'small-decoder.onnx'];

test('a folder with a Whisper model is read, preferring the lighter int8 files', () => {
	const found = findVoiceModel('C:\\models\\whisper', WHISPER);
	assert.ok(found.ok);
	assert.strictEqual(found.model.kind, 'whisper');
	assert.ok(found.model.encoder.endsWith('small-encoder.int8.onnx'));
	assert.ok(found.model.tokens.endsWith('small-tokens.txt'));
});

test('a folder with a joiner is read as a transducer model', () => {
	const found = findVoiceModel('C:\\m', ['encoder.onnx', 'decoder.onnx', 'joiner.onnx', 'tokens.txt']);
	assert.ok(found.ok && found.model.kind === 'transducer');
});

test('a folder without the three files is refused in plain words', () => {
	const found = findVoiceModel('C:\\m', ['readme.md', 'small-encoder.onnx']);
	assert.ok(!found.ok);
	assert.match(found.message, /does not hold a Whisper model/);
	assert.ok(!findVoiceModel('Z:\\does-not-exist').ok);
});

test('the Whisper recogniser is asked to transcribe, in the chosen language or in whichever it hears', () => {
	const found = findVoiceModel('C:\\m', WHISPER);
	assert.ok(found.ok);
	const config = recognizerConfig(found.model, 'es') as { modelConfig: { whisper: { language: string; task: string } } };
	assert.strictEqual(config.modelConfig.whisper.language, 'es');
	assert.strictEqual(config.modelConfig.whisper.task, 'transcribe');
	assert.strictEqual((recognizerConfig(found.model, '') as typeof config).modelConfig.whisper.language, '');
});

test('with a model of their own only the engine is downloaded, not the 670 MB model', () => {
	const own = voiceManifestFor('win32', 'x64', true)!;
	const builtIn = voiceManifestFor('win32', 'x64')!;
	assert.strictEqual(own.modelFiles.length, 0);
	assert.notStrictEqual(own.id, builtIn.id);
	assert.strictEqual(own.packages, builtIn.packages);
});
