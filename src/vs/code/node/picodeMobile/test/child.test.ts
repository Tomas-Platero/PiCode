/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type ChildChannel, runBridgeChild } from '../child.js';
import type { ChildMessage } from '../childProtocol.js';

async function freePort(): Promise<number> {
	return new Promise(resolve => {
		const server = createServer().listen(0, '127.0.0.1', () => {
			const port = (server.address() as { port: number }).port;
			server.close(() => resolve(port));
		});
	});
}

function harness() {
	const sent: ChildMessage[] = [];
	let deliver: (message: unknown) => void = () => { };
	let disconnect: () => void = () => { };
	let exited: () => void = () => { };
	const done = new Promise<void>(resolve => { exited = resolve; });
	const channel: ChildChannel = {
		send: m => { sent.push(m); },
		onMessage: l => { deliver = l; },
		onDisconnect: l => { disconnect = l; },
	};
	runBridgeChild(channel, () => exited());
	const next = async (): Promise<ChildMessage> => {
		for (let i = 0; i < 200 && sent.length === 0; i++) {
			await new Promise(resolve => setTimeout(resolve, 25));
		}
		return sent.shift()!;
	};
	return { pending: () => sent.length, deliver: (m: unknown) => deliver(m), disconnect: () => disconnect(), next, done };
}

async function config(dir: string, over: Record<string, unknown> = {}) {
	return { host: '127.0.0.1', port: await freePort(), roots: [dir], stateDir: join(dir, 'state'), execPath: process.execPath, cliPath: 'cli.js', profileDir: join(dir, 'profile'), ...over };
}

test('start listens on the exact address and reports its certificate; stop shuts it down', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'picode-child-'));
	try {
		const h = harness();
		const c = await config(dir);
		h.deliver({ type: 'start', config: c });
		const message = await h.next();
		assert.equal(message.type, 'listening');
		assert.equal((message as { port: number }).port, c.port);
		assert.match((message as { fingerprint: string }).fingerprint, /^[0-9a-f]{64}$/);
		h.deliver({ type: 'stop' });
		await h.done;
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('a start with a wildcard address is ignored: nothing listens', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'picode-child-'));
	try {
		const h = harness();
		h.deliver({ type: 'start', config: await config(dir, { host: '0.0.0.0' }) });
		// A message that is not a valid start is ignored, so nothing is reported and nothing listens.
		await new Promise(resolve => setTimeout(resolve, 100));
		assert.equal(h.pending(), 0);
		h.deliver({ type: 'stop' });
		await h.done;
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('a port that is already taken is reported and the child exits', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'picode-child-'));
	const blocker = createServer();
	try {
		await new Promise<void>(resolve => blocker.listen(0, '127.0.0.1', resolve));
		const port = (blocker.address() as { port: number }).port;
		const h = harness();
		h.deliver({ type: 'start', config: await config(dir, { port }) });
		assert.equal((await h.next()).type, 'failed');
		await h.done;
	} finally {
		blocker.close();
		rmSync(dir, { recursive: true, force: true });
	}
});

test('when the controller disappears the child shuts down by itself', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'picode-child-'));
	try {
		const h = harness();
		h.deliver({ type: 'start', config: await config(dir) });
		assert.equal((await h.next()).type, 'listening');
		h.disconnect();
		await h.done;
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('as a real process: starts over IPC, listens, and exits when told to stop', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'picode-child-'));
	try {
		const loader = new URL('../../../../../../build/ts-resolve-loader.mjs', import.meta.url).href;
		const entry = fileURLToPath(new URL('../childMain.ts', import.meta.url));
		const child = fork(entry, [], { execArgv: ['--experimental-strip-types', '--import', loader], silent: true });
		const messages: ChildMessage[] = [];
		child.on('message', m => messages.push(m as ChildMessage));
		const exited = new Promise<number | null>(resolve => child.on('exit', resolve));
		child.send({ type: 'start', config: await config(dir) });
		for (let i = 0; i < 200 && messages.length === 0; i++) {
			await new Promise(resolve => setTimeout(resolve, 25));
		}
		assert.equal(messages[0]?.type, 'listening');
		child.send({ type: 'stop' });
		assert.equal(await exited, 0);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
