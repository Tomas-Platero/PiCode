/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Summarizes a long chat earlier than pi would.
 *
 * pi compacts when what the chat holds passes the model's room minus `reserveTokens`: with a model
 * of a million tokens, every message resends hundreds of thousands before that happens. The owner's
 * limit (`picode.chat.summarizeAt`) raises that margin. pi reads `reserveTokens` for this
 * comparison only, so the summary itself and what is kept verbatim do not change.
 *
 * The answer is worked out on each read and never written: the agent's profile stays as it was, and
 * a change of the setting reaches the chats that are already open. This file is pure so
 * `node --test` can run it.
 */

export const SUMMARIZE_AT_SETTING = 'picode.chat.summarizeAt';

/** Below this a chat would hold little more than its instructions and the part pi keeps verbatim. */
const MINIMUM_LIMIT = 100_000;

/** pi's mark for a model that picks another one for each request. */
const VIRTUAL_MODEL_API = 'pi-virtual';

interface CompactionModel {
	readonly api?: string;
	readonly contextWindow?: number;
}

interface CompactionSettings {
	readonly reserveTokens: number;
}

interface CompactionReader {
	getCompactionSettings?(model?: CompactionModel): CompactionSettings;
}

/** The limit in tokens, 0 for none. */
export function summarizeLimit(value: unknown): number {
	return typeof value === 'number' && Number.isFinite(value) && value >= MINIMUM_LIMIT ? Math.floor(value) : 0;
}

/**
 * The room Status shows. With the limit in force the chat works in that many tokens, and the rest
 * of the model's room is not a reserve anyone would recognise.
 */
export function roomInUse(contextWindow: number, reserveTokens: number, limit: number): { readonly contextWindow: number; readonly reserveTokens: number } {
	return limit > 0 && contextWindow - reserveTokens === limit
		? { contextWindow: limit, reserveTokens: 0 }
		: { contextWindow, reserveTokens };
}

/** Makes a settings manager of pi answer with the owner's limit, read again every time. */
export function limitCompaction<Settings>(manager: Settings, readLimit: () => unknown): Settings {
	const reader = manager as CompactionReader;
	const original = reader.getCompactionSettings;
	if (typeof original !== 'function') {
		return manager;
	}
	reader.getCompactionSettings = model => {
		const settings = original.call(manager, model);
		const limit = summarizeLimit(readLimit());
		// pi compares with the room of the model that answered, not of the one that picked it: a
		// margin worked out from the latter could summarize on every turn.
		if (limit === 0 || model?.contextWindow === undefined || model.api === VIRTUAL_MODEL_API) {
			return settings;
		}
		return { ...settings, reserveTokens: Math.max(settings.reserveTokens, model.contextWindow - limit) };
	};
	return manager;
}
