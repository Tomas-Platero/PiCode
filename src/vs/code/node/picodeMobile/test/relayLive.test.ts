/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import WebSocket from 'ws';
import { AuthService, DeviceStore } from '../auth.js';
import { startRelayClient } from '../relayClient.js';
import { RelayOpener, RelaySealer, createEphemeral, deriveRelayKeys, newRelayKey } from '../relayCrypto.js';
import { startBridgeServer } from '../server.js';
import { SessionManager } from '../sessionManager.js';
import { fakePiSpec } from './fakePiSpec.js';

/**
 * Against a real relay (`npx wrangler dev --local` in PiCode-mobile/relay). Skipped unless
 * `PICODE_RELAY_LIVE_HOST` names it, e.g. `127.0.0.1:8798`.
 */
const host = process.env['PICODE_RELAY_LIVE_HOST'];

test('a phone pairs and chats through the real relay, with a fresh key', { skip: host === undefined }, async () => {
	const base = mkdtempSync(join(tmpdir(), 'relay-live-'));
	const room = randomBytes(24).toString('base64url');
	const hostSecret = randomBytes(32).toString('base64url');
	const key = newRelayKey();
	const manager = new SessionManager({ allowedRoots: [base], launch: () => fakePiSpec(), logLimit: 100, sessionsDir: join(base, 's') });
	const auth = new AuthService({ store: new DeviceStore(join(base, 'devices.json')) });
	const server = await startBridgeServer({ host: '127.0.0.1', port: 0, manager, auth });
	const states: string[] = [];
	const client = startRelayClient({ host: host!, room, hostSecret, key, accept: server.accept, onState: state => states.push(state) });
	try {
		for (let i = 0; i < 100 && !states.includes('connected'); i++) {
			await new Promise(resolve => setTimeout(resolve, 50));
		}
		assert.ok(states.includes('connected'), states.join());
		const ws = new WebSocket(`${/^(127\.0\.0\.1|localhost)/.test(host!) ? "ws" : "wss"}://${host}/v1/phone/${room}`);
		const received: string[] = [];
		ws.on('message', data => received.push(data.toString()));
		await new Promise<void>((resolve, reject) => { ws.once('open', () => resolve()); ws.once('error', reject); });
		const nonce = randomBytes(16);
		const ephemeral = createEphemeral();
		ws.send(`H1.${nonce.toString('base64url')}.${ephemeral.publicKey.toString('base64url')}`);
		const wait = async (count: number) => { for (let i = 0; i < 200 && received.length < count; i++) { await new Promise(resolve => setTimeout(resolve, 20)); } assert.ok(received.length >= count, `frame ${count}`); };
		await wait(1);
		const [tag, hostNonce, hostEphemeral] = received[0].split('.');
		assert.equal(tag, 'H2');
		const keys = deriveRelayKeys(key, nonce, Buffer.from(hostNonce, 'base64url'), ephemeral.agree(Buffer.from(hostEphemeral, 'base64url')));
		const seal = new RelaySealer(keys.phoneToHost, room);
		const open = new RelayOpener(keys.hostToPhone, room);
		let index = 1;
		const receive = async () => { await wait(index + 1); const frame = received[index++]; assert.ok(frame.startsWith('E.')); return JSON.parse(open.open(frame.slice(2)).toString('utf8')) as Record<string, unknown>; };
		assert.equal((await receive())['type'], 'hello');
		ws.send(`E.${seal.seal(JSON.stringify({ type: 'pair', code: auth.codes.issue().code, deviceName: 'Live' }))}`);
		assert.equal((await receive())['type'], 'paired');
		ws.close();
	} finally {
		client.close();
		manager.closeAll();
		await server.close();
		try { rmSync(base, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch { /* harmless */ }
	}
});
