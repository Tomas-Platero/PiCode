/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * When PiCode keeps the computer from idle sleep for pi (`picode.chat.keepAwake`), kept apart from
 * the window so it can be tested on its own.
 */

export const KEEP_AWAKE_SETTING = 'picode.chat.keepAwake';

export type KeepAwakeMode = 'whenPluggedIn' | 'always' | 'never';

const MODES: readonly KeepAwakeMode[] = ['whenPluggedIn', 'always', 'never'];

export function keepAwakeMode(value: unknown): KeepAwakeMode {
	return MODES.includes(value as KeepAwakeMode) ? value as KeepAwakeMode : 'whenPluggedIn';
}

/** What the connector says pi is doing (`PillStatus`), reduced to what matters here. */
export interface IPiWork {
	readonly running: boolean;
	readonly queued: number;
	readonly jobs: readonly unknown[];
}

/** pi has work: an answer in flight, messages waiting for their turn, or background jobs running. */
export function isPiWorking(status: IPiWork | undefined): boolean {
	return status !== undefined && (status.running || status.queued > 0 || status.jobs.length > 0);
}

export function shouldKeepAwake(mode: KeepAwakeMode, working: boolean, onBattery: boolean): boolean {
	return working && (mode === 'always' || (mode === 'whenPluggedIn' && !onBattery));
}
