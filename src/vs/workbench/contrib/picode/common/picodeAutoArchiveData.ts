/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** Days without activity before a chat is archived; 0 never archives. */
export const AUTO_ARCHIVE_SETTING = 'picode.sessions.archiveAfter';

const DAY_MS = 24 * 60 * 60_000;

export interface PicodeArchiveCandidate {
	readonly key: string;
	readonly lastActivity: number;
	readonly pinned: boolean;
	/** Still working, waiting for the person, or marked as unread by them. */
	readonly needsAttention: boolean;
	readonly open: boolean;
}

/** The chats to archive now. One the person took out of Archived counts from that moment. */
export function chatsToArchive(candidates: readonly PicodeArchiveCandidate[], days: unknown, broughtBack: ReadonlyMap<string, number>, now: number): string[] {
	if (typeof days !== 'number' || !(days > 0)) {
		return [];
	}
	const limit = now - days * DAY_MS;
	return candidates
		// Without a known date nobody can say the chat is old.
		.filter(chat => chat.lastActivity > 0 && !chat.pinned && !chat.needsAttention && !chat.open)
		.filter(chat => Math.max(chat.lastActivity, broughtBack.get(chat.key) ?? 0) < limit)
		.map(chat => chat.key);
}

/** The chats that were archived for being inactive and have moved since: someone wrote in them. */
export function chatsToBringBack(archived: readonly Pick<PicodeArchiveCandidate, 'key' | 'lastActivity'>[], autoArchived: ReadonlyMap<string, number>): string[] {
	return archived.filter(chat => chat.lastActivity > (autoArchived.get(chat.key) ?? Infinity)).map(chat => chat.key);
}

/** A stored record of chats and dates; what cannot be read is left out. */
export function readChatDates(raw: string | undefined): Map<string, number> {
	try {
		const stored: unknown = JSON.parse(raw ?? '{}');
		return new Map(Object.entries(stored ?? {}).filter((entry): entry is [string, number] => typeof entry[1] === 'number'));
	} catch {
		return new Map();
	}
}

/** Chats archived for being inactive: nobody is there to be asked about their copy of the project. */
export const quietlyArchived = new Set<string>();
