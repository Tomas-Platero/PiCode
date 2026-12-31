/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** When a chat makes a sound: never, only with the window in the background, or always. */
export const CHAT_SOUND_SETTING = 'picode.chat.sound';

export type PicodeChatMoment = 'finished' | 'needsYou';

export interface PicodeChatProgress {
	readonly active: boolean;
	readonly needsInput: boolean;
	/** The person stopped the answer. */
	readonly stopped: boolean;
}

/** What just happened in a chat that is worth a sound. */
export function chatMoment(before: PicodeChatProgress, now: PicodeChatProgress): PicodeChatMoment | undefined {
	if (now.active && now.needsInput && !before.needsInput) {
		return 'needsYou';
	}
	return before.active && !now.active && !now.stopped ? 'finished' : undefined;
}

export function soundAllowed(mode: unknown, windowFocused: boolean): boolean {
	return mode === 'always' || (mode === 'windowNotFocused' && !windowFocused);
}
