/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Saving to memory, as the chat says it.
 *
 * Every tool the turn runs leaves a row in the transcript, and for a memory write that row used to
 * say its own internal name and nothing a person could read: `mcp__engram__mem_save` with the
 * arguments in JSON. The owner's question — *did it keep that?* — was answered by a collapsed row in
 * a language he does not speak. These are the sentences that answer it: what is being kept, that it
 * was kept, and where it went.
 *
 * No `vscode` import and no clock: everything here is a pure function of the pi tool event, so
 * `node --test` runs this file directly.
 *
 * Only the tools that **put something permanent in the store** speak this way — saving, updating,
 * and a consolidation that was actually confirmed. Searching, pinning and recording a verdict are
 * work on memory, not memory being kept, and they keep the ordinary row: a chat that announces
 * "saved" for a lookup teaches the reader to stop reading the announcements.
 */

import { l10n } from './l10n.ts';

/** The engine's tool names that create or change a memory. */
const SAVE_TOOL = 'mem_save';
const UPDATE_TOOL = 'mem_update';
const CONSOLIDATE_TOOL = 'mem_consolidate';

/** How long a memory's title is shown in one line of the transcript. */
export const CARD_TITLE_CHARS = 120;

/**
 * pi names an MCP tool `mcp__<server>__<tool>`, and the server's name is the owner's to choose, so
 * the engine's own tool name is the last segment rather than a fixed prefix.
 */
function engineToolName(toolName: unknown): string | undefined {
	if (typeof toolName !== 'string' || toolName.length === 0) {
		return undefined;
	}
	const lower = toolName.toLowerCase();
	const marker = lower.lastIndexOf('__');
	return marker === -1 ? lower : lower.slice(marker + 2);
}

/** A JSON object from an unknown value, or `undefined` when it is not one. */
function recordOf(value: unknown): Record<string, unknown> | undefined {
	if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
		return value as Record<string, unknown>;
	}
	if (typeof value === 'string') {
		try {
			const parsed: unknown = JSON.parse(value);
			return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
				? parsed as Record<string, unknown>
				: undefined;
		} catch {
			return undefined;
		}
	}
	return undefined;
}

/** One string field of the call's arguments, trimmed, or `undefined` when it is absent or empty. */
function textOf(args: unknown, ...keys: readonly string[]): string | undefined {
	const record = recordOf(args);
	if (record === undefined) {
		return undefined;
	}
	for (const key of keys) {
		const value = record[key];
		if (typeof value === 'string' && value.trim().length > 0) {
			return value.trim();
		}
	}
	return undefined;
}

/** A title capped for one line, with the ellipsis that says it was cut. */
function cappedTitle(value: string): string {
	return value.length > CARD_TITLE_CHARS ? `${value.slice(0, CARD_TITLE_CHARS - 1)}…` : value;
}

/**
 * Whether this call is memory being kept.
 *
 * `mem_consolidate` previews without writing unless it is confirmed, so an unconfirmed call is a
 * plan on screen and not a change to the store: it keeps the ordinary row, because announcing a
 * save that did not happen is worse than announcing nothing.
 */
export function isMemoryWriteCall(toolName: unknown, args: unknown): boolean {
	const engineTool = engineToolName(toolName);
	if (engineTool === SAVE_TOOL || engineTool === UPDATE_TOOL) {
		return true;
	}
	if (engineTool !== CONSOLIDATE_TOOL) {
		return false;
	}
	const record = recordOf(args);
	return record?.['confirm'] === true || record?.['confirm'] === 'true';
}

/** What the row says while the call runs, when it ends, and when it fails. */
export interface MemoryCard {
	readonly toolName: string;
	/** The three sentences, already carrying the memory's title and, when known, where it lands. */
	readonly running: string;
	readonly done: string;
	readonly failed: string;
}

/** The state a memory card is pushed in. */
export type MemoryCardState = 'running' | 'done' | 'failed';

/** The body a memory card carries: the call's input and the engine's answer, plus the memory mark. */
export interface MemoryCardData {
	readonly input: string;
	readonly output: string;
	/**
	 * The row wears the 🧠 — the mark Gentle's terminal puts on every memory tool, from the moment
	 * the call starts. It says *this is memory*, not *this was saved*: the sentence says that.
	 */
	readonly memoryTool: true;
}

/** What a memory card carries under its sentence. */
export function memoryCardData(input: string, output: string): MemoryCardData {
	return { input, output, memoryTool: true };
}

/** Whether this tool is one of the memory engine's (`mem_search`, `mcp__engram__mem_save`…). */
export function isMemoryTool(toolName: unknown): boolean {
	return engineToolName(toolName)?.startsWith('mem_') === true;
}

/** Where a memory lands, said the one way the card says it: `picode`, or `picode · convention`. */
function whereOf(args: unknown): string | undefined {
	const project = textOf(args, 'project', 'expected_project');
	const scope = textOf(args, 'scope');
	if (project === undefined) {
		return scope;
	}
	return scope === undefined ? project : `${project} · ${scope}`;
}

/**
 * The card for a memory write, or `undefined` when this call is not one.
 *
 * The title comes from the call's own arguments — the memory is described by the model before the
 * engine answers, and that is the moment the reader wants to see it. A call with no title (an
 * update that only changed the body) still gets its sentence; it just names the memory by its id,
 * which is the same thing the engine would.
 */
