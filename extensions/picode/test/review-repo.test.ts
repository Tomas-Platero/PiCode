/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { commitDetail, commitFileDiff, fileDiff, graphRows, messageSources, parseRefs, repoAction, repoLog, repoState } from '../src/review-repo.ts';

function git(cwd: string, ...args: string[]): string {
	return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

function repo(): string {
	const dir = mkdtempSync(path.join(tmpdir(), 'picode-repo-'));
	git(dir, 'init', '-q', '-b', 'main');
	git(dir, 'config', 'user.name', 'Test');
	git(dir, 'config', 'user.email', 'test@example.com');
	git(dir, 'config', 'core.autocrlf', 'false');
	writeFileSync(path.join(dir, 'a.txt'), 'one\n');
	git(dir, 'add', '.');
	git(dir, 'commit', '-q', '-m', 'first');
	return dir;
}

const names = (files: readonly { path: string }[]) => files.map(file => file.path);

test('a file changed again after staging shows on both sides, each with its own diff', async () => {
	const dir = repo();
	try {
		writeFileSync(path.join(dir, 'a.txt'), 'one\ntwo\n');
		assert.equal((await repoAction(dir, { kind: 'stage', paths: ['a.txt'] })).ok, true);
		writeFileSync(path.join(dir, 'a.txt'), 'one\ntwo\nthree\n');
		const state = (await repoState(dir))!;
		assert.deepEqual([names(state.staged), names(state.unstaged)], [['a.txt'], ['a.txt']]);
		const added = async (side: 'staged' | 'unstaged') => (await fileDiff(dir, state[side][0], side)).lines.filter(line => line.kind === 'add').map(line => line.text);
		assert.deepEqual([await added('staged'), await added('unstaged')], [['two'], ['three']]);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('commits only what is staged, with a description, and can amend', async () => {
	const dir = repo();
	try {
		writeFileSync(path.join(dir, 'b.txt'), 'b\n');
		writeFileSync(path.join(dir, 'c.txt'), 'c\n');
		await repoAction(dir, { kind: 'stage', paths: ['b.txt'] });
		assert.equal((await repoAction(dir, { kind: 'commit', subject: 'add b', description: 'why', amend: false })).ok, true);
		assert.deepEqual(names((await repoState(dir))!.unstaged), ['c.txt']);
		await repoAction(dir, { kind: 'stage', paths: ['c.txt'] });
		await repoAction(dir, { kind: 'commit', subject: 'add b and c', description: '', amend: true });
		const { commits } = await repoLog(dir);
		assert.deepEqual(commits.map(commit => commit.subject), ['add b and c', 'first']);
		const detail = (await commitDetail(dir, commits[0].hash))!;
		assert.deepEqual(names(detail.files), ['b.txt', 'c.txt']);
		assert.equal((await commitFileDiff(dir, commits[0].hash, 'c.txt')).lines.at(-1)?.text, 'c');
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('unstaging keeps the change in the folder', async () => {
	const dir = repo();
	try {
		writeFileSync(path.join(dir, 'a.txt'), 'two\n');
		await repoAction(dir, { kind: 'stage', paths: ['a.txt'] });
		await repoAction(dir, { kind: 'unstage', paths: ['a.txt'] });
		const state = (await repoState(dir))!;
		assert.deepEqual([names(state.staged), names(state.unstaged)], [[], ['a.txt']]);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('lists branches, tags and stashes, and switches between branches', async () => {
	const dir = repo();
	try {
		git(dir, 'tag', 'v1');
		assert.equal((await repoAction(dir, { kind: 'branch', name: 'feat/x' })).ok, true);
		writeFileSync(path.join(dir, 'a.txt'), 'two\n');
		assert.equal((await repoAction(dir, { kind: 'stash' })).ok, true);
		const state = (await repoState(dir))!;
		assert.deepEqual([state.branch, state.branches.map(branch => branch.name), state.tags, state.stashes.map(stash => stash.ref)], ['feat/x', ['feat/x', 'main'], ['v1'], ['stash@{0}']]);
		assert.equal((await repoAction(dir, { kind: 'pop', ref: 'stash@{0}' })).ok, true);
		assert.equal((await repoAction(dir, { kind: 'checkout', name: 'main' })).ok, true);
		assert.equal((await repoState(dir))!.branch, 'main');
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('uploads a branch the first time and counts what is left to upload', async () => {
	const dir = repo();
	const remote = mkdtempSync(path.join(tmpdir(), 'picode-remote-'));
	try {
		git(remote, 'init', '-q', '--bare');
		git(dir, 'remote', 'add', 'origin', remote);
		assert.deepEqual(await repoAction(dir, { kind: 'push' }), { ok: true, detail: '' });
		writeFileSync(path.join(dir, 'a.txt'), 'two\n');
		await repoAction(dir, { kind: 'stage', paths: ['a.txt'] });
		assert.match((await messageSources(dir)).patch, /\+ two/);
		await repoAction(dir, { kind: 'commit', subject: 'second', description: '', amend: false });
		const state = (await repoState(dir))!;
		assert.deepEqual([state.branches[0].ahead, state.remotes], [1, [{ name: 'origin', branches: ['main'] }]]);
	} finally {
		rmSync(dir, { recursive: true, force: true });
		rmSync(remote, { recursive: true, force: true });
	}
});

test('discarding undoes one file and keeps what is staged', async () => {
	const dir = repo();
	try {
		writeFileSync(path.join(dir, 'a.txt'), 'staged\n');
		await repoAction(dir, { kind: 'stage', paths: ['a.txt'] });
		writeFileSync(path.join(dir, 'a.txt'), 'staged\nnot staged\n');
		assert.equal((await repoAction(dir, { kind: 'discard', paths: ['a.txt'] })).ok, true);
		assert.equal(readFileSync(path.join(dir, 'a.txt'), 'utf8'), 'staged\n');
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('refuses names that git would read as options', async () => {
	const dir = repo();
	try {
		assert.equal((await repoAction(dir, { kind: 'branch', name: '--force' })).ok, false);
		assert.equal((await repoAction(dir, { kind: 'checkout', name: '-x' })).ok, false);
		assert.equal((await repoAction(dir, { kind: 'pop', ref: '--index' })).ok, false);
		assert.equal(await commitDetail(dir, '--output=x'), undefined);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('draws a side branch in its own lane and joins it back', () => {
	const rows = graphRows([
		{ hash: 'merge', parents: ['main', 'side'] },
		{ hash: 'side', parents: ['base'] },
		{ hash: 'main', parents: ['base'] },
		{ hash: 'base', parents: [] },
	]);
	assert.deepEqual(rows.map(row => row.column), [0, 1, 0, 0]);
	assert.deepEqual(rows[0].bottom.map(edge => [edge.from, edge.to]), [[0, 0], [0, 1]]);
	assert.deepEqual(rows[2].bottom.map(edge => [edge.from, edge.to]), [[1, 0], [0, 0]]);
	assert.deepEqual(rows[3].top.map(edge => [edge.from, edge.to]), [[0, 0]]);
});

test('reads branch, remote and tag labels', () => {
	assert.deepEqual(parseRefs('HEAD -> refs/heads/main, tag: refs/tags/v1, refs/remotes/origin/main, refs/remotes/origin/HEAD'), [
		{ name: 'main', kind: 'head' }, { name: 'v1', kind: 'tag' }, { name: 'origin/main', kind: 'remote' },
	]);
});
