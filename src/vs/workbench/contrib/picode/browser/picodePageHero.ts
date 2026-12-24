/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import './media/picodePageHero.css';
import { $, append, clearNode } from '../../../../base/browser/dom.js';

export interface IPicodePageStat {
	readonly value: number;
	readonly label: string;
	/** A green dot beside the label: the figure is good news (connected, up to date…). */
	readonly ok?: boolean;
}

/** The figures at the right of a page's header card. An empty list hides the block. */
export function drawPicodePageStats(host: HTMLElement, stats: readonly IPicodePageStat[]): void {
	clearNode(host);
	for (const stat of stats) {
		const block = append(host, $('.picode-page-stat'));
		block.classList.toggle('ok', !!stat.ok);
		append(block, $('span.value')).textContent = String(stat.value);
		append(block, $('span.label')).textContent = stat.label;
	}
}
