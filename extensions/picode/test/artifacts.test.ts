/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Artifacts are the documents and media pi made in a session, rebuilt from its transcript:
 * files the `write` tool created, and files with a document or media extension that another
 * tool's call or result names and that changed after the call. Source code stays out (it is in
 * Changes), and so does anything no longer on disk.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { artifactKindOf, artifactsOfTranscript, collectArtifacts, filesByTurn, filesMadeSince, linksIn, readTranscript, type ArtifactFs } from '../src/artifacts.ts';
import { filesBlock } from '../src/agent-cards.ts';
import { sessionReplay } from '../src/sessions-provider.ts';

const T0 = Date.parse('2026-11-30T10:00:00.000Z');
const iso = (offsetMs: number): string => new Date(T0 + offsetMs).toISOString();
const sep = process.platform === 'win32' ? '\\' : '/';
const root = process.platform === 'win32' ? 'C:\\work\\demo' : '/work/demo';
const at = (...parts: string[]): string => [root, ...parts].join(sep);

function transcript(lines: unknown[]): string {
	return lines.map(line => JSON.stringify(line)).join('\n');
}
function call(id: string, name: string, args: Record<string, unknown>, offset: number): unknown {
	return { type: 'message', timestamp: iso(offset), message: { role: 'assistant', content: [{ type: 'toolCall', id, name, arguments: args }] } };
}
function result(id: string, name: string, text: string, offset: number, isError = false): unknown {
	return { type: 'message', timestamp: iso(offset), message: { role: 'toolResult', toolCallId: id, toolName: name, isError, content: [{ type: 'text', text }] } };
}
function fakeFs(files: Record<string, { size: number; mtime: number }>): ArtifactFs {
	return { stat: path => files[path] === undefined ? undefined : { size: files[path].size, mtimeMs: files[path].mtime } };
}

const header = { type: 'session', id: 's1', cwd: root, timestamp: iso(0) };

test('kinds come from the extension; source code is not an artifact', () => {
	assert.equal(artifactKindOf('a.PNG'), 'image');
	assert.equal(artifactKindOf('report.html'), 'page');
	assert.equal(artifactKindOf('notes.md'), 'document');
	assert.equal(artifactKindOf('brief.docx'), 'document');
	assert.equal(artifactKindOf('paper.pdf'), 'pdf');
	assert.equal(artifactKindOf('data.csv'), 'sheet');
	assert.equal(artifactKindOf('deck.pptx'), 'slides');
	assert.equal(artifactKindOf('demo.mp4'), 'video');
	assert.equal(artifactKindOf('voice.MP3'), 'audio');
	assert.equal(artifactKindOf('main.ts'), undefined);
	assert.equal(artifactKindOf('README'), undefined);
});

test('a write of a document is an artifact, with its session and time; code is not', () => {
	const text = transcript([
		header,
		call('c1', 'write', { path: 'docs/plan.md', content: '# Plan' }, 1000),
		result('c1', 'write', 'Wrote docs/plan.md', 1100),
		call('c2', 'write', { path: 'src/index.ts', content: 'x' }, 2000),
		result('c2', 'write', 'Wrote src/index.ts', 2100),
	]);
	const fs = fakeFs({ [at('docs', 'plan.md')]: { size: 6, mtime: T0 + 1100 }, [at('src', 'index.ts')]: { size: 1, mtime: T0 + 2100 } });
	const found = artifactsOfTranscript(text, { id: 's1', label: 'Write a plan' }, fs);
	assert.equal(found.length, 1);
	assert.equal(found[0].path, at('docs', 'plan.md'));
	assert.equal(found[0].name, 'plan.md');
	assert.equal(found[0].kind, 'document');
	assert.equal(found[0].sessionId, 's1');
	assert.equal(found[0].sessionLabel, 'Write a plan');
	assert.equal(found[0].createdAt, T0 + 1000);
	assert.equal(found[0].size, 6);
});

test('a failed write and a file that is gone are left out', () => {
	const text = transcript([
		header,
		call('c1', 'write', { path: 'a.md' }, 1000),
		result('c1', 'write', 'permission denied', 1100, true),
		call('c2', 'write', { path: 'b.md' }, 2000),
		result('c2', 'write', 'ok', 2100),
	]);
	assert.deepEqual(artifactsOfTranscript(text, { id: 's1', label: '' }, fakeFs({ [at('a.md')]: { size: 1, mtime: T0 + 1100 } })), []);
});

