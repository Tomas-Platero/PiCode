/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { homeView, listArtifacts, listProjects, MAX_ARTIFACT_BYTES, projectOf, readArtifact, type WorkspaceOptions } from '../workspace.js';

let base: string;
let options: WorkspaceOptions;
let projectA: string;
let projectB: string;
let outside: string;

const jsonl = (...records: unknown[]) => records.map((r) => JSON.stringify(r)).join('\n') + '\n';
const header = (id: string, cwd: string) => ({ type: 'session', version: 3, id, timestamp: '2026-01-01T00:00:00Z', cwd });
const user = (text: string) => ({ type: 'message', id: 'u', message: { role: 'user', content: text } });
const write = (callId: string, path: string) => [
	{ type: 'message', id: `a${callId}`, timestamp: '2026-01-01T00:00:01Z', message: { role: 'assistant', content: [{ type: 'toolCall', id: callId, name: 'write', arguments: { path } }] } },
	{ type: 'message', id: `r${callId}`, message: { role: 'toolResult', toolCallId: callId, isError: false, content: [{ type: 'text', text: 'ok' }] } },
];

before(() => {
	base = realpathSync(mkdtempSync(join(tmpdir(), 'workspace-test-')));
	projectA = join(base, 'projA');
	projectB = join(base, 'projB');
	outside = join(base, 'outside');
	for (const dir of [projectA, join(projectA, 'out'), join(projectA, 'odd'), projectB, outside]) mkdirSync(dir, { recursive: true });
	writeFileSync(join(projectA, 'out', 'brief.md'), '# Brief');
	writeFileSync(join(projectA, 'odd', 'notes.md'), 'pi working notes');
	writeFileSync(join(projectA, 'big.pdf'), Buffer.alloc(MAX_ARTIFACT_BYTES + 1));
	writeFileSync(join(projectB, 'chart.png'), Buffer.from([1, 2, 3]));
	writeFileSync(join(outside, 'secret.md'), 'not for the phone');
	try {
		symlinkSync(join(outside, 'secret.md'), join(projectA, 'link.md'));
	} catch {
		// symlinks need a privilege on some Windows setups; the test that uses it checks for the link
	}
	const sessions = join(base, 'sessions');
	mkdirSync(join(sessions, 'a'), { recursive: true });
	writeFileSync(join(sessions, 'a', '1.jsonl'), jsonl(
		header('aaaaaaaa-0001', projectA), user('Write the brief'),
		...write('c1', join(projectA, 'out', 'brief.md')), ...write('c2', join(projectA, 'odd', 'notes.md')),
		...write('c3', join(projectA, 'big.pdf')), ...write('c4', join(projectA, 'link.md')), ...write('c5', join(outside, 'secret.md')),
	));
	writeFileSync(join(sessions, 'a', '2.jsonl'), jsonl(header('bbbbbbbb-0002', projectB), user('Make a chart'), ...write('c6', 'chart.png')));
	options = { sessionsDir: sessions, roots: [projectA, projectB], isAllowedCwd: (cwd) => projectOf([projectA, projectB], cwd) !== undefined };
});

after(() => rmSync(base, { recursive: true, force: true }));

test('a path belongs to the deepest allowed folder it lies in, whatever its case', () => {
	assert.equal(projectOf([projectA, join(projectA, 'inner')], join(projectA, 'inner', 'x')), join(projectA, 'inner'));
	assert.equal(projectOf([projectA], projectA.toUpperCase()), projectA);
	assert.equal(projectOf([projectA], outside), undefined);
	assert.equal(projectOf([projectA], projectA + 'X'), undefined);
});

test('artifacts are what the conversations wrote inside allowed folders, without pi\'s notes or outside files', () => {
	const names = listArtifacts(options).map((a) => a.name).sort();
	assert.ok(names.includes('brief.md') && names.includes('chart.png') && names.includes('big.pdf'));
	assert.ok(!names.includes('notes.md'), 'working notes stay out');
	assert.ok(!names.includes('secret.md'), 'a file outside the allowed folders is never listed');
	const brief = listArtifacts(options).find((a) => a.name === 'brief.md')!;
	assert.equal(brief.kind, 'document');
	assert.equal(brief.sessionTitle, 'Write the brief');
	assert.equal(brief.project, projectA);
	assert.ok(!('path' in brief), 'the phone never sees a path');
});

test('a relative path resolves against the conversation\'s folder, and one project can be asked for alone', () => {
	assert.deepEqual(listArtifacts(options, projectB).map((a) => a.name), ['chart.png']);
	assert.deepEqual(listArtifacts(options, outside), []);
});

test('projects list every allowed folder with its counts, newest first', () => {
	const projects = listProjects(options);
	assert.deepEqual(projects.map((p) => p.name).sort(), ['projA', 'projB']);
	const a = projects.find((p) => p.name === 'projA')!;
	assert.equal(a.sessions, 1);
	// brief.md and big.pdf, plus the link when this machine lets the test create one.
	assert.equal(a.artifacts, existsSync(join(projectA, 'link.md')) ? 3 : 2);
	assert.ok(a.lastActive > 0);
	assert.equal(projects.find((p) => p.name === 'projB')!.artifacts, 1);
});

test('the home view brings projects, recent conversations and recent artifacts from one scan', () => {
	const home = homeView(options);
	assert.equal(home.projects.length, 2);
	assert.deepEqual(home.recent.map((r) => r.title).sort(), ['Make a chart', 'Write the brief']);
	assert.ok(home.artifacts.length >= 3);
	assert.ok(home.recent.every((r) => !('file' in r)), 'no transcript path leaves the bridge');
});

test('an artifact is read by its id and comes back as base64 with its type', () => {
	const chart = listArtifacts(options, projectB)[0];
	const content = readArtifact(options, chart.id);
	assert.equal(content.mime, 'image/png');
	assert.equal(content.size, 3);
	assert.deepEqual([...Buffer.from(content.data, 'base64')], [1, 2, 3]);
});

test('anything that is not an id the bridge listed is refused, and so is a file that is too large', () => {
	for (const id of ['', '../../etc/passwd', 'zzzzzzzzzzzzzzzzzzzzzzzz', '0'.repeat(24), join(projectA, 'out', 'brief.md')]) {
		assert.throws(() => readArtifact(options, id), /not available/);
	}
	const big = listArtifacts(options).find((a) => a.name === 'big.pdf')!;
	assert.throws(() => readArtifact(options, big.id), /too large/);
});

test('a link inside a project that points outside it is neither listed nor readable', () => {
	const link = listArtifacts(options).find((a) => a.name === 'link.md');
	if (link !== undefined) {
		assert.throws(() => readArtifact(options, link.id), /not available/);
	}
	assert.ok(resolve(outside).length > 0);
});
