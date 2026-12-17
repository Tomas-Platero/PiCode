/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The repository as the Review page draws it: what is staged and what is not, the branches, remotes,
 * tags and stashes of the side list, and the commit graph with each commit's detail.
 */

import * as path from 'node:path';
import { EMPTY_TREE, parseDiff, parseNumstatByPath, parseStatusCodes, run, textOfNewFile, WRITE_TIMEOUT_MS, type ReviewDiff, type ReviewResult, type ReviewStatus } from './review-git.ts';
import { countLines } from './diff-stat.ts';

export interface RepoFile {
	readonly path: string;
	readonly from?: string;
	readonly status: ReviewStatus;
	readonly untracked: boolean;
	readonly added: number;
	readonly removed: number;
}

export interface RepoBranch {
	readonly name: string;
	readonly current: boolean;
	readonly ahead: number;
	readonly behind: number;
}

export interface RepoState {
	readonly root: string;
	readonly branch: string;
	readonly unstaged: readonly RepoFile[];
	readonly staged: readonly RepoFile[];
	readonly branches: readonly RepoBranch[];
	readonly remotes: readonly { readonly name: string; readonly branches: readonly string[] }[];
	readonly tags: readonly string[];
	readonly stashes: readonly { readonly ref: string; readonly message: string }[];
}

export interface GraphEdge {
	readonly from: number;
	readonly to: number;
	readonly color: number;
}

export interface GraphRow {
	readonly column: number;
	readonly color: number;
	/** Lines from the top of the row to its middle, and from the middle to the bottom. */
	readonly top: readonly GraphEdge[];
	readonly bottom: readonly GraphEdge[];
}

export interface RepoRef {
	readonly name: string;
	readonly kind: 'head' | 'branch' | 'remote' | 'tag';
}

export interface RepoCommit {
	readonly hash: string;
	readonly parents: readonly string[];
	readonly refs: readonly RepoRef[];
	readonly author: string;
	readonly email: string;
	/** Seconds since 1970. */
	readonly date: number;
	readonly subject: string;
}

export interface RepoCommitDetail extends RepoCommit {
	readonly body: string;
	readonly committer: string;
	readonly files: readonly { readonly path: string; readonly from?: string; readonly status: ReviewStatus }[];
}

/** Which side of the index a file's diff is read from. */
export type DiffSide = 'unstaged' | 'staged';

export type RepoAction =
	| { readonly kind: 'stage' | 'unstage' | 'discard'; readonly paths: readonly string[] }
	| { readonly kind: 'commit'; readonly subject: string; readonly description: string; readonly amend: boolean }
	| { readonly kind: 'fetch' | 'pull' | 'push' | 'stash' }
	| { readonly kind: 'pop'; readonly ref: string }
	| { readonly kind: 'checkout'; readonly name: string; readonly remote?: boolean }
	| { readonly kind: 'branch'; readonly name: string };

const ok = (result: { ok: boolean; stdout: string; stderr: string }): ReviewResult =>
	({ ok: result.ok, detail: result.ok ? '' : result.stderr || result.stdout.trim() });

/** Splits `git status` into what a commit would take (staged) and what it would leave. */
export function splitStatus(text: string): { staged: Omit<RepoFile, 'added' | 'removed'>[]; unstaged: Omit<RepoFile, 'added' | 'removed'>[] } {
	const staged: Omit<RepoFile, 'added' | 'removed'>[] = [];
	const unstaged: Omit<RepoFile, 'added' | 'removed'>[] = [];
	const letter = (code: string): ReviewStatus => code === 'A' || code === 'C' ? 'added' : code === 'D' ? 'deleted' : code === 'R' ? 'renamed' : 'modified';
	for (const { x, y, path: file, from } of parseStatusCodes(text)) {
		if (x === 'U' || y === 'U' || (x === 'A' && y === 'A') || (x === 'D' && y === 'D')) {
			unstaged.push({ path: file, status: 'conflict', untracked: false });
		} else if (x === '?') {
			unstaged.push({ path: file, status: 'added', untracked: true });
		} else {
			if (x !== ' ') {
				staged.push({ path: file, status: letter(x), untracked: false, ...(from === undefined ? {} : { from }) });
			}
			if (y !== ' ') {
				unstaged.push({ path: file, status: letter(y), untracked: false });
			}
		}
	}
	return { staged, unstaged };
}