test('a document a bash script made counts when it changed after the call', () => {
	const docx = at('out', 'brief.docx');
	const old = at('out', 'old.pdf');
	const text = transcript([
		header,
		call('c1', 'bash', { command: `python make.py --out "${docx}" --template "${old}"` }, 5000),
		result('c1', 'bash', `Saved ${docx}`, 6000),
	]);
	const fs = fakeFs({ [docx]: { size: 900, mtime: T0 + 5500 }, [old]: { size: 10, mtime: T0 - 99_000 } });
	const found = artifactsOfTranscript(text, { id: 's1', label: '' }, fs);
	assert.deepEqual(found.map(a => a.path), [docx]);
	assert.equal(found[0].kind, 'document');
});

test('an image tool that saved a file names it in its result', () => {
	const png = at('gen', 'cat.png');
	const text = transcript([
		header,
		call('c1', 'generate_image', { prompt: 'a cat' }, 1000),
		result('c1', 'generate_image', `Image saved to ${png} (1024x1024)`, 3000),
	]);
	const found = artifactsOfTranscript(text, { id: 's1', label: '' }, fakeFs({ [png]: { size: 2048, mtime: T0 + 2900 } }));
	assert.deepEqual(found.map(a => [a.path, a.kind]), [[png, 'image']]);
});

test('reading or listing an existing file is not making it', () => {
	const pdf = at('paper.pdf');
	const text = transcript([
		header,
		call('c1', 'read', { path: pdf }, 1000),
		result('c1', 'read', 'contents', 1100),
		call('c2', 'bash', { command: `ls ${pdf}` }, 2000),
		result('c2', 'bash', pdf, 2100),
	]);
	assert.deepEqual(artifactsOfTranscript(text, { id: 's1', label: '' }, fakeFs({ [pdf]: { size: 5, mtime: T0 - 1 } })), []);
});

test('the same file made in two sessions shows once, from the latest', () => {
	const md = at('notes.md');
	const one = transcript([header, call('c1', 'write', { path: md }, 1000), result('c1', 'write', 'ok', 1100)]);
	const two = transcript([{ ...header, id: 's2' }, call('c1', 'write', { path: md }, 9000), result('c1', 'write', 'ok', 9100)]);
	const fs = fakeFs({ [md]: { size: 3, mtime: T0 + 9100 } });
	const all = collectArtifacts([
		{ id: 's1', label: 'First', text: one },
		{ id: 's2', label: 'Second', text: two },
	], fs);
	assert.equal(all.length, 1);
	assert.equal(all[0].sessionId, 's2');
	assert.equal(all[0].createdAt, T0 + 9000);
});

test('the list is newest first and every id is stable', () => {
	const a = at('a.md');
	const b = at('b.html');
	const text = transcript([
		header,
		call('c1', 'write', { path: a }, 1000), result('c1', 'write', 'ok', 1100),
		call('c2', 'write', { path: b }, 2000), result('c2', 'write', 'ok', 2100),
	]);
	const fs = fakeFs({ [a]: { size: 1, mtime: T0 + 1100 }, [b]: { size: 1, mtime: T0 + 2100 } });
	const first = collectArtifacts([{ id: 's1', label: '', text }], fs);
	const again = collectArtifacts([{ id: 's1', label: '', text }], fs);
	assert.deepEqual(first.map(x => x.path), [b, a]);
	assert.deepEqual(first.map(x => x.id), again.map(x => x.id));
	assert.notEqual(first[0].id, first[1].id);
});

test("pi's own working notes are not artifacts: the method's logbooks and hidden folders stay out", () => {
	const text = transcript([
		header,
		call('c1', 'write', { path: 'odd/tasks/dependency-upgrade.md', content: '# Tasks' }, 1000),
		result('c1', 'write', 'Wrote odd/tasks/dependency-upgrade.md', 1100),
		call('c2', 'write', { path: 'openspec/changes/upgrade/proposal.md', content: '# Proposal' }, 1200),
		result('c2', 'write', 'Wrote openspec/changes/upgrade/proposal.md', 1300),
		call('c3', 'write', { path: '.atl/skill-registry.md', content: '# Skills' }, 1400),
		result('c3', 'write', 'Wrote .atl/skill-registry.md', 1500),
		call('c4', 'write', { path: 'docs/report.md', content: '# Report' }, 1600),
		result('c4', 'write', 'Wrote docs/report.md', 1700),
	]);
	const fs = fakeFs({
		[at('odd', 'tasks', 'dependency-upgrade.md')]: { size: 7, mtime: T0 + 1100 },
		[at('openspec', 'changes', 'upgrade', 'proposal.md')]: { size: 10, mtime: T0 + 1300 },
		[at('.atl', 'skill-registry.md')]: { size: 8, mtime: T0 + 1500 },
		[at('docs', 'report.md')]: { size: 8, mtime: T0 + 1700 },
	});
	const found = artifactsOfTranscript(text, { id: 's1', label: 'Upgrade' }, fs);
	assert.deepEqual(found.map(artifact => artifact.name), ['report.md']);
});

