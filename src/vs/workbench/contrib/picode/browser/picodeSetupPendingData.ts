/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** Steps the editor's reminder can name, in the setup's order. */
const REMINDABLE = ['layout', 'gentle', 'memory', 'you', 'packages', 'extensions', 'look'];

/**
 * The steps worth a reminder from what the setup recorded as unfinished. Unknown values are
 * dropped, and so are the provider and the model: the card over the chat covers those, live.
 */
export function reminderSteps(pending: unknown): string[] {
	if (!Array.isArray(pending)) {
		return [];
	}
	return REMINDABLE.filter(step => pending.includes(step));
}
