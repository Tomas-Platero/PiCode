/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The pure parts of "Your instructions" (docs/INSTRUCCIONES.md): the counter, the one-click
 * ideas and when the empty chat points at the page. No DOM and no services, so `node --test` runs them.
 */

/** What the connector answers (`extensions/picode/src/instructions.ts`, `InstructionsState`). */
export interface IPicodeInstructionsState {
	readonly text: string;
	readonly editable: boolean;
	readonly project?: { readonly hasAgentsMd: boolean; readonly addsOwn: boolean };
}

/** pi's own rule of thumb for a token: four characters. */
export function instructionTokens(text: string): number {
	return Math.ceil(text.trim().length / 4);
}

/** How many instructions the text holds: one per line that is not empty. */
export function instructionCount(text: string): number {
	return text.split(/\r?\n/).filter(line => line.trim() !== '').length;
}

/** Appends a suggestion as its own line, without doubling one already there. */
export function withSuggestion(text: string, line: string): string {
	if (text.split(/\r?\n/).some(existing => existing.trim() === line)) {
		return text;
	}
	const body = text.replace(/\s+$/, '');
	return body === '' ? `${line}\n` : `${body}\n${line}\n`;
}

/** Whether the empty chat points at the page: not closed, the built-in agent answers and nothing is written yet. */
export function instructionsHintVisible(dismissed: boolean, state: Pick<IPicodeInstructionsState, 'text' | 'editable'> | undefined): boolean {
	return !dismissed && state !== undefined && state.editable && state.text.trim() === '';
}
