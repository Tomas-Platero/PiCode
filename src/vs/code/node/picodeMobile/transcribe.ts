/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { availableParallelism, tmpdir } from 'node:os';
import { basename, isAbsolute, join } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface Transcript {
	text: string;
	language?: string;
}

/** Turns recorded audio from the phone into text with the model this computer is configured with. */
export type Transcribe = (audio: Buffer, mime: string, language?: string, interim?: boolean) => Promise<Transcript>;

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const MIME_EXTENSIONS: Record<string, string> = {
	'audio/wav': 'wav',
	'audio/x-wav': 'wav',
	'audio/mp4': 'm4a',
	'audio/m4a': 'm4a',
	'audio/x-m4a': 'm4a',
	'audio/webm': 'webm',
	'audio/ogg': 'ogg',
	'audio/mpeg': 'mp3',
};

function extensionFor(mime: string): string {
	return MIME_EXTENSIONS[mime] ?? 'wav';
}

/** Strips non-speech annotations whisper adds on silence or noise (`[Música]`, `[BLANK_AUDIO]`, `♪…♪`). */
export function cleanTranscript(raw: string): string {
	return raw
		.replace(/\[[^\]]*\]/g, ' ')
		.replace(/♪[^♪]*♪/g, ' ')
		.replace(/\((?:music|música|musica|applause|aplausos|laughter|risas|silence|silencio|inaudible|noise|ruido|background noise)[^)]*\)/gi, ' ')
		.replace(/[ \t]+/g, ' ')
		.replace(/\s*\n\s*/g, ' ')
		.replace(/^[\s,.;:!?-]+/, '')
		.trim();
}

/** Local settings kept in `<stateDir>/transcription.json`; API keys stay in environment variables, never in that file. */
interface TranscriptionSettings {
	provider?: string;
	model?: string;
	whisperModel?: string;
	whisperFastModel?: string;
	whisperBin?: string;
	ffmpeg?: string;
}

async function readSettings(stateDir: string | undefined): Promise<TranscriptionSettings> {
	if (!stateDir) {
		return {};
	}
	let raw: unknown;
	try {
		raw = JSON.parse(await readFile(join(stateDir, 'transcription.json'), 'utf8'));
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
			return {};
		}
		throw new Error(`transcription.json could not be read: ${error instanceof Error ? error.message : String(error)}`);
	}
	if (typeof raw !== 'object' || raw === null) {
		throw new Error('transcription.json must be a JSON object');
	}
	const source = raw as Record<string, unknown>;
	const settings: TranscriptionSettings = {};
	for (const key of ['provider', 'model', 'whisperModel', 'whisperFastModel', 'whisperBin', 'ffmpeg'] as const) {
		const value = source[key];
		if (typeof value === 'string' && value.trim().length > 0) {
			settings[key] = value.trim();
		}
	}
	return settings;
}

export interface TranscriptionStatus {
	readonly provider: 'whisper' | 'openai' | 'deepgram' | 'unknown';
	readonly model?: string;
	readonly ready: boolean;
	readonly detail?: string;
}

/**
 * Reports which transcription backend Remote Mobile will use and whether it looks ready, without
 * running a model. Read-only for PiCode's settings page; API keys stay in environment variables.
 */
