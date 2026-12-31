/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BridgeChildConfig, ChildMessage, ControllerMessage } from '../childProtocol.js';
import { BridgeSupervisor, type BridgeChildEvents, type BridgeState } from '../supervisor.js';

const config: BridgeChildConfig = { host: '127.0.0.1', port: 8787, roots: ['C:\\work'], stateDir: 's', execPath: 'e', cliPath: 'c', profileDir: 'p' };

interface Fake { events: BridgeChildEvents; sent: ControllerMessage[]; killed: boolean }

function setup(options: ConstructorParameters<typeof BridgeSupervisor>[1] = {}) {
	const children: Fake[] = [];
	const supervisor = new BridgeSupervisor(events => {
		const fake: Fake = { events, sent: [], killed: false };
		children.push(fake);
		return { send: m => { fake.sent.push(m); }, kill: () => { fake.killed = true; } };
	}, { stopGraceMs: 10_000, ...options });
	const states: BridgeState['kind'][] = [];
	supervisor.onDidChange(s => states.push(s.kind));
	return { supervisor, children, states };
}
const say = (fake: Fake, message: ChildMessage) => fake.events.onMessage(message);

test('nothing runs until it is started', () => {
	const { supervisor, children } = setup();
	assert.equal(supervisor.state.kind, 'off');
	assert.equal(children.length, 0);
});

test('start sends the configuration and waits for the child to say it is listening', () => {
	const { supervisor, children } = setup();
	supervisor.start(config);
	assert.equal(supervisor.state.kind, 'starting');
	assert.deepEqual(children[0].sent, [{ type: 'start', config }]);
	say(children[0], { type: 'listening', port: 8787, fingerprint: 'ab' });
	assert.deepEqual(supervisor.state, { kind: 'running', port: 8787, fingerprint: 'ab' });
});

test('the tunnel state is kept with the running bridge and shown as it changes', () => {
	const { supervisor, children } = setup();
	supervisor.start(config);
	say(children[0], { type: 'tunnel_state', status: { state: 'starting' } });
	say(children[0], { type: 'listening', port: 8787, fingerprint: 'ab' });
	assert.deepEqual(supervisor.state, { kind: 'running', port: 8787, fingerprint: 'ab', tunnel: { state: 'starting' } });
	say(children[0], { type: 'tunnel_state', status: { state: 'ready', host: 'abc.opentunnel.xyz' } });
	assert.deepEqual(supervisor.state, { kind: 'running', port: 8787, fingerprint: 'ab', tunnel: { state: 'ready', host: 'abc.opentunnel.xyz' } });
	supervisor.stop();
	assert.deepEqual(supervisor.state, { kind: 'off' });
});

test('a failure the child reports is an error and is not retried', () => {
	const { supervisor, children } = setup();
	supervisor.start(config);
	say(children[0], { type: 'failed', reason: 'port busy' });
	assert.deepEqual(supervisor.state, { kind: 'error', reason: 'port busy' });
	assert.equal(children[0].killed, true);
	children[0].events.onExit(1);
	assert.equal(children.length, 1);
});

test('stop asks the child to stop, goes off, and the exit that follows is not a crash', () => {
	const { supervisor, children } = setup();
	supervisor.start(config);
	say(children[0], { type: 'listening', port: 8787, fingerprint: 'ab' });
	supervisor.stop();
	assert.equal(supervisor.state.kind, 'off');
	assert.deepEqual(children[0].sent.at(-1), { type: 'stop' });
	children[0].events.onExit(0);
	assert.equal(children.length, 1);
	assert.equal(supervisor.state.kind, 'off');
});

test('a crash restarts it, and repeated crashes end in an error', () => {
	const { supervisor, children } = setup({ maxRestarts: 2 });
	supervisor.start(config);
	say(children[0], { type: 'listening', port: 8787, fingerprint: 'ab' });
	children[0].events.onExit(1);
	assert.equal(children.length, 2);
	assert.equal(supervisor.state.kind, 'starting');
	children[1].events.onExit(1);
	assert.equal(children.length, 3);
	children[2].events.onExit(1);
	assert.equal(children.length, 3, 'gives up after the limit');
	assert.equal(supervisor.state.kind, 'error');
});

test('a child that never answers is reported and killed', async () => {
	const { supervisor, children } = setup({ startTimeoutMs: 20 });
	supervisor.start(config);
	await new Promise(resolve => setTimeout(resolve, 60));
	assert.equal(supervisor.state.kind, 'error');
	assert.equal(children[0].killed, true);
});

