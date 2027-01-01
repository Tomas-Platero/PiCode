/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
import { AuthService, DeviceStore, FailureThrottle } from '../auth.js';
import { type IssuesCall, parseConnectorsSnapshot } from '../connectors.js';
import { startBridgeServer, type BridgeServer } from '../server.js';
import { SessionManager } from '../sessionManager.js';
import type { MobileSharedSettings } from '../sharedSettings.js';
import { emptyBoard, type MobileTaskBoard } from '../tasks.js';
import { loadOrCreateTlsIdentity } from '../tls.js';
import { fakePiSpec } from './fakePiSpec.js';


let base: string;
let root: string;
let outside: string;
let storedA = '';
let manager: SessionManager;
let auth: AuthService;
let server: BridgeServer;

let lastLaunch: { cwd: string; resumeId?: string; model?: { provider: string; modelId: string }; thinking?: string } | undefined;
let fakeSessionFile = '';
const launch = (context: { cwd: string; resumeId?: string; model?: { provider: string; modelId: string }; thinking?: string }) => {
	lastLaunch = context;
	return fakePiSpec(fakeSessionFile.length > 0 ? ['--session-file', fakeSessionFile] : []);
};
const forwardedPrompts: { file: string; message: string }[] = [];
let acceptForwarded = false;
const forwardedPlans: { file: string; on: boolean }[] = [];
let acceptPlanForward = false;
const enhancedDrafts: string[] = [];
const chatCalls: { file: string; call: unknown }[] = [];
let chatAnswer: unknown;
let planFlagDir = '';
let uploadsDir = '';

before(async () => {
	base = mkdtempSync(join(tmpdir(), 'bridge-test-'));
	fakeSessionFile = join(base, 'phone-session.jsonl');
	root = join(base, 'allowed');
	outside = join(base, 'outside');
	mkdirSync(join(root, 'proj'), { recursive: true });
	mkdirSync(outside);
	const sessionsDir = join(base, 'pi-sessions');
	mkdirSync(join(sessionsDir, 'x'), { recursive: true });
	const seed = (file: string, id: string, cwd: string, ask: string) =>
		writeFileSync(
			join(sessionsDir, 'x', file),
			[{ type: 'session', id, timestamp: '2026-01-01T00:00:00Z', cwd }, { type: 'message', message: { role: 'user', content: ask } }].map((r) => JSON.stringify(r)).join("\n") + "\n",
		);
	seed('a.jsonl', '11111111-aaaa', join(root, 'proj'), 'old question');
	storedA = join(sessionsDir, 'x', 'a.jsonl');
	seed('b.jsonl', '22222222-bbbb', outside, 'secret question');
	planFlagDir = join(base, 'plan-flags');
	uploadsDir = join(base, 'uploads');
	manager = new SessionManager({
		allowedRoots: [root],
		launch,
		logLimit: 100,
		sessionsDir,
		mirrorPollMs: 25,
		planFlagDir,
		forwardPrompt: async (file, message) => {
			forwardedPrompts.push({ file, message });
			return acceptForwarded;
		},
		forwardPlanMode: async (file, on) => {
			forwardedPlans.push({ file, on });
			return acceptPlanForward;
		},
		askEditorChat: async (file, call) => {
			chatCalls.push({ file, call });
			return chatAnswer;
		},
	});
	auth = new AuthService({
		store: new DeviceStore(join(base, 'devices.json')),
		// generous: every test client connects from 127.0.0.1
		throttle: new FailureThrottle(1000),
	});
	server = await startBridgeServer({
		host: '127.0.0.1',
		port: 0,
		manager,
		auth,
		uploadsDir,
		onEnhance: async (_session, draft) => {
			enhancedDrafts.push(draft);
			return draft === 'nothing' ? '' : `Clear: ${draft}`;
		},
		authDeadlineMs: 400,
		revalidateMs: 50,
	});
});

