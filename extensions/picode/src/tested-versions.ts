/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved. Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

const TESTED_VERSIONS_URL = 'https://raw.githubusercontent.com/Tomas-Platero/PiCode/master/updates/stable/tested-packages.json';
const COMPONENTS = ['pi', 'gentle-pi', 'gentle-engram', 'pi-intercom', 'pi-web-access', 'engram'] as const;

/** Select a tested upgrade only when every other installed component matches its test. */
export function compatibleTestedVersion(combinations: unknown, name: string, installed: Readonly<Record<string, string | null | undefined>>): string | undefined {
	if (!COMPONENTS.includes(name as typeof COMPONENTS[number]) || !Array.isArray(combinations)) { return undefined; }
	if (COMPONENTS.some(component => component !== 'engram' && typeof installed[component] !== 'string')) { return undefined; }
	const matching: string[] = [];
	for (const combination of combinations) {
		if (typeof combination !== 'object' || combination === null || Array.isArray(combination)) { continue; }
		const row = combination as Record<string, unknown>;
		if (COMPONENTS.some(component => typeof row[component] !== 'string')) { continue; }
		if (COMPONENTS.some(component => component !== name && installed[component] !== null && row[component] !== installed[component])) { continue; }
		matching.push(row[name] as string);
	}
	return testedVersion({ [name]: matching }, name, installed[name] ?? undefined);
}

/** Read the published list; any unavailable or malformed response means no new offer. */
export async function fetchTestedVersions(fetchFn: (url: string, init: { signal: AbortSignal }) => Promise<{ ok: boolean; json(): Promise<unknown> }> = fetch): Promise<unknown | undefined> {
	try {
		const response = await fetchFn(TESTED_VERSIONS_URL, { signal: AbortSignal.timeout(8_000) });
		if (!response.ok) { return undefined; }
		const payload: unknown = await response.json();
		if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) { return undefined; }
		const combinations = (payload as Record<string, unknown>)['combinations'];
		return Array.isArray(combinations) ? combinations : undefined;
	} catch {
		return undefined;
	}
}

/** Select the highest exact tested release newer than the installed release. */
export function testedVersion(list: unknown, name: string, installed: string | undefined): string | undefined {
	const parse = (value: unknown): bigint[] | undefined => {
		if (typeof value !== 'string' || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value)) {
			return undefined;
		}
		return value.split('.').map(part => BigInt(part));
	};
	const compare = (a: bigint[], b: bigint[]): number => {
		for (let index = 0; index < 3; index++) {
			if (a[index] !== b[index]) { return a[index] > b[index] ? 1 : -1; }
		}
		return 0;
	};
	const current = parse(installed);
	if (current === undefined || typeof list !== 'object' || list === null || Array.isArray(list)) { return undefined; }
	const candidates = (list as Record<string, unknown>)[name];
	if (!Array.isArray(candidates)) { return undefined; }
	let best: string | undefined;
	let bestParts = current;
	for (const value of candidates) {
		const parts = parse(value);
		if (parts !== undefined && compare(parts, bestParts) > 0) {
			best = value as string;
			bestParts = parts;
		}
	}
	return best;
}

/** Recheck a pending update against the current published list immediately before installing. */
export function isTestedUpdate(list: unknown, name: string, installed: Readonly<Record<string, string | null | undefined>>, target: string): boolean {
	return compatibleTestedVersion(list, name, installed) === target;
}
