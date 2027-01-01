/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** What reading an answer aloud needs to decide: in which language, in what pieces and how. */

export interface ISpokenPart {
	readonly text: string;
	readonly tone: string;
}

/** The parts the connector answers with; the plain text when they are not usable. */
export function readSpokenParts(answer: unknown, text: string): readonly ISpokenPart[] {
	const parts = (Array.isArray(answer) ? answer : []).filter((part): part is ISpokenPart => typeof part?.text === 'string' && typeof part?.tone === 'string');
	return parts.length > 0 ? parts : [{ text, tone: 'neutral' }];
}

/** How a tone sounds with the computer's own voices, which only change speed and pitch. */
export function toneSound(tone: string): { readonly rate: number; readonly pitch: number } {
	switch (tone) {
		case 'warm': return { rate: 0.96, pitch: 1.08 };
		case 'excited': return { rate: 1.12, pitch: 1.2 };
		case 'serious': return { rate: 0.94, pitch: 0.88 };
		case 'calm': return { rate: 0.88, pitch: 0.96 };
		default: return { rate: 1, pitch: 1 };
	}
}

/** Pieces of a sentence or two: long ones can be cut short by the speech engine. */
export function speechPieces(text: string): readonly string[] {
	const pieces: string[] = [];
	for (const sentence of text.split(/(?<=[.!?…:;])\s+|(?<=[。！？])|\n+/).map(part => part.trim()).filter(part => part.length > 0)) {
		const last = pieces.length - 1;
		if (last >= 0 && pieces[last].length + sentence.length < 160) {
			pieces[last] += ` ${sentence}`;
		} else {
			pieces.push(...sentence.match(/.{1,220}(?:\s|$)|.{1,220}/gs) ?? []);
		}
	}
	return pieces.map(piece => piece.trim()).filter(piece => piece.length > 0);
}

const COMMON_WORDS: Readonly<Record<string, string>> = {
	en: 'the and is are to of in that it for you with this',
	es: 'el la los las que de y en un una por con para es se lo está',
	fr: 'le les des et est une dans pour vous que qui sur pas avec du',
	de: 'der die das und ist nicht ein eine mit für auf den sie zu',
	it: 'il che di è per un una non con sono della gli nel più',
	pt: 'o os que de e em um uma para com não é por do da você',
	pl: 'i w na z że się nie do jest to po od jak',
	cs: 'a se v na je že s z do to pro jako jsou',
	tr: 've bir bu için ile de da çok olarak gibi daha ne',
};

/** The language a text is written in, among those of PiCode; `fallback` when it cannot tell. */
export function textLanguage(text: string, fallback: string): string {
	for (const [language, letters] of [['ja', /[\u3040-\u30ff]/], ['ko', /[\uac00-\ud7af]/], ['ru', /[\u0400-\u04ff]{3}/], ['zh', /[\u4e00-\u9fff]/]] as const) {
		if (letters.test(text)) {
			return language === 'zh' && fallback.startsWith('zh') ? fallback : language;
		}
	}
	const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
	let best = fallback;
	let most = 1;
	for (const [language, common] of Object.entries(COMMON_WORDS)) {
		const set = new Set(common.split(' '));
		const count = words.filter(word => set.has(word)).length;
		if (count > most || (count === most && fallback.startsWith(language))) {
			best = fallback.startsWith(language) ? fallback : language;
			most = count;
		}
	}
	return best;
}

/** The voice for a language: the same region if there is one, then any of the language, on this computer first. */
export function pickVoice<T extends { readonly lang: string; readonly localService: boolean }>(voices: readonly T[], language: string): T | undefined {
	const wanted = language.toLowerCase();
	const score = (voice: T) => {
		const lang = voice.lang.toLowerCase().replace('_', '-');
		return (lang === wanted ? 4 : lang.split('-')[0] === wanted.split('-')[0] ? 2 : 0) + (voice.localService ? 1 : 0);
	};
	return voices.filter(voice => score(voice) >= 2).sort((left, right) => score(right) - score(left))[0];
}
