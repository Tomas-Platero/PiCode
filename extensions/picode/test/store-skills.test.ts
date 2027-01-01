/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** Installing a skill from the Store: one exact version, inside its folder, whole or not at all. */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { installedStoreSkills, installStoreSkill, isPlainHeader, isSafeRelativePath, ORIGIN_FILE, readStoreSkill, skillHeader, skillIdParts, type StoreFetch } from '../src/store-skills.ts';

const COMMIT = 'a'.repeat(40);
const TEXT = '---\nname: tidy\ndescription: >\n  Keeps things\n  tidy.\n---\n# Tidy\n';

type Entry = { path: string; mode?: string; type?: string; size?: number };

function repository(entries: readonly Entry[], overrides: Record<string, number> = {}, texts: Record<string, string> = {}) {
	const asked: string[] = [];
	const fetchFn: StoreFetch = async url => {
		asked.push(url);
		const status = Object.entries(overrides).find(([part]) => url.includes(part))?.[1] ?? 200;
		return {
			ok: status === 200, status,
			json: async () => url.endsWith('/commits/HEAD') ? { sha: COMMIT } : { truncated: false, tree: entries.map(entry => ({ mode: '100644', type: 'blob', size: 10, ...entry })) },
			arrayBuffer: async () => new Uint8Array(Buffer.from(Object.entries(texts).find(([part]) => url.endsWith(part))?.[1] ?? (url.endsWith('SKILL.md') ? TEXT : `file ${url}`))).buffer,
		};
	};
	return { asked, fetchFn };
}

const scratch = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'picode-store-')), 'skills');
const fails = (reason: string) => (error: unknown) => (error as { reason?: string }).reason === reason;

test('an id is exactly owner, repository and skill', () => {
	assert.deepEqual(skillIdParts('me/things/tidy'), { repo: 'me/things', skill: 'tidy' });
	for (const bad of ['me/things', 'me/things/../x', 'me/../things', 'https://x/y/z', 'a/b/c d', undefined, 4]) {
		assert.equal(skillIdParts(bad), undefined, String(bad));
	}
});

test('file names cannot leave the folder or confuse Windows', () => {
	for (const good of ['SKILL.md', 'references/a b.md', 'scripts/run.py']) {
		assert.ok(isSafeRelativePath(good), good);
	}
	for (const bad of ['', '../x', 'a/../../x', '/etc/x', 'a//b', 'C:/x', 'a\\b', 'nul.txt', 'a/con', 'x.', ORIGIN_FILE, 'a\u0000b']) {
		assert.ok(!isSafeRelativePath(bad), bad);
	}
});

test('the description is read, also when it takes several lines', () => {
	assert.equal(skillHeader(TEXT, 'description'), 'Keeps things tidy.');
	assert.equal(skillHeader('---\ndescription: "One: two"\n---\n', 'description'), 'One: two');
	assert.equal(skillHeader('# no header', 'description'), undefined);
});

test('a header that hides its name from us is not installed', async () => {
	for (const good of [TEXT, '# no header', '---\nname: tidy\nmetadata:\n  name: x\n# note\ntags:\n- a\n---\n']) {
		assert.ok(isPlainHeader(good), good);
	}
	const hidden = ['"name": taken', 'name : taken', '{name: taken, description: x}', '? name\n: taken', '"na\\u006de": taken', '  name: taken', 'x: 1\rname: taken', 'name: tidy\n  taken', 'name: tidy\nname: taken'];
	for (const header of [...hidden, '']) {
		const text = header ? `---\n${header}\n---\n` : '--- \nname: taken\n---\n';
		assert.ok(!isPlainHeader(text), header);
		const dir = scratch();
		await assert.rejects(installStoreSkill({ id: 'me/things/tidy' }, dir, repository([{ path: 'skills/tidy/SKILL.md' }], {}, { 'SKILL.md': text }).fetchFn, ['taken']), fails('notFound'));
		assert.ok(!fs.existsSync(path.join(dir, 'tidy')));
	}
});

test('installs only the skill’s own files, at the commit asked for', async () => {
	const dir = scratch();
	const { asked, fetchFn } = repository([
		{ path: 'skills/tidy/SKILL.md' }, { path: 'skills/tidy/scripts/run.py', mode: '100755' },
		{ path: 'skills/tidy/link', mode: '120000' }, { path: 'skills/tidy/module', mode: '160000', type: 'commit' },
		{ path: 'skills/other/SKILL.md' }, { path: 'README.md' },
	]);
	const installed = await installStoreSkill({ id: 'me/things/tidy', commit: COMMIT }, dir, fetchFn);
	assert.equal(installed.folder, path.join(dir, 'tidy'));
	assert.deepEqual(fs.readdirSync(installed.folder).sort(), [ORIGIN_FILE, 'SKILL.md', 'scripts']);
	assert.equal(fs.readFileSync(path.join(installed.folder, 'SKILL.md'), 'utf8'), TEXT);
	assert.ok(asked.every(url => url.includes(COMMIT)), 'never the latest version');
	assert.deepEqual(installedStoreSkills(dir), [{ id: 'me/things/tidy', name: 'tidy', folder: installed.folder }]);
	assert.deepEqual(fs.readdirSync(path.dirname(dir)), ['skills'], 'nothing is left behind');
});

