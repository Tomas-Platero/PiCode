/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved. Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/**
 * gentle-pi's second look at unfinished work (its "Gentle Momentum"): when the model stops with open
 * tasks in its list, it is asked once to go over them. gentle-pi only offers a command to turn it
 * off, and forgets the choice when the session starts again, so PiCode keeps it as a setting and
 * says it before each message.
 *
 * No `vscode` import, so `node --test` runs this file directly.
 */

export const UNFINISHED_WORK_SETTING = 'picode.chat.checkUnfinishedTasks';
export const MOMENTUM_COMMAND = 'gentle:momentum';
/** The reminder it puts in the conversation. It speaks to the model, so the chat does not draw it. */
export const MOMENTUM_MESSAGE_TYPE = 'gentle-momentum';

/** What this needs of a pi session. */
export interface MomentumSession {
	readonly extensionRunner?: {
		getCommand?(name: string): { handler(args: string, ctx: object): Promise<unknown> | unknown } | undefined;
		createCommandContext?(): object;
	};
}

/** Tells the session whether to take the second look, without the notice the command answers with. */
export async function setUnfinishedWorkCheck(session: MomentumSession, on: boolean): Promise<void> {
	const runner = session.extensionRunner;
	const command = runner?.getCommand?.(MOMENTUM_COMMAND);
	const context = command && runner?.createCommandContext?.();
	if (command && context) {
		await command.handler(on ? 'on' : 'off', Object.create(context, { ui: { value: { notify: () => { } } } }));
	}
}
