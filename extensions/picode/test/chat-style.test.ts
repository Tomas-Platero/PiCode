/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHAT_STYLE_GUIDE, CHAT_STYLE_HEADING, chatStyleExtension, withChatStyle, type ChatStylePi } from '../src/chat-style.ts';

test('the style is added after the system prompt', () => {
	assert.equal(withChatStyle('You are pi.'), `You are pi.\n\n${CHAT_STYLE_GUIDE}`);
});

test('the style is added only once', () => {
	const once = withChatStyle('You are pi.');
	assert.equal(withChatStyle(once), once);
	assert.equal(once.split(CHAT_STYLE_HEADING).length, 2);
});

test('every run gets the style through before_agent_start', () => {
	let handler: ((event: { systemPrompt?: unknown }) => unknown) | undefined;
	const pi = { on: (_event: string, h: typeof handler) => { handler = h; } } as unknown as ChatStylePi;
	chatStyleExtension().factory(pi);
	assert.deepEqual(handler!({ systemPrompt: 'Base.' }), { systemPrompt: `Base.\n\n${CHAT_STYLE_GUIDE}` });
	assert.equal(handler!({}), undefined);
});
