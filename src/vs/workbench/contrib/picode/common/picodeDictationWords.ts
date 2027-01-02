/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** The words dictation leans towards, between the settings file (a list) and the field (commas). */

const MAX_WORDS = 100;
const MAX_WORD_LENGTH = 40;

export function dictationWordsText(stored: unknown): string {
	return Array.isArray(stored) ? stored.filter(word => typeof word === 'string').join(', ') : '';
}

/** What was typed, as the list to save. A word too long to be one is left out, so the field shows it was not kept. */
export function dictationWordsList(typed: string): string[] {
	const words = typed.split(/[,，、;\n]/).map(word => word.trim().replace(/\s+/g, ' ')).filter(word => word !== '' && word.length <= MAX_WORD_LENGTH);
	return [...new Set(words)].slice(0, MAX_WORDS);
}