/** Lanes for a list of commits, newest first, the way Fork and `git log --graph` draw them. */
export function graphRows(commits: readonly Pick<RepoCommit, 'hash' | 'parents'>[]): GraphRow[] {
	const lanes: ({ hash: string; color: number } | undefined)[] = [];
	let colors = 0;
	const free = () => {
		const at = lanes.indexOf(undefined);
		return at < 0 ? lanes.length : at;
	};
	return commits.map(commit => {
		const incoming = lanes.flatMap((lane, index) => lane?.hash === commit.hash ? [index] : []);
		const column = incoming[0] ?? free();
		const color = lanes[column]?.hash === commit.hash ? lanes[column]!.color : colors++;
		const top: GraphEdge[] = [];
		const bottom: GraphEdge[] = [];
		for (const [index, lane] of lanes.entries()) {
			if (!lane) {
				continue;
			}
			if (lane.hash === commit.hash) {
				top.push({ from: index, to: column, color: lane.color });
			} else {
				top.push({ from: index, to: index, color: lane.color });
				bottom.push({ from: index, to: index, color: lane.color });
			}
		}
		for (const index of incoming) {
			lanes[index] = undefined;
		}
		lanes[column] = undefined;
		for (const [order, parent] of commit.parents.entries()) {
			let target = lanes.findIndex(lane => lane?.hash === parent);
			if (order === 0 && target > column) {
				// Both lead to the same parent: the main line stays on the left and the other joins it.
				const passing = bottom.findIndex(edge => edge.from === target && edge.to === target);
				bottom[passing] = { from: target, to: column, color: lanes[target]!.color };
				lanes[target] = undefined;
				lanes[column] = { hash: parent, color };
				target = column;
			} else if (target < 0) {
				target = order === 0 ? column : free();
				lanes[target] = { hash: parent, color: order === 0 ? color : colors++ };
			}
			bottom.push({ from: column, to: target, color: order === 0 ? color : lanes[target]!.color });
		}
		while (lanes.length > 0 && lanes[lanes.length - 1] === undefined) {
			lanes.pop();
		}
		return { column, color, top, bottom };
	});
}

/** `%D` with full ref names. */
export function parseRefs(text: string): RepoRef[] {
	const refs: RepoRef[] = [];
	for (const raw of text.split(', ').filter(Boolean)) {
		const head = raw.startsWith('HEAD -> ');
		const name = raw.replace(/^HEAD -> /, '').replace(/^tag: /, '');
		if (name.startsWith('refs/heads/')) {
			refs.push({ name: name.slice('refs/heads/'.length), kind: head ? 'head' : 'branch' });
		} else if (name.startsWith('refs/remotes/') && !name.endsWith('/HEAD')) {
			refs.push({ name: name.slice('refs/remotes/'.length), kind: 'remote' });
		} else if (name.startsWith('refs/tags/')) {
			refs.push({ name: name.slice('refs/tags/'.length), kind: 'tag' });
		}
	}
	return refs;
}

async function counted(root: string, files: readonly Omit<RepoFile, 'added' | 'removed'>[], numstat: string): Promise<RepoFile[]> {
	const counts = parseNumstatByPath(numstat);
	return Promise.all(files.map(async file => {
		const known = counts.get(file.path);
		if (known) {
			return { ...file, ...known };
		}
		const text = file.untracked ? await textOfNewFile(root, file.path) : undefined;
		return { ...file, added: text === undefined ? 0 : countLines(text), removed: 0 };
	}));
}

/** Undefined when the folder is not a git repository. */
export async function repoState(folder: string): Promise<RepoState | undefined> {
	const top = await run(folder, ['rev-parse', '--show-toplevel']);
	if (!top.ok) {
		return undefined;
	}
	const root = path.resolve(top.stdout.trim());
	const [status, unstagedStat, stagedStat, head, heads, remoteRefs, remoteNames, tags, stashes] = await Promise.all([
		run(root, ['status', '--porcelain=v1', '-z', '--untracked-files=all']),
		run(root, ['diff', '--numstat', '-z']),
		run(root, ['diff', '--cached', '--numstat', '-z', '-M']),
		run(root, ['symbolic-ref', '--short', '-q', 'HEAD']),
		run(root, ['for-each-ref', '--format=%(refname:short)%09%(HEAD)%09%(upstream:track,nobracket)', 'refs/heads']),
		run(root, ['for-each-ref', '--format=%(refname:lstrip=2)', 'refs/remotes']),
		run(root, ['remote']),
		run(root, ['for-each-ref', '--sort=-creatordate', '--count=200', '--format=%(refname:short)', 'refs/tags']),
		run(root, ['stash', 'list', '--format=%gd%x09%s']),
	]);
	const lines = (text: string) => text.split('\n').map(line => line.trim()).filter(Boolean);
	const split = splitStatus(status.stdout);
	const [unstaged, staged] = await Promise.all([counted(root, split.unstaged, unstagedStat.stdout), counted(root, split.staged, stagedStat.stdout)]);
	return {
		root,
		branch: head.ok ? head.stdout.trim() : '',
		unstaged,
		staged,
		branches: heads.stdout.split('\n').filter(Boolean).map(line => {
			const [name, current, track = ''] = line.split('\t');
			return { name, current: current === '*', ahead: Number(/ahead (\d+)/.exec(track)?.[1] ?? 0), behind: Number(/behind (\d+)/.exec(track)?.[1] ?? 0) };
		}),
		remotes: lines(remoteNames.stdout).map(name => ({
			name,
			branches: lines(remoteRefs.stdout).filter(ref => ref.startsWith(`${name}/`) && ref !== `${name}/HEAD`).map(ref => ref.slice(name.length + 1)),
		})),
		tags: lines(tags.stdout),
		stashes: lines(stashes.stdout).map(line => {
			const [ref, ...message] = line.split('\t');
			return { ref, message: message.join(' ') };
		}),
	};
}

