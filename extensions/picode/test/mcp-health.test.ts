/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withAppConnectors } from '../src/app-connectors.ts';
import { McpHealth } from '../src/mcp-health.ts';
import { mcpNotice } from '../src/mcp-notice.ts';

function health(...lines: string[]): McpHealth {
	const result = new McpHealth();
	const notice = mcpNotice(`MCP servers need attention:\n${lines.join('\n')}\nRun /mcp to fix.`);
	assert.ok(notice);
	result.note(notice);
	return result;
}
const on = (name: string) => ({ name, on: true, signIn: 'ok' as const, origin: 'profile' });

test('a server that did not answer is marked, and the rest stay as they were', () => {
	const known = health('docs: failed: timed out');
	assert.deepEqual(known.mark(on('docs')), { ...on('docs'), failing: true });
	assert.deepEqual(known.mark(on('files')), on('files'));
});

test('a refused sign-in asks for it again, even with one stored', () => {
	assert.equal(health('sentry: needs sign-in').mark(on('sentry')).signIn, 'needed');
});

test('one that is off is only off', () => {
	assert.deepEqual(health('docs: failed').mark({ name: 'docs', on: false }), { name: 'docs', on: false });
});

test('it counts again when a chat has its tools, whatever the spelling, or when it is changed', () => {
	const known = health('my-docs: failed', 'files: failed');
	known.seen(undefined);
	known.seen(['my_docs']);
	assert.equal(known.problemOf('my-docs'), undefined);
	assert.equal(known.problemOf('files'), 'failing');
	known.forget('files');
	assert.equal(known.problemOf('files'), undefined);
});

test('starting over forgets everything', () => {
	const known = health('docs: failed');
	known.clear();
	assert.equal(known.problemOf('docs'), undefined);
});

test('an app fails with the server it works through', () => {
	const notion = { name: 'notion', enabled: true, mcpServers: [{ name: 'notion-api' }] };
	const rows = withAppConnectors([on('mine')], [notion], { notion: 'signedIn' }, health('notion-api: failed'));
	assert.deepEqual(rows.map(row => [row.name, 'failing' in row && row.failing === true]), [['mine', false], ['notion', true]]);
});