after(async () => {
	manager.closeAll();
	await server.close();
	// Windows keeps the folder locked until the fake pi children (cwd = root) finish exiting.
	try {
		rmSync(base, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
	} catch {
		// leftover temp dir is harmless; do not fail the suite on cleanup
	}
});

type Msg = Record<string, any>;

interface ClientOptions {
	port?: number;
	scheme?: 'ws' | 'wss';
	wsOptions?: WebSocket.ClientOptions;
	/** Skip the automatic pairing so a test can exercise authentication itself. */
	raw?: boolean;
	authService?: AuthService;
}

async function connect(options: ClientOptions = {}) {
	const ws = new WebSocket(`${options.scheme ?? "ws"}://127.0.0.1:${options.port ?? server.port}`, options.wsOptions);
	const messages: Msg[] = [];
	const closed = new Promise<{ code: number }>((resolve) => ws.on('close', (code) => resolve({ code })));
	ws.on('message', (data) => messages.push(JSON.parse(data.toString())));
	await new Promise<void>((resolve, reject) => {
		ws.once('open', resolve);
		ws.once('error', reject);
	});
	const send = (message: Msg) => ws.send(JSON.stringify(message));
	const waitFor = async (predicate: (m: Msg) => boolean, ms = 5000): Promise<Msg> => {
		const deadline = Date.now() + ms;
		for (;;) {
			const found = messages.find(predicate);
			if (found) return found;
			if (Date.now() > deadline) throw new Error(`timed out; got ${JSON.stringify(messages.map((m) => m.type))}`);
			await new Promise((r) => setTimeout(r, 10));
		}
	};
	const client = { ws, messages, send, waitFor, closed, deviceId: '', token: '' };
	if (!options.raw) {
		const service = options.authService ?? auth;
		send({ type: 'pair', code: service.codes.issue().code, deviceName: 'test-phone' });
		const paired = await waitFor((m) => m.type === 'paired');
		client.deviceId = paired.deviceId;
		client.token = paired.token;
		messages.length = 0;
	}
	return client;
}

const isDelta = (text: string) => (m: Msg) =>
	m.type === 'event' && m.event.assistantMessageEvent?.delta === text;

test('greets with the protocol version', async () => {
	const c = await connect({ raw: true });
	const hello = await c.waitFor((m) => m.type === 'hello');
	assert.equal(hello.protocol, 1);
	c.ws.close();
});

test('create_session auto-attaches and replays startup events from seq 1', async () => {
	const c = await connect();
	c.send({ type: 'create_session', cwd: join(root, 'proj'), name: 'demo' });
	const created = await c.waitFor((m) => m.type === 'session_created');
	assert.equal(created.session.name, 'demo');
	const attached = await c.waitFor((m) => m.type === 'attached');
	assert.equal(attached.gap, false);
	const first = await c.waitFor((m) => m.type === 'event');
	assert.equal(first.seq, 1);
	assert.equal(first.event.method, 'setStatus');
	c.ws.close();
});

test('full approval flow: prompt -> ui request -> confirm -> reply -> settled', async () => {
	const c = await connect();
	c.send({ type: 'create_session' });
	const { session } = await c.waitFor((m) => m.type === 'session_created');

	c.send({ type: 'command', sessionId: session.sessionId, id: 'c1', command: { type: 'prompt', message: 'rm -rf x' } });
	const response = await c.waitFor((m) => m.type === 'response' && m.id === 'c1');
	assert.equal(response.response.success, true);
	assert.equal(response.response.data.disposition, 'started');

	const ui = await c.waitFor((m) => m.type === 'event' && m.event.type === 'extension_ui_request' && m.event.method === 'confirm');
	assert.equal(ui.event.title, 'Allow dangerous command?');

	c.send({ type: 'ui_response', sessionId: session.sessionId, response: { id: ui.event.id, confirmed: true } });
	await c.waitFor(isDelta('approved'));
	await c.waitFor((m) => m.type === 'event' && m.event.type === 'agent_settled');
	c.ws.close();
});

test('a denied approval reaches pi as confirmed:false', async () => {
	const c = await connect();
	c.send({ type: 'create_session' });
	const { session } = await c.waitFor((m) => m.type === 'session_created');
	c.send({ type: 'command', sessionId: session.sessionId, command: { type: 'prompt', message: 'x' } });
	const ui = await c.waitFor((m) => m.type === 'event' && m.event.method === 'confirm');
	c.send({ type: 'ui_response', sessionId: session.sessionId, response: { id: ui.event.id, confirmed: false } });
	await c.waitFor(isDelta('denied'));
	c.ws.close();
});

test('rejects commands outside the allowlist without forwarding them', async () => {
	const c = await connect();
	c.send({ type: 'create_session' });
	const { session } = await c.waitFor((m) => m.type === 'session_created');
	c.send({ type: 'command', sessionId: session.sessionId, id: 'b1', command: { type: 'bash', command: 'whoami' } });
	const error = await c.waitFor((m) => m.type === 'error' && m.id === 'b1');
	assert.match(error.message, /not allowed/);
	c.ws.close();
});

test('rejects a cwd outside the folder allowlist, including path traversal', async () => {
	const c = await connect();
	c.send({ type: 'create_session', cwd: outside });
	assert.match((await c.waitFor((m) => m.type === 'error')).message, /allowlist/);
	c.messages.length = 0;
	c.send({ type: 'create_session', cwd: join(root, 'proj', '..', '..', 'outside') });
	assert.match((await c.waitFor((m) => m.type === 'error')).message, /allowlist/);
	c.ws.close();
});

test('rejects malformed messages', async () => {
	const c = await connect();
	c.ws.send('not json');
	assert.match((await c.waitFor((m) => m.type === 'error')).message, /invalid JSON/);
	c.messages.length = 0;
	c.send({ type: 'attach' });
	assert.match((await c.waitFor((m) => m.type === 'error')).message, /sessionId/);
	c.ws.close();
});

test("a reconnecting client resumes with `since` and gets only what it missed", async () => {
	const a = await connect();
	a.send({ type: 'create_session' });
	const { session } = await a.waitFor((m) => m.type === 'session_created');
	a.send({ type: 'command', sessionId: session.sessionId, command: { type: 'prompt', message: 'x' } });
	const ui = await a.waitFor((m) => m.type === 'event' && m.event.method === 'confirm');
	const lastSeen = ui.seq;
	a.ws.close(); // phone drops

	// the same device comes back on a new connection using its stored token
	const b = await connect({ raw: true });
	b.send({ type: 'auth', deviceId: a.deviceId, token: a.token });
	await b.waitFor((m) => m.type === 'authed');
	b.send({ type: 'attach', sessionId: session.sessionId, since: lastSeen });
	const attached = await b.waitFor((m) => m.type === 'attached');
	assert.equal(attached.gap, false);
	b.send({ type: 'ui_response', sessionId: session.sessionId, response: { id: ui.event.id, confirmed: true } });
	await b.waitFor(isDelta('approved'));
	const seqs = b.messages.filter((m) => m.type === 'event').map((m) => m.seq);
	assert.ok(seqs.every((s) => s > lastSeen), `unexpected replay of seen events: ${seqs}`);
	assert.deepEqual(seqs, [...seqs].sort((x, y) => x - y));
	b.ws.close();
});

test('close_session stops the process and removes the session', async () => {
	const c = await connect();
	c.send({ type: 'create_session' });
	const { session } = await c.waitFor((m) => m.type === 'session_created');
	c.send({ type: 'close_session', sessionId: session.sessionId });
	await c.waitFor((m) => m.type === 'session_closed');
	c.send({ type: 'attach', sessionId: session.sessionId });
	assert.match((await c.waitFor((m) => m.type === 'error')).message, /unknown session/);
	c.ws.close();
});

// ---- authentication ----

test('an unauthenticated client cannot do anything and is disconnected', async () => {
	const c = await connect({ raw: true });
	c.send({ type: 'list_sessions' });
	assert.match((await c.waitFor((m) => m.type === 'error')).message, /authentication required/);
	assert.equal((await c.closed).code, 4401);
});

test('a connection that never authenticates is closed after the deadline', async () => {
	const c = await connect({ raw: true });
	assert.equal((await c.closed).code, 4401);
});

test('a wrong pairing code is refused and closes the connection', async () => {
	const c = await connect({ raw: true });
	auth.codes.issue();
	c.send({ type: 'pair', code: 'WRONGCODE1', deviceName: 'x' });
	assert.match((await c.waitFor((m) => m.type === 'error')).message, /invalid credentials/);
	assert.equal((await c.closed).code, 4401);
});

test('a pairing code cannot be used twice', async () => {
	const { code } = auth.codes.issue();
	const first = await connect({ raw: true });
	first.send({ type: 'pair', code, deviceName: 'one' });
	await first.waitFor((m) => m.type === 'paired');

	const second = await connect({ raw: true });
	second.send({ type: 'pair', code, deviceName: 'two' });
	assert.match((await second.waitFor((m) => m.type === 'error')).message, /invalid credentials/);
	first.ws.close();
});

test('a bad device token is refused', async () => {
	const paired = await connect();
	const c = await connect({ raw: true });
	c.send({ type: 'auth', deviceId: paired.deviceId, token: 'not-the-token' });
	assert.match((await c.waitFor((m) => m.type === 'error')).message, /invalid credentials/);
	assert.equal((await c.closed).code, 4401);
	paired.ws.close();
});

test('revoking a device closes its live connection and blocks re-auth', async () => {
	const c = await connect();
	assert.equal(auth.store.revoke(c.deviceId), true);
	assert.equal((await c.closed).code, 4403);

	const again = await connect({ raw: true });
	again.send({ type: 'auth', deviceId: c.deviceId, token: c.token });
	assert.match((await again.waitFor((m) => m.type === 'error')).message, /invalid credentials/);
});

test('repeated failures from one address are throttled', async () => {
	const strict = new AuthService({
		store: new DeviceStore(join(base, 'strict-devices.json')),
		throttle: new FailureThrottle(3),
	});
	const strictServer = await startBridgeServer({ host: '127.0.0.1', port: 0, manager, auth: strict });
	try {
		for (let i = 0; i < 3; i++) {
			const c = await connect({ port: strictServer.port, raw: true });
			c.send({ type: 'pair', code: 'BADCODE', deviceName: 'x' });
			await c.closed;
		}
		const c = await connect({ port: strictServer.port, raw: true });
		c.send({ type: 'pair', code: strict.codes.issue().code, deviceName: 'x' });
		assert.match((await c.waitFor((m) => m.type === 'error')).message, /too many failed attempts/);
	} finally {
		await strictServer.close();
	}
});

// ---- TLS with certificate pinning ----

test('WSS: a client pinning the bridge certificate connects; a different pin is refused', async () => {
	const identity = await loadOrCreateTlsIdentity(join(base, 'tls'));
	const tlsAuth = new AuthService({ store: new DeviceStore(join(base, 'tls-devices.json')) });
	const tlsServer = await startBridgeServer({
		host: '127.0.0.1',
		port: 0,
		manager,
		auth: tlsAuth,
		tls: { key: identity.key, cert: identity.cert },
	});
	try {
		assert.match(identity.fingerprint, /^[0-9a-f]{64}$/);
		// Trust exactly this certificate (the QR delivers its fingerprint); the hostname is irrelevant.
		const pinned = { ca: identity.cert, checkServerIdentity: (() => undefined) as never };
		const ok = await connect({ port: tlsServer.port, scheme: 'wss', wsOptions: pinned, authService: tlsAuth });
		ok.send({ type: 'list_sessions' });
		await ok.waitFor((m) => m.type === 'sessions');
		ok.ws.close();

		const other = await loadOrCreateTlsIdentity(join(base, 'tls-other'));
		assert.notEqual(other.fingerprint, identity.fingerprint);
		await assert.rejects(
			connect({
				port: tlsServer.port,
				scheme: 'wss',
				wsOptions: { ca: other.cert, checkServerIdentity: (() => undefined) as never },
				raw: true,
			}),
		);
	} finally {
		await tlsServer.close();
	}
});

// ---- lifecycle: the phone must always be able to learn what happened to a session ----

test('session info tracks running state and every device hears about changes', async () => {
	const a = await connect();
	const b = await connect();
	a.send({ type: 'create_session' });
	const { session } = await a.waitFor((m) => m.type === 'session_created');
	assert.equal(session.running, false);
	assert.equal(typeof session.lastActivity, 'number');

	a.send({ type: 'command', sessionId: session.sessionId, command: { type: 'prompt', message: 'x' } });
	// b never attached, yet is told the session started running...
	await b.waitFor((m) => m.type === 'session_updated' && m.session.sessionId === session.sessionId && m.session.running === true);
	const ui = await a.waitFor((m) => m.type === 'event' && m.event.method === 'confirm');
	a.send({ type: 'ui_response', sessionId: session.sessionId, response: { id: ui.event.id, confirmed: true } });
	// ...and that it settled.
	// (the chat is also given its phone name before the prompt runs: that update is not the one to wait for)
	const startedAt = b.messages.findIndex((m) => m.type === 'session_updated' && m.session.sessionId === session.sessionId && m.session.running === true);
	await b.waitFor((m) => m.type === 'session_updated' && m.session.sessionId === session.sessionId && m.session.running === false && b.messages.indexOf(m) > startedAt);

	b.send({ type: 'list_sessions' });
	const list = await b.waitFor((m) => m.type === 'sessions');
	assert.equal(list.sessions.find((s: Msg) => s.sessionId === session.sessionId).running, false);
	a.ws.close();
	b.ws.close();
});

test('when pi dies, attached and unattached devices both learn the session ended', async () => {
	const a = await connect();
	const b = await connect();
	a.send({ type: 'create_session' });
	const { session } = await a.waitFor((m) => m.type === 'session_created');

	manager.get(session.sessionId)!.proc.write({ type: 'crash' }); // fake pi exits with code 3

	const exitEvent = await a.waitFor((m) => m.type === 'event' && m.event.type === 'bridge_session_exit');
	assert.equal(exitEvent.event.code, 3);
	const update = await b.waitFor((m) => m.type === 'session_updated' && m.session.exited === true);
	assert.equal(update.session.sessionId, session.sessionId);
	assert.equal(update.session.running, false);
	a.ws.close();
	b.ws.close();
});

test('closing a session tells every device, not only the one that asked', async () => {
	const a = await connect();
	const b = await connect();
	a.send({ type: 'create_session' });
	const { session } = await a.waitFor((m) => m.type === 'session_created');
	a.send({ type: 'close_session', sessionId: session.sessionId });
	await a.waitFor((m) => m.type === 'session_closed' && m.sessionId === session.sessionId);
	await b.waitFor((m) => m.type === 'session_closed' && m.sessionId === session.sessionId);
	a.ws.close();
	b.ws.close();
});

test('an answered approval is announced so other phones dismiss their dialog', async () => {
	const a = await connect();
	const b = await connect();
	a.send({ type: 'create_session' });
	const { session } = await a.waitFor((m) => m.type === 'session_created');
	b.send({ type: 'attach', sessionId: session.sessionId });
	await b.waitFor((m) => m.type === 'attached');

	a.send({ type: 'command', sessionId: session.sessionId, command: { type: 'prompt', message: 'x' } });
	const ui = await b.waitFor((m) => m.type === 'event' && m.event.method === 'confirm');
	a.send({ type: 'ui_response', sessionId: session.sessionId, response: { id: ui.event.id, confirmed: false } });

	const resolved = await b.waitFor((m) => m.type === 'event' && m.event.type === 'bridge_approval_resolved');
	assert.equal(resolved.event.id, ui.event.id);
	a.ws.close();
	b.ws.close();
});

test('a graceful shutdown announces itself and closes with 1001', async () => {
	const local = new SessionManager({ allowedRoots: [root], launch, sessionsDir: join(base, 'no-sessions') });
	const localAuth = new AuthService({ store: new DeviceStore(join(base, 'closing-devices.json')) });
	const closing = await startBridgeServer({ host: '127.0.0.1', port: 0, manager: local, auth: localAuth });
	const c = await connect({ port: closing.port, authService: localAuth });
	await closing.close();
	assert.ok(c.messages.some((m) => m.type === 'server_closing'), 'the phone is told before the socket drops');
	assert.equal((await c.closed).code, 1001);
	local.closeAll();
});

test('a device that stops answering pings is dropped by the server', async () => {
	const local = new SessionManager({ allowedRoots: [root], launch, sessionsDir: join(base, 'no-sessions') });
	const localAuth = new AuthService({ store: new DeviceStore(join(base, 'heartbeat-devices.json')) });
	const hb = await startBridgeServer({ host: '127.0.0.1', port: 0, manager: local, auth: localAuth, heartbeatMs: 40 });
	try {
		const c = await connect({ port: hb.port, authService: localAuth, wsOptions: { autoPong: false } });
		const { code } = await Promise.race([
			c.closed,
			new Promise<{ code: number }>((_, reject) => setTimeout(() => reject(new Error('never dropped')), 3000)),
		]);
		assert.ok(code === 1006 || code === 1005 || code === 1000, `closed with ${code}`);
	} finally {
		await hb.close();
		local.closeAll();
	}
});

test('a device that does answer pings stays connected', async () => {
	const local = new SessionManager({ allowedRoots: [root], launch, sessionsDir: join(base, 'no-sessions') });
	const localAuth = new AuthService({ store: new DeviceStore(join(base, 'heartbeat2-devices.json')) });
	const hb = await startBridgeServer({ host: '127.0.0.1', port: 0, manager: local, auth: localAuth, heartbeatMs: 40 });
	try {
		const c = await connect({ port: hb.port, authService: localAuth });
		await new Promise((r) => setTimeout(r, 300)); // several heartbeat rounds
		assert.equal(c.ws.readyState, WebSocket.OPEN);
		c.ws.close();
	} finally {
		await hb.close();
		local.closeAll();
	}
});

test('list_folders starts at the allowed roots and never leaves them', async () => {
	const c = await connect();
	c.send({ type: 'list_folders' });
	const top = await c.waitFor((m) => m.type === 'folders');
	assert.equal(top.path, null);
	assert.equal(top.folders.length, 1);
	assert.equal(top.folders[0].name, 'allowed');

	c.messages.length = 0;
	c.send({ type: 'list_folders', path: top.folders[0].path });
	const inside = await c.waitFor((m) => m.type === 'folders');
	assert.deepEqual(inside.folders.map((f: Msg) => f.name), ['proj']);
	assert.equal(inside.parent, null, "the root's parent is the list of roots");

	c.messages.length = 0;
	c.send({ type: 'list_folders', path: outside });
	assert.match((await c.waitFor((m) => m.type === 'error')).message, /allowlist/);
	c.messages.length = 0;
	c.send({ type: 'list_folders', path: join(root, '..') });
	assert.match((await c.waitFor((m) => m.type === 'error')).message, /allowlist/);
	c.ws.close();
});

test('list_history returns stored sessions of allowed folders only', async () => {
	const c = await connect();
	c.send({ type: 'list_history' });
	const history = await c.waitFor((m) => m.type === 'history');
	assert.deepEqual(history.items.map((i: Msg) => i.id), ['11111111-aaaa']);
	assert.equal(history.items[0].title, 'old question');
	c.ws.close();
});

test('create_session can resume a stored session, in the folder it belongs to', async () => {
	const c = await connect();
	c.send({ type: 'create_session', resumeId: '11111111-aaaa', cwd: root });
	await c.waitFor((m) => m.type === 'session_created');
	assert.equal(lastLaunch?.resumeId, '11111111-aaaa');
	assert.equal(lastLaunch?.cwd, (await import('node:fs')).realpathSync(join(root, 'proj')));
	c.ws.close();
});

test('resuming refuses unknown ids, ids of other folders and anything that is not a plain id', async () => {
	for (const resumeId of ['22222222-bbbb', '99999999-zzzz', '../../etc/passwd', 'a;b']) {
		const c = await connect();
		lastLaunch = undefined;
		c.send({ type: 'create_session', resumeId });
		await c.waitFor((m) => m.type === 'error');
		assert.equal(lastLaunch, undefined, `must not launch pi for ${resumeId}`);
		c.ws.close();
	}
});

test('get_home and list_projects answer a paired phone with its folders and nothing else', async () => {
	const c = await connect();
	c.send({ type: 'get_home' });
	const home = await c.waitFor((m) => m.type === 'home');
	assert.ok(Array.isArray(home.projects) && home.projects.length >= 1);
	assert.deepEqual(home.recent.map((i: Msg) => i.id), ['11111111-aaaa']);
	assert.equal(typeof home.running, 'number');
	assert.ok(!JSON.stringify(home).includes('.jsonl'), 'no transcript path reaches the phone');
	c.send({ type: 'list_projects' });
	const projects = await c.waitFor((m) => m.type === 'projects');
	assert.ok(projects.projects.every((p: Msg) => typeof p.name === 'string' && typeof p.sessions === 'number'));
	c.send({ type: 'get_artifact', id: '../../secret' });
	const refused = await c.waitFor((m) => m.type === 'error');
	assert.match(refused.message, /not available/);
	c.send({ type: 'get_performance' });
	const perf = await c.waitFor((m) => m.type === 'performance');
	assert.ok(perf.cpuPercent >= 0 && perf.cpuPercent <= 100 && perf.cores > 0);
	assert.ok(perf.memory.total > 0 && perf.memory.used > 0 && perf.memory.used <= perf.memory.total);
	assert.ok(perf.picode === undefined || (perf.picode.memory > 0 && perf.picode.processes > 0));
	assert.deepEqual(Object.keys(perf).filter((k) => !['type', 'at', 'cpuPercent', 'cores', 'memory', 'picode', 'uptimeSec'].includes(k)), [], 'only plain numbers leave the computer');
	c.send({ type: 'get_processes' });
	const programs = await c.waitFor((m) => m.type === 'processes');
	assert.ok(Array.isArray(programs.items) && typeof programs.available === 'boolean');
	assert.ok(programs.items.every((p: Msg) => typeof p.pid === 'number' && typeof p.label === 'string' && !('commandLine' in p)));
	c.send({ type: 'get_memory' });
	const memory = await c.waitFor((m) => m.type === 'memory');
	assert.ok(memory.state === 'ready' || memory.state === 'stopped');
	c.send({ type: 'get_memory_item', id: 999999999 });
	const noMemory = await c.waitFor((m) => m.type === 'error' && /memory/.test(m.message));
	assert.match(noMemory.message, /not available/);
	c.ws.close();
});

test('an unauthenticated client gets no home, projects or artifacts', async () => {
	const c = await connect({ raw: true });
	c.send({ type: 'get_home' });
	c.send({ type: 'get_performance' });
	c.send({ type: 'get_memory' });
	c.send({ type: 'get_processes' });
	const closed = await c.closed;
	assert.ok(closed.code >= 4000 || closed.code === 1008, `closed with ${closed.code}`);
	assert.ok(!c.messages.some((m) => m.type === 'home' || m.type === 'performance' || m.type === 'memory' || m.type === 'processes'));
});

test('a conversation open in PiCode is mirrored read-only on the phone', async () => {
	manager.closeAll();
	manager.setHeld([storedA.toUpperCase().replace(/\\/g, '/')]); // another spelling of the same file
	const c = await connect();
	lastLaunch = undefined;
	c.send({ type: 'create_session', resumeId: '11111111-aaaa', cwd: root });
	const { session } = await c.waitFor((m) => m.type === 'session_created');
	assert.equal(session.name, 'old question');
	assert.equal(session.running, false);
	assert.equal(session.owner, 'editor');
	assert.equal(lastLaunch, undefined, 'a mirror never starts pi');
	const attached = await c.waitFor((m) => m.type === 'attached');
	assert.equal(attached.gap, false);
	assert.equal(attached.owner, 'editor');

	c.send({ type: 'command', sessionId: session.sessionId, id: 'h1', command: { type: 'get_messages' } });
	const history = await c.waitFor((m) => m.type === 'response' && m.id === 'h1');
	assert.equal(history.response.success, true);
	assert.deepEqual(history.response.data.messages.map((m: Msg) => m.role), ['user']);
	assert.equal(history.response.data.messages[0].content, 'old question');

	acceptForwarded = false;
	c.send({ type: 'command', sessionId: session.sessionId, id: 'p1', command: { type: 'prompt', message: 'hello' } });
	const refused = await c.waitFor((m) => m.type === 'response' && m.id === 'p1');
	assert.equal(refused.response.success, false);
	assert.match(refused.response.error, /Could not hand/);
	const notice = await c.waitFor((m) => m.type === 'event' && m.event.type === 'message_end' && m.event.message?.stopReason === 'error');
	assert.match(notice.event.message.errorMessage, /Could not hand/);
	assert.deepEqual(forwardedPrompts, [{ file: storedA, message: 'hello' }]);

	// When the PiCode chat takes the message, the phone is told it was accepted and the editor writes the answer.
	acceptForwarded = true;
	c.messages.length = 0;
	c.send({ type: 'command', sessionId: session.sessionId, id: 'p2', command: { type: 'prompt', message: 'from the phone' } });
	const accepted = await c.waitFor((m) => m.type === 'response' && m.id === 'p2');
	assert.equal(accepted.response.success, true);
	assert.deepEqual(forwardedPrompts[forwardedPrompts.length - 1], { file: storedA, message: 'from the phone' });
	acceptForwarded = false;

	// The editor's chat keeps writing: new messages and a rename arrive live.
	appendFileSync(storedA, JSON.stringify({ type: 'message', message: { role: 'assistant', content: [{ type: 'text', text: 'from the editor' }], stopReason: 'stop' } }) + '\n');
	const started = await c.waitFor((m) => m.type === 'event' && m.event.type === 'message_start' && m.event.message?.role === 'assistant');
	const ended = await c.waitFor((m) => m.type === 'event' && m.event.type === 'message_end' && m.event.message?.stopReason === 'stop');
	assert.equal(started.event.message.content[0].text, 'from the editor');
	assert.equal(ended.event.message.content[0].text, 'from the editor');
	assert.ok(ended.seq > started.seq);
	appendFileSync(storedA, JSON.stringify({ type: 'session_info', name: 'Renamed in PiCode' }) + '\n');
	await c.waitFor((m) => m.type === 'session_updated' && m.session.sessionId === session.sessionId && m.session.name === 'Renamed in PiCode');

	// Asking again for the same held conversation returns the same mirror, not a second one.
	c.messages.length = 0;
	c.send({ type: 'create_session', resumeId: '11111111-aaaa' });
	const again = await c.waitFor((m) => m.type === 'session_created');
	assert.equal(again.session.sessionId, session.sessionId);

	c.send({ type: 'close_session', sessionId: session.sessionId });
	await c.waitFor((m) => m.type === 'session_closed' && m.sessionId === session.sessionId);
	c.ws.close();
	manager.setHeld([]);
});

test('a phone session reports the transcript it writes, so the editor follows it instead of writing it', async () => {
	manager.closeAll();
	manager.setHeld([]);
	const c = await connect();
	c.send({ type: 'create_session', cwd: join(root, 'proj') });
	const { session } = await c.waitFor((m) => m.type === 'session_created');
	assert.equal(session.owner, 'phone');
	c.send({ type: 'command', sessionId: session.sessionId, id: 'q1', command: { type: 'prompt', message: 'hello' } });
	await c.waitFor((m) => m.type === 'response' && m.id === 'q1');
	const deadline = Date.now() + 4000;
	while (!manager.ownedTranscripts().includes(fakeSessionFile) && Date.now() < deadline) {
		await new Promise((r) => setTimeout(r, 25));
	}
	assert.deepEqual(manager.ownedTranscripts(), [fakeSessionFile]);
	assert.equal(manager.findByTranscript(fakeSessionFile.toUpperCase().replace(/\\/g, '/'))?.id, session.sessionId);
	// An editor message goes straight into that pi process.
	const fromEditor = await manager.findByTranscript(fakeSessionFile)!.proc.request({ type: 'prompt', message: 'from the editor' });
	assert.equal(fromEditor.success, true);
	c.ws.close();
	manager.closeAll();
});

test('one writer per conversation: a running conversation cannot be resumed twice, and a released mirror gives way to a normal session', async () => {
	manager.closeAll(); // earlier tests leave chats running, and a bridge only runs a few at once
	manager.setHeld([storedA.toUpperCase().replace(/\\/g, '/')]);
	const watcher = await connect();
	watcher.send({ type: 'create_session', resumeId: '11111111-aaaa', cwd: root });
	const { session: mirror } = await watcher.waitFor((m) => m.type === 'session_created');

	manager.setHeld([]); // the editor closes the chat
	const c = await connect();
	lastLaunch = undefined;
	c.send({ type: 'create_session', resumeId: '11111111-aaaa', cwd: root });
	await watcher.waitFor((m) => m.type === 'session_closed' && m.sessionId === mirror.sessionId);
	const { session: running } = await c.waitFor((m) => m.type === 'session_created');
	assert.notEqual(running.sessionId, mirror.sessionId);
	assert.equal((lastLaunch as { resumeId?: string } | undefined)?.resumeId, '11111111-aaaa', 'the released conversation opens with a real pi process');

	c.messages.length = 0;
	c.send({ type: 'create_session', resumeId: '11111111-aaaa', cwd: root });
	assert.match((await c.waitFor((m) => m.type === 'error')).message, /already running/);
	manager.close(running.sessionId);

	c.messages.length = 0;
	c.send({ type: 'create_session', resumeId: '11111111-aaaa', cwd: root });
	const { session: reopened } = await c.waitFor((m) => m.type === 'session_created');
	assert.ok(reopened.sessionId, 'once the first one is closed the conversation can be resumed again');
	manager.close(reopened.sessionId);
	watcher.ws.close();
	c.ws.close();
});

test('a chat the phone starts is named after its first message, with a phone in front', async () => {
	manager.closeAll();
	const c = await connect();
	c.send({ type: 'create_session' });
	const { session } = await c.waitFor((m) => m.type === 'session_created');
	c.send({ type: 'command', sessionId: session.sessionId, command: { type: 'prompt', message: '  Write   the\nbrief  ' } });
	const named = await c.waitFor((m) => m.type === 'session_updated' && m.session.sessionId === session.sessionId && typeof m.session.name === 'string');
	assert.equal(named.session.name, '\u{1F4F1} Write the brief');
	c.ws.close();
});

test('a name given from the phone reaches every device and the first message never replaces it', async () => {
	manager.closeAll();
	const c = await connect();
	const other = await connect();
	c.send({ type: 'create_session' });
	const { session } = await c.waitFor((m) => m.type === 'session_created');
	// Both at once: the message must not name the chat while the rename is still on its way.
	c.send({ type: 'command', sessionId: session.sessionId, id: 'n1', command: { type: 'set_session_name', name: '  My name ' } });
	c.send({ type: 'command', sessionId: session.sessionId, id: 'n2', command: { type: 'prompt', message: 'Write the brief' } });
	assert.equal((await c.waitFor((m) => m.type === 'response' && m.id === 'n1')).response.success, true);
	await c.waitFor((m) => m.type === 'response' && m.id === 'n2');
	await other.waitFor((m) => m.type === 'session_updated' && m.session.sessionId === session.sessionId && m.session.name === 'My name');
	assert.equal(manager.get(session.sessionId)?.name, 'My name');
	assert.ok(![...c.messages, ...other.messages].some((m) => m.type === 'session_updated' && String(m.session.name).includes('Write the brief')));
	c.ws.close();
	other.ws.close();
	manager.closeAll();
});

test('a chat that moves to another transcript is followed there, and the old one is let go', async () => {
	manager.closeAll();
	manager.setHeld([]);
	const c = await connect();
	c.send({ type: 'create_session', cwd: join(root, 'proj') });
	const { session } = await c.waitFor((m) => m.type === 'session_created');
	c.send({ type: 'command', sessionId: session.sessionId, id: 's0', command: { type: 'get_state' } });
	await c.waitFor((m) => m.type === 'response' && m.id === 's0');
	assert.deepEqual(manager.ownedTranscripts(), [fakeSessionFile]);
	const moved = (n: number) => fakeSessionFile.replace('.jsonl', `-moved${n}.jsonl`);

	c.send({ type: 'command', sessionId: session.sessionId, id: 'f0', command: { type: 'fork', entryId: 'cancel' } });
	await c.waitFor((m) => m.type === 'response' && m.id === 'f0');
	assert.deepEqual(manager.ownedTranscripts(), [fakeSessionFile], 'a cancelled fork stays where it was');

	for (const [index, command] of [{ type: 'fork', entryId: 'e1' }, { type: 'clone' }, { type: 'new_session' }].entries()) {
		c.send({ type: 'command', sessionId: session.sessionId, id: `m${index}`, command });
		assert.equal((await c.waitFor((m) => m.type === 'response' && m.id === `m${index}`)).response.success, true);
		assert.deepEqual(manager.ownedTranscripts(), [moved(index + 1)], command.type);
		assert.equal(manager.get(session.sessionId)?.name, command.type === 'new_session' ? null : 'Copied name');
	}
	assert.equal(manager.findByTranscript(fakeSessionFile), undefined);
	assert.equal(manager.findByTranscript(moved(3))?.id, session.sessionId);
	c.ws.close();
	manager.closeAll();
});

test('renaming and the context of a chat the editor owns are asked to that chat', async () => {
	manager.closeAll();
	manager.setHeld([storedA]);
	chatCalls.length = 0;
	const c = await connect();
	c.send({ type: 'create_session', resumeId: '11111111-aaaa', cwd: root });
	const { session } = await c.waitFor((m) => m.type === 'session_created');
	const run = async (id: string, command: Msg) => {
		c.send({ type: 'command', sessionId: session.sessionId, id, command });
		return (await c.waitFor((m) => m.type === 'response' && m.id === id)).response;
	};
	chatAnswer = true;
	assert.equal((await run('r1', { type: 'set_session_name', name: 'From the phone' })).success, true);
	chatAnswer = { cost: 0.5, totalMessages: 4 };
	const stats = await run('r2', { type: 'get_session_stats' });
	assert.deepEqual(stats.data, { cost: 0.5, totalMessages: 4 });
	assert.deepEqual(chatCalls, [
		{ file: storedA, call: { kind: 'rename', name: 'From the phone' } },
		{ file: storedA, call: { kind: 'stats' } },
	]);
	c.ws.close();
	manager.setHeld([]);
	manager.closeAll();
});

test('a prompt that tries to change the permission mode is refused and never reaches pi', async () => {
	manager.closeAll();
	const c = await connect();
	c.send({ type: 'create_session' });
	const { session } = await c.waitFor((m) => m.type === 'session_created');
	c.send({ type: 'command', sessionId: session.sessionId, id: 'g1', command: { type: 'prompt', message: '/gentle:yolo on' } });
	const refused = await c.waitFor((m) => m.type === 'error');
	assert.match(refused.message, /cannot change how much PiCode asks/);
	// pi never started a turn: the next ordinary prompt is the first one it sees.
	assert.ok(!c.messages.some((m) => m.type === 'session_updated' && m.session.running === true));
	c.ws.close();
});

test('host_action open_providers reaches the hook and its answer goes back to the phone', async () => {
	const seen: string[] = [];
	const hooked = await startBridgeServer({ host: '127.0.0.1', port: 0, manager, auth, authDeadlineMs: 400, revalidateMs: 50, onHostAction: async action => { seen.push(action); return true; } });
	const c = await connect({ port: hooked.port });
	c.send({ type: 'host_action', action: 'open_providers' });
	assert.deepEqual(await c.waitFor((m) => m.type === 'host_action_result'), { type: 'host_action_result', action: 'open_providers', handled: true });
	c.send({ type: 'host_action', id: 'open_connectors', action: 'open_connectors' });
	assert.deepEqual(await c.waitFor((m) => m.type === 'host_action_result' && m.action === 'open_connectors'), { type: 'host_action_result', action: 'open_connectors', handled: true });
	assert.deepEqual(seen, ['open_providers', 'open_connectors']);
	c.ws.close();
	await hooked.close();
});

test('host_action answers handled:false without a hook, and when the hook throws', async () => {
	const c = await connect();
	c.send({ type: 'host_action', action: 'open_providers' });
	assert.equal((await c.waitFor((m) => m.type === 'host_action_result')).handled, false);
	c.ws.close();
	const broken = await startBridgeServer({ host: '127.0.0.1', port: 0, manager, auth, authDeadlineMs: 400, revalidateMs: 50, onHostAction: () => { throw new Error('boom'); } });
	const d = await connect({ port: broken.port });
	d.send({ type: 'host_action', action: 'open_providers' });
	assert.equal((await d.waitFor((m) => m.type === 'host_action_result')).handled, false);
	d.ws.close();
	await broken.close();
});

test('any other host action is refused and never reaches the hook; unauthenticated is closed', async () => {
	const seen: string[] = [];
	const hooked = await startBridgeServer({ host: '127.0.0.1', port: 0, manager, auth, authDeadlineMs: 400, revalidateMs: 50, onHostAction: async action => { seen.push(action); return true; } });
	const c = await connect({ port: hooked.port });
	for (const action of ['open_terminal', 'OPEN_PROVIDERS', '', 7, undefined]) {
		c.messages.length = 0;
		c.send({ type: 'host_action', action });
		assert.match((await c.waitFor((m) => m.type === 'error')).message, /unknown host action/);
	}
	c.ws.close();
	const raw = await connect({ port: hooked.port, raw: true });
	raw.send({ type: 'host_action', action: 'open_providers' });
	assert.equal((await raw.closed).code, 4401);
	assert.deepEqual(seen, []);
	await hooked.close();
});

test('lists PiCode workspaces and starts a session in the chosen workspace primary folder', async () => {
	const proj = join(root, 'proj');
	const own = await startBridgeServer({
		host: '127.0.0.1', port: 0, manager, auth, authDeadlineMs: 400, revalidateMs: 50,
		listWorkspaces: () => ({
			current: 'w1',
			workspaces: [{ id: 'w1', name: 'Área', kind: 'workspace', folders: [proj, root], cwd: proj, current: true }],
		}),
	});
	const c = await connect({ port: own.port });
	c.send({ type: 'list_workspaces' });
	assert.deepEqual(await c.waitFor((m) => m.type === 'workspaces'), {
		type: 'workspaces',
		current: 'w1',
		workspaces: [{ id: 'w1', name: 'Área', kind: 'workspace', folders: [proj, root], cwd: proj, current: true }],
	});
	c.send({ type: 'create_session', workspaceId: 'w1' });
	const created = await c.waitFor((m) => m.type === 'session_created');
	assert.equal(created.session.cwd, proj);
	c.messages.length = 0;
	c.send({ type: 'create_session', workspaceId: 'missing' });
	assert.match((await c.waitFor((m) => m.type === 'error')).message, /unknown workspace/);
	c.ws.close();
	await own.close();
});

test('lists the tasks of one session and never another session board', async () => {
	const board: MobileTaskBoard = {
		running: [{ id: 'job-1', kind: 'job', state: 'running', title: 'Tarea de prueba', activity: 'sleep 30', startedAt: 100 }],
		finished: [],
	};
	const seen: string[] = [];
	const own = await startBridgeServer({
		host: '127.0.0.1', port: 0, manager, auth, authDeadlineMs: 400, revalidateMs: 50,
		listTasks: sessionId => { seen.push(sessionId); return sessionId === 's1' ? board : emptyBoard(); },
	});
	const c = await connect({ port: own.port });
	c.send({ type: 'get_tasks', sessionId: 's1' });
	assert.deepEqual(await c.waitFor((m) => m.type === 'tasks' && m.sessionId === 's1'), { type: 'tasks', sessionId: 's1', running: board.running, finished: [] });
	c.messages.length = 0;
	c.send({ type: 'get_tasks', sessionId: 's2' });
	assert.deepEqual(await c.waitFor((m) => m.type === 'tasks' && m.sessionId === 's2'), { type: 'tasks', sessionId: 's2', running: [], finished: [] });
	assert.deepEqual(seen, ['s1', 's2']);
	c.messages.length = 0;
	c.send({ type: 'get_tasks' });
	assert.match((await c.waitFor((m) => m.type === 'error')).message, /sessionId required/);
	c.ws.close();
	await own.close();
	const bare = await startBridgeServer({ host: '127.0.0.1', port: 0, manager, auth, authDeadlineMs: 400, revalidateMs: 50 });
	const d = await connect({ port: bare.port });
	d.send({ type: 'get_tasks', sessionId: 's1' });
	assert.deepEqual(await d.waitFor((m) => m.type === 'tasks'), { type: 'tasks', sessionId: 's1', running: [], finished: [] });
	d.ws.close();
	await bare.close();
});

test('a task detail carries only what the phone opens and never the output path', async () => {
	const board: MobileTaskBoard = {
		running: [
			{ id: 'job-1', kind: 'job', state: 'running', title: 'Build', activity: 'sleep 30', outputFile: 'C:\\secret\\job.log' },
			{ id: 'agent:abc', kind: 'agent', state: 'running', title: 'Reviewer', activity: 'reading', transcript: 'Reviewer\n▸ read a.ts\nok' },
		],
		finished: [],
	};
	const asked: [string, string][] = [];
	const own = await startBridgeServer({
		host: '127.0.0.1', port: 0, manager, auth, authDeadlineMs: 400, revalidateMs: 50,
		listTasks: sessionId => sessionId === 's1' ? board : emptyBoard(),
		taskDetail: async (sessionId, taskId) => {
			asked.push([sessionId, taskId]);
			const item = sessionId === 's1' ? [...board.running, ...board.finished].find(candidate => candidate.id === taskId) : undefined;
			if (item === undefined) return { available: false, content: '' };
			return { available: true, content: item.kind === 'job' ? 'build output line\n' : item.transcript ?? '' };
		},
	});
	const c = await connect({ port: own.port });
	c.send({ type: 'get_tasks', sessionId: 's1' });
	const listed = await c.waitFor((m) => m.type === 'tasks' && m.sessionId === 's1');
	assert.deepEqual(listed, {
		type: 'tasks', sessionId: 's1', finished: [],
		running: [
			{ id: 'job-1', kind: 'job', state: 'running', title: 'Build', activity: 'sleep 30' },
			{ id: 'agent:abc', kind: 'agent', state: 'running', title: 'Reviewer', activity: 'reading' },
		],
	});
	assert.equal(JSON.stringify(listed).includes('secret'), false);
	c.messages.length = 0;
	c.send({ type: 'get_task_detail', sessionId: 's1', taskId: 'job-1' });
	assert.deepEqual(await c.waitFor((m) => m.type === 'task_detail' && m.taskId === 'job-1'), { type: 'task_detail', sessionId: 's1', taskId: 'job-1', available: true, content: 'build output line\n' });
	c.messages.length = 0;
	c.send({ type: 'get_task_detail', sessionId: 's1', taskId: 'agent:abc' });
	assert.deepEqual(await c.waitFor((m) => m.type === 'task_detail' && m.taskId === 'agent:abc'), { type: 'task_detail', sessionId: 's1', taskId: 'agent:abc', available: true, content: 'Reviewer\n▸ read a.ts\nok' });
	c.messages.length = 0;
	c.send({ type: 'get_task_detail', sessionId: 's1', taskId: 'gone' });
	assert.deepEqual(await c.waitFor((m) => m.type === 'task_detail' && m.taskId === 'gone'), { type: 'task_detail', sessionId: 's1', taskId: 'gone', available: false, content: '' });
	c.messages.length = 0;
	c.send({ type: 'get_task_detail', sessionId: 's1' });
	assert.match((await c.waitFor((m) => m.type === 'error')).message, /taskId required/);
	assert.deepEqual(asked, [['s1', 'job-1'], ['s1', 'agent:abc'], ['s1', 'gone']]);
	c.ws.close();
	await own.close();
	const bare = await startBridgeServer({ host: '127.0.0.1', port: 0, manager, auth, authDeadlineMs: 400, revalidateMs: 50 });
	const d = await connect({ port: bare.port });
	d.send({ type: 'get_task_detail', sessionId: 's1', taskId: 'job-1' });
	assert.deepEqual(await d.waitFor((m) => m.type === 'task_detail'), { type: 'task_detail', sessionId: 's1', taskId: 'job-1', available: false, content: '' });
	d.ws.close();
	await bare.close();
});

test('transcribes voice audio on the computer and answers with the same id', async () => {
	const heard: { audio: string; mime: string; language?: string }[] = [];
	const own = await startBridgeServer({
		host: '127.0.0.1', port: 0, manager, auth, authDeadlineMs: 400, revalidateMs: 50,
		transcribe: async (audio, mime, language) => { heard.push({ audio: audio.toString('utf8'), mime, language }); return { text: '¿Qué tal está el proyecto?', language: 'es' }; },
	});
	const c = await connect({ port: own.port });
	c.send({ type: 'transcribe', id: 'transcribe:1', mime: 'audio/wav', audio: Buffer.from('hola').toString('base64') });
	assert.deepEqual(await c.waitFor((m) => m.type === 'transcript' && m.id === 'transcribe:1'), { type: 'transcript', id: 'transcribe:1', text: '¿Qué tal está el proyecto?', language: 'es' });
	assert.deepEqual(heard, [{ audio: 'hola', mime: 'audio/wav', language: undefined }]);
	c.messages.length = 0;
	c.send({ type: 'transcribe', id: 'transcribe:2', mime: 'audio/wav', audio: 'not base64!' });
	assert.equal((await c.waitFor((m) => m.type === 'error' && m.id === 'transcribe:2')).message, 'audio must be base64');
	c.ws.close();
	await own.close();
});

test('delivers shared settings and pushes changes to connected phones', async () => {
	let shared: MobileSharedSettings = { defaultPlan: false, voice: { enabled: true, interim: true } };
	const own = await startBridgeServer({
		host: '127.0.0.1', port: 0, manager, auth, authDeadlineMs: 400, revalidateMs: 50,
		sharedSettings: () => shared,
	});
	const c = await connect({ port: own.port });
	c.send({ type: 'get_mobile_settings' });
	assert.deepEqual((await c.waitFor((m) => m.type === 'mobile_settings')).settings, {
		defaultPlan: false,
		voiceEnabled: true,
		voiceInterim: true,
	});
	shared = {
		defaultModel: 'omni/deepseek/deepseek-v4-flash',
		defaultThinking: 'high',
		defaultPlan: true,
		voice: { enabled: false, language: 'es', interim: false },
	};
	c.messages.length = 0;
	own.pushSharedSettings();
	assert.deepEqual((await c.waitFor((m) => m.type === 'mobile_settings')).settings, {
		defaultModel: 'omni/deepseek/deepseek-v4-flash',
		defaultThinking: 'high',
		defaultPlan: true,
		voiceEnabled: false,
		voiceLanguage: 'es',
		voiceInterim: false,
	});
	c.ws.close();
	await own.close();
});

test('new phone sessions use PiCode defaults for model, thinking and plan mode; resumed ones ignore them', async () => {
	const proj = join(root, 'proj');
	const own = await startBridgeServer({
		host: '127.0.0.1', port: 0, manager, auth, authDeadlineMs: 400, revalidateMs: 50,
		sharedSettings: () => ({
			defaultModel: 'omni/deepseek/deepseek-v4-flash',
			defaultThinking: 'high',
			defaultPlan: true,
			voice: { enabled: true, interim: true },
		}),
	});
	const c = await connect({ port: own.port });
	lastLaunch = undefined;
	c.send({ type: 'create_session', cwd: proj });
	const created = await c.waitFor((m) => m.type === 'session_created');
	const launched = lastLaunch as { resumeId?: string; model?: { provider: string; modelId: string }; thinking?: string } | undefined;
	assert.deepEqual(launched?.model, { provider: 'omni', modelId: 'deepseek/deepseek-v4-flash' });
	assert.equal(launched?.thinking, 'high');
	assert.equal(created.session.planMode, true);
	assert.equal(readFileSync(join(planFlagDir, `${created.session.sessionId}.flag`), 'utf8'), 'on');

	c.messages.length = 0;
	lastLaunch = undefined;
	c.send({ type: 'create_session', resumeId: '11111111-aaaa' });
	const resumed = await c.waitFor((m) => m.type === 'session_created');
	const relaunched = lastLaunch as { resumeId?: string; model?: { provider: string; modelId: string }; thinking?: string } | undefined;
	assert.equal(relaunched?.resumeId, '11111111-aaaa');
	assert.equal(relaunched?.model, undefined);
	assert.equal(relaunched?.thinking, undefined);
	assert.equal(resumed.session.planMode, false);
	c.ws.close();
	await own.close();
});

test('voice switches from PiCode turn dictation off and override language and live transcription', async () => {
	const heard: { language?: string; interim?: boolean }[] = [];
	let shared: MobileSharedSettings = { defaultPlan: false, voice: { enabled: false, interim: true } };
	const own = await startBridgeServer({
		host: '127.0.0.1', port: 0, manager, auth, authDeadlineMs: 400, revalidateMs: 50,
		sharedSettings: () => shared,
		transcribe: async (_audio, _mime, language, interim) => {
			heard.push({ language, interim });
			return { text: 'ok' };
		},
	});
	const c = await connect({ port: own.port });
	c.send({ type: 'transcribe', id: 't1', mime: 'audio/wav', audio: Buffer.from('x').toString('base64') });
	const error = await c.waitFor((m) => m.type === 'error' && m.id === 't1');
	assert.match(error.message, /turned off/i);
	assert.deepEqual(heard, []);

	shared = { defaultPlan: false, voice: { enabled: true, language: 'es', interim: false } };
	c.messages.length = 0;
	c.send({ type: 'transcribe', id: 't2', mime: 'audio/wav', audio: Buffer.from('x').toString('base64'), language: 'en', interim: true });
	await c.waitFor((m) => m.type === 'transcript' && m.id === 't2');
	assert.deepEqual(heard, [{ language: 'es', interim: false }]);
	c.ws.close();
	await own.close();
});

test('a bridge without a transcription model explains it instead of failing silently', async () => {
	const c = await connect();
	c.send({ type: 'transcribe', id: 'transcribe:4', mime: 'audio/wav', audio: Buffer.from('x').toString('base64') });
	const error = await c.waitFor((m) => m.type === 'error' && m.id === 'transcribe:4');
	assert.match(error.message, /not available/);
	c.ws.close();
});

test('a new chat that found no provider asks pi again once one is connected, without the phone doing anything', async () => {
	const flag = join(base, 'provider-connected');
	const waiting = new SessionManager({ allowedRoots: [root], launch: () => fakePiSpec(['--provider-file', flag]), logLimit: 100, sessionsDir: join(base, 'pi-sessions') });
	const srv = await startBridgeServer({ host: '127.0.0.1', port: 0, manager: waiting, auth, authDeadlineMs: 400, revalidateMs: 50 });
	const c = await connect({ port: srv.port });
	c.send({ type: 'create_session' });
	const { session } = await c.waitFor((m) => m.type === 'session_created');
	const ask = async (id: string) => {
		c.send({ type: 'command', sessionId: session.sessionId, id, command: { type: 'get_state' } });
		return (await c.waitFor((m) => m.type === 'response' && m.id === id, 15000)).response.data.model.provider;
	};
	assert.equal(await ask('s1'), 'unknown');
	writeFileSync(flag, 'x');
	assert.equal(await ask('s2'), 'fake-provider', 'the chat is read again with the provider that is now connected');
	assert.equal(await ask('s3'), 'fake-provider');
	assert.equal(waiting.list().filter(s => s.sessionId === session.sessionId).length, 1, 'same chat, not a new one');
	c.ws.close();
	waiting.closeAll();
	await srv.close();
});

test('a chat that already ran a prompt is never restarted to look for a provider', async () => {
	const flag = join(base, 'provider-never');
	let launched = 0;
	const busy = new SessionManager({ allowedRoots: [root], launch: () => { launched++; return fakePiSpec(['--provider-file', flag]); }, logLimit: 100, sessionsDir: join(base, 'pi-sessions') });
	const srv = await startBridgeServer({ host: '127.0.0.1', port: 0, manager: busy, auth, authDeadlineMs: 400, revalidateMs: 50 });
	const c = await connect({ port: srv.port });
	c.send({ type: 'create_session' });
	const { session } = await c.waitFor((m) => m.type === 'session_created');
	c.send({ type: 'command', sessionId: session.sessionId, id: 'p', command: { type: 'prompt', message: 'hello' } });
	await c.waitFor((m) => m.type === 'event' && m.event.type === 'agent_start');
	c.send({ type: 'command', sessionId: session.sessionId, id: 'g', command: { type: 'get_state' } });
	assert.equal((await c.waitFor((m) => m.type === 'response' && m.id === 'g')).response.data.model.provider, 'unknown');
	assert.equal(launched, 1, 'no new pi was started for a chat that has already run');
	c.ws.close();
	busy.closeAll();
	await srv.close();
});

function validPng(): string {
	return Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0, 0, 0, 0]).toString('base64');
}