export async function fileDiff(root: string, file: RepoFile, side: DiffSide): Promise<ReviewDiff> {
	if (file.untracked) {
		const text = await textOfNewFile(root, file.path);
		if (text === undefined || text.includes('\0')) {
			return { lines: [], binary: true, truncated: false };
		}
		const added = countLines(text);
		return parseDiff(added === 0 ? '' : `@@ -0,0 +1,${added} @@\n${text.replace(/\n$/, '').split('\n').map(line => `+${line}`).join('\n')}`);
	}
	const paths = file.from === undefined ? [file.path] : [file.from, file.path];
	const diff = await run(root, ['diff', ...(side === 'staged' ? ['--cached'] : []), '--no-ext-diff', '--no-textconv', '-M', '--', ...paths]);
	return parseDiff(diff.stdout);
}

const LOG_FORMAT = '%H%x1f%P%x1f%D%x1f%an%x1f%ae%x1f%at%x1f%s';

function parseCommit(entry: string): RepoCommit {
	const [hash, parents, refs, author, email, date, subject] = entry.split('\x1f');
	return { hash, parents: parents.split(' ').filter(Boolean), refs: parseRefs(refs), author, email, date: Number(date), subject };
}

/** Every branch and tag, newest first, with its graph lanes. */
export async function repoLog(root: string, max = 300): Promise<{ readonly commits: readonly RepoCommit[]; readonly rows: readonly GraphRow[] }> {
	const log = await run(root, ['log', `-${max}`, '-z', '--date-order', '--decorate=full', `--format=${LOG_FORMAT}`, '--branches', '--remotes', '--tags', 'HEAD', '--']);
	const commits = log.stdout.split('\0').filter(Boolean).map(parseCommit);
	return { commits, rows: graphRows(commits) };
}

async function parentOf(root: string, hash: string): Promise<string> {
	return (await run(root, ['rev-parse', '--verify', '-q', `${hash}^`])).ok ? `${hash}^` : EMPTY_TREE;
}

const isHash = (text: string) => /^[0-9a-f]{7,64}$/.test(text);

export async function commitDetail(root: string, hash: string): Promise<RepoCommitDetail | undefined> {
	if (!isHash(hash)) {
		return undefined;
	}
	const show = await run(root, ['show', '--no-patch', '--decorate=full', `--format=${LOG_FORMAT}%x1f%cn%x1f%b`, hash, '--']);
	if (!show.ok) {
		return undefined;
	}
	const [, , , , , , , committer, ...body] = show.stdout.split('\x1f');
	const names = await run(root, ['diff', '--name-status', '-z', '-M', await parentOf(root, hash), hash, '--']);
	const parts = names.stdout.split('\0');
	const files: { path: string; from?: string; status: ReviewStatus }[] = [];
	for (let index = 0; index + 1 < parts.length; index += 2) {
		const code = parts[index][0];
		if (code === 'R' || code === 'C') {
			files.push({ from: parts[index + 1], path: parts[index + 2], status: code === 'R' ? 'renamed' : 'added' });
			index++;
		} else {
			files.push({ path: parts[index + 1], status: code === 'A' ? 'added' : code === 'D' ? 'deleted' : 'modified' });
		}
	}
	return { ...parseCommit(show.stdout.split('\x1f').slice(0, 7).join('\x1f')), committer, body: body.join('\x1f').trim(), files };
}

export async function commitFileDiff(root: string, hash: string, file: string, from?: string): Promise<ReviewDiff> {
	if (!isHash(hash)) {
		return { lines: [], binary: false, truncated: false };
	}
	const paths = from === undefined ? [file] : [from, file];
	const diff = await run(root, ['diff', '--no-ext-diff', '--no-textconv', '-M', await parentOf(root, hash), hash, '--', ...paths]);
	return parseDiff(diff.stdout);
}

