/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/**
 * The person's own words, which dictation should lean towards: names, products, technical terms.
 *
 * The speech engine calls them hotwords. They only work with PiCode's own model: Whisper has no such
 * thing, and for somebody else's model PiCode cannot know how its vocabulary is written.
 */

export const MAX_WORDS = 100;
export const MAX_WORD_LENGTH = 40;

/**
 * How hard the engine leans towards the words. Measured on 2027-01-02 with spoken Spanish and English:
 * at 1.5 names came out right and sentences without them did not change; from 2 on, it heard the
 * words where nobody had said them.
 */
const WORDS_SCORE = 1.5;

/**
 * The words as the engine can take them, whatever is in the settings file. `/` separates words for
 * the engine and a part that starts with `:`, `#` or `@` is an instruction to it, so none get through.
 */
export function dictationWords(stored: unknown): string[] {
	if (!Array.isArray(stored)) {
		return [];
	}
	const words = new Set<string>();
	for (const entry of stored) {
		if (typeof entry !== 'string') {
			continue;
		}
		const word = entry.normalize('NFC').replace(/[\/\p{C}]/gu, ' ').split(/\s+/).map(part => part.replace(/^[:#@]+/, '')).filter(part => part !== '').join(' ');
		if (word.length > MAX_WORD_LENGTH || !/[\p{L}\p{N}]/u.test(word) || words.has(word)) {
			continue;
		}
		words.add(word);
		if (words.size === MAX_WORDS) {
			break;
		}
	}
	return [...words];
}

/** The pieces the model writes with, in the form the engine reads them, taken from its `tokens.txt`. */
export function piecesVocabulary(tokens: string): string {
	let out = '';
	for (const line of tokens.split('\n')) {
		const match = /^(\S+) (\d+)$/.exec(line.trimEnd());
		if (match !== null && !/^<.*>$/.test(match[1])) {
			out += `${match[1]}\t-${match[2]}\n`;
		}
	}
	return out;
}

/** The recogniser's settings with the words in play; `vocabularyFile` holds `piecesVocabulary`. */
export function withWords<T extends { readonly modelConfig: object }>(config: T, vocabularyFile: string): T & Record<string, unknown> {
	return {
		...config,
		modelConfig: { ...config.modelConfig, modelingUnit: 'bpe', bpeVocab: vocabularyFile },
		decodingMethod: 'modified_beam_search',
		maxActivePaths: 4,
		hotwordsScore: WORDS_SCORE,
	};
}

/** The words as one recording takes them. */
export function joinWords(words: readonly string[]): string {
	return words.join('/');
}
