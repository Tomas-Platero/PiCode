/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import './media/picodeChatVisual.css';
import { $, addDisposableListener, append, EventType } from '../../../../base/browser/dom.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { DisposableStore } from '../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { localize } from '../../../../nls.js';
import { registerNativeCodeBlockRenderer } from '../../chat/browser/widget/chatContentParts/chatNativeCodeBlocks.js';
import { barWidths, type IChatVisual, readVisual } from './picodeChatVisualData.js';

/**
 * Charts and figures in pi's answers (VS Code 1.147's native visuals, PiCode's way): pi writes a
 * ` ```picode-visual ` block with figures, labels, bars, a table or details (the *chat-visuals*
 * skill teaches it how) and the chat draws it with the theme's own colors, high contrast included.
 * While the answer is still arriving the block shows a placeholder; a block that cannot be read
 * shows as its text, so nothing is lost. *Source* shows what pi wrote.
 */
export const PICODE_VISUAL_LANGUAGE = 'picode-visual';

function draw(visual: IChatVisual, card: HTMLElement): void {
	if (visual.title) {
		append(card, $('h4.picode-visual-title')).textContent = visual.title;
	}
	if (visual.metrics) {
		const grid = append(card, $('.picode-visual-metrics'));
		for (const metric of visual.metrics) {
			const tile = append(grid, $('.picode-visual-metric'));
			tile.dataset.tone = metric.tone ?? 'neutral';
			append(tile, $('.picode-visual-metric-value')).textContent = metric.value;
			append(tile, $('.picode-visual-metric-label')).textContent = metric.label;
			if (metric.change) {
				append(tile, $('.picode-visual-metric-change')).textContent = metric.change;
			}
		}
	}
	if (visual.badges) {
		const row = append(card, $('.picode-visual-badges'));
		for (const badge of visual.badges) {
			const pill = append(row, $('span.picode-visual-badge'));
			pill.dataset.tone = badge.tone ?? 'neutral';
			pill.textContent = badge.label;
		}
	}
	if (visual.bars) {
		const bars = visual.bars;
		const chart = append(card, $('.picode-visual-bars', { role: 'img' }));
		if (bars.title) {
			append(chart, $('.picode-visual-subtitle')).textContent = bars.title;
		}
		const widths = barWidths(bars.items.map(item => item.value));
		const summary: string[] = [];
		bars.items.forEach((item, index) => {
			const value = bars.unit ? `${item.value.toLocaleString()} ${bars.unit}` : item.value.toLocaleString();
			summary.push(`${item.label}: ${value}`);
			const row = append(chart, $('.picode-visual-bar'));
			append(row, $('span.picode-visual-bar-label')).textContent = item.label;
			const track = append(row, $('span.picode-visual-bar-track'));
			const fill = append(track, $('span.picode-visual-bar-fill'));
			fill.dataset.tone = item.tone ?? 'neutral';
			fill.style.width = `${widths[index]}%`;
			append(row, $('span.picode-visual-bar-value')).textContent = value;
		});
		chart.setAttribute('aria-label', summary.join(', '));
	}
	if (visual.table) {
		const wrap = append(card, $('.picode-visual-table-wrap'));
		const table = append(wrap, $('table.picode-visual-table'));
		const head = append(append(table, $('thead')), $('tr'));
		for (const column of visual.table.columns) {
			append(head, $('th')).textContent = column;
		}
		const body = append(table, $('tbody'));
		for (const row of visual.table.rows) {
			const line = append(body, $('tr'));
			for (const cell of row) {
				append(line, $('td')).textContent = cell;
			}
		}
	}
	if (visual.details) {
		for (const detail of visual.details) {
			const box = append(card, $('details.picode-visual-details'));
			append(box, $('summary')).textContent = detail.summary;
			append(box, $('p')).textContent = detail.text;
		}
	}
}

registerNativeCodeBlockRenderer(PICODE_VISUAL_LANGUAGE, {
	render(text: string, complete: boolean) {
		const store = new DisposableStore();
		const element = $('.picode-visual');
		const visual = complete ? readVisual(text) : undefined;
		if (!complete) {
			element.classList.add('loading');
			append(element, $(`span${ThemeIcon.asCSSSelector(Codicon.loading)}`));
			append(element, $('span')).textContent = localize('picodeVisualDrawing', "Drawing…");
		} else if (!visual) {
			// What pi wrote could not be drawn: it shows as it is.
			append(element, $('pre.picode-visual-source')).textContent = text;
		} else {
			const card = append(element, $('.picode-visual-card'));
			const source = append(element, $('pre.picode-visual-source.hidden'));
			source.textContent = text;
			const toggle = append(element, $(`button.picode-visual-toggle${ThemeIcon.asCSSSelector(Codicon.code)}`, { type: 'button', title: localize('picodeVisualSource', "Show source"), 'aria-label': localize('picodeVisualSource', "Show source") }));
			store.add(addDisposableListener(toggle, EventType.CLICK, () => {
				const hiddenNow = source.classList.toggle('hidden');
				card.classList.toggle('hidden', !hiddenNow);
				toggle.classList.toggle('active', !hiddenNow);
			}));
			draw(visual, card);
		}
		store.add({ dispose: () => element.remove() });
		return { element, dispose: () => store.dispose() };
	},
});