export function memoryCard(toolName: unknown, args: unknown): MemoryCard | undefined {
	if (!isMemoryWriteCall(toolName, args)) {
		return undefined;
	}
	const engineTool = engineToolName(toolName) ?? '';
	const title = textOf(args, 'title', 'new_title');
	const id = textOf(args, 'id');
	const named = title !== undefined
		? `"${cappedTitle(title)}"`
		: id !== undefined ? `#${id}` : undefined;
	const where = whereOf(args);

	if (engineTool === UPDATE_TOOL) {
		const subject = named ?? l10n.t('the memory');
		return {
			toolName: String(toolName),
			running: l10n.t('Updating {0} in memory…', subject),
			done: where === undefined
				? l10n.t('Updated {0} in memory', subject)
				: l10n.t('Updated {0} in memory · {1}', subject, where),
			failed: l10n.t('Could not update {0} in memory', subject),
		};
	}
	if (engineTool === CONSOLIDATE_TOOL) {
		const subject = named ?? l10n.t('memories');
		return {
			toolName: String(toolName),
			running: l10n.t('Merging memories into {0}…', subject),
			done: where === undefined
				? l10n.t('Merged memories into {0}', subject)
				: l10n.t('Merged memories into {0} · {1}', subject, where),
			failed: l10n.t('Could not merge memories into {0}', subject),
		};
	}

	const subject = named ?? l10n.t('this memory');
	return {
		toolName: String(toolName),
		running: l10n.t('Saving {0} to memory…', subject),
		done: where === undefined
			? l10n.t('Saved {0} to memory', subject)
			: l10n.t('Saved {0} to memory · {1}', subject, where),
		failed: l10n.t('Could not save {0} to memory', subject),
	};
}

/** How many entries the engine answered with, read the way Gentle's terminal reads them. */
function resultCount(result: unknown): number | undefined {
	const details: unknown = recordOf(result)?.['details'];
	const data: unknown = recordOf(details)?.['data'] ?? details ?? result;
	const counted = (value: unknown): number | undefined => {
		if (Array.isArray(value)) {
			return value.length;
		}
		const fields = recordOf(value);
		if (fields === undefined) {
			return undefined;
		}
		for (const key of ['results', 'observations', 'sessions', 'prompts']) {
			const list = fields[key];
			if (Array.isArray(list)) {
				return list.length;
			}
		}
		return typeof fields['count'] === 'number' ? fields['count'] : undefined;
	};
	return counted(data);
}

/** "1 result", "8 results", or that nothing came back. */
function resultsText(count: number): string {
	if (count === 0) {
		return l10n.t('nothing found');
	}
	return count === 1 ? l10n.t('1 result') : l10n.t('{0} results', count);
}

/**
 * The card for any call to the memory engine, or `undefined` when this tool is not one.
 *
 * A write keeps its own sentences (`memoryCard`). Everything else says what was done with memory
 * in words — a search names what it looked for and, once answered, how much it found — instead of
 * the engine's tool name. `result` is the engine's answer, when there is one yet.
 */
export function memoryToolCard(toolName: unknown, args: unknown, result?: unknown): MemoryCard | undefined {
	if (!isMemoryTool(toolName)) {
		return undefined;
	}
	const write = memoryCard(toolName, args);
	if (write !== undefined) {
		return write;
	}
	const engineTool = engineToolName(toolName) ?? '';
	const name = String(toolName);

	if (engineTool === 'mem_search') {
		const query = textOf(args, 'query');
		const quoted = query === undefined ? undefined : `"${cappedTitle(query)}"`;
		const searched = quoted === undefined ? l10n.t('Searched memory') : l10n.t('Searched memory for {0}', quoted);
		const count = resultCount(result);
		return {
			toolName: name,
			running: quoted === undefined ? l10n.t('Searching memory…') : l10n.t('Searching memory for {0}…', quoted),
			done: count === undefined ? searched : `${searched} · ${resultsText(count)}`,
			failed: l10n.t('Could not search memory'),
		};
	}
	if (engineTool === 'mem_context') {
		return { toolName: name, running: l10n.t('Reading recent memory…'), done: l10n.t('Read recent memory'), failed: l10n.t('Could not check memory') };
	}
	if (engineTool === 'mem_get_observation') {
		const id = textOf(args, 'id') ?? (typeof recordOf(args)?.['id'] === 'number' ? String(recordOf(args)?.['id']) : undefined);
		const subject = id === undefined ? l10n.t('the memory') : `#${id}`;
		return { toolName: name, running: l10n.t('Opening {0} from memory…', subject), done: l10n.t('Opened {0} from memory', subject), failed: l10n.t('Could not check memory') };
	}
	if (engineTool === 'mem_session_summary') {
		return {
			toolName: name,
			running: l10n.t('Saving a summary of this session to memory…'),
			done: l10n.t('Saved a summary of this session to memory'),
			failed: l10n.t('Could not save the session summary to memory'),
		};
	}
	return { toolName: name, running: l10n.t('Checking memory…'), done: l10n.t('Checked memory'), failed: l10n.t('Could not check memory') };
}
