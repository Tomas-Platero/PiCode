/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** The Extensions page's choices and arithmetic, kept apart from the page so they can be tested. */

export type PicodeExtensionsTab = 'discover' | 'installed' | 'updates';

export type PicodeExtensionsSort = 'installs' | 'rating' | 'updated' | 'name';

/** What the page needs to know about an installed extension to list and search it. */
export interface IPicodeExtensionFacts {
	readonly id: string;
	readonly displayName: string;
	readonly publisher: string;
	readonly description: string;
	readonly categories: readonly string[];
}

/**
 * The gallery query for what was typed and picked. The gallery reads `category:"…"` out of the
 * text as its category filter; quotes in the words would break that, so they are dropped.
 */
export function galleryText(query: string, category: string | undefined): string {
	const words = query.replace(/["]/g, ' ').replace(/\s+/g, ' ').trim();
	return [category ? `category:"${category.toLowerCase()}"` : '', words].filter(part => part.length > 0).join(' ');
}

/** The installed extensions that match every typed word and the picked category. */
export function matchingInstalled<T>(extensions: readonly T[], factsOf: (extension: T) => IPicodeExtensionFacts, query: string, category: string | undefined): T[] {
	const words = query.toLowerCase().split(/\s+/).filter(word => word.length > 0);
	const wanted = category?.toLowerCase();
	return extensions
		.filter(extension => {
			const facts = factsOf(extension);
			if (wanted && !facts.categories.some(known => known.toLowerCase() === wanted)) {
				return false;
			}
			const haystack = `${facts.displayName} ${facts.id} ${facts.publisher} ${facts.description}`.toLowerCase();
			return words.every(word => haystack.includes(word));
		})
		.sort((a, b) => factsOf(a).displayName.localeCompare(factsOf(b).displayName));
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
