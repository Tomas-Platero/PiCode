/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** `light-model.ts`, the summary inside the real agent against model servers on this computer. */

import assert from 'assert';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, test } from 'node:test';
import type { AddressInfo } from 'node:net';
import { compact, createAgentSessionFromServices, createAgentSessionServices, SessionManager } from '@earendil-works/pi-coding-agent';
import { cleanTitle, fitsLightModel, lightModelRef, lightSummaryExtension, titleRequest, type Summarize } from '../src/light-model.ts';

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'picode-light-'));
const servers: http.Server[] = [];
after(() => {
	servers.forEach(server => { server.closeAllConnections(); server.close(); });
	fs.rmSync(scratch, { recursive: true, force: true });
});

async function modelServer(text: string, refuse = false) {
	const asked: string[] = [];
	const server = http.createServer((request, response) => {
		let body = '';
		request.on('data', chunk => { body += chunk; });
		request.on('end', () => {
			asked.push(body);
			if (refuse) {
				response.writeHead(402, { 'content-type': 'application/json' }).end('{"error":{"message":"Monthly allowance used up"}}');
				return;
			}
			response.writeHead(200, { 'content-type': 'text/event-stream' });
			const chunk = (delta: object, reason: string | null) => `data: ${JSON.stringify({ id: '1', object: 'chat.completion.chunk', created: 1, model: 'm', choices: [{ index: 0, delta, finish_reason: reason }] })}\n\n`;
			response.end(`${chunk({ role: 'assistant', content: text }, null)}${chunk({}, 'stop')}data: [DONE]\n\n`);
		});
	});
	servers.push(server);
	await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
	return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, asked };
}

let count = 0;
async function longChat(mainUrl: string, lightUrl: string, chosen: string, lightRoom = 100_000) {
	const agentDir = path.join(scratch, String(count++));
	fs.mkdirSync(agentDir);
	fs.writeFileSync(path.join(agentDir, 'settings.json'), JSON.stringify({ retry: { enabled: false }, compaction: { enabled: false, keepRecentTokens: 10 } }));
	const provider = (baseUrl: string, contextWindow: number) => ({ baseUrl, api: 'openai-completions', apiKey: 'test', models: [{ id: 'm', name: 'Model', contextWindow, maxTokens: 1_000 }] });
	fs.writeFileSync(path.join(agentDir, 'models.json'), JSON.stringify({ providers: { main: provider(mainUrl, 100_000), light: provider(lightUrl, lightRoom) } }));
	const log: string[] = [];
	const services = await createAgentSessionServices({
		cwd: agentDir,
		agentDir,
		resourceLoaderOptions: {
			extensionFactories: [lightSummaryExtension({ model: () => lightModelRef(chosen), summarize: compact as unknown as Summarize, log: line => { log.push(line); } }) as any],
		},
	});
	const { session } = await createAgentSessionFromServices({ services, sessionManager: SessionManager.inMemory(agentDir), model: services.modelRuntime.getModel('main', 'm')! });
	await session.bindExtensions({});
	await session.prompt(`First question ${'about the report '.repeat(30)}`);
	await session.prompt(`Second question ${'about the budget '.repeat(30)}`);
	return { session, log };
}

test('the light model writes the summary and the chat keeps its own model', async () => {
	const main = await modelServer('Main answer');
	const light = await modelServer('Light summary');
	const { session } = await longChat(main.url, light.url, 'light/m');
	const result = await session.compact('keep the numbers');
	assert.match(result.summary, /Light summary/);
	assert.ok(light.asked.length > 0);
	assert.ok(light.asked.some(body => body.includes('keep the numbers')));
	assert.strictEqual(main.asked.length, 2, 'only the two answers');
	assert.strictEqual(session.model?.provider, 'main');
	session.dispose();
});

for (const [name, chosen, room, refuse] of [
	['none is chosen', '', 100_000, false],
	['it is not connected', 'gone/m', 100_000, false],
	['it is the model of the chat', 'main/m', 100_000, false],
	['the chat does not fit in it', 'light/m', 1_000, false],
	['it refuses', 'light/m', 100_000, true],
] as const) {
	test(`the chat's model writes the summary when ${name}`, async () => {
		const main = await modelServer('Main answer');
		const light = await modelServer('Light summary', refuse);
		const { session } = await longChat(main.url, light.url, chosen, room);
		const result = await session.compact();
		assert.match(result.summary, /Main answer/);
		assert.strictEqual(light.asked.length > 0, refuse);
		session.dispose();
	});
}

test('the setting names a provider and a model', () => {
	assert.deepStrictEqual(lightModelRef('omni/deepseek/flash'), { provider: 'omni', id: 'deepseek/flash' });
	for (const value of ['', 'flash', '/flash', undefined, 3]) {
		assert.strictEqual(lightModelRef(value), undefined);
	}
});

test('a chat fits with room for the summary', () => {
	assert.strictEqual(fitsLightModel(100_000, 128_000), true);
	assert.strictEqual(fitsLightModel(120_000, 128_000), false);
	assert.strictEqual(fitsLightModel(120_000, undefined), true);
});

test('a title is one short line, clean', () => {
	assert.strictEqual(cleanTitle('"Informe de ventas."\n'), 'Informe de ventas');
	assert.strictEqual(cleanTitle('<think>\nhmm\n</think>\n\n**Fix the login page**'), 'Fix the login page');
	assert.strictEqual(cleanTitle('# What does this do?'), 'What does this do?');
	assert.strictEqual(cleanTitle(''), undefined);
	assert.strictEqual(cleanTitle(`Sure, here is what I would do: ${'x'.repeat(60)}`), undefined);
	assert.ok(titleRequest('y'.repeat(9_000)).length < 2_100);
});