/** A branch name the page was given: never something git would read as an option. */
async function validBranch(root: string, name: string): Promise<boolean> {
	return !name.startsWith('-') && (await run(root, ['check-ref-format', '--branch', name])).ok;
}

export async function repoAction(root: string, action: RepoAction): Promise<ReviewResult> {
	const refused = { ok: false, detail: '' };
	switch (action.kind) {
		case 'stage':
			return action.paths.length ? ok(await run(root, ['add', '-A', '--', ...action.paths])) : refused;
		case 'discard':
			// Back to what is staged (or committed); a file git does not track is the caller's to bin.
			return action.paths.length ? ok(await run(root, ['checkout', '--', ...action.paths])) : refused;
		case 'unstage': {
			if (!action.paths.length) {
				return refused;
			}
			const born = (await run(root, ['rev-parse', '--verify', '-q', 'HEAD'])).ok;
			return ok(await run(root, born ? ['reset', '-q', 'HEAD', '--', ...action.paths] : ['rm', '--cached', '-r', '-q', '--', ...action.paths]));
		}
		case 'commit': {
			if (!action.subject.trim()) {
				return refused;
			}
			const description = action.description.trim();
			return ok(await run(root, ['commit', ...(action.amend ? ['--amend'] : []), '-m', action.subject.trim(), ...(description ? ['-m', description] : [])], WRITE_TIMEOUT_MS));
		}
		case 'fetch':
			return ok(await run(root, ['fetch', '--all', '--prune'], WRITE_TIMEOUT_MS));
		case 'pull':
			// Only a straight step forward: a merge or a rebase is a decision for the person.
			return ok(await run(root, ['pull', '--ff-only'], WRITE_TIMEOUT_MS));
		case 'push': {
			const head = await run(root, ['symbolic-ref', '--short', '-q', 'HEAD']);
			if (!head.ok) {
				return ok(head);
			}
			const tracked = await run(root, ['rev-parse', '--abbrev-ref', '@{upstream}']);
			return ok(await run(root, tracked.ok ? ['push'] : ['push', '-u', 'origin', head.stdout.trim()], WRITE_TIMEOUT_MS));
		}
		case 'stash':
			return ok(await run(root, ['stash', 'push', '--include-untracked'], WRITE_TIMEOUT_MS));
		case 'pop':
			return /^stash@\{\d+\}$/.test(action.ref) ? ok(await run(root, ['stash', 'pop', action.ref], WRITE_TIMEOUT_MS)) : refused;
		case 'checkout':
			return await validBranch(root, action.name) ? ok(await run(root, ['switch', ...(action.remote ? ['--track'] : []), action.name], WRITE_TIMEOUT_MS)) : refused;
		case 'branch':
			return await validBranch(root, action.name) ? ok(await run(root, ['switch', '-c', action.name], WRITE_TIMEOUT_MS)) : refused;
	}
}

/** The staged changes, clipped, and the latest subjects: what a commit message is written from. */
export async function messageSources(root: string, budget = 24_000): Promise<{ readonly patch: string; readonly previous: readonly string[] }> {
	const state = await repoState(root);
	const files = state?.staged ?? [];
	const each = Math.max(1_000, Math.floor(budget / Math.max(1, files.length)));
	const parts: string[] = [];
	let used = 0;
	for (const file of files) {
		if (used >= budget) {
			parts.push(`(and ${files.length - parts.length} more files)`);
			break;
		}
		const diff = await fileDiff(root, file, 'staged');
		const body = diff.lines.filter(line => line.kind !== 'context').map(line => `${line.kind === 'add' ? '+' : line.kind === 'del' ? '-' : '@'} ${line.text}`).join('\n');
		const part = `## ${file.status}: ${file.path}\n${body.slice(0, each)}`;
		used += part.length;
		parts.push(part);
	}
	const log = await run(root, ['log', '-8', '--format=%s']);
	return { patch: parts.join('\n\n'), previous: log.stdout.split('\n').filter(Boolean) };
}

export const COMMIT_MESSAGE_PROMPT = 'You write the message of a git commit. Answer with the message only: one line, at most 72 characters, '
	+ 'in the same style and language as the previous messages you are shown, saying what the change does. No quotes, no code fences, no explanation.';

export function commitMessageRequest(patch: string, previous: readonly string[]): string {
	return `Previous messages:\n${previous.map(subject => `- ${subject}`).join('\n') || '- (none yet)'}\n\nThe change:\n${patch}\n`;
}