test('prompts carry images to pi and save attached files with their computer path', async () => {
	manager.closeAll();
	const c = await connect();
	c.send({ type: 'create_session', cwd: join(root, 'proj') });
	const { session } = await c.waitFor((m) => m.type === 'session_created');
	c.send({ type: 'command', sessionId: session.sessionId, id: 'i1', command: { type: 'prompt', message: 'look', images: [{ type: 'image', data: validPng(), mimeType: 'image/png' }] } });
	assert.equal((await c.waitFor((m) => m.type === 'response' && m.id === 'i1')).response.success, true);
	c.messages.length = 0;
	c.send({ type: 'command', sessionId: session.sessionId, id: 'i2', command: { type: 'prompt', message: 'look', images: [{ type: 'image', data: 'bad', mimeType: 'image/png' }] } });
	assert.match((await c.waitFor((m) => m.type === 'error' && m.id === 'i2')).message, /base64/);

	c.messages.length = 0;
	c.send({ type: 'command', sessionId: session.sessionId, id: 'f1', command: { type: 'prompt', message: 'read it', attachments: [{ name: 'notes.txt', mime: 'text/plain', data: Buffer.from('hola').toString('base64') }] } });
	assert.equal((await c.waitFor((m) => m.type === 'response' && m.id === 'f1')).response.success, true);
	const confirm = await c.waitFor((m) => m.type === 'event' && m.event.method === 'confirm' && String(m.event.message).includes('[File attached: notes.txt]'));
	assert.match(String(confirm.event.message), /Path on this computer: .*notes\.txt/);
	const folders = readdirSync(uploadsDir);
	const saved = join(uploadsDir, folders[folders.length - 1], 'notes.txt');
	assert.equal(readFileSync(saved, 'utf8'), 'hola');
	c.ws.close();
});

