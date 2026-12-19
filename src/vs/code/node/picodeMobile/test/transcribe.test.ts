/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanTranscript, createTranscriber, describeTranscription } from '../transcribe.js';
import { MAX_TRANSCRIBE_AUDIO_BASE64, parseClientMessage } from '../protocol.js';

test('openai transcription posts multipart audio and returns the text', async () => {
	let url = '';
	let init: RequestInit | undefined;
	const fakeFetch = async (input: string, options?: RequestInit) => {
		url = input;
		init = options;
		return new Response(JSON.stringify({ text: ' ¿Qué tal? ' }), { status: 200, headers: { 'content-type': 'application/json' } });
	};
	const transcribe = createTranscriber({
		env: { PICODE_TRANSCRIBE_PROVIDER: 'openai', OPENAI_API_KEY: 'sk-test' },
		fetchImpl: fakeFetch as typeof fetch,
	});
	const result = await transcribe(Buffer.from('RIFF'), 'audio/wav', 'es');
	assert.equal(result.text, '¿Qué tal?');
	assert.equal(url, 'https://api.openai.com/v1/audio/transcriptions');
	assert.equal(init?.method, 'POST');
	assert.equal((init?.headers as Record<string, string>).authorization, 'Bearer sk-test');
	const body = init?.body as FormData;
	assert.equal(body.get('model'), 'gpt-4o-mini-transcribe');
	assert.equal(body.get('response_format'), 'json');
	assert.equal(body.get('language'), 'es');
});

test('openai transcription needs a key', async () => {
	const transcribe = createTranscriber({ env: { PICODE_TRANSCRIBE_PROVIDER: 'openai' } });
	await assert.rejects(() => transcribe(Buffer.from('x'), 'audio/wav'), /OPENAI_API_KEY/);
});

test('deepgram transcription asks for smart formatting and detected language', async () => {
	let url = '';
	let init: RequestInit | undefined;
	const fakeFetch = async (input: string, options?: RequestInit) => {
		url = input;
		init = options;
		return new Response(
			JSON.stringify({ results: { channels: [{ detected_language: 'es', alternatives: [{ transcript: '¿qué tal estás?' }] }] } }),
			{ status: 200, headers: { 'content-type': 'application/json' } },
		);
	};
	const transcribe = createTranscriber({ env: { DEEPGRAM_API_KEY: 'dg-test' }, fetchImpl: fakeFetch as typeof fetch });
	const result = await transcribe(Buffer.from('wav'), 'audio/wav');
	assert.equal(result.text, '¿qué tal estás?');
	assert.equal(result.language, 'es');
	const params = new URL(url).searchParams;
	assert.equal(params.get('model'), 'nova-3');
	assert.equal(params.get('smart_format'), 'true');
	assert.equal(params.get('punctuate'), 'true');
	assert.equal(params.get('detect_language'), 'true');
	assert.equal((init?.headers as Record<string, string>).authorization, 'Token dg-test');
});

test('whisper without a model points to translation.json', async () => {
	const transcribe = createTranscriber({ env: {} });
	await assert.rejects(() => transcribe(Buffer.from('x'), 'audio/wav'), /not configured/);
});

test('mobile/transcription.json configures local whisper without keys', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'transcribe-settings-'));
	try {
		writeFileSync(join(dir, 'transcription.json'), JSON.stringify({ provider: 'whisper', model: 'ignored' }));
		const transcribe = createTranscriber({ stateDir: dir, env: {} });
		await assert.rejects(() => transcribe(Buffer.from('x'), 'audio/wav'), /not configured/);
		writeFileSync(join(dir, 'transcription.json'), '{not json');
		await assert.rejects(() => transcribe(Buffer.from('x'), 'audio/wav'), /transcription\.json could not be read/);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('describes the transcription backend without running a model or exposing keys', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'transcribe-status-'));
	try {
		assert.deepEqual(await describeTranscription({ stateDir: dir, env: {} }), {
			provider: 'whisper',
			model: 'whisper-cli',
			ready: false,
			detail: 'No transcription model is configured.',
		});
		writeFileSync(join(dir, 'transcription.json'), JSON.stringify({ provider: 'openai' }));
		const missing = await describeTranscription({ stateDir: dir, env: {} });
		assert.equal(missing.provider, 'openai');
		assert.equal(missing.ready, false);
		const ready = await describeTranscription({ stateDir: dir, env: { OPENAI_API_KEY: 'secret' } });
		assert.deepEqual(ready, { provider: 'openai', model: 'gpt-4o-mini-transcribe', ready: true });
		assert.ok(!JSON.stringify(ready).includes('secret'));
		writeFileSync(join(dir, 'transcription.json'), JSON.stringify({ provider: 'whisper', whisperModel: join(dir, 'missing.bin') }));
		const whisper = await describeTranscription({ stateDir: dir, env: {} });
		assert.equal(whisper.provider, 'whisper');
		assert.equal(whisper.ready, false);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('non-speech annotations are stripped from transcripts', () => {
	assert.equal(cleanTranscript('[Música]'), '');
	assert.equal(cleanTranscript('[BLANK_AUDIO]'), '');
	assert.equal(cleanTranscript('(música) Hola, ¿qué tal?'), 'Hola, ¿qué tal?');
	assert.equal(cleanTranscript('[Música de fondo] Hola, ¿qué tal?'), 'Hola, ¿qué tal?');
	assert.equal(cleanTranscript('Hola (por favor), ¿puedes revisar?'), 'Hola (por favor), ¿puedes revisar?');
});

test('transcribe frames are validated', () => {
	const audio = Buffer.from('RIFF').toString('base64');
	assert.deepEqual(parseClientMessage({ type: 'transcribe', id: 't1', mime: 'audio/wav', audio }), {
		type: 'transcribe',
		id: 't1',
		mime: 'audio/wav',
		audio,
		language: undefined,
		interim: undefined,
	});
	assert.equal(parseClientMessage({ type: 'transcribe', mime: 'audio/wav', audio }), 'id required');
	assert.equal(parseClientMessage({ type: 'transcribe', id: 't1', mime: 'text/plain', audio }), 'unsupported audio type');
	assert.equal(parseClientMessage({ type: 'transcribe', id: 't1', mime: 'audio/wav', audio: 'no!' }), 'audio must be base64');
	assert.equal(
		parseClientMessage({ type: 'transcribe', id: 't1', mime: 'audio/wav', audio: 'A'.repeat(MAX_TRANSCRIBE_AUDIO_BASE64 + 1) }),
		'audio too large',
	);
	assert.equal(parseClientMessage({ type: 'transcribe', id: 't1', mime: 'audio/wav', audio, language: '12' }), 'invalid language');
	const interim = parseClientMessage({ type: 'transcribe', id: 't1', mime: 'audio/wav', audio, interim: true });
	assert.ok(typeof interim !== 'string');
	assert.equal(interim.type === 'transcribe' && interim.interim, true);
	assert.equal(parseClientMessage({ type: 'transcribe', id: 't1', mime: 'audio/wav', audio, interim: 'yes' }), 'interim must be a boolean');
});