function said(text: string, offset: number): unknown {
	return { type: 'message', timestamp: iso(offset), message: { role: 'assistant', content: [{ type: 'text', text }] } };
}
function asked(text: string, offset: number): unknown {
	return { type: 'message', timestamp: iso(offset), message: { role: 'user', content: [{ type: 'text', text }] } };
}

test('links come from what was written for the person, never from code or this computer', () => {
	assert.deepEqual(linksIn('See [the **docs**](https://example.com/docs), https://www.example.org/a/b/. Run it at http://localhost:3000 or http://192.168.1.4/x.'), [
		{ url: 'https://example.com/docs', name: 'the docs' },
		{ url: 'https://www.example.org/a/b/', name: 'example.org/a/b' },
	]);
	assert.deepEqual(linksIn('```\nfetch("https://api.example.com")\n```\nand `https://code.example.com`'), []);
	assert.deepEqual(linksIn('https://me:secret@example.com/private and https://intranet/page'), []);
	assert.deepEqual(linksIn('https://example.com/a https://example.com/a').length, 1);
});

test('each thing knows the request it came from, the folder, and what was made with it', () => {
	const text = transcript([
		header,
		asked('You run inside the PiCode editor.\n\n---\n\nWrite the plan', 500),
		call('c1', 'write', { path: 'docs/plan.md', content: '# Plan' }, 1000),
		result('c1', 'write', 'ok', 1100),
		said('Done. It follows [this guide](https://example.com/guide).', 1200),
		asked('Now a summary', 2000),
		call('c2', 'write', { path: 'docs/summary.md', content: 'x' }, 2500),
		result('c2', 'write', 'ok', 2600),
	]);
	const fs = fakeFs({ [at('docs', 'plan.md')]: { size: 6, mtime: T0 + 1100 }, [at('docs', 'summary.md')]: { size: 1, mtime: T0 + 2600 } });
	const found = artifactsOfTranscript(text, { id: 's1', label: 'Plan' }, fs);
	assert.deepEqual(found.map(one => [one.name, one.kind, one.request, one.turn, one.project]), [
		['plan.md', 'document', 'Write the plan', 0, 'demo'],
		['this guide', 'link', 'Write the plan', 0, 'demo'],
		['summary.md', 'document', 'Now a summary', 1, 'demo'],
	]);
});

test('each answer knows the files it made: once each, without links, photos or code', () => {
	const ask = (text: string, offset: number): unknown => ({ type: 'message', timestamp: iso(offset), message: { role: 'user', content: [{ type: 'text', text }] } });
	const say = (text: string, offset: number): unknown => ({ type: 'message', timestamp: iso(offset), message: { role: 'assistant', content: [{ type: 'text', text }] } });
	const lines = [
		header,
		ask('a plan', 1000),
		call('c1', 'write', { path: 'plan.md' }, 2000), result('c1', 'write', 'ok', 2100),
		call('c2', 'write', { path: 'plan.md' }, 2200), result('c2', 'write', 'ok', 2300),
		call('c3', 'write', { path: 'app.ts' }, 2400), result('c3', 'write', 'ok', 2500),
		call('c4', 'bash', { command: 'shot' }, 2600), result('c4', 'bash', `saved ${at('shot.png')}`, 2700),
		say('Done, see https://example.com/a', 2800),
		ask('now a page', 60_000),
		call('c5', 'write', { path: 'home.html' }, 61_000), result('c5', 'write', 'ok', 61_100),
		call('c6', 'write', { path: 'gone.html' }, 61_200), result('c6', 'write', 'ok', 61_300),
		say('Here it is', 62_000),
	];
	const file = { size: 1, mtime: T0 + 90_000 };
	const fs = fakeFs({ [at('plan.md')]: file, [at('app.ts')]: file, [at('shot.png')]: file, [at('home.html')]: file });
	const plan = { path: at('plan.md'), name: 'plan.md', kind: 'document' };
	const home = { path: at('home.html'), name: 'home.html', kind: 'page' };
	assert.deepEqual([...filesByTurn(readTranscript(transcript(lines)), fs)], [[0, [plan]], [1, [home]]]);
	// The live answer asks for what it made itself, and a reopened chat numbers its answers alike.
	assert.deepEqual(filesMadeSince(lines, root, T0 + 60_000, fs), [home]);
	assert.deepEqual(sessionReplay(transcript(lines)).filter(turn => turn.role === 'assistant').map(turn => turn.answers), [[0], [1]]);
	assert.equal(filesBlock([]), '');
	assert.match(filesBlock(filesMadeSince(lines, root, T0 + 60_000, fs)), /```picode-files\n\{"files":\[/);
});