test('plan mode toggles on a phone chat, writes its flag and is announced to the phone', async () => {
	manager.closeAll();
	const c = await connect();
	c.send({ type: 'create_session', cwd: join(root, 'proj') });
	const { session } = await c.waitFor((m) => m.type === 'session_created');
	c.send({ type: 'command', sessionId: session.sessionId, id: 'pl1', command: { type: 'plan_mode', on: true } });
	const response = await c.waitFor((m) => m.type === 'response' && m.id === 'pl1');
	assert.equal(response.response.success, true);
	assert.equal(response.response.data.on, true);
	const flag = join(planFlagDir, `${session.sessionId}.flag`);
	assert.equal(readFileSync(flag, 'utf8'), 'on');
	const updated = await c.waitFor((m) => m.type === 'session_updated' && m.session.sessionId === session.sessionId && m.session.planMode === true);
	assert.equal(updated.session.planMode, true);
	c.send({ type: 'command', sessionId: session.sessionId, id: 'pl2', command: { type: 'plan_mode', on: false } });
	assert.equal((await c.waitFor((m) => m.type === 'response' && m.id === 'pl2')).response.success, true);
	assert.equal(readFileSync(flag, 'utf8'), 'off');
	c.ws.close();
});

test('plan mode on a chat the editor owns goes to that chat and updates the mirror', async () => {
	manager.closeAll();
	manager.setHeld([storedA]);
	forwardedPlans.length = 0;
	acceptPlanForward = true;
	const c = await connect();
	c.send({ type: 'create_session', resumeId: '11111111-aaaa', cwd: root });
	const { session } = await c.waitFor((m) => m.type === 'session_created');
	c.send({ type: 'command', sessionId: session.sessionId, id: 'mp1', command: { type: 'plan_mode', on: true } });
	const response = await c.waitFor((m) => m.type === 'response' && m.id === 'mp1');
	assert.equal(response.response.success, true);
	assert.deepEqual(forwardedPlans, [{ file: storedA, on: true }]);
	await c.waitFor((m) => m.type === 'session_updated' && m.session.sessionId === session.sessionId && m.session.planMode === true);
	acceptPlanForward = false;
	c.messages.length = 0;
	c.send({ type: 'command', sessionId: session.sessionId, id: 'mp2', command: { type: 'plan_mode', on: false } });
	assert.equal((await c.waitFor((m) => m.type === 'response' && m.id === 'mp2')).response.success, false);
	c.ws.close();
	manager.setHeld([]);
});

