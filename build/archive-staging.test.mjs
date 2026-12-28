/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/*
 * The copies a portable update leaves beside the app are deleted, and nothing else is.
 * Usage: node --test build/archive-staging.test.mjs
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { isStagedFolderName, removeLeftoverStagings } from '../src/vs/platform/update/node/archiveStaging.ts';

const APP = 'PiCode-win32-x64';

test('only the names an update stages in', () => {
	for (const name of [`${APP}.update`, `${APP}.update-1798222608814`]) {
		assert.equal(isStagedFolderName(name, APP), true, name);
	}
	for (const name of [APP, `${APP}.old`, `${APP}.bad`, `${APP}.update-mine`, `${APP}.update-1`, `${APP}.updates`, 'Other.update', `x${APP}.update`]) {
		assert.equal(isStagedFolderName(name, APP), false, name);
	}
});

test('deletes the leftovers and keeps the app, the old build with its profile and everything else', async () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'picode-staging-'));
	try {
		const kept = [APP, `${APP}.old`, `${APP}.update-mine`, 'Other.update'];
		const gone = [`${APP}.update`, `${APP}.update-1798222608814`];
		for (const name of [...kept, ...gone]) {
			fs.mkdirSync(path.join(dir, name, 'data'), { recursive: true });
			fs.writeFileSync(path.join(dir, name, 'data', 'file'), 'x');
		}
		fs.writeFileSync(path.join(dir, `${APP}.update-1798222608815`), 'a file, not a folder');
		const removed = await removeLeftoverStagings(dir, APP, fs.promises, (_name, error) => assert.fail(String(error)));
		assert.deepEqual(removed.sort(), gone);
		assert.deepEqual(fs.readdirSync(dir).sort(), [...kept, `${APP}.update-1798222608815`].sort());
		assert.ok(fs.existsSync(path.join(dir, `${APP}.old`, 'data', 'file')));
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('one that cannot be deleted is reported and the rest still go', async () => {
	const entry = name => ({ name, isDirectory: () => true });
	const failed = [];
	const removed = await removeLeftoverStagings('/apps', APP, {
		readdir: async () => [entry(`${APP}.update`), entry(`${APP}.update-1798222608814`)],
		rm: async target => { if (target.endsWith('.update')) { throw new Error('EBUSY'); } },
	}, name => failed.push(name));
	assert.deepEqual(failed, [`${APP}.update`]);
	assert.deepEqual(removed, [`${APP}.update-1798222608814`]);
});

test('the portable update never deletes with the fs that cannot remove node_modules.asar', () => {
	const source = fs.readFileSync(new URL('../src/vs/platform/update/electron-main/updateService.win32.ts', import.meta.url), 'utf8');
	assert.doesNotMatch(source, /pfs\.Promises\.rm\((?:stagingDir|workDir|this\.availableUpdate\.stagingDir)\)/);
	assert.match(source, /import \* as originalFs from 'original-fs';/);
});
