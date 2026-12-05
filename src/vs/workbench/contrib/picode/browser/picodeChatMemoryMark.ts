/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// The 🧠 in front of every chat row that is memory at work — searching, reading, saving — the same
// mark Gentle's terminal puts on its memory tools (on Windows the emoji is the pink brain). The
// connector flags the row (`memoryTool`); the sentence beside the mark is the connector's, and the
// mark adds no words of its own.

import './media/picodeChatMemoryMark.css';

/** The class the marked row carries, and the one its brain carries. */
export const MEMORY_ROW_CLASS = 'picode-memory-row';
export const MEMORY_MARK_CLASS = 'picode-memory-mark';

const BRAIN = '\u{1F9E0}';

/**
 * Puts the brain in front of the row's sentence. The row is the chat's own collapsible tool card;
 * when its title is not there (a shape this file does not know) the row is left as it is.
 */
export function markMemoryRow(rowNode: HTMLElement): void {
	const title = rowNode.querySelector<HTMLElement>('.chat-confirmation-widget-title-inner');
	if (!title || title.querySelector(`.${MEMORY_MARK_CLASS}`)) {
		return;
	}
	rowNode.classList.add(MEMORY_ROW_CLASS);
	const mark = document.createElement('span');
	mark.className = MEMORY_MARK_CLASS;
	mark.setAttribute('aria-hidden', 'true');
	mark.textContent = BRAIN;
	title.prepend(mark);
}
