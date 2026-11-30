/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The sessions column's *Needs attention* and *Drafts*, kept apart from the view so the rules can be
 * tested on their own.
 */

/** The most drafts kept: older ones give way. */
const MAX_DRAFTS = 20;

export interface IInboxSession {
	readonly id: string;
	/** Waiting on you: a question, still working, or an answer you have not read. */
	readonly attention: boolean;
	/** When it last moved (ms). */
	readonly lastActivity: number;
}

/** Session id → its last activity when it was marked seen. */
export type SeenMarks = Readonly<Record<string, number>>;

/**
 * The sessions that need you, newest first, without the ones seen since their last activity and
 * without the ones open in front of you (`open`): you are already looking at those.
 */
export function inboxSessions<T extends IInboxSession>(sessions: readonly T[], seen: SeenMarks, open: ReadonlySet<string> = new Set()): T[] {
	return sessions
		.filter(session => session.attention && !open.has(session.id) && !(session.id in seen && seen[session.id] >= session.lastActivity))
		.sort((a, b) => b.lastActivity - a.lastActivity);
}

export function readSeen(text: string | undefined): Record<string, number> {
	try {
		const parsed: unknown = JSON.parse(text ?? '{}');
		if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
			return {};
		}
		return Object.fromEntries(Object.entries(parsed).filter(([, value]) => typeof value === 'number'));
	} catch {
		return {};
	}
}

export interface IDraft {
	readonly id: string;
	/** The new chat it was written in: writing again there replaces it. */
	readonly chat: string;
	readonly text: string;
	readonly savedAt: number;
}

export function addDraft(drafts: readonly IDraft[], draft: IDraft): IDraft[] {
	const others = drafts.filter(existing => existing.chat !== draft.chat);
	if (!draft.text.trim()) {
		return others;
	}
	return [draft, ...others].sort((a, b) => b.savedAt - a.savedAt).slice(0, MAX_DRAFTS);
}

export function readDrafts(text: string | undefined): IDraft[] {
	try {
		const parsed: unknown = JSON.parse(text ?? '[]');
		return Array.isArray(parsed)
			? parsed.filter((draft): draft is IDraft => typeof draft?.id === 'string' && typeof draft.chat === 'string' && typeof draft.text === 'string' && typeof draft.savedAt === 'number')
			: [];
	} catch {
		return [];
	}
}
