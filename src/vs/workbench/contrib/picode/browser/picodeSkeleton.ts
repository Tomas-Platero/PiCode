/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { $, append } from '../../../../base/browser/dom.js';
import './media/picodeSkeleton.css';

/**
 * Shared placeholders for things that are still loading.
 *
 * Rules every caller follows (docs/DISENO.md, "Loading states"):
 * - A skeleton is only drawn when there is nothing remembered to paint instead.
 * - It copies the shape of the real row, so nothing jumps when the data arrives.
 * - It stays invisible for a moment (see the CSS), so a fast answer never flashes it.
 * - It carries no text: the host is marked busy, the shapes are hidden from readers.
 */

/** The look of one placeholder row. */
export type SkeletonRowShape = 'icon-line' | 'two-lines' | 'avatar-two-lines' | 'dot-two-lines' | 'line';

/** A single grey bar. `width` is any CSS length, a percentage by default. */
export function skeletonLine(parent: HTMLElement, width: string = '60%', extraClass?: string): HTMLElement {
	const line = append(parent, $('span.picode-skeleton.picode-skeleton-line'));
	line.style.width = width;
	if (extraClass) {
		line.classList.add(extraClass);
	}
	return line;
}

/** A grey rectangle of a fixed height, for cards and bars. */
export function skeletonBlock(parent: HTMLElement, height: string, width: string = '100%'): HTMLElement {
	const block = append(parent, $('div.picode-skeleton.picode-skeleton-block'));
	block.style.height = height;
	block.style.width = width;
	return block;
}

/** A grey circle, for avatars and rings. */
export function skeletonCircle(parent: HTMLElement, size: number): HTMLElement {
	const circle = append(parent, $('span.picode-skeleton.picode-skeleton-circle'));
	circle.style.width = `${size}px`;
	circle.style.height = `${size}px`;
	return circle;
}

/** One placeholder row shaped like a list row. */
export function skeletonRow(parent: HTMLElement, shape: SkeletonRowShape, seed: number = 0): HTMLElement {
	const row = append(parent, $(`div.picode-skeleton-row.${shape}`));
	// Lines get slightly different widths so a list does not look like a barcode.
	const wide = 55 + ((seed * 17) % 35);
	const narrow = 30 + ((seed * 23) % 30);
	switch (shape) {
		case 'icon-line':
			skeletonCircle(row, 16);
			skeletonLine(row, `${wide}%`);
			break;
		case 'line':
			skeletonLine(row, `${wide}%`);
			break;
		case 'two-lines': {
			const text = append(row, $('div.picode-skeleton-text'));
			skeletonLine(text, `${wide}%`);
			skeletonLine(text, `${narrow}%`, 'small');
			break;
		}
		case 'avatar-two-lines': {
			skeletonCircle(row, 28);
			const text = append(row, $('div.picode-skeleton-text'));
			skeletonLine(text, `${wide}%`);
			skeletonLine(text, `${narrow}%`, 'small');
			break;
		}
		case 'dot-two-lines': {
			skeletonCircle(row, 8);
			const text = append(row, $('div.picode-skeleton-text'));
			skeletonLine(text, `${wide}%`);
			skeletonLine(text, `${narrow}%`, 'small');
			break;
		}
	}
	return row;
}

/**
 * A busy host holding `count` placeholder rows. Returns the host so the caller can
 * put it where the real rows will go and remove it when they arrive.
 */
export function skeletonRows(parent: HTMLElement, count: number, shape: SkeletonRowShape): HTMLElement {
	const host = append(parent, $('div.picode-skeleton-rows'));
	host.setAttribute('aria-busy', 'true');
	for (let i = 0; i < count; i++) {
		skeletonRow(host, shape, i + 1).setAttribute('aria-hidden', 'true');
	}
	return host;
}
