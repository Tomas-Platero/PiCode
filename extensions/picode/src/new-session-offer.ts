/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * New session offers: when a message in the middle of a conversation asks for work unrelated to
 * what the conversation has been doing, pi asks first. The chat shows the task's title with
 * "New session" and "Do it here", and nothing starts until the user picks one.
 *
 * "New session" opens a new chat seeded with pi's brief and sends it, as Claude Code does: the
 * user already said where the work goes, so a second click to send would only repeat it. The
 * current chat keeps its context and links to the new one. "Do it here" carries on in place.
 *
 * Every chat session carries the small extension below; the setting
 * `picode.chat.suggestNewSessions` turns the offers off.
 *
 * No `vscode` import, so `node --test` runs this file directly.
 */

export const PROPOSE_NEW_SESSION_TOOL = 'propose_new_session';
/** The setting that turns the offers on or off. */
export const SUGGEST_NEW_SESSIONS_SETTING = 'picode.chat.suggestNewSessions';
export const NEW_SESSION_CHOICE = 'New session';
export const DO_IT_HERE_CHOICE = 'Do it here';

/** What the user chose, as the chat card shows it. */
export type NewSessionOutcome = 'new' | 'here' | 'skipped';

export interface NewSessionResultDetails {
	readonly title: string;
	readonly outcome: NewSessionOutcome;
	/** The new chat, when one was started (`vscode-chat-session://…`). */
	readonly session?: string;
}

export interface NewSessionLabels {
	question(title: string): string;
	readonly newSession: string;
	readonly here: string;
}

export const DEFAULT_LABELS: NewSessionLabels = {
	question: title => `"${title}" looks like a new task. Start it in a new session?`,
	newSession: NEW_SESSION_CHOICE,
	here: DO_IT_HERE_CHOICE,
};

const HERE_TEXT = 'Do the task here, in this conversation. Do not offer a new session for it again.';
const SKIPPED_FIRST_TEXT = 'This is the first request of the conversation, so it belongs here. Do the task in this conversation.';
const SKIPPED_OFF_TEXT = 'New session offers are turned off. Do the task in this conversation.';
const SKIPPED_AGAIN_TEXT = 'You already asked about a new session for this message. Do the task in this conversation.';
const FAILED_TEXT = 'The new session could not be started. Tell the user in one short line, then do the task here.';
const MOVED_TEXT = 'The user moved this task to a new session, which already received your brief and is working on it. Do not do the task here. Reply in one short line that it continues in the new session, and stop.';

/** Title shown on the card: one line, short. */
export function offerTitle(raw: unknown): string {
	const text = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
	if (text.length === 0) {
		return 'New task';
	}
	return text.length > 60 ? `${text.slice(0, 59).trimEnd()}…` : text;
}

/**
 * How many messages the user has written in this conversation, from pi's session entries
 * (`{ type: 'message', message: { role: 'user' } }`). Entries of any other shape are not counted.
 */
export function userMessageCount(entries: readonly unknown[] | undefined): number {
	let count = 0;
	for (const entry of entries ?? []) {
		const { type, message } = (entry ?? {}) as { type?: unknown; message?: { role?: unknown } };
		if (type === 'message' && message?.role === 'user') {
			count++;
		}
	}
	return count;
}

/**
 * Whether the offer may be shown: the setting is on, the conversation already had an earlier
 * request (a first message is never "unrelated"), and the same message was not asked about before.
 * Returns why it may not, or `undefined` when it may.
 */
export function offerBlock(state: { enabled: boolean; userMessages: number; askedThisTurn: boolean }): string | undefined {
	if (!state.enabled) {
		return SKIPPED_OFF_TEXT;
	}
	if (state.userMessages < 2) {
		return SKIPPED_FIRST_TEXT;
	}
	if (state.askedThisTurn) {
		return SKIPPED_AGAIN_TEXT;
	}
	return undefined;
}

/** The brief the new session receives: the title as a heading, then pi's brief. */
export function briefMessage(title: string, brief: string): string {
	const body = brief.trim();
	return title.length === 0 || body.startsWith('#') ? body : `${title}\n\n${body}`;
}

export const PROPOSE_NEW_SESSION_DESCRIPTION = `Ask the user whether a new, unrelated task should start in a new chat session instead of this one. The chat shows the task's title with "New session" and "Do it here", and waits for the user to pick.
Call it only when ALL of these hold:
- The user's latest message asks for a task that is unrelated to what this conversation has been working on: it builds on nothing done, found or decided here, and a fresh session would do it just as well from the user's words alone.
- This is not the conversation's first request.
- You have not started the task yet.
Never call it for a follow-up, a correction, a question about the work here, the next step of that work, or anything a few tool calls settle. When unsure, do not call it and do the task here.
Pass a short title (a few words) and a brief: a self-contained description of the task in the user's own words, with the files or area involved and what done looks like, so the new session can start without this conversation.`;

