/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** The origin of a web page, or `undefined` for anything that is not a website. */
export function websiteOrigin(url: string): string | undefined {
	const parsed = URL.parse(url);
	return parsed && (parsed.protocol === 'https:' || parsed.protocol === 'http:') ? parsed.origin : undefined;
}

/** How a website is named on screen: its host, and the whole origin when it is not protected by HTTPS. */
export function websiteName(url: string): string {
	const parsed = URL.parse(url);
	return !parsed ? url : parsed.protocol === 'https:' ? parsed.host : parsed.origin;
}

/** Reads the stored list of signed-in websites, by browser session. Anything unreadable is left out. */
export function originsBySession(raw: string | undefined): Map<string, Set<string>> {
	const result = new Map<string, Set<string>>();
	try {
		const parsed: unknown = JSON.parse(raw ?? '{}');
		if (typeof parsed === 'object' && parsed !== null) {
			for (const [id, origins] of Object.entries(parsed)) {
				if (Array.isArray(origins)) {
					result.set(id, new Set(origins.filter(origin => typeof origin === 'string' && websiteOrigin(origin) === origin)));
				}
			}
		}
	} catch {
		// Nothing readable: an empty list.
	}
	return result;
}
