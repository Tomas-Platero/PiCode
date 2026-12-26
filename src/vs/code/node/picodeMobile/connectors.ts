/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * PiCode's connectors and the GitHub and Jira issues, as the phone sees them.
 *
 * Only a PiCode window knows them: it reports the connectors when they change and answers each
 * request about issues. Everything is rebuilt here field by field before it reaches a phone, so
 * nothing the window adds by mistake (a path, a link, an issue's text) can travel in a list.
 */

export type MobileConnectorKind = 'app' | 'issues';
export type MobileConnectorState = 'connected' | 'signedOut' | 'unavailable';

export interface MobileConnector {
	readonly id: string;
	readonly name: string;
	readonly kind: MobileConnectorKind;
	readonly state: MobileConnectorState;
	readonly brand?: string;
	/** How the names of its tools start, one per server the app brings: `mcp__sentry__`. */
	readonly toolPrefixes?: readonly string[];
}

export interface MobileConnectorsSnapshot {
	/** False until a window has reported them. */
	readonly available: boolean;
	readonly items: readonly MobileConnector[];
}

export type MobileIssueSource = 'github' | 'jira';

export interface MobileIssueRef {
	readonly source: MobileIssueSource;
	readonly key: string;
}

export interface MobileIssueItem {
	readonly key: string;
	readonly title: string;
	readonly project: string;
	readonly updatedAt: string;
	readonly labels: readonly string[];
	readonly external: boolean;
}

/** The editor's own states, plus the two only the bridge needs. */
const ISSUES_STATES = ['ok', 'notConnected', 'reconnect', 'offline', 'rateLimited', 'notPro', 'notInstalled', 'notVisible', 'noRepository', 'noWindow'] as const;
export type MobileIssuesState = (typeof ISSUES_STATES)[number];

export interface MobileIssuesList {
	readonly state: MobileIssuesState;
	readonly stale: boolean;
	readonly items: readonly MobileIssueItem[];
}

/** What the bridge asks a window. `cwd` is the folder of the phone's chat and never leaves this computer. */
export type IssuesCall =
	| { readonly kind: 'list'; readonly source: MobileIssueSource; readonly cwd?: string }
	/** The framed text of each issue, in the same order, ready to go after the person's message. */
	| { readonly kind: 'texts'; readonly issues: readonly MobileIssueRef[] };

/** The two sentences the phone translates: they must not change on one side only. */
export const ISSUES_NO_WINDOW = 'Open PiCode on your PC to attach issues.';
export const ISSUE_UNREADABLE = 'That issue could not be read.';

export const MAX_PROMPT_ISSUES = 3;
const MAX_ISSUES = 50;
const MAX_CONNECTORS = 200;
const MAX_ISSUE_BLOCK = 20_000;

function record(value: unknown): Record<string, unknown> | undefined {
	return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

/** One line without control or direction characters. */
function line(value: unknown, max: number): string {
	return typeof value === 'string'
		? value.replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029]+/g, ' ').replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, '').replace(/\s+/g, ' ').trim().slice(0, max)
		: '';
}

export function emptyConnectors(): MobileConnectorsSnapshot {
	return { available: false, items: [] };
}

export function parseConnectorsSnapshot(raw: unknown): MobileConnectorsSnapshot {
	const value = record(raw);
	if (value?.['available'] !== true || !Array.isArray(value['items'])) {
		return emptyConnectors();
	}
	const items: MobileConnector[] = [];
	for (const entry of value['items'].slice(0, MAX_CONNECTORS)) {
		const item = record(entry);
		const id = line(item?.['id'], 100);
		const name = line(item?.['name'], 100);
		const kind = item?.['kind'];
		const state = item?.['state'];
		if (item === undefined || id.length === 0 || name.length === 0 || (kind !== 'app' && kind !== 'issues')
			|| (state !== 'connected' && state !== 'signedOut' && state !== 'unavailable')) {
			continue;
		}
		const brand = item['brand'];
		const prefixes = (Array.isArray(item['toolPrefixes']) ? item['toolPrefixes'] : [])
			.filter((prefix): prefix is string => typeof prefix === 'string' && /^mcp__[A-Za-z0-9_]{1,100}__$/.test(prefix)).slice(0, 20);
		items.push({
			id, name, kind, state,
			...(typeof brand === 'string' && /^[a-z0-9-]{1,60}$/.test(brand) ? { brand } : {}),
			...(prefixes.length > 0 ? { toolPrefixes: prefixes } : {}),
		});
	}
	return { available: true, items };
}

export function sameConnectors(a: MobileConnectorsSnapshot, b: MobileConnectorsSnapshot): boolean {
	return JSON.stringify(a) === JSON.stringify(b);
}

/** Anything a window could not answer is `offline`: the phone offers to try again. */
export function parseIssuesList(raw: unknown): MobileIssuesList {
	const value = record(raw);
	const state = ISSUES_STATES.find(candidate => candidate === value?.['state']);
	if (value === undefined || state === undefined) {
		return { state: 'offline', stale: false, items: [] };
	}
	const items: MobileIssueItem[] = [];
	for (const entry of (Array.isArray(value['items']) ? value['items'] : []).slice(0, MAX_ISSUES)) {
		const item = record(entry);
		const key = line(item?.['key'], 200);
		if (item === undefined || key.length === 0) {
			continue;
		}
		items.push({
			key,
			title: line(item['title'], 300) || key,
			project: line(item['project'], 200),
			updatedAt: line(item['updatedAt'], 40),
			labels: (Array.isArray(item['labels']) ? item['labels'] : []).map(label => line(label, 60)).filter(label => label.length > 0).slice(0, 10),
			external: item['external'] === true,
		});
	}
	return { state, stale: value['stale'] === true, items };
}

/** The framed texts, or the reason nothing may be sent. */
export function parseIssueTexts(raw: unknown, wanted: number): readonly string[] | { readonly problem: string } {
	const value = record(raw);
	if (value?.['state'] === 'noWindow') {
		return { problem: ISSUES_NO_WINDOW };
	}
	const texts = value?.['texts'];
	return Array.isArray(texts) && texts.length === wanted && texts.every(text => typeof text === 'string' && text.length > 0 && text.length <= MAX_ISSUE_BLOCK)
		? texts as string[]
		: { problem: ISSUE_UNREADABLE };
}

const ISSUE_KEYS: Readonly<Record<MobileIssueSource, RegExp>> = {
	github: /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}#[1-9]\d{0,9}$/,
	jira: /^[A-Z][A-Z0-9_]{0,50}-[1-9]\d{0,9}$/,
};

/** The issues a phone wants to attach to a command, or why they are refused. */
export function issueRefsOf(command: Record<string, unknown>): readonly MobileIssueRef[] | string {
	const raw = command['issues'];
	if (raw === undefined) {
		return [];
	}
	if (command['type'] !== 'prompt') {
		return 'Issues can only be attached to a new message.';
	}
	if (!Array.isArray(raw) || raw.length > MAX_PROMPT_ISSUES) {
		return `At most ${MAX_PROMPT_ISSUES} issues can be attached at once.`;
	}
	const refs: MobileIssueRef[] = [];
	for (const entry of raw) {
		const source = record(entry)?.['source'];
		const key = record(entry)?.['key'];
		if ((source !== 'github' && source !== 'jira') || typeof key !== 'string' || !ISSUE_KEYS[source].test(key)) {
			return 'An attached issue is not valid.';
		}
		if (!refs.some(ref => ref.source === source && ref.key === key)) {
			refs.push({ source, key });
		}
	}
	return refs;
}
