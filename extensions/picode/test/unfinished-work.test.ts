/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved. Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { displayedCustomText, isListedCommand, routeSlash } from '../src/chat-commands.ts';
import { MOMENTUM_COMMAND, MOMENTUM_MESSAGE_TYPE, setUnfinishedWorkCheck } from '../src/unfinished-work.ts';

test('the choice reaches the session it belongs to, with no notice in the chat', async () => {
	const calls: unknown[] = [];
	const notices: string[] = [];
	const context = { get sessionId() { return 'chat-1'; }, ui: { notify: (text: string) => notices.push(text) } };
	const session = {
		extensionRunner: {
			getCommand: (name: string) => name === MOMENTUM_COMMAND ? {
				handler: async (args: string, ctx: object) => {
					const given = ctx as typeof context;
					given.ui.notify(`Gentle Momentum: ${args}`);
					calls.push([args, given.sessionId]);
				},
			} : undefined,
			createCommandContext: () => context,
		},
	};
	await setUnfinishedWorkCheck(session, false);
	await setUnfinishedWorkCheck(session, true);
	assert.deepEqual(calls, [['off', 'chat-1'], ['on', 'chat-1']]);
	assert.deepEqual(notices, []);
});

test('a session without the command is left alone', async () => {
	await setUnfinishedWorkCheck({}, false);
	await setUnfinishedWorkCheck({ extensionRunner: { getCommand: () => undefined, createCommandContext: () => { throw new Error('not needed'); } } }, false);
});

test('the reminder and its command stay out of the chat', () => {
	assert.equal(displayedCustomText({ role: 'custom', customType: MOMENTUM_MESSAGE_TYPE, display: true, content: 'Gentle Momentum: Reassess the open todo work' }), undefined);
	assert.equal(isListedCommand(MOMENTUM_COMMAND), false);
	assert.equal(routeSlash(`/${MOMENTUM_COMMAND} off`, { extensionCommands: new Set([MOMENTUM_COMMAND]), skills: new Set() })?.kind, 'unavailable');
});
