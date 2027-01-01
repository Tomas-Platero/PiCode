/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/**
 * The panel's listing: every conversation of the open projects, and the ones of the group they are
 * open in, newest first, and never anything from a project that is not open.
 *
 * The rules run here with a memory file system, without the editor.
 */

import assert from 'assert';
import { test } from 'node:test';
import { areaFamilyPrefix, conversationsReport, listProjectConversations, piProjectSlug, windowConversationsReport, windowSessionsReport, type SessionsFs } from '../src/sessions-provider.ts';

/** A listing file system over a flat record of file → content, listing ancestor directories too. */
function memoryFs(files: Record<string, string>): SessionsFs {
	return {
		read: file => files[file] ?? '',
		list: dir => {
			const entries = new Set<string>();
			for (const file of Object.keys(files)) {
				if (!file.startsWith(dir + '/')) {
					continue;
				}
				const rest = file.slice(dir.length + 1);
				entries.add(rest.includes('/') ? `${dir}/${rest.split('/')[0]}` : file);
			}
			return [...entries];
		},
		// The mtime is carried in the file name (`…/m30/…`) so the tests can order sessions.
		mtime: (file: string): number => Number(file.match(/\/m(\d+)\//)?.[1] ?? 1000),
	};
}

const WEB = 'D:\\repos\\web';
const BOT = 'D:\\repos\\bot';
const OTHER = 'D:\\repos\\somewhere-else';
const WEB_SLUG = piProjectSlug(WEB);
const BOT_SLUG = piProjectSlug(BOT);
const OTHER_SLUG = piProjectSlug(OTHER);
const AREA_SLUG = '--area-Artictempest-1a2b3c4d--';

/** A transcript under `slug`, with mtime `mtime` in its path and one user prompt naming `id`. */
function transcript(id: string, cwd: string, slug: string, mtime: number): [string, string] {
	const file = `/sessions/${slug}/m${mtime}/${id}.jsonl`;
	const content = [
		JSON.stringify({ type: 'session', version: 3, id, timestamp: '2026-10-05T12:00:00.000Z', cwd }),
		JSON.stringify({ type: 'message', message: { role: 'user', content: [{ type: 'text', text: `de ${id}` }] } }),
	].join('\n');
	return [file, content];
}

/** The same transcript as `transcript`, but filed as a delegation of `parentFile`. */
function delegation(id: string, cwd: string, slug: string, mtime: number, parentFile: string): [string, string] {
	const [file, content] = transcript(id, cwd, slug, mtime);
	const lines = content.split('\n');
	const header: unknown = JSON.parse(lines[0]);
	lines[0] = JSON.stringify({ ...(header as Record<string, unknown>), parentSession: parentFile });
	return [file, lines.join('\n')];
}

/** The ids a window lists, newest first. */
function listed(files: Record<string, string>, window: Parameters<typeof windowConversationsReport>[1]): string[] {
	return windowConversationsReport('/sessions', window, memoryFs(files)).files.map(file => file.id);
}

/** Conversations of two projects, held alone and in two groups of projects, plus one of a closed project. */
const OTHER_GROUP = '--area-Artictempest-9f8e7d6c--';
const EVERYWHERE = Object.fromEntries([
	transcript('web-alone', WEB, WEB_SLUG, 60),
	transcript('bot-alone', BOT, BOT_SLUG, 50),
	transcript('web-in-group', WEB, AREA_SLUG, 40),
	transcript('closed-in-group', OTHER, AREA_SLUG, 30),
	transcript('bot-in-another-group', BOT, OTHER_GROUP, 20),
	transcript('closed-in-another-group', OTHER, OTHER_GROUP, 10),
	transcript('closed-alone', OTHER, OTHER_SLUG, 5),
]);

test('adding a project keeps the conversations of the one that was open', () => {
	const alone = listed(EVERYWHERE, { folders: [WEB] });
	const both = listed(EVERYWHERE, { folders: [WEB, BOT], areaSlug: AREA_SLUG, unnamed: true });
	assert.deepStrictEqual(alone, ['web-alone', 'web-in-group']);
	assert.deepStrictEqual(alone.filter(id => !both.includes(id)), []);
});

test('each project brings all its conversations, and a group that was never saved only its own besides', () => {
	// Every group without a name of its own is called the same, so the name says nothing.
	assert.deepStrictEqual(listed(EVERYWHERE, { folders: [WEB, BOT], areaSlug: AREA_SLUG, unnamed: true }),
		['web-alone', 'bot-alone', 'web-in-group', 'closed-in-group', 'bot-in-another-group']);
});

test('a group with a name also gets what it filed under its other identities', () => {
	assert.ok(listed(EVERYWHERE, { folders: [WEB], areaSlug: AREA_SLUG }).includes('closed-in-another-group'));
});

test('several folders with no group list each folder\u2019s', () => {
	assert.deepStrictEqual(listed(EVERYWHERE, { folders: [WEB, BOT] }), ['web-alone', 'bot-alone', 'web-in-group', 'bot-in-another-group']);
});

test('a conversation that worked in a copy of the project is that project\u2019s', () => {
	const copy = 'D:\\repos\\.picode-worktrees\\web\\feat-login';
	assert.deepStrictEqual(listed(Object.fromEntries([transcript('in-copy', copy, OTHER_GROUP, 10)]), { folders: [WEB] }), process.platform === 'win32' ? ['in-copy'] : []);
});

test('the agents a conversation launched are among the window\u2019s sessions, not its conversations', () => {
	const [parentFile] = transcript('web-in-group', WEB, AREA_SLUG, 40);
	const files = { ...EVERYWHERE, ...Object.fromEntries([delegation('agent', WEB, AREA_SLUG, 70, parentFile)]) };
	assert.ok(!listed(files, { folders: [WEB] }).includes('agent'));
	assert.ok(windowSessionsReport('/sessions', { folders: [WEB] }, memoryFs(files)).files.some(file => file.id === 'agent'));
});

test('the window is one list: the area and its folders together, newest first', () => {
	// No groups and no labels: a conversation is listed once, and the date is what orders them.
	const [areaFile, areaContent] = transcript('2026_a', 'D:\\repos', AREA_SLUG, 30);
	const [webFile, webContent] = transcript('2026_w', WEB, WEB_SLUG, 20);
	const [botFile, botContent] = transcript('2026_b', BOT, BOT_SLUG, 10);
	const found = listProjectConversations('/sessions', [AREA_SLUG, WEB_SLUG, BOT_SLUG], 8, memoryFs({
		[areaFile]: areaContent,
		[webFile]: webContent,
		[botFile]: botContent,
	}));
	assert.deepStrictEqual(found.map(file => file.id), ['2026_a', '2026_w', '2026_b']);
});

test('a project that is not open is not in the list', () => {
	const [webFile, webContent] = transcript('2026_w', WEB, WEB_SLUG, 20);
	const [otherFile, otherContent] = transcript('2026_o', OTHER, OTHER_SLUG, 90);
	const found = listProjectConversations('/sessions', [WEB_SLUG], 8, memoryFs({
		[webFile]: webContent,
		[otherFile]: otherContent,
	}));
	assert.deepStrictEqual(found.map(file => file.id), ['2026_w']);
});

test('a root-level transcript belongs to the window its own header names', () => {
	const [webFile, webContent] = transcript('2026_w', WEB, WEB_SLUG, 20);
	const [, rootContent] = transcript('2026_r', WEB, WEB_SLUG, 15);
	const found = listProjectConversations('/sessions', [WEB_SLUG], 8, memoryFs({
		[webFile]: webContent,
		// A transcript filed at the sessions root: its header says which project it belongs to.
		'/sessions/2026_r.jsonl': rootContent,
	}));
	assert.deepStrictEqual(found.map(file => file.id).sort(), ['2026_r', '2026_w']);
});

test('a directory that cannot be read is not an empty one', () => {
	// The owner's panel emptied while nothing had been deleted: the profile was busy being written,
	// one directory refused to be read, and the walk could not tell that from "there is nothing
	// here". This is the difference, and it is the whole fix.
	const blocked: SessionsFs = { read: () => '', list: () => undefined, mtime: () => 0 };
	const area = windowConversationsReport('/sessions', { folders: [WEB], areaSlug: AREA_SLUG }, blocked);
	assert.deepStrictEqual(area.files, []);
	assert.strictEqual(area.complete, false);

	// A directory that is readable and holds nothing is complete **and** empty: publishing that is
	// telling the truth, and it must stay possible.
	const empty = windowConversationsReport('/sessions', { folders: [WEB], areaSlug: AREA_SLUG }, memoryFs({}));
	assert.deepStrictEqual(empty.files, []);
	assert.strictEqual(empty.complete, true);

	// And a project's conversations answer the same way, because folder mode needs it too.
	assert.strictEqual(conversationsReport('/sessions', [piProjectSlug(WEB)], undefined, blocked).complete, false);
	assert.strictEqual(conversationsReport('/sessions', [piProjectSlug(WEB)], undefined, memoryFs({})).complete, true);
});

test('one unreadable identity makes the whole area incomplete, even with rows to show', () => {
	// An area can have more than one identity on disk, and the walk reaches them one by one. A walk
	// that read *some* of them is not a listing of fewer sessions — the rows it did not reach were
	// not deleted — so the answer says so, and the caller that cares (the panel) holds instead of
	// publishing the shorter list.
	const otherIdentity = '--area-Artictempest--Workspace--513d6f42--';
	const [file, content] = transcript('2026_a', 'D:\\repos', AREA_SLUG, 10);
	const files: Record<string, string> = {
		[file]: content,
		// Written under the other identity, and unreachable because that folder refuses to be read.
		[`/sessions/${otherIdentity}/m20/2026_b.jsonl`]: '{}',
	};
	const base = memoryFs(files);
	const partial: SessionsFs = {
		read: base.read,
		mtime: base.mtime,
		list: dir => (dir === `/sessions/${otherIdentity}` ? undefined : base.list(dir)),
	};

	const report = windowConversationsReport('/sessions', { folders: [WEB], areaSlug: AREA_SLUG }, partial);
	assert.deepStrictEqual(report.files.map(entry => entry.id), ['2026_a']);
	assert.strictEqual(report.complete, false);

	// The same walk with everything readable is complete, and the second identity's row is there.
	const whole = windowConversationsReport('/sessions', { folders: [WEB], areaSlug: AREA_SLUG }, memoryFs(files));
	assert.deepStrictEqual(whole.files.map(entry => entry.id).sort(), ['2026_a', '2026_b']);
	assert.strictEqual(whole.complete, true);
});

test('an area lists its sessions whatever identity they were filed under', () => {
	// The owner's report. The area's identity is a hash of
	// the folders it had open at that moment, and that list is not stable — a window reports one
	// folder while the workspace is still being restored — so the identity computed a moment later
	// named a folder with no sessions in it, and every row of his disappeared.
	//
	// The canonical slug here is the second identity; the sessions are in the first. Both carry the
	// same area **name** — that is what makes them the same workspace — and differ only in the hash,
	// which is the part the folder list moves.
	const filedUnder = '--area-Artictempest--Workspace--513d6f42--';
	const canonical = '--area-Artictempest--Workspace--19976c25--';
	const files: Record<string, string> = {};
	for (const [id, mtime] of [['2026_a', 10], ['2026_b', 20]] as const) {
		const [file, content] = transcript(id, 'D:\\repos', filedUnder, mtime);
		files[file] = content;
	}

	// The identity that is on disk right now finds them...
	assert.deepStrictEqual(listed(files, { folders: [WEB], areaSlug: filedUnder }), ['2026_b', '2026_a']);
	// ...and so does the one computed a second later, which is the case that was broken.
	assert.deepStrictEqual(listed(files, { folders: [WEB], areaSlug: canonical }), ['2026_b', '2026_a']);
});

test('the family is one area\u2019s own name, never another workspace\u2019s', () => {
	const mine = '--area-Artictempest--Workspace--19976c25--';
	assert.strictEqual(areaFamilyPrefix(mine), '--area-Artictempest--Workspace--');
	// A project slug is not an area, and has no family to gather.
	assert.strictEqual(areaFamilyPrefix(piProjectSlug(WEB)), undefined);

	const files: Record<string, string> = {
		'/sessions/--area-Artictempest--Workspace--19976c25--/a.jsonl': '{}',
		'/sessions/--area-Artictempest--Workspace--513d6f42--/b.jsonl': '{}',
		'/sessions/--area-Other--Workspace--abcdef01--/c.jsonl': '{}',
	};
	assert.deepStrictEqual(listed(files, { folders: [WEB], areaSlug: mine }).sort(), ['a', 'b']);
});

test('with no project open there is no list, and no fall-back to the whole profile', () => {
	const [webFile, webContent] = transcript('2026_w', WEB, WEB_SLUG, 20);
	assert.deepStrictEqual(listProjectConversations('/sessions', [], 8, memoryFs({ [webFile]: webContent })), []);
});

test('the cap is spent on conversations, never on the agents they launched', () => {
	// The afternoon the report describes: two conversations, and nine agents launched from them,
	// all newer. The panel's eight rows belong to the conversations — before this the agents were
	// the eight newest and both conversations were pushed out of the list entirely.
	const files: Record<string, string> = {};
	const [firstFile, firstContent] = transcript('2026_c1', WEB, WEB_SLUG, 10);
	const [secondFile, secondContent] = transcript('2026_c2', WEB, WEB_SLUG, 11);
	files[firstFile] = firstContent;
	files[secondFile] = secondContent;
	for (let i = 0; i < 9; i++) {
		const [file, content] = delegation(`2026_a${i}`, WEB, WEB_SLUG, 100 + i, firstFile);
		files[file] = content;
	}

	const found = listProjectConversations('/sessions', [WEB_SLUG], 8, memoryFs(files));
	assert.deepStrictEqual(found.map(file => file.id), ['2026_c2', '2026_c1']);
});

test('the cap keeps the newest, and the list stops there', () => {
	const files: Record<string, string> = {};
	for (let i = 0; i < 6; i++) {
		const [file, content] = transcript(`2026_w${i}`, WEB, WEB_SLUG, 100 + i);
		files[file] = content;
	}
	const found = listProjectConversations('/sessions', [WEB_SLUG], 3, memoryFs(files));
	assert.deepStrictEqual(found.map(file => file.id), ['2026_w5', '2026_w4', '2026_w3']);
});

test('a window whose projects have no sessions yet is empty, not absent', () => {
	assert.deepStrictEqual(listProjectConversations('/sessions', [AREA_SLUG, BOT_SLUG], 8, memoryFs({})), []);
});
