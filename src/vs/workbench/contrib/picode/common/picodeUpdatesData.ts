/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** Where each part of the Updates page stands, and what the page says about all of them together. */

export type PicodePartState = 'unknown' | 'checking' | 'current' | 'available' | 'working' | 'restart' | 'failed' | 'off';

/** The shape of the editor's update state this page reads (`platform/update/common/update.ts`). */
export interface IPicodeUpdateReading {
	readonly type: string;
	readonly error?: string;
}

/** `checked`: a check really finished, so an idle updater means there is nothing newer. */
export function editorPartState(state: IPicodeUpdateReading, checked: boolean): PicodePartState {
	switch (state.type) {
		case 'uninitialized': return 'unknown';
		case 'disabled': return 'off';
		case 'idle': return state.error ? 'failed' : checked ? 'current' : 'unknown';
		case 'checking for updates': return 'checking';
		case 'available for download':
		case 'downloaded': return 'available';
		case 'ready': return 'restart';
		default: return 'working';
	}
}

/** One answer for the whole page: what is under way first, then what the person can do, then the rest. */
export function overallState(parts: readonly PicodePartState[]): PicodePartState {
	for (const state of ['working', 'checking', 'restart', 'available', 'failed', 'unknown'] as const) {
		if (parts.includes(state)) {
			return state;
		}
	}
	return parts.includes('current') ? 'current' : 'off';
}
