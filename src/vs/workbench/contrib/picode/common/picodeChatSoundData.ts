/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** When a chat makes a sound: never, only with the window in the background, or always. */
export const CHAT_SOUND_SETTING = 'picode.chat.sound';

/** Which sound it is; each one has its own version for finishing and for needing the person. */
export const CHAT_SOUND_STYLE_SETTING = 'picode.chat.soundStyle';
export const CHAT_SOUND_STYLES = ['bell', 'wood', 'soft', 'glass', 'drop'] as const;
export type PicodeChatSoundStyle = typeof CHAT_SOUND_STYLES[number];

export function chatSoundStyle(stored: unknown): PicodeChatSoundStyle {
	return CHAT_SOUND_STYLES.find(style => style === stored) ?? 'bell';
}

export type PicodeChatMoment = 'finished' | 'needsYou';

export interface PicodeChatProgress {
	readonly active: boolean;
	readonly needsInput: boolean;
	/** The person stopped the answer. */
	readonly stopped: boolean;
}

/** An answer shorter than this makes no sound: opening an old chat replays its answers in an instant. */
const SHORTEST_ANSWER_MS = 1_000;

/** What just happened in a chat that is worth a sound. */
export function chatMoment(before: PicodeChatProgress, now: PicodeChatProgress, activeForMs: number): PicodeChatMoment | undefined {
	if (now.active && now.needsInput && !before.needsInput) {
		return 'needsYou';
	}
	return before.active && !now.active && !now.stopped && activeForMs >= SHORTEST_ANSWER_MS ? 'finished' : undefined;
}

export function soundAllowed(mode: unknown, windowFocused: boolean): boolean {
	return mode === 'always' || (mode === 'windowNotFocused' && !windowFocused);
}
