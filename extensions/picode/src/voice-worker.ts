/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/**
 * The process that listens and transcribes.
 *
 * Loading the speech model takes about two seconds and ~800 MB, and a native crash must not take
 * the editor with it, so all of it lives here, in a child of the extension host. The audio never
 * leaves this process: the parent says `start` and `stop` and gets the words back.
 *
 * Messages in:  { type: 'init', dir, words } · { type: 'start', microphone } · { type: 'stop' }
 *               · { type: 'microphones', dir }, which loads no model
 * Messages out: { type: 'ready' } · { type: 'listening' } · { type: 'partial', text }
 *               · { type: 'final', text } · { type: 'level', value } · { type: 'limit' } · { type: 'stopped' }
 *               · { type: 'microphones', list } · { type: 'error', message, code }
 *
 * `readWave` of sherpa-onnx is never used: Electron refuses the external buffers it returns. The
 * audio is handed over as ordinary JavaScript arrays, which is how the microphone delivers it.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { findVoiceModel, recognizerConfig } from './voice-model';
import { LiveDictation, mixToMono, type VoiceInput, type VoiceRecognizer } from './voice-engine';
import { listMicrophones, MicrophoneError, pickMicrophone, type InputDevice, type InputHost } from './voice-microphone';
import { joinWords, piecesVocabulary, withWords } from './voice-words';

type Incoming =
	| { readonly type: 'init'; readonly dir: string; readonly customModel?: string; readonly language?: string; readonly words?: readonly string[] }
	| { readonly type: 'microphones'; readonly dir: string }
	| { readonly type: 'start'; readonly microphone?: string }
	| { readonly type: 'stop' };

interface Sherpa {
	OfflineRecognizer: new (config: unknown) => {
		createStream(hotwords?: string): { acceptWaveform(w: { sampleRate: number; samples: Float32Array }): void };
		decode(stream: unknown): void;
		getResult(stream: unknown): { text: string };
	};
}

interface Cpal {
	defaultHost(): InputHost<CpalDevice>;
}
interface CpalDevice extends InputDevice {
	defaultInputConfig(): { channels(): number; sampleRate(): number };
	buildInputStream(config: unknown, format: string, onData: (data: Float32Array) => void, onError: (e: Error) => void): { play(): void; pause(): void; close(): void };
}

function send(message: Record<string, unknown>): void {
	process.send?.(message);
}

function errorText(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}

let dictation: LiveDictation | undefined;
/** The microphone for the recording about to start; empty is the system's. */
let microphone = '';

function loadCpal(dir: string): Cpal {
	return require(path.join(dir, 'node_modules', 'node-cpal')) as Cpal;
}

/** PiCode's own model, set to lean towards the person's words. The engine reads the file while loading, never later. */
function loadWithWords<R>(config: { readonly modelConfig: { readonly tokens: string } }, load: (config: unknown) => R): R {
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'picode-voice-'));
	try {
		const file = path.join(folder, 'pieces.vocab');
		fs.writeFileSync(file, piecesVocabulary(fs.readFileSync(config.modelConfig.tokens, 'utf8')));
		return load(withWords(config, file));
	} finally {
		fs.rmSync(folder, { recursive: true, force: true });
	}
}

function init(dir: string, customModel?: string, language: string = '', words: readonly string[] = []): void {
	const modules = path.join(dir, 'node_modules');
	const model = path.join(dir, 'model');
	const sherpa = require(path.join(modules, 'sherpa-onnx-node')) as Sherpa;
	const cpal = loadCpal(dir);
	const load = (config: unknown) => new sherpa.OfflineRecognizer(config);

	let recognizer: ReturnType<typeof load>;
	let hotwords: string | undefined;
	if (customModel !== undefined && customModel !== '') {
		const found = findVoiceModel(customModel);
		if (!found.ok) {
			throw new Error(found.message);
		}
		recognizer = load(recognizerConfig(found.model, language));
	} else {
		const config = {
			featConfig: { sampleRate: 16000, featureDim: 80 },
			modelConfig: {
				transducer: {
					encoder: path.join(model, 'encoder.int8.onnx'),
					decoder: path.join(model, 'decoder.int8.onnx'),
					joiner: path.join(model, 'joiner.int8.onnx'),
				},
				tokens: path.join(model, 'tokens.txt'),
				numThreads: 4,
				provider: 'cpu',
				modelType: 'nemo_transducer',
			},
		};
		if (words.length > 0) {
			recognizer = loadWithWords(config, load);
			hotwords = joinWords(words);
		} else {
			recognizer = load(config);
		}
	}

	const voiceRecognizer: VoiceRecognizer = {
		transcribe(samples, sampleRate) {
			const stream = hotwords === undefined ? recognizer.createStream() : recognizer.createStream(hotwords);
			stream.acceptWaveform({ sampleRate, samples });
			recognizer.decode(stream);
			return recognizer.getResult(stream).text;
		},
	};

	const openInput = (): VoiceInput => {
		const device = pickMicrophone(cpal.defaultHost(), microphone);
		const config = device.defaultInputConfig();
		const channels = config.channels();
		let stream: ReturnType<CpalDevice['buildInputStream']> | undefined;
		return {
			sampleRate: config.sampleRate(),
			start(onSamples, onError) {
				stream = device.buildInputStream(config, 'f32', data => onSamples(mixToMono(data, channels)), onError);
				stream.play();
			},
			stop() {
				try {
					stream?.pause();
					stream?.close();
				} catch {
					// The device may already be gone; stopping a dead stream is not worth an error.
				}
				stream = undefined;
			},
		};
	};

	dictation = new LiveDictation(openInput, voiceRecognizer, {
		onPartial: text => send({ type: 'partial', text }),
		onFinal: text => send({ type: 'final', text }),
		onLimit: () => send({ type: 'limit' }),
		onLevel: value => send({ type: 'level', value }),
	});
	send({ type: 'ready' });
}

process.on('message', (message: Incoming) => {
	try {
		switch (message.type) {
			case 'init':
				init(message.dir, message.customModel, message.language, message.words);
				break;
			case 'microphones':
				send({ type: 'microphones', list: listMicrophones(loadCpal(message.dir).defaultHost()) });
				break;
			case 'start':
				if (!dictation) {
					throw new Error('The speech engine is not loaded.');
				}
				microphone = message.microphone ?? '';
				dictation.start();
				send({ type: 'listening' });
				break;
			case 'stop': {
				if (!dictation) {
					throw new Error('The speech engine is not loaded.');
				}
				dictation.stop();
				send({ type: 'stopped' });
				break;
			}
		}
	} catch (err) {
		send({ type: 'error', message: errorText(err), ...(err instanceof MicrophoneError ? { code: err.code } : {}) });
	}
});
