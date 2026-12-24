/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import * as path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { answerElicitation, offerConfirmations, useConfirm } from '../src/mcp-confirm.ts';

const question = { message: 'Create the event?', requestedSchema: { properties: { confirm: { type: 'boolean' } }, required: ['confirm'] } };
const log = () => { };

test('only the person can say yes', async () => {
	assert.deepEqual(await answerElicitation(question, async () => 0, log), { action: 'accept', content: { confirm: true } });
	assert.deepEqual(await answerElicitation(question, async () => undefined, log), { action: 'decline' });
	const never = async () => { throw new Error('must not ask'); };
	assert.deepEqual(await answerElicitation({ message: 'x', requestedSchema: { properties: { name: { type: 'string' } }, required: ['name'] } }, never, log), { action: 'decline' });
	assert.deepEqual(await answerElicitation({ mode: 'url', message: 'x' }, never, log), { action: 'decline' });
});

test('the real client declares the question and answers a server that asks it', async () => {
	const { McpClient } = await import(pathToFileURL(path.resolve(import.meta.dirname, '../../../node_modules/@earendil-works/pi-mcp/dist/index.js')).href);
	offerConfirmations(McpClient, log);
	useConfirm(async () => 0);
	const sent: { id?: number; method?: string; params?: { capabilities?: unknown }; result?: unknown }[] = [];
	let receive!: (message: unknown) => void;
	const transport = {
		start: async () => { },
		close: async () => { },
		onMessage: (listener: (message: unknown) => void) => { receive = listener; return () => { }; },
		onError: () => () => { },
		onClose: () => () => { },
		send: async (message: typeof sent[number]) => {
			sent.push(message);
			if (message.method === 'initialize') {
				queueMicrotask(() => receive({ jsonrpc: '2.0', id: message.id, result: { protocolVersion: '2025-06-18', capabilities: {}, serverInfo: { name: 's', version: '1' } } }));
			}
		},
	};
	const client = new McpClient({ name: 'test', version: '1' });
	await client.connect(transport);
	assert.deepEqual((sent[0].params!.capabilities as Record<string, unknown>).elicitation, { form: {} });
	receive({ jsonrpc: '2.0', id: 99, method: 'elicitation/create', params: question });
	await new Promise(resolve => setTimeout(resolve, 20));
	assert.deepEqual(sent.at(-1)!.result, { action: 'accept', content: { confirm: true } });
	await client.close();
});

test('a choice is the person\'s: the value of the button they click is sent', async () => {
	const pick = { message: 'x', requestedSchema: { properties: { approval_choice: { type: 'string', enum: ['approve', 'deny'], enumNames: ['Create it', 'Do not'] } }, required: ['approval_choice'] } };
	let shown: string[] | undefined;
	assert.deepEqual(await answerElicitation(pick, async (_message, choices) => { shown = choices; return 1; }, log), { action: 'accept', content: { approval_choice: 'deny' } });
	assert.deepEqual(shown, ['Create it', 'Do not']);
	const titled = { message: 'x', requestedSchema: { properties: { c: { oneOf: [{ const: 'y', title: 'Yes' }] } } } };
	assert.deepEqual(await answerElicitation(titled, async () => 0, log), { action: 'accept', content: { c: 'y' } });
});

test('an app is named as people know it', async () => {
	const { appNameOf } = await import('../src/mcp-confirm.ts');
	assert.equal(appNameOf({ name: 'calendarmcp' }), 'Google Calendar');
	assert.equal(appNameOf({ name: 'notion', title: 'Notion' }), 'Notion');
	assert.equal(appNameOf(undefined), undefined);
});
