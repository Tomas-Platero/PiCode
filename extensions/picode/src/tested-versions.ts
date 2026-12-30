/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved. Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

const TESTED_VERSIONS_URL = 'https://raw.githubusercontent.com/Tomas-Platero/PiCode/master/updates/stable/tested-packages.json';
const AGENT_LISTS_URL = 'https://raw.githubusercontent.com/Tomas-Platero/PiCode/master/updates/stable/agent/';
const COMPONENTS = ['pi', 'gentle-pi', 'gentle-engram', 'pi-web-access', 'engram'] as const;

/**
 * Select a tested upgrade only when every other installed component matches its test. gentle-pi
 * also needs the Gentle AI program this PiCode carries: one that asks for another version would
 * leave code review off, so it waits for the PiCode release that brings both.
 */
export function compatibleTestedVersion(combinations: unknown, name: string, installed: Readonly<Record<string, string | null | undefined>>): string | undefined {
	if (!COMPONENTS.includes(name as typeof COMPONENTS[number]) || !Array.isArray(combinations)) { return undefined; }
	if (COMPONENTS.some(component => component !== 'engram' && typeof installed[component] !== 'string')) { return undefined; }
	const matching: string[] = [];
	for (const combination of combinations) {
		if (typeof combination !== 'object' || combination === null || Array.isArray(combination)) { continue; }
		const row = combination as Record<string, unknown>;
		if (COMPONENTS.some(component => typeof row[component] !== 'string')) { continue; }
		if (COMPONENTS.some(component => component !== name && installed[component] !== null && row[component] !== installed[component])) { continue; }
		if (name === 'gentle-pi' && installed['gentle-ai'] !== null && (installed['gentle-ai'] === undefined || row['gentle-ai'] !== installed['gentle-ai'])) { continue; }
		matching.push(row[name] as string);
	}
	return testedVersion({ [name]: matching }, name, installed[name] ?? undefined);
}

/**
 * Read the published list, `tested`. The older `combinations` stays empty on purpose: the versions of
 * PiCode that read it do not check the Gentle AI program. Any unavailable or malformed response
 * means no new offer.
 */
export async function fetchTestedVersions(fetchFn: (url: string, init: { signal: AbortSignal }) => Promise<{ ok: boolean; json(): Promise<unknown> }> = fetch): Promise<unknown | undefined> {
	try {
		const response = await fetchFn(TESTED_VERSIONS_URL, { signal: AbortSignal.timeout(8_000) });
		if (!response.ok) { return undefined; }
		const payload: unknown = await response.json();
		if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) { return undefined; }
		const tested = (payload as Record<string, unknown>)['tested'];
		return Array.isArray(tested) ? tested : undefined;
	} catch {
		return undefined;
	}
}

type FetchText = (url: string, init: { signal: AbortSignal }) => Promise<{ ok: boolean; text(): Promise<string> }>;

/** The exact list of everything one version of the agent brings, as it was tested; `undefined` when it cannot be had. */
export async function fetchAgentList(version: string, fetchFn: FetchText = fetch): Promise<string | undefined> {
	try {
		if (!/^\d+\.\d+\.\d+$/.test(version)) { return undefined; }
		const response = await fetchFn(`${AGENT_LISTS_URL}${version}.json`, { signal: AbortSignal.timeout(8_000) });
		return response.ok ? await response.text() : undefined;
	} catch {
		return undefined;
	}
}

/** What the tested product packages bring inside (`inner` of the published list), or nothing when it is missing or malformed. */
export async function fetchTestedInner(fetchFn: (url: string, init: { signal: AbortSignal }) => Promise<{ ok: boolean; json(): Promise<unknown> }> = fetch): Promise<Record<string, Record<string, string>>> {
	const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
	try {
		const response = await fetchFn(TESTED_VERSIONS_URL, { signal: AbortSignal.timeout(8_000) });
		const payload: unknown = response.ok ? await response.json() : undefined;
		const inner = isRecord(payload) ? payload['inner'] : undefined;
		const exact = /^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+@(\d+\.\d+\.\d+)$/i;
		return Object.fromEntries(Object.entries(isRecord(inner) ? inner : {}).filter((entry): entry is [string, Record<string, string>] =>
			exact.test(entry[0]) && isRecord(entry[1]) && Object.entries(entry[1]).every(([key, version]) => exact.exec(key)?.[1] === version)));
	} catch {
		return {};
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
