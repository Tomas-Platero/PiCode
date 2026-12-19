/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import type { ChildMessage, ChildResult } from '../childProtocol.js';
import { parsePairingUri } from '../pairingUri.js';

/**
 * The whole phone path against the real bridge process: pair with a one-time code, show up as
 * connected, be revoked and drop at once, and leave no secret in what the process prints.
 */

async function freePort(): Promise<number> {
	return new Promise(resolve => {
		const server = createServer().listen(0, '127.0.0.1', () => {
			const port = (server.address() as { port: number }).port;
			server.close(() => resolve(port));
		});
	});
}

const until = async (check: () => boolean, ms = 5000) => {
	for (let i = 0; i < ms / 25 && !check(); i++) {
		await new Promise(resolve => setTimeout(resolve, 25));
	}
	assert.ok(check(), 'timed out');
};

test('pair, show as connected, revoke and drop at once, and never print a secret', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'picode-pairing-'));
	const loader = new URL('../../../../../../build/ts-resolve-loader.mjs', import.meta.url).href;
	const entry = fileURLToPath(new URL('../childMain.ts', import.meta.url));
	const child = fork(entry, [], { execArgv: ['--experimental-strip-types', '--import', loader], silent: true });
	let printed = '';
	child.stdout?.on('data', d => { printed += String(d); });
	child.stderr?.on('data', d => { printed += String(d); });
	const inbox: ChildMessage[] = [];
	child.on('message', m => inbox.push(m as ChildMessage));
	const exited = new Promise<number | null>(resolve => child.on('exit', resolve));
	let nextId = 0;
	const call = async (kind: string, extra: object = {}): Promise<ChildResult> => {
		const id = `t${nextId++}`;
		child.send({ type: 'request', id, call: { kind, ...extra } });
		await until(() => inbox.some(m => m.type === 'reply' && m.id === id));
		const reply = inbox.find(m => m.type === 'reply' && m.id === id) as Extract<ChildMessage, { type: 'reply' }>;
		assert.ok(reply.ok, reply.ok ? '' : reply.error);
		return reply.result;
	};

	try {
		const port = await freePort();
		child.send({ type: 'start', config: { host: '127.0.0.1', port, roots: [dir], stateDir: join(dir, 'state'), execPath: process.execPath, cliPath: 'cli.js', profileDir: join(dir, 'profile') } });
		await until(() => inbox.some(m => m.type === 'listening'));

		const pair = await call('pair');
		assert.equal(pair.kind, 'pair');
		assert.ok('uri' in pair, 'a pairing link was issued');
		const link = parsePairingUri(pair.uri);
		assert.ok(link, 'the pairing link parses');
		assert.equal(link.code, pair.code);
		assert.equal(link.port, port);
		assert.ok(pair.expiresAt > Date.now() && pair.expiresAt <= Date.now() + 120_000, 'valid for two minutes at most');

		const socket = new WebSocket(`wss://127.0.0.1:${port}`, { rejectUnauthorized: false });
		const frames: Record<string, unknown>[] = [];
		socket.on('message', data => frames.push(JSON.parse(String(data))));
		let closeCode = 0;
		socket.on('close', code => { closeCode = code; });
		await new Promise<void>(resolve => socket.once('open', () => resolve()));
		socket.send(JSON.stringify({ type: 'pair', code: pair.code, deviceName: 'Test phone' }));
		await until(() => frames.some(f => f['type'] === 'paired'));
		const paired = frames.find(f => f['type'] === 'paired') as { deviceId: string; token: string };

		// The code works once.
		const second = new WebSocket(`wss://127.0.0.1:${port}`, { rejectUnauthorized: false });
		const secondFrames: Record<string, unknown>[] = [];
		second.on('message', data => secondFrames.push(JSON.parse(String(data))));
		await new Promise<void>(resolve => second.once('open', () => resolve()));
		second.send(JSON.stringify({ type: 'pair', code: pair.code, deviceName: 'Another phone' }));
		await until(() => secondFrames.length > 0);
		assert.notEqual(secondFrames[0]['type'], 'paired');

		const listed = await call('devices');
		assert.equal(listed.kind, 'devices');
		assert.deepEqual(listed.devices.map(d => [d.name, d.connected]), [['Test phone', true]]);
		assert.ok(typeof listed.devices[0].lastSeen === 'number');
		assert.ok(!JSON.stringify(listed).includes(paired.token), 'a device list never carries a token');

		const revokedAt = Date.now();
		const revoked = await call('revoke', { deviceId: paired.deviceId });
		assert.deepEqual(revoked, { kind: 'revoke', revoked: true });
		await until(() => closeCode !== 0, 3000);
		assert.equal(closeCode, 4403);
		assert.ok(Date.now() - revokedAt < 3000, 'dropped well before the 15 s sweep');
		const after = await call('devices');
		assert.deepEqual(after.kind === 'devices' ? after.devices : undefined, []);

		child.send({ type: 'stop' });
		assert.equal(await exited, 0);

		for (const secret of [pair.code, paired.token, pair.uri]) {
			assert.ok(!printed.includes(secret), 'the process printed a secret');
		}
		const files = ['devices.json', 'lastseen.json'].map(name => readFileSync(join(dir, 'state', name), 'utf8')).join('\n');
		assert.ok(!files.includes(paired.token) && !files.includes(pair.code), 'no token or code at rest');
		second.close();
	} finally {
		child.kill();
		rmSync(dir, { recursive: true, force: true });
	}
});
