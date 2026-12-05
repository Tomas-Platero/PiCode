/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/**
 * "Your instructions": the text the owner writes once and every chat keeps in mind, stored as
 * pi's `APPEND_SYSTEM.md` in PiCode's own profile (docs/INSTRUCCIONES.md).
 *
 * `instructions.ts` is pure (no `vscode`), so `node --test` runs it directly.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { appendSystemSources, instructionsState, writeInstructions } from '../src/instructions.ts';

function scratch(): { profile: string; project: string; done: () => void } {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), 'picode-instructions-'));
	const profile = path.join(root, 'profile');
	const project = path.join(root, 'project');
	fs.mkdirSync(profile);
	fs.mkdirSync(project);
	return { profile, project, done: () => fs.rmSync(root, { recursive: true, force: true }) };
}

test('without a file there are no instructions yet', () => {
	const s = scratch();
	try {
		const state = instructionsState(s.profile, s.project);
		assert.equal(state.text, '');
		assert.equal(state.editable, true);
		assert.deepEqual(state.project, { hasAgentsMd: false, addsOwn: false });
	} finally {
		s.done();
	}
});

test('saving writes the profile\'s APPEND_SYSTEM.md and reads it back', () => {
	const s = scratch();
	try {
		const state = writeInstructions(s.profile, 'Reply in Spanish.\n');
		assert.equal(fs.readFileSync(path.join(s.profile, 'APPEND_SYSTEM.md'), 'utf8'), 'Reply in Spanish.\n');
		assert.equal(state.text, 'Reply in Spanish.\n');
	} finally {
		s.done();
	}
});

test('saving an empty text removes the file, so nothing is added to the prompt', () => {
	const s = scratch();
	try {
		writeInstructions(s.profile, 'Reply in Spanish.');
		const state = writeInstructions(s.profile, '   \n');
		assert.equal(fs.existsSync(path.join(s.profile, 'APPEND_SYSTEM.md')), false);
		assert.equal(state.text, '');
	} finally {
		s.done();
	}
});

test('a request that is not text is refused and nothing is written', () => {
	const s = scratch();
	try {
		assert.throws(() => writeInstructions(s.profile, 42 as unknown as string));
		assert.equal(fs.existsSync(path.join(s.profile, 'APPEND_SYSTEM.md')), false);
	} finally {
		s.done();
	}
});

test('the project\'s own instructions are reported', () => {
	const s = scratch();
	try {
		fs.writeFileSync(path.join(s.project, 'AGENTS.md'), '# Rules\n');
		fs.mkdirSync(path.join(s.project, '.pi'));
		fs.writeFileSync(path.join(s.project, '.pi', 'APPEND_SYSTEM.md'), 'Project rule.\n');
		assert.deepEqual(instructionsState(s.profile, s.project).project, { hasAgentsMd: true, addsOwn: true });
	} finally {
		s.done();
	}
});

test('without a folder there is no project block', () => {
	const s = scratch();
	try {
		assert.equal(instructionsState(s.profile, undefined).project, undefined);
	} finally {
		s.done();
	}
});

test('the personal and the project instructions are both sent, personal first', () => {
	const s = scratch();
	try {
		writeInstructions(s.profile, 'Personal rule.');
		fs.mkdirSync(path.join(s.project, '.pi'));
		const projectFile = path.join(s.project, '.pi', 'APPEND_SYSTEM.md');
		fs.writeFileSync(projectFile, 'Project rule.');
		assert.deepEqual(appendSystemSources(s.profile, s.project), [path.join(s.profile, 'APPEND_SYSTEM.md'), projectFile]);
	} finally {
		s.done();
	}
});

test('only the files that exist are sent', () => {
	const s = scratch();
	try {
		assert.deepEqual(appendSystemSources(s.profile, s.project), []);
		writeInstructions(s.profile, 'Personal rule.');
		assert.deepEqual(appendSystemSources(s.profile, s.project), [path.join(s.profile, 'APPEND_SYSTEM.md')]);
	} finally {
		s.done();
	}
});

test('with the agent installed on the computer, the page only reads', () => {
	const s = scratch();
	try {
		assert.equal(instructionsState(undefined, s.project).editable, false);
		assert.throws(() => writeInstructions(undefined, 'x'));
	} finally {
		s.done();
	}
});
