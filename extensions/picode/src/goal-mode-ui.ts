/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** The editor half of goal mode (`goal-mode.ts`): the bar's commands, the question and the texts. */

import * as vscode from 'vscode';
import type { Risk } from './goal-guard';
import { readFile } from 'node:fs/promises';
import { DEFAULT_GOAL_STEPS, GOAL_ENV, GOAL_STEPS_SETTING, goalOfTranscript, goalSteps, Goals, type Goal } from './goal-mode';

const GOAL_STATE_COMMAND = 'picode.goal.state';
const GOAL_PAUSE_COMMAND = 'picode.goal.pause';
const GOAL_STOP_COMMAND = 'picode.goal.stop';
/** Registered by the bar over the chat box, so it draws the goal again as soon as it moves. */
const GOAL_REFRESH_COMMAND = 'picode.chat.goalBar.refresh';

const ENDED_KEY = 'picode.goals.ended';

/** The goals of this window. */
export let goals = new Goals();

/** Brings back the goal of a chat nobody has written in since PiCode opened. */
export async function recallGoal(chatKey: string, transcript: string | undefined): Promise<Goal | undefined> {
	if (goals.get(chatKey) === undefined && transcript !== undefined) {
		const goal = goalOfTranscript(await readFile(transcript, 'utf8').catch(() => ''));
		if (goal !== undefined) {
			goals.restore(chatKey, goal);
		}
	}
	return goals.get(chatKey);
}

export function configuredGoalSteps(): number {
	return goalSteps(vscode.workspace.getConfiguration().get(GOAL_STEPS_SETTING, DEFAULT_GOAL_STEPS));
}

export function riskQuestion(risk: Risk): { readonly title: string; readonly allow: string; readonly deny: string } {
	return {
		title: risk.kind === 'delete' ? vscode.l10n.t('Delete or discard this? {0}', risk.what) : vscode.l10n.t('Publish or send this? {0}', risk.what),
		allow: vscode.l10n.t('Allow once'),
		deny: vscode.l10n.t('Don\'t allow'),
	};
}

/** What `/goal` on its own answers. */
export function goalStatusText(goal: Goal | undefined): string {
	if (goal === undefined) {
		return vscode.l10n.t('🎯 Write **/goal** and what you want done, for example: `/goal fix the failing tests`. PiCode keeps working until it gets there. You can pause or stop it at any time, and it asks you before it publishes or deletes anything.');
	}
	return vscode.l10n.t('🎯 {0} — step {1} of {2}', goal.text, goal.step, goal.limit);
}

/** `transcriptOf` finds a chat's conversation file; `stop` ends the answer a chat is giving. */
export function registerGoalMode(memory: vscode.Memento, transcriptOf: (chatKey: string) => string | undefined, stop: (chatKey: string) => void): vscode.Disposable {
	goals = new Goals(memory.get<string[]>(ENDED_KEY, []), ended => { void memory.update(ENDED_KEY, ended); });
	const refresh = (chatKey?: string): void => { void Promise.resolve(vscode.commands.executeCommand(GOAL_REFRESH_COMMAND, chatKey)).catch(() => undefined); };
	// The bars drawn before this was ready ask again.
	setTimeout(refresh, 0);
	const withKey = (run: (chatKey: string) => unknown) => (chatKey: unknown) => typeof chatKey === 'string' && chatKey.length > 0 ? run(chatKey) : undefined;
	return vscode.Disposable.from(
		vscode.commands.registerCommand(GOAL_STATE_COMMAND, withKey(chatKey => recallGoal(chatKey, transcriptOf(chatKey)))),
		vscode.commands.registerCommand(GOAL_PAUSE_COMMAND, withKey(chatKey => goals.pause(chatKey))),
		vscode.commands.registerCommand(GOAL_STOP_COMMAND, withKey(chatKey => {
			const working = goals.isRunning(chatKey) || goals.get(chatKey)?.state === 'pausing';
			goals.clear(chatKey);
			if (working) {
				stop(chatKey);
			}
		})),
		goals.onDidChange(chatKey => {
			// The agents a goal starts are other processes: they learn it when they are born.
			if (goals.anyRunning()) {
				process.env[GOAL_ENV] = '1';
			} else {
				delete process.env[GOAL_ENV];
			}
			refresh(chatKey);
		}),
	);
}
