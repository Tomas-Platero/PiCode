/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The rules about the chats a window keeps alive: which let go of their session, and which go on in
 * the transcript they had.
 *
 * No `vscode` import, so `node --test` runs this file directly.
 */

import * as path from 'node:path';

/**
 * Which of the `others` (every live chat but the one that just got a message) let go of their
 * session when there are more than the cap: those unused the longest. Letting go stops whatever the
 * session is doing, so a chat that is working never does, even if that leaves more live chats than
 * the cap for a while.
 */
export function chatsToRelease<T extends { readonly lastUsed: number }>(others: readonly T[], cap: number, isWorking: (chat: T) => boolean): readonly T[] {
	const excess = others.length - (cap - 1);
	return excess <= 0 ? [] : others.filter(chat => !isWorking(chat)).toSorted((a, b) => a.lastUsed - b.lastUsed).slice(0, excess);
}

/**
 * Whether a chat whose window changed (a project added, removed or moved) starts a new transcript.
 * One that has spoken and still works in the same folder is the same conversation: a new transcript
 * would make the agent forget what the screen still shows.
 */
export function needsNewTranscript(chat: { readonly answered?: boolean; readonly sessionFolder?: string }, cwd: string): boolean {
	return chat.answered !== true || chat.sessionFolder !== cwd;
}

/** Whether a restored chat goes on in the transcript it had: it is filed here, or it ran in the same folder. */
export function goesOnInTranscript(known: { readonly dir: string; readonly cwd: string | undefined }, now: { readonly dir: string; readonly cwd: string }): boolean {
	return known.dir === now.dir || (known.cwd !== undefined && path.relative(known.cwd, now.cwd) === '');
}

/**
 * Waits for the ones before and takes the place: what it returns gives it up, and may be called more
 * than once. The messages of a chat decide this way, one by one, whether its session is built again.
 * `building` is only there while someone holds the place.
 */
export async function takeTurn(holder: { building?: Promise<void> }): Promise<() => void> {
	const before = holder.building;
	let done!: () => void;
	const mine = new Promise<void>(resolve => { done = resolve; });
	const last = holder.building = before === undefined ? mine : before.then(() => mine);
	void last.then(() => {
		if (holder.building === last) {
			holder.building = undefined;
		}
	});
	await before;
	return done;
}