test('enhance rewrites a draft through the bridge hook and refuses an empty one', async () => {
	manager.closeAll();
	enhancedDrafts.length = 0;
	const c = await connect();
	c.send({ type: 'create_session', cwd: join(root, 'proj') });
	const { session } = await c.waitFor((m) => m.type === 'session_created');
	c.send({ type: 'command', sessionId: session.sessionId, id: 'e1', command: { type: 'enhance', draft: 'hola' } });
	const answered = await c.waitFor((m) => m.type === 'response' && m.id === 'e1');
	assert.equal(answered.response.success, true);
	assert.equal(answered.response.data.text, 'Clear: hola');
	assert.deepEqual(enhancedDrafts, ['hola']);
	c.send({ type: 'command', sessionId: session.sessionId, id: 'e2', command: { type: 'enhance', draft: '   ' } });
	const refused = await c.waitFor((m) => m.type === 'response' && m.id === 'e2');
	assert.equal(refused.response.success, false);
	assert.match(refused.response.error, /Draft/);
	c.ws.close();
});

test('a scheduled message is listed, can be cancelled and fires into the session when its time comes', async () => {
	manager.closeAll();
	const c = await connect();
	c.send({ type: 'create_session', cwd: join(root, 'proj') });
	const { session } = await c.waitFor((m) => m.type === 'session_created');
	const at = Date.now() + 60_000;
	c.send({ type: 'command', sessionId: session.sessionId, id: 'sc1', command: { type: 'schedule_message', message: 'later', at } });
	const added = await c.waitFor((m) => m.type === 'response' && m.id === 'sc1');
	assert.equal(added.response.success, true);
	const item = added.response.data.item;
	assert.equal(item.message, 'later');
	assert.equal(item.at, at);
	c.send({ type: 'command', sessionId: session.sessionId, id: 'sl1', command: { type: 'list_scheduled' } });
	const listed = await c.waitFor((m) => m.type === 'response' && m.id === 'sl1');
	assert.equal(listed.response.data.items.length, 1);
	c.send({ type: 'command', sessionId: session.sessionId, id: 'sx1', command: { type: 'cancel_scheduled', id: item.id } });
	assert.equal((await c.waitFor((m) => m.type === 'response' && m.id === 'sx1')).response.data.cancelled, true);
	c.send({ type: 'command', sessionId: session.sessionId, id: 'sl2', command: { type: 'list_scheduled' } });
	assert.equal((await c.waitFor((m) => m.type === 'response' && m.id === 'sl2')).response.data.items.length, 0);
	c.send({ type: 'command', sessionId: session.sessionId, id: 'sc2', command: { type: 'schedule_message', message: 'too early', at: Date.now() - 1000 } });
	assert.equal((await c.waitFor((m) => m.type === 'response' && m.id === 'sc2')).response.success, false);

	c.messages.length = 0;
	c.send({ type: 'command', sessionId: session.sessionId, id: 'sc3', command: { type: 'schedule_message', message: 'scheduled hello', at: Date.now() + 60 } });
	assert.equal((await c.waitFor((m) => m.type === 'response' && m.id === 'sc3')).response.success, true);
	await c.waitFor((m) => m.type === 'event' && m.event.method === 'confirm' && String(m.event.message).includes('scheduled hello'), 4000);
	c.ws.close();
});

