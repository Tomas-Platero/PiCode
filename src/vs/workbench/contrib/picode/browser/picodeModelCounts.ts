/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** How many models each provider offers, from the provider of every model (one entry per model). */
export function modelCountsByProvider(providers: readonly string[]): Map<string, number> {
	const counts = new Map<string, number>();
	for (const provider of providers) {
		if (provider.length > 0) {
			counts.set(provider, (counts.get(provider) ?? 0) + 1);
		}
	}
	return counts;
}
