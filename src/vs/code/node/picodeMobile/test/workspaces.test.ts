/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseClientMessage } from '../protocol.js';
import { currentWorkspaceFolders, emptyWorkspaces, parseWorkspacesSnapshot, readMobileWorkspaces, sameWorkspaces, writeMobileWorkspaces } from '../workspaces.js';
import type { FolderRules } from '../folders.js';

test('workspace snapshots drop malformed entries and keep the primary folder as cwd', () => {
	const snapshot = parseWorkspacesSnapshot({
		current: 'w1',
		workspaces: [
			{ id: 'w1', name: 'Área', kind: 'workspace', folders: ['C:\\work\\app', 'C:\\work\\web'], cwd: 'C:\\work\\web', current: true },
			{ id: 'p1', name: 'Suelto', kind: 'project', folders: ['C:\\work\\other'], current: false },
			{ id: 'w1', name: 'Dup', kind: 'workspace', folders: ['C:\\work\\dup'], current: false },
			{ id: '', name: 'No id', kind: 'project', folders: ['C:\\work\\x'] },
			{ id: 'bad', name: 'Bad kind', kind: 'unknown', folders: ['C:\\work\\y'] },
			{ id: 'empty', name: 'No folders', kind: 'project', folders: [] },
			'invalid',
		],
	});
	assert.equal(snapshot.current, 'w1');
	assert.equal(snapshot.workspaces.length, 2);
	assert.equal(snapshot.workspaces[0].cwd, 'C:\\work\\app');
	assert.equal(snapshot.workspaces[0].current, true);
	assert.equal(snapshot.workspaces[1].current, false);
});

test('unsafe or missing folders are left out of the snapshot', () => {
	const rules: FolderRules = {
		homeDir: 'C:\\Users\\ana',
		systemDirs: ['C:\\Windows'],
		privateDirs: ['C:\\Users\\ana\\AppData\\PiCode'],
		isDirectory: (path: string) => path === 'C:\\work\\app' || path === 'C:\\Users\\ana',
	};
	const snapshot = parseWorkspacesSnapshot({
		current: null,
		workspaces: [
			{ id: 'ok', name: 'App', kind: 'project', folders: ['C:\\work\\app'] },
			{ id: 'home', name: 'Home', kind: 'project', folders: ['C:\\Users\\ana'] },
			{ id: 'sys', name: 'Windows', kind: 'project', folders: ['C:\\Windows'] },
		],
	}, rules);
	assert.deepEqual(snapshot.workspaces.map(workspace => workspace.id), ['ok']);
});

test('the workspace open right now gives the folders the phone sessions mirror', () => {
	const open = parseWorkspacesSnapshot({
		current: 'w1',
		workspaces: [
			{ id: 'w1', name: 'Artic', kind: 'workspace', folders: ['C:\\work\\app', 'C:\\work\\web'], cwd: 'C:\\work\\app', current: true },
			{ id: 'w2', name: 'Other', kind: 'project', folders: ['C:\\work\\other'], cwd: 'C:\\work\\other', current: false },
		],
	});
	assert.deepEqual(currentWorkspaceFolders(open), ['C:\\work\\app', 'C:\\work\\web']);
	assert.equal(currentWorkspaceFolders(emptyWorkspaces()), undefined);
});

test('workspaces round-trip through the state file', () => {
	const dir = mkdtempSync(join(tmpdir(), 'mobile-workspaces-'));
	try {
		assert.deepEqual(readMobileWorkspaces(dir), emptyWorkspaces());
		const snapshot = parseWorkspacesSnapshot({ current: 'w1', workspaces: [{ id: 'w1', name: 'Área', kind: 'workspace', folders: ['C:\\a', 'C:\\b'], current: true }] });
		writeMobileWorkspaces(dir, snapshot);
		assert.deepEqual(readMobileWorkspaces(dir), snapshot);
		assert.equal(sameWorkspaces(readMobileWorkspaces(dir), snapshot), true);
		writeFileSync(join(dir, 'workspaces.json'), '{broken');
		assert.deepEqual(readMobileWorkspaces(dir), emptyWorkspaces());
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('list_workspaces and create_session.workspaceId are accepted', () => {
	assert.deepEqual(parseClientMessage({ type: 'list_workspaces' }), { type: 'list_workspaces' });
	assert.deepEqual(parseClientMessage({ type: 'create_session', workspaceId: 'w1' }), {
		type: 'create_session',
		cwd: undefined,
		name: undefined,
		resumeId: undefined,
		workspaceId: 'w1',
	});
	assert.equal(parseClientMessage({ type: 'create_session', workspaceId: '' }), 'workspaceId must be a non-empty string');
});
