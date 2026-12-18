/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isSessionId, listHistory } from '../history.js';

let base: string;
let dir: string;

const jsonl = (...records: unknown[]) => records.map((r) => (typeof r === 'string' ? r : JSON.stringify(r))).join("\n") + "\n";
const header = (id: string, cwd: string) => ({ type: 'session', version: 3, id, timestamp: '2026-01-01T00:00:00Z', cwd });
const user = (content: unknown) => ({ type: 'message', id: 'u', message: { role: 'user', content } });

function put(folder: string, file: string, body: string, mtimeSec?: number) {
	mkdirSync(join(dir, folder), { recursive: true });
	const path = join(dir, folder, file);
	writeFileSync(path, body);
	if (mtimeSec) utimesSync(path, mtimeSec, mtimeSec);
}

before(() => {
	base = mkdtempSync(join(tmpdir(), 'history-test-'));
	dir = join(base, 'sessions');
	put('a', '1.jsonl', jsonl(header('aaaaaaaa-0001', '/work/proj'), user('Fix the login bug please')), 1_700_000_100);
	put('a', '2.jsonl', jsonl(header('aaaaaaaa-0002', '/work/proj'), user([{ type: 'text', text: 'Array content title' }]), { type: 'session_info', name: 'Named by user' }), 1_700_000_300);
	put('b', '3.jsonl', jsonl(header('bbbbbbbb-0003', '/elsewhere/secret'), user('not for the phone')), 1_700_000_200);
	put('c', '4.jsonl', "this is not json\n{broken", 1_700_000_050);
	put('c', '5.jsonl', jsonl(header('cccccccc-0005', '/work/proj')), 1_700_000_010); // empty conversation
	put('d', '6.jsonl', jsonl(header('dddddddd-0006', '/work/proj'), user('x'.repeat(500))), 1_700_000_020);
	writeFileSync(join(dir, 'stray.txt'), 'ignored');
});

after(() => rmSync(base, { recursive: true, force: true }));

const allowed = (cwd: string) => cwd.startsWith('/work/');

test('lists only sessions whose folder is allowed, newest first', () => {
	const items = listHistory({ sessionsDir: dir, isAllowedCwd: allowed });
	assert.deepEqual(items.map((i) => i.id), ['aaaaaaaa-0002', 'aaaaaaaa-0001', 'dddddddd-0006']);
	assert.ok(!items.some((i) => i.cwd.includes('secret')));
});

test('the title is the name given to the session, else the first thing the user asked', () => {
	const items = listHistory({ sessionsDir: dir, isAllowedCwd: allowed });
	assert.equal(items.find((i) => i.id === 'aaaaaaaa-0002')!.title, 'Named by user');
	assert.equal(items.find((i) => i.id === 'aaaaaaaa-0001')!.title, 'Fix the login bug please');
});

test('titles are cut short, and sessions with no user message or broken files are skipped', () => {
	const items = listHistory({ sessionsDir: dir, isAllowedCwd: allowed });
	assert.ok(items.find((i) => i.id === 'dddddddd-0006')!.title.length <= 80);
	assert.ok(!items.some((i) => i.id === 'cccccccc-0005'));
});

test('modified is a whole number of milliseconds, as the protocol promises', () => {
	for (const item of listHistory({ sessionsDir: dir, isAllowedCwd: allowed })) assert.ok(Number.isInteger(item.modified), String(item.modified));
});

test('the limit keeps the newest', () => {
	assert.deepEqual(listHistory({ sessionsDir: dir, isAllowedCwd: allowed, limit: 1 }).map((i) => i.id), ['aaaaaaaa-0002']);
});

test('a missing sessions folder is an empty history, not an error', () => {
	assert.deepEqual(listHistory({ sessionsDir: join(base, 'nope'), isAllowedCwd: allowed }), []);
});

test('only plain session ids are accepted', () => {
	assert.ok(isSessionId('01a28a64-e935-762a-8419-b87fb648ed34'));
	for (const bad of ['', '../x', 'a b', 'id;rm -rf', 'x'.repeat(100), "..\\..\\evil"]) assert.ok(!isSessionId(bad), bad);
});
