/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * How pi writes in the editor's chat. The chat renders Markdown, but without a word about it pi
 * answers in flat walls of text, the terminal's habit. This adds a short section to the system
 * prompt of every chat run so answers read like a chat: outcome first, short paragraphs, lists.
 *
 * No `vscode` import, so `node --test` runs this file directly.
 */

export const CHAT_STYLE_HEADING = '# Writing in the PiCode chat';

export const CHAT_STYLE_GUIDE = `${CHAT_STYLE_HEADING}
Your replies are shown in a chat panel that renders Markdown. Write for a person reading it there:
- Start with the outcome in one sentence: what is done, what failed, or what you need.
- Keep paragraphs short (one to three sentences) and leave a blank line between them.
- Use a bulleted list when you report several results, steps or problems, one item per line.
- Put the key result or blocker in **bold**, sparingly.
- Wrap file names, commands, packages and identifiers in \`backticks\`.
- Use a heading (###) only for a long reply with clearly separate parts.
- While you work, keep progress notes to one short line each; save the full summary for the end.`;

/** The system prompt with the chat style added once. */
export function withChatStyle(systemPrompt: string): string {
	if (systemPrompt.includes(CHAT_STYLE_HEADING)) {
		return systemPrompt;
	}
	return systemPrompt.trim().length === 0 ? CHAT_STYLE_GUIDE : `${systemPrompt.trimEnd()}\n\n${CHAT_STYLE_GUIDE}`;
}

/** The part of pi's extension API this needs. */
export interface ChatStylePi {
	on(event: 'before_agent_start', handler: (event: { systemPrompt?: unknown }) => { systemPrompt: string } | undefined): unknown;
}

export function chatStyleExtension(): { name: string; hidden: true; factory: (pi: ChatStylePi) => void } {
	return {
		name: 'picode-chat-style',
		hidden: true,
		factory: pi => {
			pi.on('before_agent_start', event => {
				const current = typeof event.systemPrompt === 'string' ? event.systemPrompt : undefined;
				return current === undefined ? undefined : { systemPrompt: withChatStyle(current) };
			});
		},
	};
}