interface OfferToolContext {
	readonly sessionManager?: { getBranch?(): unknown[]; getEntries?(): unknown[] };
	readonly ui?: { select(title: string, options: string[]): Promise<string | undefined> };
	readonly hasUI?: boolean;
}

/** The part of pi's extension API this needs. */
export interface NewSessionOfferPi {
	on(event: 'before_agent_start', handler: (event: { messageType?: string }) => undefined): unknown;
	registerTool(tool: {
		name: string;
		label: string;
		description: string;
		promptSnippet?: string;
		parameters: unknown;
		execute(toolCallId: string, params: unknown, signal?: unknown, onUpdate?: unknown, ctx?: OfferToolContext): Promise<{ content: { type: 'text'; text: string }[]; details: NewSessionResultDetails }>;
	}): void;
}

export interface NewSessionOfferHooks {
	/** Whether the offers are on (`picode.chat.suggestNewSessions`), read on every call. */
	enabled(): boolean;
	/** Opens a new chat and sends it the brief. Returns the new chat, or `undefined` when it could not start. */
	start(title: string, brief: string): Promise<string | undefined>;
	/** The card's labels, in the editor's language. */
	readonly labels?: NewSessionLabels;
}

function result(text: string, details: NewSessionResultDetails): { content: { type: 'text'; text: string }[]; details: NewSessionResultDetails } {
	return { content: [{ type: 'text', text }], details };
}

export function newSessionOfferExtension(hooks: NewSessionOfferHooks): { name: string; hidden: true; factory: (pi: NewSessionOfferPi) => void } {
	return {
		name: 'picode-new-session-offer',
		hidden: true,
		factory: pi => {
			// One question per message: a new user message clears it.
			let askedThisTurn = false;
			pi.on('before_agent_start', event => {
				if (event.messageType === undefined || event.messageType === 'user') {
					askedThisTurn = false;
				}
				return undefined;
			});
			pi.registerTool({
				name: PROPOSE_NEW_SESSION_TOOL,
				label: 'Offer a new session',
				description: PROPOSE_NEW_SESSION_DESCRIPTION,
				promptSnippet: `${PROPOSE_NEW_SESSION_TOOL}: when a later message asks for an unrelated task, ask whether to start it in a new session (never for follow-ups; when unsure, stay here).`,
				parameters: {
					type: 'object',
					properties: {
						title: { type: 'string', description: 'A short title for the task, a few words.' },
						brief: { type: 'string', description: 'A self-contained brief for the new session: the task in the user\'s words, the files or area, and what done looks like.' },
					},
					required: ['title', 'brief'],
				},
				execute: async (_id, params, _signal, _onUpdate, ctx) => {
					const { title: rawTitle, brief: rawBrief } = (params ?? {}) as { title?: unknown; brief?: unknown };
					const title = offerTitle(rawTitle);
					const entries = ctx?.sessionManager?.getBranch?.() ?? ctx?.sessionManager?.getEntries?.();
					const blocked = offerBlock({ enabled: hooks.enabled(), userMessages: userMessageCount(entries), askedThisTurn });
					if (blocked !== undefined) {
						return result(blocked, { title, outcome: 'skipped' });
					}
					const brief = typeof rawBrief === 'string' ? rawBrief.trim() : '';
					if (brief.length === 0) {
						return result(`The brief is empty. Call ${PROPOSE_NEW_SESSION_TOOL} again with a self-contained brief, or do the task here.`, { title, outcome: 'skipped' });
					}
					if (ctx?.hasUI === false || ctx?.ui === undefined) {
						return result(HERE_TEXT, { title, outcome: 'skipped' });
					}
					askedThisTurn = true;
					const labels = hooks.labels ?? DEFAULT_LABELS;
					const choice = (await ctx.ui.select(labels.question(title), [labels.newSession, labels.here]))?.trim();
					if (choice === labels.newSession || choice === NEW_SESSION_CHOICE) {
						let session: string | undefined;
						try {
							session = await hooks.start(title, briefMessage(title, brief));
						} catch {
							session = undefined;
						}
						return session === undefined
							? result(FAILED_TEXT, { title, outcome: 'here' })
							: result(MOVED_TEXT, { title, outcome: 'new', session });
					}
					if (choice !== undefined && choice.length > 0 && choice !== labels.here && choice !== DO_IT_HERE_CHOICE) {
						// The user wrote an answer instead of picking a button.
						return result(`The user answered in their own words: "${choice}". Follow it here, in this conversation, and do not offer a new session for this task again.`, { title, outcome: 'here' });
					}
					return result(HERE_TEXT, { title, outcome: 'here' });
				},
			});
		},
	};
}
