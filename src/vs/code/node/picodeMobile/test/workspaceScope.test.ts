/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
import { AuthService, DeviceStore, FailureThrottle } from '../auth.js';
import { startBridgeServer } from '../server.js';
import { SessionManager } from '../sessionManager.js';
import type { MobileWorkspacesSnapshot } from '../workspaces.js';
import { fakePiSpec } from './fakePiSpec.js';

type Msg = Record<string, any>;

test('sessions and history follow the workspace PiCode has open now and are pushed to connected phones', async () => {
	const base = mkdtempSync(join(tmpdir(), 'mobile-scope-'));
	const allowed = join(base, 'allowed');
	const projA = join(allowed, 'proj-a');
	const projB = join(allowed, 'proj-b');
	mkdirSync(projA, { recursive: true });
	mkdirSync(projB, { recursive: true });
	const sessionsDir = join(base, 'sessions');
	mkdirSync(join(sessionsDir, 'x'), { recursive: true });
	const seed = (file: string, id: string, cwd: string, ask: string) =>
		writeFileSync(
			join(sessionsDir, 'x', file),
			[{ type: 'session', id, timestamp: '2026-01-01T00:00:00Z', cwd }, { type: 'message', message: { role: 'user', content: ask } }].map((r) => JSON.stringify(r)).join('\n') + '\n',
		);
	seed('a.jsonl', 'aaaaaaaa-0001', projA, 'in project a');
	seed('b.jsonl', 'bbbbbbbb-0002', projB, 'in project b');

	const manager = new SessionManager({
		allowedRoots: [allowed],
		launch: () => fakePiSpec([]),
		sessionsDir,
		logLimit: 100,
		mirrorPollMs: 25,
	});
	const auth = new AuthService({ store: new DeviceStore(join(base, 'devices.json')), throttle: new FailureThrottle(1000) });
	const snapshot = (id: string, name: string, folder: string): MobileWorkspacesSnapshot => ({
		current: id,
		workspaces: [{ id, name, kind: 'project', folders: [folder], cwd: folder, current: true }],
	});
	let open: MobileWorkspacesSnapshot = snapshot('p-a', 'proj-a', projA);
	const server = await startBridgeServer({
		host: '127.0.0.1',
		port: 0,
		manager,
		auth,
		authDeadlineMs: 400,
		revalidateMs: 50,
		listWorkspaces: () => open,
	});
	const ws = new WebSocket(`ws://127.0.0.1:${server.port}`);
	const messages: Msg[] = [];
	ws.on('message', (data) => messages.push(JSON.parse(data.toString())));
	await new Promise<void>((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
	const waitFor = async (predicate: (m: Msg) => boolean): Promise<Msg> => {
		const deadline = Date.now() + 5000;
		for (;;) {
			const found = messages.find(predicate);
			if (found) return found;
			if (Date.now() > deadline) throw new Error(`timed out; got ${JSON.stringify(messages.map((m) => m.type))}`);
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
	};
	try {
		ws.send(JSON.stringify({ type: 'pair', code: auth.codes.issue().code, deviceName: 'scope-phone' }));
		await waitFor((m) => m.type === 'paired');
		messages.length = 0;

		manager.setWorkspaceScope([projA]);
		const liveA = await manager.create({ cwd: projA });
		const liveB = await manager.create({ cwd: projB });
		assert.deepEqual(manager.history().map((item) => item.id), ['aaaaaaaa-0001']);
		assert.deepEqual(manager.list().map((session) => session.sessionId), [liveA.id]);

		ws.send(JSON.stringify({ type: 'list_history' }));
		assert.deepEqual((await waitFor((m) => m.type === 'history')).items.map((item: Msg) => item.id), ['aaaaaaaa-0001']);

		// PiCode switches to proj-b: the bridge scopes again and pushes everything at once.
		open = snapshot('p-b', 'proj-b', projB);
		manager.setWorkspaceScope([projB]);
		messages.length = 0;
		server.pushWorkspaces();
		assert.equal((await waitFor((m) => m.type === 'workspaces')).current, 'p-b');
		assert.deepEqual((await waitFor((m) => m.type === 'sessions')).sessions.map((session: Msg) => session.sessionId), [liveB.id]);
		assert.deepEqual((await waitFor((m) => m.type === 'history')).items.map((item: Msg) => item.id), ['bbbbbbbb-0002']);

		// Without a known workspace (or one outside the allowed roots) the whole allowlist stays visible.
		manager.setWorkspaceScope([join(base, 'not-allowed')]);
		assert.equal(manager.isInCurrentScope(projA), true);
	} finally {
		ws.close();
		await server.close();
		manager.closeAll();
		try {
			rmSync(base, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
		} catch {
			// leftover temp dir is harmless
		}
	}
});