test('starting again with another configuration replaces the running one', () => {
	const { supervisor, children } = setup();
	supervisor.start(config);
	supervisor.start({ ...config, port: 9000 });
	assert.deepEqual(children[0].sent.at(-1), { type: 'stop' });
	assert.equal(children.length, 2);
	assert.deepEqual(children[1].sent[0], { type: 'start', config: { ...config, port: 9000 } });
	say(children[0], { type: 'listening', port: 8787, fingerprint: 'old' });
	assert.equal(supervisor.state.kind, 'starting', 'a message from the replaced child is ignored');
});

test('a spawn that throws is an error, not a crash loop', () => {
	const supervisor = new BridgeSupervisor(() => { throw new Error('no executable'); });
	supervisor.start(config);
	assert.deepEqual(supervisor.state, { kind: 'error', reason: 'no executable' });
});

test('starting with the configuration already running changes nothing', () => {
	const { supervisor, children } = setup();
	supervisor.start(config);
	say(children[0], { type: 'listening', port: 8787, fingerprint: 'ab' });
	supervisor.start({ ...config });
	assert.equal(children.length, 1);
	assert.equal(supervisor.state.kind, 'running');
});

test('a request is answered by the matching reply, and only while running', async () => {
	const { supervisor, children } = setup();
	await assert.rejects(supervisor.request({ kind: 'devices' }), /not running/);
	supervisor.start(config);
	say(children[0], { type: 'listening', port: 8787, fingerprint: 'ab' });
	const answer = supervisor.request({ kind: 'devices' });
	const sent = children[0].sent.at(-1);
	assert.equal(sent?.type, 'request');
	const id = (sent as { id: string }).id;
	say(children[0], { type: 'reply', id: 'someone-else', ok: true, result: { kind: 'revoke', revoked: false } });
	say(children[0], { type: 'reply', id, ok: true, result: { kind: 'devices', devices: [] } });
	assert.deepEqual(await answer, { kind: 'devices', devices: [] });
});

test('a failed reply rejects with its message; stopping rejects what is waiting; silence times out', async () => {
	const { supervisor, children } = setup();
	supervisor.start(config);
	say(children[0], { type: 'listening', port: 8787, fingerprint: 'ab' });
	const failing = supervisor.request({ kind: 'pair' });
	say(children[0], { type: 'reply', id: (children[0].sent.at(-1) as { id: string }).id, ok: false, error: 'nope' });
	await assert.rejects(failing, /nope/);
	const waiting = supervisor.request({ kind: 'devices' });
	supervisor.stop();
	await assert.rejects(waiting, /not running/);
	supervisor.start(config);
	say(children[1], { type: 'listening', port: 8787, fingerprint: 'ab' });
	await assert.rejects(supervisor.request({ kind: 'devices' }, 20), /in time/);
});

test('the bridge telling that devices changed reaches the listeners', () => {
	const { supervisor, children } = setup();
	let heard = 0;
	supervisor.onDevicesChanged(() => heard++);
	supervisor.start(config);
	say(children[0], { type: 'devices_changed' });
	assert.equal(heard, 1);
});

test('the conversations held open in PiCode reach the running bridge, and a bridge started later', () => {
	const { supervisor, children } = setup();
	supervisor.start(config);
	supervisor.setHeld(['a.jsonl']);
	assert.deepEqual(children[0].sent.at(-1), { type: 'held', files: ['a.jsonl'] });
	supervisor.stop();
	supervisor.start({ ...config, port: 9000 });
	assert.deepEqual(children[1].sent.map(m => m.type), ['start', 'held']);
	assert.deepEqual(children[1].sent[1], { type: 'held', files: ['a.jsonl'] });
});

test('a workspace switch reaches the running bridge without restarting it and stays for the next start', () => {
	const { supervisor, children } = setup();
	const workspaces = { current: 'p2', workspaces: [{ id: 'p2', name: 'other', kind: 'project' as const, folders: ['D:\\other'], cwd: 'D:\\other', current: true }] };
	supervisor.start(config);
	say(children[0], { type: 'listening', port: 8787, fingerprint: 'ab' });
	supervisor.updateWorkspaces(workspaces, ['C:\\work', 'D:\\other']);
	assert.equal(children.length, 1, 'the bridge is not restarted');
	assert.deepEqual(children[0].sent.at(-1), { type: 'workspaces', workspaces, roots: ['C:\\work', 'D:\\other'] });
	children[0].events.onExit(1);
	assert.equal(children.length, 2);
	assert.deepEqual(children[1].sent[0], { type: 'start', config: { ...config, roots: ['C:\\work', 'D:\\other'], workspaces } });
});

test('a tasks update reaches the running bridge without restarting it and stays for the next start', () => {
	const { supervisor, children } = setup();
	const tasks = {
		boards: {
			'c:/work/session.jsonl': {
				running: [{ id: 'job-1', kind: 'job' as const, state: 'running' as const, title: 'Tarea', activity: 'sleep 30', startedAt: 100 }],
				finished: [],
			},
		},
	};
	supervisor.start(config);
	say(children[0], { type: 'listening', port: 8787, fingerprint: 'ab' });
	supervisor.updateTasks(tasks);
	assert.equal(children.length, 1, 'the bridge is not restarted');
	assert.deepEqual(children[0].sent.at(-1), { type: 'tasks', tasks });
	children[0].events.onExit(1);
	assert.equal(children.length, 2);
	assert.deepEqual(children[1].sent[0], { type: 'start', config: { ...config, tasks } });
});

