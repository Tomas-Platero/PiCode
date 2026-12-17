/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License. See License.txt
 *--------------------------------------------------------------------------------------------*/

/**
 * Which chats get their session ready before the first message, run on its own.
 *
 * What matters: only a brand-new chat that needs nothing from the person is prepared. A saved
 * conversation, a task another app sent, a worktree still to be made or a session name still to
 * be asked for all wait for the message.
 */

import assert from 'assert';
import { test } from 'node:test';
import { canPrepareSession, type PrepareFacts } from '../src/agent-warmup.ts';

const newChat: PrepareFacts = { key: 'vscode-chat-session://local/abc', hasSession: false, hasTranscript: false, hasTask: false, wantsWorktree: false, asksName: false, recoveryPending: false };

test('a brand-new chat is prepared', () => {
	assert.strictEqual(canPrepareSession(newChat), true);
});

test('anything that needs the message first is left alone', () => {
	const waits: Partial<PrepareFacts>[] = [
		{ key: 'pi:/0199' },
		{ hasSession: true },
		{ hasTranscript: true },
		{ hasTask: true },
		{ wantsWorktree: true },
		{ asksName: true },
		{ recoveryPending: true },
	];
	assert.deepStrictEqual(waits.map(fact => canPrepareSession({ ...newChat, ...fact })), waits.map(() => false));
});