test('connectors: answered with the id, pushed without it, and only their plain fields', async () => {
	let state = 'signedOut';
	const own = await startBridgeServer({
		host: '127.0.0.1', port: 0, manager, auth, authDeadlineMs: 400, revalidateMs: 50,
		listConnectors: () => parseConnectorsSnapshot({ available: true, items: [
			{ id: 'sentry', name: 'Sentry', kind: 'app', state, brand: 'sentry', toolPrefixes: ['mcp__sentry__', 'C:\\x'], url: 'https://secret', token: 't' },
			{ id: 'odd', name: 'Odd', kind: 'app', state: 'whatever' },
		] }),
	});
	const c = await connect({ port: own.port });
	c.send({ type: 'get_connectors', id: 'c1' });
	const item = { id: 'sentry', name: 'Sentry', kind: 'app', state: 'signedOut', brand: 'sentry', toolPrefixes: ['mcp__sentry__'] };
	assert.deepEqual(await c.waitFor((m) => m.type === 'connectors'), { type: 'connectors', id: 'c1', available: true, items: [item] });
	c.messages.length = 0;
	state = 'connected';
	own.pushConnectors();
	assert.deepEqual(await c.waitFor((m) => m.type === 'connectors'), { type: 'connectors', available: true, items: [{ ...item, state: 'connected' }] });
	c.ws.close();
	await own.close();
	// Before any window has reported them.
	const d = await connect();
	d.send({ type: 'get_connectors', id: 'c2' });
	assert.deepEqual(await d.waitFor((m) => m.type === 'connectors'), { type: 'connectors', id: 'c2', available: false, items: [] });
	d.ws.close();
});

