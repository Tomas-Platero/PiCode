/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import type { AddressInfo } from 'node:net';
import { randomBytes } from 'node:crypto';
import { WebSocketServer, type WebSocket as RelaySide } from 'ws';
import { AuthService, DeviceStore, FailureThrottle } from '../auth.js';
import { startRelayClient, type RelayState } from '../relayClient.js';
import { RelayOpener, RelaySealer, createEphemeral, deriveRelayKeys, newRelayKey } from '../relayCrypto.js';
import { startBridgeServer, type BridgeServer } from '../server.js';
import { SessionManager } from '../sessionManager.js';
import { fakePiSpec } from './fakePiSpec.js';

const ROOM = 'testRoom0123456789abcdefg';
const SECRET = 'host-secret-'.padEnd(40, 'x');
const cleanup: (() => Promise<void> | void)[] = [];
after(async () => {
	for (const fn of cleanup.reverse()) {
		await fn();
	}
});

interface Rig {
	readonly auth: AuthService;
	readonly key: Buffer;
	readonly states: RelayState[];
	readonly relayFrames: string[]; // what the PC sent to the relay
	connected(): Promise<RelaySide>;
	stop(): Promise<void>;
}

async function rig(options: { allowV1?: boolean; limit?: number; handshakeMs?: number; refuse?: boolean } = {}): Promise<Rig> {
	const base = mkdtempSync(join(tmpdir(), 'relay-test-'));
	const manager = new SessionManager({ allowedRoots: [base], launch: () => fakePiSpec(), logLimit: 100, sessionsDir: join(base, 's') });
	const auth = new AuthService({ store: new DeviceStore(join(base, 'devices.json')), throttle: new FailureThrottle(options.limit ?? 1000) });
	const server: BridgeServer = await startBridgeServer({ host: '127.0.0.1', port: 0, manager, auth });
	const relay = new WebSocketServer({
		host: '127.0.0.1',
		port: 0,
		verifyClient: (info: { req: { headers: Record<string, string | string[] | undefined>; url?: string } }) => !options.refuse && info.req.headers['authorization'] === `Bearer ${SECRET}` && info.req.url === `/v1/host/${ROOM}`,
	});
	await new Promise<void>(resolve => relay.once('listening', () => resolve()));
	const key = newRelayKey();
	const states: RelayState[] = [];
	const relayFrames: string[] = [];
	let waiting: ((ws: RelaySide) => void) | undefined;
	let current: RelaySide | undefined;
	relay.on('connection', ws => {
		current = ws;
		ws.on('message', data => relayFrames.push(data.toString()));
		waiting?.(ws);
	});
	const client = startRelayClient({
		host: `127.0.0.1:${(relay.address() as AddressInfo).port}`,
		room: ROOM,
		hostSecret: SECRET,
		key,
		allowV1: options.allowV1,
		accept: server.accept,
		onState: state => states.push(state),
		handshakeMs: options.handshakeMs,
		retryMinMs: 20,
	});
	const stop = async () => {
		client.close();
		manager.closeAll();
		await server.close();
		relay.close();
		try {
			rmSync(base, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
		} catch { /* a leftover temp folder is harmless */ }
	};
	cleanup.push(stop);
	return {
		auth, key, states, relayFrames, stop,
		connected: () => current ? Promise.resolve(current) : new Promise(resolve => { waiting = resolve; }),
	};
}

const next = (frames: string[], from: number): Promise<string> => new Promise((resolve, reject) => {
	const started = Date.now();
	const tick = () => {
		if (frames.length > from) {
			return resolve(frames[from]);
		}
		if (Date.now() - started > 3000) {
			return reject(new Error('no frame arrived'));
		}
		setTimeout(tick, 10);
	};
	tick();
});

/** A phone as the relay would present it: speaks `o:`/`m:` to the PC and seals like the app does. */
async function phone(r: Rig, ws: RelaySide, client: string, v2: boolean, key = r.key) {
	const nonce = randomBytes(16);
	const eph = v2 ? createEphemeral() : undefined;
	const start = r.relayFrames.length;
	ws.send(`o:${client}`);
	ws.send(`m:${client}:H1.${nonce.toString('base64url')}${eph ? '.' + eph.publicKey.toString('base64url') : ''}`);
	const h2 = (await next(r.relayFrames, start)).split(':').slice(2).join(':').split('.');
	assert.equal(h2[0], 'H2');
	const hostNonce = Buffer.from(h2[1], 'base64url');
	const shared = eph && h2[2] ? eph.agree(Buffer.from(h2[2], 'base64url')) : undefined;
	const keys = deriveRelayKeys(key, nonce, hostNonce, shared);
	const seal = new RelaySealer(keys.phoneToHost, ROOM);
	const open = new RelayOpener(keys.hostToPhone, ROOM);
	let seen = start + 1;
	return {
		send: (message: object) => ws.send(`m:${client}:E.${seal.seal(JSON.stringify(message))}`),
		async receive(): Promise<Record<string, unknown>> {
			const frame = await next(r.relayFrames, seen++);
			assert.ok(frame.startsWith(`m:${client}:E.`), frame.slice(0, 30));
			return JSON.parse(open.open(frame.slice(`m:${client}:E.`.length)).toString('utf8'));
		},
	};
}

test('a phone pairs through the relay with a fresh key (v2) and talks over the same protocol', async () => {
	const r = await rig();
	const ws = await r.connected();
	const p = await phone(r, ws, 'ph1', true);
	assert.deepEqual(await p.receive(), { type: 'hello', protocol: 1 });
	p.send({ type: 'pair', code: r.auth.codes.issue().code, deviceName: 'Pixel' });
	const paired = await p.receive();
	assert.equal(paired['type'], 'paired');
	p.send({ type: 'list_sessions' });
	assert.equal((await p.receive())['type'], 'sessions');
});

test('v1 phones still connect, and can be turned away', async () => {
	const r = await rig();
	const p = await phone(r, await r.connected(), 'ph1', false);
	assert.equal((await p.receive())['type'], 'hello');
	const strict = await rig({ allowV1: false });
	const ws = await strict.connected();
	const start = strict.relayFrames.length;
	ws.send('o:ph1');
	ws.send(`m:ph1:H1.${randomBytes(16).toString('base64url')}`);
	assert.equal(await next(strict.relayFrames, start), 'c:ph1');
});

test('a phone that holds the wrong key, or sends junk, is dropped', async () => {
	const r = await rig();
	const ws = await r.connected();
	const wrong = await phone(r, ws, 'ph1', true, randomBytes(32));
	let start = r.relayFrames.length;
	wrong.send({ type: 'pair', code: 'x', deviceName: 'x' });
	assert.equal(await next(r.relayFrames, start), 'c:ph1');
	const good = await phone(r, ws, 'ph2', true);
	await good.receive();
	start = r.relayFrames.length;
	ws.send(`m:ph2:E.${'A'.repeat(40)}`);
	assert.equal(await next(r.relayFrames, start), 'c:ph2');
});

test('failed pairing codes count per room, not per phone', async () => {
	const r = await rig({ limit: 2 });
	const ws = await r.connected();
	for (const client of ['pa', 'pb']) {
		const p = await phone(r, ws, client, true);
		await p.receive();
		p.send({ type: 'pair', code: 'WRONGCODE1', deviceName: 'x' });
		assert.equal((await p.receive())['type'], 'error');
	}
	const third = await phone(r, ws, 'pc', true);
	await third.receive();
	third.send({ type: 'pair', code: r.auth.codes.issue().code, deviceName: 'x' });
	const answer = await third.receive();
	assert.match(String(answer['message']), /too many failed attempts/);
});

test('a second hello, or no hello in time, ends the connection', async () => {
	const r = await rig({ handshakeMs: 100 });
	const ws = await r.connected();
	await phone(r, ws, 'ph1', true);
	const start = r.relayFrames.length;
	ws.send(`m:ph1:H1.${randomBytes(16).toString('base64url')}`);
	assert.equal(await next(r.relayFrames, start), 'c:ph1');
	ws.send('o:ph2');
	assert.equal(await next(r.relayFrames, start + 1), 'c:ph2');
});

test('a relay that says the room belongs to someone else is not retried', async () => {
	const r = await rig({ refuse: true });
	await new Promise(resolve => setTimeout(resolve, 300));
	assert.ok(r.states.includes('taken'), r.states.join());
	assert.equal(r.states.filter(s => s === 'connecting').length, 1);
});
