/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/**
 * Telling which speech model a folder holds.
 *
 * Dictation ships with one model (NVIDIA Parakeet), but the engine under it (sherpa-onnx) reads
 * others, Whisper among them. A person can point PiCode at a folder with such a model; this reads
 * the file names, as sherpa-onnx publishes them, and says what to load, or says in plain words
 * why the folder cannot be used.
 */

import * as fs from 'fs';
import * as path from 'path';
import { l10n } from './l10n.ts';

export type VoiceModelChoice =
	| { readonly kind: 'whisper'; readonly encoder: string; readonly decoder: string; readonly tokens: string }
	| { readonly kind: 'transducer'; readonly encoder: string; readonly decoder: string; readonly joiner: string; readonly tokens: string };

export type VoiceModelLookup = { readonly ok: true; readonly model: VoiceModelChoice } | { readonly ok: false; readonly message: string };

/** Of several matching files, the lighter int8 one when there is one, as the sherpa-onnx packages ship both. */
function pick(files: readonly string[], part: string): string | undefined {
	const matches = files.filter(name => name.toLowerCase().includes(part) && name.toLowerCase().endsWith('.onnx'));
	return matches.find(name => name.toLowerCase().includes('int8')) ?? matches.sort()[0];
}

/** Reads a folder's file names and says which model it is. `listing` is only for tests. */
export function findVoiceModel(folder: string, listing?: readonly string[]): VoiceModelLookup {
	let files: readonly string[];
	try {
		files = listing ?? fs.readdirSync(folder);
	} catch {
		return { ok: false, message: l10n.t('The folder for the dictation model could not be opened.') };
	}
	const encoder = pick(files, 'encoder');
	const decoder = pick(files, 'decoder');
	const joiner = pick(files, 'joiner');
	const tokens = files.find(name => name.toLowerCase() === 'tokens.txt') ?? files.find(name => name.toLowerCase().endsWith('tokens.txt'));
	if (encoder === undefined || decoder === undefined || tokens === undefined) {
		return { ok: false, message: l10n.t('That folder does not hold a Whisper model. It needs the encoder, the decoder and the tokens file.') };
	}
	const at = (name: string) => path.join(folder, name);
	if (joiner !== undefined) {
		return { ok: true, model: { kind: 'transducer', encoder: at(encoder), decoder: at(decoder), joiner: at(joiner), tokens: at(tokens) } };
	}
	return { ok: true, model: { kind: 'whisper', encoder: at(encoder), decoder: at(decoder), tokens: at(tokens) } };
}

/** What sherpa-onnx's recogniser is built from for a model; `language` empty lets Whisper work out the language. */
export function recognizerConfig(model: VoiceModelChoice, language: string): Record<string, unknown> {
	const base = { numThreads: 4, provider: 'cpu', tokens: model.tokens };
	if (model.kind === 'whisper') {
		return {
			featConfig: { sampleRate: 16000, featureDim: 80 },
			modelConfig: { ...base, whisper: { encoder: model.encoder, decoder: model.decoder, language, task: 'transcribe', tailPaddings: -1 } },
		};
	}
	return {
		featConfig: { sampleRate: 16000, featureDim: 80 },
		modelConfig: { ...base, transducer: { encoder: model.encoder, decoder: model.decoder, joiner: model.joiner }, modelType: 'transducer' },
	};
}
