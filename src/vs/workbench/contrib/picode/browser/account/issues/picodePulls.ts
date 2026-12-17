/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * What GitHub answers about pull requests, checks and comments, in the shape the Changes page shows.
 * What "Fix with PiCode" writes from it is in `picodeIssuePrompt.ts`.
 *
 * Pure: no editor imports (`extensions/picode/test/picode-pulls.test.ts` runs it directly).
 */

export interface IPicodePullSummary {
	readonly number: number;
	readonly title: string;
	readonly body: string;
	readonly author: string;
	readonly draft: boolean;
	readonly head: string;
	readonly base: string;
	/** The last commit of the branch; empty when GitHub did not give a proper one. */
	readonly sha: string;
	readonly url: string;
}

export interface IPicodeCheck {
	/** The check run, to ask for its notes; a commit status has none. */
	readonly id: number | undefined;
	readonly name: string;
	readonly state: 'passed' | 'failed' | 'running';
	readonly detail: string;
}

export interface IPicodePullComment {
	readonly author: string;
	readonly text: string;
	readonly path: string;
	readonly line: number | undefined;
	readonly at: string;
}

const record = (value: unknown): Record<string, unknown> => typeof value === 'object' && value !== null ? value as Record<string, unknown> : {};
const text = (value: unknown): string => typeof value === 'string' ? value : '';
const list = (value: unknown): Record<string, unknown>[] => Array.isArray(value) ? value.map(record) : [];

function pullOf(entry: Record<string, unknown>): IPicodePullSummary | undefined {
	const number = entry.number;
	if (typeof number !== 'number' || !Number.isSafeInteger(number) || number <= 0) {
		return undefined;
	}
	const head = record(entry.head);
	const url = text(entry.html_url);
	const sha = text(head.sha);
	return {
		number,
		title: text(entry.title),
		body: text(entry.body),
		author: text(record(entry.user).login),
		draft: entry.draft === true,
		head: text(head.ref),
		base: text(record(entry.base).ref),
		sha: /^[0-9a-f]{40}$/.test(sha) ? sha : '',
		url: url.startsWith('https://github.com/') ? url : '',
	};
}

export function mapPulls(json: unknown): IPicodePullSummary[] {
	return list(json).map(pullOf).filter(pull => pull !== undefined);
}

export function mapPull(json: unknown): IPicodePullSummary | undefined {
	return pullOf(record(json));
}

/** Check runs (GitHub Actions and apps) and the older commit statuses, as one list. */
export function mapChecks(runs: unknown, statuses: unknown): IPicodeCheck[] {
	const passed = new Set(['success', 'neutral', 'skipped']);
	return [
		...list(record(runs).check_runs).map((run): IPicodeCheck => ({
			id: typeof run.id === 'number' ? run.id : undefined,
			name: text(run.name),
			state: run.status !== 'completed' ? 'running' : passed.has(text(run.conclusion)) ? 'passed' : 'failed',
			detail: text(record(run.output).title),
		})),
		...list(record(statuses).statuses).map((status): IPicodeCheck => ({
			id: undefined,
			name: text(status.context),
			state: status.state === 'success' ? 'passed' : status.state === 'pending' ? 'running' : 'failed',
			detail: text(status.description),
		})),
	];
}

export function checksSummary(checks: readonly IPicodeCheck[]): { readonly state: 'passed' | 'failed' | 'running' | 'none'; readonly failed: number } {
	const failed = checks.filter(check => check.state === 'failed').length;
	const state = failed ? 'failed' : checks.some(check => check.state === 'running') ? 'running' : checks.length ? 'passed' : 'none';
	return { state, failed };
}

/** Comments on lines of the code and comments on the conversation, oldest first. */
export function mapPullComments(review: unknown, conversation: unknown): IPicodePullComment[] {
	return [...list(review), ...list(conversation)]
		.map((entry): IPicodePullComment => ({
			author: text(record(entry.user).login),
			text: text(entry.body),
			path: text(entry.path),
			line: typeof entry.line === 'number' ? entry.line : undefined,
			at: text(entry.created_at),
		}))
		.filter(comment => comment.text.trim() !== '')
		.sort((a, b) => a.at.localeCompare(b.at));
}

export function mapAnnotations(json: unknown): string[] {
	return list(json).map(note => `${text(note.path)}:${typeof note.start_line === 'number' ? note.start_line : ''} ${text(note.message)}`.trim());
}
