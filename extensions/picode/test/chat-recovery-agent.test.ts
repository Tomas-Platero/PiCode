/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** `chat-recovery.ts` inside the real agent, against model servers on this computer. */

import assert from 'assert';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, test } from 'node:test';
import type { AddressInfo } from 'node:net';
import { createAgentSessionFromServices, createAgentSessionServices, SessionManager } from '@earendil-works/pi-coding-agent';
import { ChatRecovery, chatRecoveryExtension, type RecoveryNotice } from '../src/chat-recovery.ts';

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'picode-recovery-'));
const servers: http.Server[] = [];

// A model on this computer is never waited for, so the waits use a name that only leads here in these tests.
const realFetch = globalThis.fetch;
globalThis.fetch = (input, init) => realFetch(String(input instanceof Request ? input.url : input).replace('models.test', '127.0.0.1'), init);
after(() => {
	globalThis.fetch = realFetch;
	servers.forEach(server => { server.closeAllConnections(); server.close(); });
	fs.rmSync(scratch, { recursive: true, force: true });
});

/** A model server that refuses, cuts the connection or answers, and keeps what it was sent. */
async function modelServer(behaviour: { mode: 'refuse' | 'cut' | 'answer' }) {
	const asked: string[] = [];
	const server = http.createServer((request, response) => {
		if (request.method === 'HEAD') {
			response.writeHead(404).end();
			return;
		}
		let body = '';
		request.on('data', chunk => { body += chunk; });
		request.on('end', () => {
			asked.push(body);
			if (behaviour.mode === 'cut') {
				request.socket.destroy();
			} else if (behaviour.mode === 'refuse') {
				response.writeHead(402, { 'content-type': 'application/json' }).end('{"error":{"message":"Monthly allowance used up"}}');
			} else {
				response.writeHead(200, { 'content-type': 'text/event-stream' });
				const chunk = (delta: object, reason: string | null) => `data: ${JSON.stringify({ id: '1', object: 'chat.completion.chunk', created: 1, model: 'm', choices: [{ index: 0, delta, finish_reason: reason }] })}\n\n`;
				response.end(`${chunk({ role: 'assistant', content: 'All done' }, null)}${chunk({}, 'stop')}data: [DONE]\n\n`);
			}
		});
	});
	servers.push(server);
	await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
	return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, asked };
}

let count = 0;
async function chat(urls: Record<string, string>, options: { reachable?: (url: string) => Promise<boolean>; sleep?: (ms: number) => Promise<void>; backups?: string[] } = {}) {
	const agentDir = path.join(scratch, String(count++));
	fs.mkdirSync(agentDir);
	fs.writeFileSync(path.join(agentDir, 'settings.json'), JSON.stringify({ retry: { enabled: false } }));
	fs.writeFileSync(path.join(agentDir, 'models.json'), JSON.stringify({
		providers: Object.fromEntries(Object.entries(urls).map(([name, baseUrl]) => [name, {
			baseUrl, api: 'openai-completions', apiKey: 'test', models: [{ id: 'm', name: `Model ${name}`, contextWindow: 100_000, maxTokens: 1_000 }],
		}])),
	}));
	const notices: RecoveryNotice[] = [];
	const recovery = new ChatRecovery();
	const services = await createAgentSessionServices({
		cwd: agentDir,
		agentDir,
		resourceLoaderOptions: {
			extensionFactories: [chatRecoveryExtension(recovery, { ...options, backups: () => options.backups ?? ['spare/m'], notify: notice => { notices.push(notice); } }) as any],
		},
	});
	const { session } = await createAgentSessionFromServices({ services, sessionManager: SessionManager.inMemory(agentDir), model: services.modelRuntime.getModel('first', 'm')! });
	await session.bindExtensions({});
	const answer = () => {
		const last = session.messages.filter(message => message.role === 'assistant').at(-1) as any;
		return last?.content?.map((part: any) => part.text ?? '').join('');
	};
	return { session, recovery, notices, answer };
}

test('a refused message is finished by the backup, which receives the request', async () => {
	const first = await modelServer({ mode: 'refuse' });
	const spare = await modelServer({ mode: 'answer' });
	const { session, notices, answer } = await chat({ first: first.url, spare: spare.url });
	await session.prompt('Write the report');
	assert.strictEqual(answer(), 'All done');
	assert.strictEqual(session.model?.provider, 'spare');
	assert.ok(spare.asked[0].includes('Write the report'));
	assert.deepStrictEqual(notices.map(notice => notice.kind), ['switched']);
	session.dispose();
});

test('a cut connection waits and the same model finishes', async () => {
	const behaviour: { mode: 'cut' | 'answer' } = { mode: 'cut' };
	const first = await modelServer(behaviour);
	let probes = 0;
	const { session, notices, answer } = await chat({ first: first.url.replace('127.0.0.1', 'models.test') }, {
		backups: [],
		reachable: async () => {
			probes++;
			if (probes > 2) { behaviour.mode = 'answer'; }
			return probes > 2;
		},
		sleep: async () => undefined,
	});
	await session.prompt('Write the report');
	assert.strictEqual(answer(), 'All done');
	assert.deepStrictEqual(notices.map(notice => notice.kind), ['waiting', 'back']);
	session.dispose();
});

test('Stop while waiting ends the message, and the chat can be used again', async () => {
	const behaviour: { mode: 'cut' | 'answer' } = { mode: 'cut' };
	const first = await modelServer(behaviour);
	const { session, recovery, notices, answer } = await chat({ first: first.url.replace('127.0.0.1', 'models.test') }, { backups: [], reachable: async () => false, sleep: () => new Promise(() => undefined) });
	const pending = session.prompt('Write the report');
	while (notices.length === 0) { await new Promise(resolve => setTimeout(resolve, 10)); }
	const stopped = session.abort();
	recovery.stop();
	await Promise.all([pending, stopped]);
	assert.strictEqual(first.asked.length, 1);
	behaviour.mode = 'answer';
	await session.prompt('Try again');
	assert.strictEqual(answer(), 'All done');
	session.dispose();
});
