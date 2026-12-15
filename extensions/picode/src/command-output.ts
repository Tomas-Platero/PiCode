/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Live output of the commands the agent runs: pi hands each `tool_execution_update` a cumulative
 * snapshot of the command's output, so the delta is what grew since the previous snapshot.
 *
 * This module has no `vscode` import, so `node --test` runs it directly: the output channel is
 * injected by `extension.ts` as a sink with a single `append` method.
 */

/** What the live command output is written to: the editor's `OutputChannel` (or a test stand-in). */
export interface CommandOutputSink {
	append(text: string): void;
}

/** Whether this tool's output is streamed live to the "PiCode Commands" channel. */
export function isStreamedCommand(toolName: string): boolean {
	return toolName === 'bash' || toolName === 'powershell';
}

/** The command a tool call is running, from its arguments (`args.command`), if there is one. */
export function extractCommandText(args: unknown): string | undefined {
	if (typeof args !== 'object' || args === null) {
		return undefined;
	}
	const command = (args as { command?: unknown }).command;
	return typeof command === 'string' && command.length > 0 ? command : undefined;
}

/** The cumulative output text pi carries in a `tool_execution_update` event. */
export function extractStreamText(partialResult: unknown): string {
	if (typeof partialResult !== 'object' || partialResult === null) {
		return '';
	}
	const content = (partialResult as { content?: unknown }).content;
	if (!Array.isArray(content)) {
		return '';
	}
	let text = '';
	for (const part of content) {
		if (typeof part !== 'object' || part === null || (part as { type?: unknown }).type !== 'text') {
			continue;
		}
		const value = (part as { text?: unknown }).text;
		if (typeof value === 'string') {
			text += value;
		}
	}
	return text;
}

/**
 * What a cumulative snapshot adds over the one before it, remembering each call's last length.
 * The same snapshot twice gives an empty delta; a growing one gives only the new tail.
 */
export function streamDelta(store: Map<string, number>, toolCallId: string, text: string): string {
	const seen = store.get(toolCallId) ?? 0;
	store.set(toolCallId, text.length);
	if (text.length <= seen) {
		return '';
	}
	return text.slice(seen);
}

/** One accumulator per command call, with a way to forget a call once it ends. */
export class CommandDeltaTracker {
	private readonly store = new Map<string, number>();

	deltaOf(toolCallId: string, text: string): string {
		return streamDelta(this.store, toolCallId, text);
	}

	forget(toolCallId: string): void {
		this.store.delete(toolCallId);
	}

	clear(): void {
		this.store.clear();
	}
}

let sink: CommandOutputSink | undefined;
let atLineStart = true;
const tracker = new CommandDeltaTracker();

/** Connects the channel `extension.ts` created; without it, output is dropped. */
export function setCommandOutputSink(next: CommandOutputSink | undefined): void {
	sink = next;
	atLineStart = true;
}

function write(text: string): void {
	if (sink === undefined || text.length === 0) {
		return;
	}
	sink.append(text);
	atLineStart = text.endsWith('\n');
}

function writeLine(line: string): void {
	if (!atLineStart) {
		write('\n');
	}
	write(`${line}\n`);
}

/** Writes only what is new in a command's cumulative output snapshot. */
export function appendDelta(toolCallId: string, text: string): void {
	const delta = tracker.deltaOf(toolCallId, text);
	if (delta.length > 0) {
		write(delta);
	}
}

/** A command started: its heading line (`▶ <command>`). */
export function commandStarted(line: string): void {
	writeLine(line);
}

/** A command ended: its result line (`✔ finished` / `✖ failed`), on a line of its own. */
export function commandEnded(line: string): void {
	writeLine(line);
}

/** Drops the delta accumulator once a command call is over. */
export function forgetCommand(toolCallId: string): void {
	tracker.forget(toolCallId);
}
