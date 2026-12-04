/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * An answer is often several pieces of text: pi writes a line, runs a tool, writes again. The chat
 * draws them in one bubble, so a piece that starts right after another must begin a new paragraph,
 * or "…once it completes." and "ATW-53's manifest…" read as one glued sentence.
 *
 * No `vscode` import, so `node --test` runs this file directly.
 */

/** What to write before a new piece of text, given the answer so far. */
export function pieceSeparator(answerSoFar: string): string {
	if (answerSoFar.trim().length === 0 || answerSoFar.endsWith('\n\n')) {
		return '';
	}
	return answerSoFar.endsWith('\n') ? '\n' : '\n\n';
}
