/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appState, MAX_MOBILE_ISSUES, mobileIssuesOf, scopeOfIssue, toolPrefixOf } from '../../common/picodeMobileConnectors.js';

const issue = (key: string, updatedAt: string) => ({ key, title: key, project: 'p', updatedAt, labels: ['bug'], external: false });

test('a tool prefix is written the way the agent names the tools of that server', () => {
	assert.equal(toolPrefixOf('google-calendar'), 'mcp__google_calendar__');
	assert.equal(toolPrefixOf('monday.com board'), 'mcp__monday_com_board__');
});

test('an app that needs no account is connected; one turned off or without keys is unavailable', () => {
	assert.equal(appState(true, 'none'), 'connected');
	assert.equal(appState(true, 'signedIn'), 'connected');
	assert.equal(appState(true, 'signedOut'), 'signedOut');
	assert.equal(appState(true, 'unavailable'), 'unavailable');
	assert.equal(appState(false, 'signedIn'), 'unavailable');
});

test('issues are sorted before the cut, across repositories', () => {
	const old = Array.from({ length: MAX_MOBILE_ISSUES }, (_, i) => issue(`a/a#${i + 1}`, '2026-01-01T00:00:00Z'));
	const list = mobileIssuesOf([...old, issue('b/b#1', '2026-06-01T00:00:00Z')]);
	assert.equal(list.length, MAX_MOBILE_ISSUES);
	assert.equal(list[0].key, 'b/b#1');
});

test('a Jira date becomes one the phone can read, and only plain fields are kept', () => {
	const jira = { ...issue('ATW-1', '2026-03-02T10:00:00.000+0100'), body: 'secret text', url: 'https://x', author: 'me' };
	assert.deepEqual(mobileIssuesOf([jira]), [{ ...issue('ATW-1', '2026-03-02T09:00:00.000Z') }]);
	assert.equal(mobileIssuesOf([issue('ATW-2', 'never')])[0].updatedAt, '');
});

test('an issue is looked up only in its own repository or space', () => {
	assert.deepEqual(scopeOfIssue('github', 'Owner/Repo#12'), { repo: 'owner/repo' });
	assert.deepEqual(scopeOfIssue('jira', 'AB_C-7'), { project: 'AB_C' });
});
