/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Pure helpers for the connectors and issues the editor sends to the phone bridge. Only plain
 * fields: never a server's address or command, never a token, never the text of an issue.
 */

export interface MobileConnector {
	readonly id: string;
	readonly name: string;
	readonly kind: 'app' | 'issues';
	readonly state: 'connected' | 'signedOut' | 'unavailable';
	readonly brand?: string;
	readonly toolPrefixes?: readonly string[];
}

export interface MobileIssueItem {
	readonly key: string;
	readonly title: string;
	readonly project: string;
	readonly updatedAt: string;
	readonly labels: readonly string[];
	readonly external: boolean;
}

/** Most issues a phone is offered at once. */
export const MAX_MOBILE_ISSUES = 50;

/**
 * How the agent names the tools of a plugin's server. The first step is `readPlugins`
 * (`extensions/picode/src/plugins.ts`), the second one pi's own `mcpNamespace`.
 */
export function toolPrefixOf(server: string): string {
	return `mcp__${server.replace(/[^A-Za-z0-9_-]+/g, '_').replace(/-/g, '_')}__`;
}

/** An installed app as its card says it: one that needs no account is as ready as one signed in. */
export function appState(turnedOn: boolean, account: string | undefined): MobileConnector['state'] {
	if (!turnedOn || account === 'unavailable') {
		return 'unavailable';
	}
	return account === 'signedOut' ? 'signedOut' : 'connected';
}

/** Newest first, then cut. Jira writes its offset without a colon, which the phone cannot read. */
export function mobileIssuesOf(issues: readonly MobileIssueItem[]): MobileIssueItem[] {
	const time = (issue: MobileIssueItem) => Date.parse(issue.updatedAt) || 0;
	return [...issues].sort((a, b) => time(b) - time(a)).slice(0, MAX_MOBILE_ISSUES).map(issue => ({
		key: issue.key,
		title: issue.title,
		project: issue.project,
		updatedAt: time(issue) > 0 ? new Date(time(issue)).toISOString() : '',
		labels: [...issue.labels],
		external: issue.external,
	}));
}

/** The list one issue is looked up in: its own repository or space, never everything. */
export function scopeOfIssue(source: 'github' | 'jira', key: string): { readonly repo?: string; readonly project?: string } {
	return source === 'github' ? { repo: key.split('#')[0].toLowerCase() } : { project: key.slice(0, key.lastIndexOf('-')) };
}
