/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/**
 * Permission requests: pi asks with a card instead of ending its turn on a question. Allow tells pi
 * to go ahead, Don't allow tells it not to, and a written answer reaches pi word for word.
 *
 * `ask-permission.ts` has no `vscode` import, so `node --test` runs it directly.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	ALLOW_CHOICE, ASK_PERMISSION_TOOL, DENY_CHOICE, askPermissionExtension, permissionAction,
	type AskPermissionHooks, type AskPermissionPi,
} from '../src/ask-permission.ts';

type Tool = Parameters<AskPermissionPi['registerTool']>[0];

function setup(answer: string | undefined, overrides: Partial<AskPermissionHooks> = {}) {
	const asked: { title: string; message: string | undefined; options: readonly string[] }[] = [];
	let tool: Tool | undefined;
	const hooks: AskPermissionHooks = {
		ask: async (title, message, options) => { asked.push({ title, message, options }); return answer; },
		...overrides,
	};
	askPermissionExtension(hooks).factory({ registerTool: (definition: Tool) => { tool = definition; } });
	return { asked, tool: () => tool! };
}

const params = { action: 'Stop the Next dev server', reason: 'It locks the native compiler, so the install cannot finish.' };

test('the tool is registered under its name', () => {
	const { tool } = setup(ALLOW_CHOICE);
	assert.equal(tool().name, ASK_PERMISSION_TOOL);
});

test('the card leads with the question, then the reason, and Allow / Don\'t allow', async () => {
	const { asked, tool } = setup(ALLOW_CHOICE);
	await tool().execute('id', params);
	assert.deepEqual(asked, [{ title: `Stop the Next dev server? ${params.reason}`, message: undefined, options: [ALLOW_CHOICE, DENY_CHOICE] }]);
});

test('Allow tells pi to go ahead', async () => {
	const result = await setup(ALLOW_CHOICE).tool().execute('id', params);
	assert.equal(result.details.outcome, 'allowed');
	assert.match(result.content[0].text, /allowed/i);
	assert.match(result.content[0].text, /Stop the Next dev server/);
});

test('Don\'t allow tells pi not to do it', async () => {
	const result = await setup(DENY_CHOICE).tool().execute('id', params);
	assert.equal(result.details.outcome, 'denied');
	assert.match(result.content[0].text, /Do not do it/);
});

test('a written answer reaches pi word for word', async () => {
	const result = await setup('only stop the one on port 3000').tool().execute('id', params);
	assert.equal(result.details.outcome, 'answered');
	assert.equal(result.details.answer, 'only stop the one on port 3000');
	assert.match(result.content[0].text, /"only stop the one on port 3000"/);
});

test('no answer (the card was dismissed) counts as not allowed', async () => {
	const result = await setup(undefined).tool().execute('id', params);
	assert.equal(result.details.outcome, 'denied');
});

test('labels in the editor\'s language still map to allow and deny', async () => {
	const labels = { allow: 'Permitir', deny: 'No permitir', question: (action: string) => `¿${action}?` };
	const allowed = await setup('Permitir', { labels }).tool().execute('id', params);
	assert.equal(allowed.details.outcome, 'allowed');
	const denied = await setup('No permitir', { labels }).tool().execute('id', params);
	assert.equal(denied.details.outcome, 'denied');
});

test('an empty action is refused without asking', async () => {
	const { asked, tool } = setup(ALLOW_CHOICE);
	const result = await tool().execute('id', { action: '  ' });
	assert.equal(asked.length, 0);
	assert.equal(result.details.outcome, 'skipped');
});

test('the action is one short line', () => {
	assert.equal(permissionAction('  Stop\n the   server  '), 'Stop the server');
	assert.equal(permissionAction('x'.repeat(200)).length, 120);
	assert.equal(permissionAction(undefined), '');
});
