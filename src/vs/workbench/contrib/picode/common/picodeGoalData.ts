/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** The goal of a chat as the connector answers it (`goal-mode.ts` in `extensions/picode`). */

export const PICODE_GOAL_STATES = ['running', 'pausing', 'paused', 'limit', 'needsYou', 'stuck', 'done'] as const;
export type PicodeGoalState = typeof PICODE_GOAL_STATES[number];

export interface PicodeGoal {
	readonly text: string;
	readonly step: number;
	readonly limit: number;
	readonly state: PicodeGoalState;
}

/** Reads the connector's answer; anything else is no goal. */
export function goalOf(raw: unknown): PicodeGoal | undefined {
	const { text, step, limit, state } = (raw ?? {}) as Record<string, unknown>;
	return typeof text === 'string' && text.length > 0 && typeof step === 'number' && typeof limit === 'number' && limit > 0
		&& PICODE_GOAL_STATES.includes(state as PicodeGoalState)
		? { text, step, limit, state: state as PicodeGoalState } : undefined;
}

/** The chat box's text once it asks for a goal: what was already written becomes the goal. */
export function asGoalMessage(input: string): string {
	const text = input.trim();
	return text.startsWith('/') ? input : `/goal ${text}`;
}

/** The same for learning a skill: what was already written says what to learn. */
export function asLearnMessage(input: string): string {
	const text = input.trim();
	return text.startsWith('/') ? input : `/learn ${text}`;
}
