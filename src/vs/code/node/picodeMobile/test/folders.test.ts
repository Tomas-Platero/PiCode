/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkFolders, type FolderRules } from '../folders.js';

const existing = new Set(['c:\\work\\shop', 'c:\\work\\blog', 'c:\\users\\ana\\code\\app', 'c:\\users\\ana', 'c:\\users', 'c:\\windows\\system32', 'c:\\program files\\tool', 'c:\\appdata\\picode', 'c:\\appdata\\picode\\data\\pi-agent', 'c:\\users\\ana\\.pi']);
const rules: FolderRules = {
	homeDir: 'C:\\Users\\ana',
	systemDirs: ['C:\\Windows', 'C:\\Program Files', 'C:\\ProgramData'],
	privateDirs: ['C:\\AppData\\PiCode', 'C:\\AppData\\PiCode\\data\\pi-agent', 'C:\\Users\\ana\\.pi'],
	isDirectory: p => existing.has(p.replace(/[\\/]+$/, '').toLowerCase()),
};
const refused = (path: string) => checkFolders([path], rules).rejected[0]?.reason;

test('project folders are accepted, with trailing slashes and case tidied and duplicates dropped', () => {
	const result = checkFolders(['C:\\work\\shop\\', 'c:\\WORK\\shop', 'C:\\work\\blog', 'C:\\Users\\ana\\code\\app'], rules);
	assert.deepEqual(result.accepted, ['C:\\work\\shop', 'C:\\work\\blog', 'C:\\Users\\ana\\code\\app']);
	assert.deepEqual(result.rejected, []);
});

test('patterns, relative paths, network shares and non-strings are refused', () => {
	for (const bad of ['C:\\work\\*', 'C:\\work\\sh?p', 'work\\shop', '.', '..\\shop', '\\\\server\\share\\shop', '', '   ']) {
		assert.notEqual(refused(bad), undefined, bad);
	}
	assert.equal(checkFolders([42, null, {}], rules).accepted.length, 0);
});

test('a whole drive, the user folder and anything above it are refused', () => {
	for (const bad of ['C:\\', 'C:', 'D:\\', 'C:\\Users\\ana', 'C:\\Users\\ana\\', 'C:\\Users']) {
		assert.notEqual(refused(bad), undefined, bad);
	}
});

test('system folders and folders inside or above them are refused', () => {
	for (const bad of ['C:\\Windows', 'C:\\Windows\\System32', 'C:\\Program Files\\Tool', 'C:\\Program Files']) {
		assert.match(refused(bad) ?? '', /System folders/, bad);
	}
});

test('PiCode\'s own data and the pi folder are refused, as is a folder that holds them', () => {
	for (const bad of ['C:\\AppData\\PiCode', 'C:\\AppData\\PiCode\\data\\pi-agent', 'C:\\Users\\ana\\.pi', 'C:\\AppData']) {
		assert.notEqual(refused(bad), undefined, bad);
	}
});

test('a folder that does not exist is refused', () => {
	assert.match(refused('C:\\work\\nope') ?? '', /does not exist/);
});

test('one bad folder does not hide the good ones: both lists come back', () => {
	const result = checkFolders(['C:\\work\\shop', 'C:\\'], rules);
	assert.equal(result.accepted.length, 1);
	assert.equal(result.rejected.length, 1);
});
