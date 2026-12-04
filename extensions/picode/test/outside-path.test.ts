/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import test from 'node:test';
import { isInsideAnyFolder, OUTSIDE_PATH_TITLE, parseOutsidePathRequest, SharedAsks } from '../src/outside-path.ts';

test('gentle-pi outside-the-folder question is read into its tool and target', () => {
	assert.deepEqual(
		parseOutsidePathRequest(OUTSIDE_PATH_TITLE, 'find: D:/repos/bot (approval covers only this target for the rest of the session)'),
		{ tool: 'find', target: 'D:/repos/bot' },
	);
	assert.equal(parseOutsidePathRequest('Delete the branch?', 'find: D:/repos/bot (approval covers only this target for the rest of the session)'), undefined);
	assert.equal(parseOutsidePathRequest(OUTSIDE_PATH_TITLE, 'something else'), undefined);
});

test('a target inside an open folder is trusted, a sibling with a longer name is not', () => {
	const folders = ['D:/repos/web', 'D:/repos/bot'];
	assert.equal(isInsideAnyFolder('D:/repos/bot', folders, true), true);
	assert.equal(isInsideAnyFolder('d:/REPOS/bot/src/a.ts', folders, true), true);
	assert.equal(isInsideAnyFolder('D:/repos/bot-dashboard', folders, true), false);
	assert.equal(isInsideAnyFolder('C:/Users/me', folders, true), false);
	assert.equal(isInsideAnyFolder('/home/me/web/x', ['/home/me/web'], false), true);
	assert.equal(isInsideAnyFolder('/home/me/webapp', ['/home/me/web'], false), false);
});

test('the same pending question is asked once and every caller gets the answer; a settled one asks again', async () => {
	const asks = new SharedAsks<boolean>();
	let asked = 0;
	let release!: (value: boolean) => void;
	const ask = () => { asked++; return new Promise<boolean>(resolve => { release = resolve; }); };
	const a = asks.ask('x', ask);
	const b = asks.ask('x', ask);
	release(true);
	assert.deepEqual(await Promise.all([a, b]), [true, true]);
	assert.equal(asked, 1);
	const c = asks.ask('x', ask);
	release(false);
	assert.equal(await c, false);
	assert.equal(asked, 2);
});