test('a session starting or ending on a phone is announced to the editor', () => {
	const { supervisor, children } = setup();
	let heard = 0;
	supervisor.onSessionsChanged(() => heard++);
	supervisor.start(config);
	say(children[0], { type: 'sessions_changed' });
	assert.equal(heard, 1);
});

test('a host action from the phone goes to the one handler and its answer goes back to the bridge', async () => {
	const { supervisor, children } = setup();
	const seen: string[] = [];
	supervisor.onHostAction(async action => { seen.push(action); return true; });
	supervisor.start(config);
	say(children[0], { type: 'listening', port: 8787, fingerprint: 'ab' });
	say(children[0], { type: 'host_action', id: 'h1', action: 'open_providers' });
	await new Promise(resolve => setTimeout(resolve, 10));
	assert.deepEqual(seen, ['open_providers']);
	assert.deepEqual(children[0].sent.at(-1), { type: 'host_action_result', id: 'h1', handled: true });
});

test('a host action with no handler, or a handler that fails, answers no', async () => {
	const { supervisor, children } = setup();
	supervisor.start(config);
	say(children[0], { type: 'listening', port: 8787, fingerprint: 'ab' });
	say(children[0], { type: 'host_action', id: 'h1', action: 'open_providers' });
	await new Promise(resolve => setTimeout(resolve, 10));
	assert.deepEqual(children[0].sent.at(-1), { type: 'host_action_result', id: 'h1', handled: false });
	supervisor.onHostAction(async () => { throw new Error('no window'); });
	say(children[0], { type: 'host_action', id: 'h2', action: 'open_providers' });
	await new Promise(resolve => setTimeout(resolve, 10));
	assert.deepEqual(children[0].sent.at(-1), { type: 'host_action_result', id: 'h2', handled: false });
});

test('what a PiCode chat is asked reaches the handler; without one, or when it fails, the bridge hears nothing came back', async () => {
	const { supervisor, children } = setup();
	supervisor.start(config);
	say(children[0], { type: 'listening', port: 8787, fingerprint: 'ab' });
	const call = { kind: 'rename', name: 'New name' } as const;
	say(children[0], { type: 'editor_chat', id: 'c1', file: 'a.jsonl', call });
	assert.deepEqual(children[0].sent.at(-1), { type: 'editor_chat_result', id: 'c1', result: undefined });
	supervisor.onEditorChat(async (file, asked) => ({ file, asked }));
	say(children[0], { type: 'editor_chat', id: 'c2', file: 'a.jsonl', call });
	await new Promise(resolve => setTimeout(resolve, 10));
	assert.deepEqual(children[0].sent.at(-1), { type: 'editor_chat_result', id: 'c2', result: { file: 'a.jsonl', asked: call } });
	supervisor.onEditorChat(async () => { throw new Error('no window'); });
	say(children[0], { type: 'editor_chat', id: 'c3', file: 'a.jsonl', call });
	await new Promise(resolve => setTimeout(resolve, 10));
	assert.deepEqual(children[0].sent.at(-1), { type: 'editor_chat_result', id: 'c3', result: undefined });
});

test('issues are read by the one handler; without it the bridge hears there is no window', async () => {
	const { supervisor, children } = setup();
	supervisor.start(config);
	say(children[0], { type: 'listening', port: 8787, fingerprint: 'ab' });
	const call = { kind: 'list', source: 'jira' } as const;
	say(children[0], { type: 'issues_request', id: 'i1', call });
	assert.deepEqual(children[0].sent.at(-1), { type: 'issues_result', id: 'i1', result: { state: 'noWindow' } });
	supervisor.onIssuesRequest(async asked => ({ asked }));
	say(children[0], { type: 'issues_request', id: 'i2', call });
	await new Promise(resolve => setTimeout(resolve, 10));
	assert.deepEqual(children[0].sent.at(-1), { type: 'issues_result', id: 'i2', result: { asked: call } });
});

test('connectors reach the running bridge without a restart and are kept for the next start', () => {
	const { supervisor, children } = setup();
	supervisor.start(config);
	const connectors = { available: true, items: [] };
	supervisor.updateConnectors(connectors);
	assert.deepEqual(children[0].sent.at(-1), { type: 'connectors', connectors });
	children[0].events.onExit(1);
	assert.deepEqual(children[1].sent[0], { type: 'start', config: { ...config, connectors } });
});