export async function describeTranscription(options: { stateDir?: string; env?: NodeJS.ProcessEnv } = {}): Promise<TranscriptionStatus> {
	const env = options.env ?? process.env;
	let settings: TranscriptionSettings;
	try {
		settings = await readSettings(options.stateDir);
	} catch (error) {
		return { provider: 'unknown', ready: false, detail: error instanceof Error ? error.message : String(error) };
	}
	const configured = (env.PICODE_TRANSCRIBE_PROVIDER ?? settings.provider ?? '').trim().toLowerCase();
	const provider = configured || (env.OPENAI_API_KEY ? 'openai' : env.DEEPGRAM_API_KEY ? 'deepgram' : 'whisper');
	const modelSetting = env.PICODE_TRANSCRIBE_MODEL ?? settings.model;
	if (provider === 'openai') {
		const model = modelSetting ?? 'gpt-4o-mini-transcribe';
		const ready = Boolean(env.OPENAI_API_KEY);
		return { provider, model, ready, ...(ready ? {} : { detail: 'OPENAI_API_KEY is not set on this computer.' }) };
	}
	if (provider === 'deepgram') {
		const model = modelSetting ?? 'nova-3';
		const ready = Boolean(env.DEEPGRAM_API_KEY);
		return { provider, model, ready, ...(ready ? {} : { detail: 'DEEPGRAM_API_KEY is not set on this computer.' }) };
	}
	if (provider === 'whisper') {
		const bin = env.PICODE_WHISPER_BIN ?? settings.whisperBin ?? 'whisper-cli';
		const model = env.PICODE_WHISPER_MODEL ?? settings.whisperModel;
		if (!model) {
			return { provider, model: bin, ready: false, detail: 'No transcription model is configured.' };
		}
		const modelPresent = !isAbsolute(model) || existsSync(model);
		return {
			provider,
			model: basename(model) || model,
			ready: modelPresent,
			...(modelPresent ? {} : { detail: 'The transcription model file was not found.' }),
		};
	}
	return { provider: 'unknown', ready: false, detail: `Unknown transcription provider: ${provider}` };
}

/**
 * Picks the transcription backend: `PICODE_TRANSCRIBE_PROVIDER` (or `provider` in transcription.json)
 * forces whisper/openai/deepgram; otherwise OpenAI when OPENAI_API_KEY is set, then Deepgram, then local whisper.
 */
export function createTranscriber(options: { stateDir?: string; env?: NodeJS.ProcessEnv; fetchImpl?: FetchLike } = {}): Transcribe {
	const env = options.env ?? process.env;
	const fetchImpl = options.fetchImpl ?? fetch;
	return async (audio, mime, language, interim) => {
		const settings = await readSettings(options.stateDir);
		const provider =
			(env.PICODE_TRANSCRIBE_PROVIDER ?? settings.provider ?? '').trim().toLowerCase() ||
			(env.OPENAI_API_KEY ? 'openai' : env.DEEPGRAM_API_KEY ? 'deepgram' : 'whisper');
		const model = env.PICODE_TRANSCRIBE_MODEL ?? settings.model;
		switch (provider) {
			case 'openai':
				return openAiTranscriber(env, fetchImpl, model)(audio, mime, language);
			case 'deepgram':
				return deepgramTranscriber(env, fetchImpl, model)(audio, mime, language);
			case 'whisper': {
				const configured = Number.parseInt(env.PICODE_WHISPER_THREADS ?? '', 10);
				const threads = Number.isInteger(configured) && configured > 0 ? configured : Math.min(16, Math.max(1, availableParallelism()));
				return whisperTranscriber(audio, mime, language, {
					model: env.PICODE_WHISPER_MODEL ?? settings.whisperModel,
					fastModel: env.PICODE_WHISPER_FAST_MODEL ?? settings.whisperFastModel,
					interim: interim === true,
					bin: env.PICODE_WHISPER_BIN ?? settings.whisperBin ?? 'whisper-cli',
					ffmpeg: env.PICODE_FFMPEG ?? settings.ffmpeg ?? 'ffmpeg',
					threads,
				});
			}
			default:
				throw new Error(`unknown transcription provider: ${provider}`);
		}
	};
}

function openAiTranscriber(env: NodeJS.ProcessEnv, fetchImpl: FetchLike, model: string | undefined): Transcribe {
	return async (audio, mime, language) => {
		const key = env.OPENAI_API_KEY;
		if (!key) {
			throw new Error('OPENAI_API_KEY is not set on the computer');
		}
		const base = (env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/+$/, '');
		const form = new FormData();
		form.append('file', new Blob([Uint8Array.from(audio)], { type: mime }), `voice.${extensionFor(mime)}`);
		form.append('model', model ?? 'gpt-4o-mini-transcribe');
		form.append('response_format', 'json');
		if (language) {
			form.append('language', language);
		}
		const response = await fetchImpl(`${base}/audio/transcriptions`, {
			method: 'POST',
			headers: { authorization: `Bearer ${key}` },
			body: form,
			signal: AbortSignal.timeout(60_000),
		});
		const body = (await response.json().catch(() => ({}))) as { text?: unknown; error?: { message?: unknown } };
		if (!response.ok) {
			const detail = typeof body.error?.message === 'string' ? body.error.message : `HTTP ${response.status}`;
			throw new Error(`transcription failed: ${detail}`);
		}
		if (typeof body.text !== 'string') {
			throw new Error('transcription failed: empty response');
		}
		const text = cleanTranscript(body.text);
		if (!text) {
			throw new Error('transcription failed: no speech detected');
		}
		return { text, language };
	};
}