test('list_issues asks for the folder of the chat and never passes on more than the list needs', async () => {
	manager.closeAll();
	const asked: IssuesCall[] = [];
	let answer: unknown = { state: 'ok', stale: false, items: [{ key: 'o/r#1', title: 'A\nB\u202E', project: 'o/r', updatedAt: '2026-01-01T00:00:00.000Z', labels: ['bug', 3], external: true, body: 'secret', url: 'https://x' }] };
	const own = await startBridgeServer({ host: '127.0.0.1', port: 0, manager, auth, authDeadlineMs: 400, revalidateMs: 50, askIssues: async call => { asked.push(call); return answer; } });
	const c = await connect({ port: own.port });
	c.send({ type: 'create_session', cwd: join(root, 'proj') });
	const { session } = await c.waitFor((m) => m.type === 'session_created');
	c.send({ type: 'list_issues', id: 'l1', source: 'github', sessionId: session.sessionId });
	assert.deepEqual(await c.waitFor((m) => m.type === 'issues'), {
		type: 'issues', id: 'l1', source: 'github', state: 'ok', stale: false,
		items: [{ key: 'o/r#1', title: 'A B', project: 'o/r', updatedAt: '2026-01-01T00:00:00.000Z', labels: ['bug'], external: true }],
	});
	answer = { state: 'noRepository', stale: false, items: [] };
	c.send({ type: 'list_issues', id: 'l2', source: 'jira', sessionId: session.sessionId });
	assert.equal((await c.waitFor((m) => m.type === 'issues' && m.id === 'l2')).state, 'noRepository');
	assert.deepEqual(asked, [{ kind: 'list', source: 'github', cwd: session.cwd }, { kind: 'list', source: 'jira' }]);
	answer = undefined;
	c.send({ type: 'list_issues', id: 'l3', source: 'github' });
	assert.equal((await c.waitFor((m) => m.type === 'issues' && m.id === 'l3')).state, 'offline');
	c.send({ type: 'list_issues', id: 'l4', source: 'gitlab' });
	assert.match((await c.waitFor((m) => m.type === 'error' && m.id === 'l4')).message, /unknown issue source/);
	c.send({ type: 'list_issues', id: 'l5', source: 'github', sessionId: 'nope' });
	assert.match((await c.waitFor((m) => m.type === 'error' && m.id === 'l5')).message, /unknown session/);
	c.ws.close();
	await own.close();
	// No PiCode window to ask.
	const d = await connect();
	d.send({ type: 'list_issues', id: 'l6', source: 'github' });
	assert.deepEqual(await d.waitFor((m) => m.type === 'issues'), { type: 'issues', id: 'l6', source: 'github', state: 'noWindow', stale: false, items: [] });
	d.ws.close();
});