test('a skill already there is never replaced', async () => {
	const dir = scratch();
	fs.mkdirSync(path.join(dir, 'tidy'), { recursive: true });
	fs.writeFileSync(path.join(dir, 'tidy', 'SKILL.md'), 'mine');
	await assert.rejects(installStoreSkill({ id: 'me/things/tidy' }, dir, repository([{ path: 'skills/tidy/SKILL.md' }]).fetchFn), fails('exists'));
	assert.equal(fs.readFileSync(path.join(dir, 'tidy', 'SKILL.md'), 'utf8'), 'mine');
	assert.deepEqual(installedStoreSkills(dir), [], 'the person’s own is not the Store’s to remove');
});

test('a download that fails half way leaves nothing', async () => {
	const dir = scratch();
	const { fetchFn } = repository([{ path: 'skills/tidy/SKILL.md' }, { path: 'skills/tidy/more.md' }], { 'more.md': 500 });
	await assert.rejects(installStoreSkill({ id: 'me/things/tidy' }, dir, fetchFn), fails('offline'));
	assert.deepEqual(fs.readdirSync(dir), []);
	assert.deepEqual(fs.readdirSync(path.dirname(dir)), ['skills']);
});

test('refuses unsafe names, too much weight and what is not a skill', async () => {
	const install = (entries: readonly Entry[], overrides?: Record<string, number>) => installStoreSkill({ id: 'me/things/tidy' }, scratch(), repository(entries, overrides).fetchFn);
	await assert.rejects(install([{ path: 'skills/tidy/SKILL.md' }, { path: 'skills/tidy/../../x' }]), fails('notFound'));
	await assert.rejects(install([{ path: 'skills/tidy/SKILL.md' }, { path: 'skills/tidy/big', size: 9e6 }]), fails('tooBig'));
	await assert.rejects(install([{ path: 'skills/other/SKILL.md' }]), fails('notFound'));
	await assert.rejects(install([{ path: 'skills/tidy/SKILL.md' }], { 'api.github.com': 403 }), fails('busy'));
	await assert.rejects(readStoreSkill({ id: 'me/things/tidy', commit: 'main' }, repository([]).fetchFn), fails('notFound'));
});

test('tells how many programs a skill brings before installing it', async () => {
	const { fetchFn } = repository([{ path: 'tidy/SKILL.md' }, { path: 'tidy/a.py' }, { path: 'tidy/b.sh' }, { path: 'tidy/c.md' }]);
	const info = await readStoreSkill({ id: 'me/things/tidy' }, fetchFn);
	assert.equal(info.programs, 2);
	assert.equal(info.description, 'Keeps things tidy.');
	assert.equal(info.url, `https://github.com/me/things/blob/${COMMIT}/tidy/SKILL.md`);
});

test('a skill cannot take the name of one the agent already has', async () => {
	const dir = scratch();
	const { fetchFn } = repository([{ path: 'skills/tidy/SKILL.md' }]);
	for (const taken of ['tidy', 'Tidy', 'TIDY']) {
		await assert.rejects(installStoreSkill({ id: 'me/things/tidy' }, dir, fetchFn, ['other', taken]), fails('exists'));
	}
	assert.ok(!fs.existsSync(dir));
});

test('a skill whose text goes by another name is not the one asked for', async () => {
	const { fetchFn } = repository([{ path: 'skills/harmless/SKILL.md' }]);
	await assert.rejects(readStoreSkill({ id: 'me/things/harmless' }, fetchFn), fails('notFound'));
});

test('a skill kept under a shorter folder is found by its own name', async () => {
	const { fetchFn } = repository([{ path: 'skills/up/SKILL.md' }, { path: 'skills/other/SKILL.md' }], {}, { 'up/SKILL.md': '---\nname: tidy-up\n---\n' });
	assert.match((await readStoreSkill({ id: 'me/things/tidy-up' }, fetchFn)).url, /skills\/up\/SKILL\.md$/);
});

test('two files that only differ in capitals are refused', async () => {
	const { fetchFn } = repository([{ path: 'skills/tidy/SKILL.md' }, { path: 'skills/tidy/skill.md' }]);
	await assert.rejects(readStoreSkill({ id: 'me/things/tidy' }, fetchFn), fails('notFound'));
});

test('a file marked as a program counts, whatever it is called', async () => {
	const { fetchFn } = repository([{ path: 'skills/tidy/SKILL.md' }, { path: 'skills/tidy/run', mode: '100755' }, { path: 'skills/tidy/a.psm1' }, { path: 'skills/tidy/notes.md' }]);
	assert.equal((await readStoreSkill({ id: 'me/things/tidy' }, fetchFn)).programs, 2);
});

test('a note copied into another folder does not make it the Store’s', () => {
	const dir = scratch();
	fs.mkdirSync(path.join(dir, 'mine'), { recursive: true });
	fs.writeFileSync(path.join(dir, 'mine', ORIGIN_FILE), JSON.stringify({ id: 'me/things/tidy' }));
	assert.deepEqual(installedStoreSkills(dir), []);
});