function deepgramTranscriber(env: NodeJS.ProcessEnv, fetchImpl: FetchLike, model: string | undefined): Transcribe {
	return async (audio, mime, language) => {
		const key = env.DEEPGRAM_API_KEY;
		if (!key) {
			throw new Error('DEEPGRAM_API_KEY is not set on the computer');
		}
		const base = (env.DEEPGRAM_BASE_URL ?? 'https://api.deepgram.com/v1').replace(/\/+$/, '');
		const params = new URLSearchParams({ model: model ?? 'nova-3', smart_format: 'true', punctuate: 'true' });
		if (language) {
			params.set('language', language);
		} else {
			params.set('detect_language', 'true');
		}
		const response = await fetchImpl(`${base}/listen?${params.toString()}`, {
			method: 'POST',
			headers: { authorization: `Token ${key}`, 'content-type': mime },
			body: new Uint8Array(audio),
			signal: AbortSignal.timeout(60_000),
		});
		const body = (await response.json().catch(() => ({}))) as {
			err_msg?: unknown;
			results?: { channels?: { detected_language?: string; alternatives?: { transcript?: string }[] }[] };
		};
		if (!response.ok) {
			const detail = typeof body.err_msg === 'string' ? body.err_msg : `HTTP ${response.status}`;
			throw new Error(`transcription failed: ${detail}`);
		}
		const channel = body.results?.channels?.[0];
		const text = cleanTranscript(channel?.alternatives?.[0]?.transcript ?? '');
		if (!text) {
			throw new Error('transcription failed: no speech detected');
		}
		return { text, language: channel?.detected_language };
	};
}

/** Local whisper.cpp: no API key, any language, punctuation included. */
function whisperTranscriber(
	audio: Buffer,
	mime: string,
	language: string | undefined,
	options: { model: string | undefined; fastModel: string | undefined; interim: boolean; bin: string; ffmpeg: string; threads: number },
): Promise<Transcript> {
	return (async () => {
		const model = options.interim && options.fastModel ? options.fastModel : options.model;
		if (!model) {
			throw new Error('transcription is not configured on the computer (set PICODE_WHISPER_MODEL or add whisperModel to mobile/transcription.json)');
		}
		const dir = await mkdtemp(join(tmpdir(), 'picode-voice-'));
		try {
			const suffix = extensionFor(mime);
			const input = join(dir, `input.${suffix}`);
			await writeFile(input, audio);
			let wav = input;
			if (suffix !== 'wav') {
				wav = join(dir, 'input.wav');
				await execFileAsync(options.ffmpeg, ['-y', '-i', input, '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav], {
					timeout: 60_000,
				});
			}
			const prefix = join(dir, 'out');
			const args = ['-m', model, '-f', wav, '-l', language ?? 'auto', '-t', String(options.threads), '-otxt', '-of', prefix];
			const { stdout, stderr } = await execFileAsync(options.bin, args, { timeout: 120_000, maxBuffer: 16 * 1024 * 1024 });
			const text = cleanTranscript(await readFile(`${prefix}.txt`, 'utf8'));
			if (!text) {
				throw new Error('transcription failed: no speech detected');
			}
			const detected = /auto-detected language:\s*([a-zA-Z-]+)/.exec(`${stdout}\n${stderr}`)?.[1]?.toLowerCase();
			return { text, language: language ?? detected };
		} finally {
			await rm(dir, { recursive: true, force: true }).catch(() => undefined);
		}
	})();
}