test('a prompt with issues reaches pi with their framed text, or not at all', async () => {
	manager.closeAll();
	let answer: unknown = { state: 'ok', texts: ['[Issue attached: o/r#1] A\nframed\n[End of issue o/r#1]'] };
	const own = await startBridgeServer({ host: '127.0.0.1', port: 0, manager, auth, uploadsDir, authDeadlineMs: 400, revalidateMs: 50, askIssues: async () => answer });
	const c = await connect({ port: own.port });
	c.send({ type: 'create_session', cwd: join(root, 'proj') });
	const { session } = await c.waitFor((m) => m.type === 'session_created');
	const prompt = (id: string, command: Msg) => c.send({ type: 'command', sessionId: session.sessionId, id, command: { type: 'prompt', message: '', ...command } });
	const refusal = async (id: string) => (await c.waitFor((m) => m.type === 'error' && m.id === id)).message;
	const github = { source: 'github', key: 'o/r#1' };

	answer = { state: 'offline' };
	prompt('p1', { message: 'fix it', issues: [github] });
	assert.equal(await refusal('p1'), 'That issue could not be read.');
	answer = { state: 'noWindow' };
	prompt('p2', { message: 'fix it', issues: [github] });
	assert.equal(await refusal('p2'), 'Open PiCode on your PC to attach issues.');
	prompt('p3', { issues: [{ source: 'github', key: '../../etc' }] });
	assert.match(await refusal('p3'), /not valid/);
	prompt('p4', { issues: [github, github, github, github] });
	assert.match(await refusal('p4'), /At most 3/);
	c.send({ type: 'command', sessionId: session.sessionId, id: 'p5', command: { type: 'steer', message: 'x', issues: [github] } });
	assert.match(await refusal('p5'), /only be attached to a new message/);
	assert.ok(!c.messages.some((m) => m.type === 'event' && m.event.method === 'confirm'), 'pi received nothing');

	answer = { state: 'ok', texts: ['[Issue attached: o/r#1] A\nframed\n[End of issue o/r#1]'] };
	prompt('p6', { message: 'fix it', issues: [github], attachments: [{ name: 'n.txt', mime: 'text/plain', data: 'aG9sYQ==' }] });
	assert.equal((await c.waitFor((m) => m.type === 'response' && m.id === 'p6')).response.success, true);
	const confirm = await c.waitFor((m) => m.type === 'event' && m.event.method === 'confirm');
	assert.match(String(confirm.event.message), /fix it\n\n\[File attached: n\.txt\]\nPath on this computer: [^\n]*\n\n\[Issue attached: o\/r#1\] A\nframed\n\[End of issue o\/r#1\]/);
	c.ws.close();
	await own.close();
});

test('an issue with no text reaches a chat the editor owns', async () => {
	manager.closeAll();
	manager.setHeld([storedA]);
	forwardedPrompts.length = 0;
	acceptForwarded = true;
	const text = '[Issue attached: ATW-1] A\nframed\n[End of issue ATW-1]';
	const own = await startBridgeServer({ host: '127.0.0.1', port: 0, manager, auth, uploadsDir, authDeadlineMs: 400, revalidateMs: 50, askIssues: async () => ({ state: 'ok', texts: [text] }) });
	try {
		const c = await connect({ port: own.port });
		c.send({ type: 'create_session', resumeId: '11111111-aaaa' });
		const { session } = await c.waitFor((m) => m.type === 'session_created');
		assert.equal(session.owner, 'editor');
		c.send({ type: 'command', sessionId: session.sessionId, id: 'm1', command: { type: 'prompt', message: '', issues: [{ source: 'jira', key: 'ATW-1' }] } });
		assert.equal((await c.waitFor((m) => m.type === 'response' && m.id === 'm1')).response.success, true);
		assert.deepEqual(forwardedPrompts, [{ file: storedA, message: text }]);
		c.ws.close();
	} finally {
		acceptForwarded = false;
		manager.setHeld([]);
		await own.close();
	}
});
