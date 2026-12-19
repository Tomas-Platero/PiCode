/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * What the startup card shows: where each part of the agent stands right now.
 *
 * - `memory` starts with the window (`engram-activation.ts`).
 * - `pi` and `gentle` load together, when the first chat creates its session (`agent.ts`). Until
 *   then they stay `waiting`: nothing is loading, and the card says so instead of spinning.
 * - `off` means the part is switched off in the settings, so the card leaves it out.
 */

export type StartupState = 'off' | 'waiting' | 'starting' | 'ready' | 'failed';
export type StartupPart = 'memory' | 'pi' | 'gentle';

export interface StartupStatus {
	readonly memory: StartupState;
	readonly pi: StartupState;
	readonly gentle: StartupState;
}

/** The command the workbench reads. Answers with a plain object, never a rejection. */
export const STARTUP_STATUS_COMMAND = 'picode.startup.status';

const status: Record<StartupPart, StartupState> = { memory: 'waiting', pi: 'waiting', gentle: 'waiting' };

export function setStartupState(part: StartupPart, state: StartupState): void {
	status[part] = state;
}

export function startupStatus(): StartupStatus {
	return { ...status };
}

/**
 * Runs one startup step and records how it went. A failure is recorded and then passed on, so the
 * caller still sees the error it always saw.
 */
export async function trackStartup<T>(parts: readonly StartupPart[], start: () => Promise<T>): Promise<T> {
	// A part already up is not starting again when a later chat prepares its own agent: the card
	// would otherwise pop up for every new session. A failure is still recorded.
	for (const part of parts) {
		if (status[part] !== 'ready') {
			setStartupState(part, 'starting');
		}
	}
	try {
		const value = await start();
		for (const part of parts) { setStartupState(part, 'ready'); }
		return value;
	} catch (error) {
		for (const part of parts) { setStartupState(part, 'failed'); }
		throw error;
	}
}
