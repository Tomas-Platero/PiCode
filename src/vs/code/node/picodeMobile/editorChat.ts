/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { isObject, type JsonObject } from './protocol.js';

/**
 * What the bridge asks a chat open in PiCode about the conversation it owns. The bridge never
 * writes that transcript, so the chat itself does the rename.
 */
export type EditorChatCall =
	| { readonly kind: 'rename'; readonly name: string }
	| { readonly kind: 'stats' };

const MAX_NAME = 200;

/** A name as one clean line, or `undefined` when there is nothing to call the chat by. */
export function chatNameOf(value: unknown): string | undefined {
	if (typeof value !== 'string') return undefined;
	const name = value.replace(/\s+/g, ' ').trim();
	return name.length === 0 || name.length > MAX_NAME ? undefined : name;
}

function numbersOf(value: unknown, keys: readonly string[]): JsonObject | undefined {
	if (!isObject(value)) return undefined;
	const found: JsonObject = {};
	for (const key of keys) {
		if (typeof value[key] === 'number' && Number.isFinite(value[key])) found[key] = value[key];
	}
	return Object.keys(found).length === 0 ? undefined : found;
}

/** pi's session statistics as a phone needs them: only numbers, never the path pi puts next to them. */
export function chatStatsOf(value: unknown): JsonObject | undefined {
	if (!isObject(value)) return undefined;
	const counts = numbersOf(value, ['userMessages', 'assistantMessages', 'toolCalls', 'toolResults', 'totalMessages', 'cost']);
	const tokens = numbersOf(value['tokens'], ['input', 'output', 'cacheRead', 'cacheWrite', 'total']);
	const contextUsage = numbersOf(value['contextUsage'], ['tokens', 'contextWindow', 'percent']);
	if (counts === undefined && tokens === undefined && contextUsage === undefined) return undefined;
	return { ...counts, ...(tokens === undefined ? {} : { tokens }), ...(contextUsage === undefined ? {} : { contextUsage }) };
}
