/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** How the Store asks the gallery of extensions, and how it shows what comes back. */

/**
 * The gallery query for what was typed and picked. The gallery reads `category:"…"` out of the
 * text as its category filter; quotes in the words would break that, so they are dropped.
 */
export function galleryText(query: string, category: string | undefined): string {
	const words = query.replace(/["]/g, ' ').replace(/\s+/g, ' ').trim();
	return [category ? `category:"${category.toLowerCase()}"` : '', words].filter(part => part.length > 0).join(' ');
}

/** 1234 → 1.2K, 3400000 → 3.4M. */
export function shortCount(count: number): string {
	const scaled = (value: number, unit: string) => `${value >= 100 ? Math.round(value) : Math.round(value * 10) / 10}${unit}`;
	if (count >= 999_500) {
		return scaled(count / 1_000_000, 'M');
	}
	if (count >= 1000) {
		return scaled(count / 1000, 'K');
	}
	return String(count);
}

/** A steady colour for an extension with no icon of its own, from its id. */
export function letterHue(id: string): number {
	let hash = 0;
	for (let i = 0; i < id.length; i++) {
		hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
	}
	return hash % 360;
}
