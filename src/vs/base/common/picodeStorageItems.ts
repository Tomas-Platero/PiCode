/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** The part of a storage database that {@link copyMissingItems} needs. */
export interface IItemStore {
	get(key: string): string | undefined;
	set(key: string, value: string): unknown;
}

/** Copies the items `to` does not have; what it already keeps is its own and stays, an empty value included. */
export function copyMissingItems(from: Iterable<readonly [string, string]>, to: IItemStore): void {
	for (const [key, value] of from) {
		if (to.get(key) === undefined) {
			to.set(key, value);
		}
	}
}
