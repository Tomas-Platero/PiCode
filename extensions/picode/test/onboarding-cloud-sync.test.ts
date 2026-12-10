/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved. Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OnboardingSync } from '../../../src/vs/code/electron-main/picodeOnboardingSync.ts';
import { OnboardingSyncChannelDriver } from '../../../src/vs/code/electron-main/picodeOnboardingSyncDriver.ts';
import { OnboardingSyncBridge } from '../../../src/vs/code/electron-main/picodeOnboardingSyncBridge.ts';

test('closing during account preparation aborts the factory before any task exists', async () => {
	let received: AbortSignal | undefined;
	const bridge = new OnboardingSyncBridge(signal => {
		received = signal;
		return new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('cancelled')), { once: true }));
	}, driver => new OnboardingSync(driver));
	const starting = bridge.start();
	await bridge.dispose();
	assert.equal(received?.aborted, true);
	assert.equal((await starting).ok, false);
});

test('bridge reports a failed merge as terminal and never promises a retry', async () => {
	const bridge = new OnboardingSyncBridge(async () => ({ plan: 'pro', driver: {
		async create() { return 'task'; }, async merge() { throw new Error('private details'); }, async conflicts() { return []; },
		async accept() {}, async apply() {}, async stop() {}, async turnOn() {}, describe() { return []; },
	}, async dispose() {} }), driver => new OnboardingSync(driver));
	const result = await bridge.start();
	assert.equal(result.ok, false);
	if (!result.ok) { assert.equal(result.terminal, true); assert.doesNotMatch(result.error, /private details|try again/i); }
});

test('bridge reports a failed partial apply as terminal and never applies twice', async () => {
	let applies = 0;
	const bridge = new OnboardingSyncBridge(async () => ({ plan: 'pro', driver: {
		async create() { return 'task'; }, async merge() {}, async conflicts() { return []; },
		async accept() {}, async apply() { applies++; throw new Error('private details'); }, async stop() {}, async turnOn() {}, describe() { return []; },
	}, async dispose() {} }), driver => new OnboardingSync(driver));
	assert.equal((await bridge.start()).ok, true);
	const result = await bridge.finish();
	assert.equal(result.ok, false);
	if (!result.ok) { assert.equal(result.terminal, true); assert.doesNotMatch(result.error, /private details|try again/i); }
	assert.equal((await bridge.finish()).ok, false);
	assert.equal(applies, 1);
});

test('bridge permits retrying activation without applying again', async () => {
	let applies = 0;
	let activations = 0;
	const bridge = new OnboardingSyncBridge(async () => ({ plan: 'pro', driver: {
		async create() { return 'task'; }, async merge() {}, async conflicts() { return []; }, async accept() {},
		async apply() { applies++; }, async stop() {}, async turnOn() { if (++activations === 1) { throw new Error('offline'); } }, describe() { return []; },
	}, async dispose() {} }), driver => new OnboardingSync(driver));
	assert.equal((await bridge.start()).ok, true);
	const failure = await bridge.finish();
	assert.equal(failure.ok, false);
	if (!failure.ok) { assert.equal(failure.terminal, false); }
	assert.equal((await bridge.finish()).ok, true);
	assert.equal(applies, 1);
});

test('sync bridge rejects unverified sessions and does not create a task', async () => {
	let created = false;
	const bridge = new OnboardingSyncBridge(async () => ({ plan: 'free', driver: { async create() { created = true; return 'task'; } } as never, async dispose() {} }), driver => new OnboardingSync(driver));
	assert.equal((await bridge.start()).ok, false);
	assert.equal(created, false);
});

test('closing a bridge waits for an in-flight merge and stops it without applying', async () => {
	let release!: () => void;
	const waiting = new Promise<void>(resolve => { release = resolve; });
	const calls: string[] = [];
	const bridge = new OnboardingSyncBridge(async () => ({ plan: 'pro', driver: {
		async create() { return 'task'; }, async merge() { calls.push('merge'); await waiting; }, async conflicts() { return []; },
		async accept() {}, async apply() { calls.push('apply'); }, async stop() { calls.push('stop'); }, async turnOn() {}, describe() { return []; },
	}, async dispose() { calls.push('dispose'); } }), driver => new OnboardingSync(driver));
	const start = bridge.start();
	while (!calls.includes('merge')) { await new Promise(resolve => setImmediate(resolve)); }
	const closed = bridge.dispose();
	release();
	assert.equal((await start).ok, false);
	await closed;
	assert.deepEqual(calls, ['merge', 'stop', 'dispose']);
});

test('bridge serializes calls and refuses unrecognized conflict choices', async () => {
	let release!: () => void;
	const waiting = new Promise<void>(resolve => { release = resolve; });
	let accepted = 0;
	const bridge = new OnboardingSyncBridge(async () => ({ plan: 'pro', driver: {
		async create() { return 'task'; }, async merge() { await waiting; }, async conflicts() { return ['one']; },
		async accept() { accepted++; }, async apply() {}, async stop() {}, async turnOn() {},
		describe() { return [{ id: 'one', resource: 'settings', profile: '', item: undefined }]; },
	}, async dispose() {} }), driver => new OnboardingSync(driver));
	const start = bridge.start();
	assert.equal((await bridge.start()).ok, false);
	release();
	assert.equal((await start).ok, true);
	assert.equal((await bridge.resolve('one', 'other')).ok, false);
	assert.equal((await bridge.resolve('missing', 'remote')).ok, false);
	assert.equal(accepted, 0);
	await bridge.dispose();
});

function fixture(conflicts: string[] = []) {
	const calls: string[] = [];
	let pending = conflicts.slice();
	const sync = new OnboardingSync({
		async create() { calls.push('create'); return 'task'; },
		async merge(id) { calls.push(`merge:${id}`); },
		async conflicts() { calls.push('conflicts'); return pending; },
		async accept(id, side) { calls.push(`accept:${id}:${side}`); pending = pending.filter(value => value !== id); },
		async apply(id) { calls.push(`apply:${id}`); },
		async stop(id) { calls.push(`stop:${id}`); },
		async turnOn() { calls.push('turnOn'); },
	});
	return { sync, calls, clear: () => { pending = []; } };
}

test('a conflict-free restore applies before it enables ongoing sync', async () => {
	const { sync, calls } = fixture();
	assert.deepEqual(await sync.start(), []);
	assert.deepEqual(calls, ['create', 'merge:task', 'conflicts']);
	await sync.finish();
	assert.deepEqual(calls, ['create', 'merge:task', 'conflicts', 'conflicts', 'apply:task', 'turnOn']);
});

test('unresolved conflicts never apply or enable sync', async () => {
	const { sync, calls, clear } = fixture(['settings']);
	assert.deepEqual(await sync.start(), ['settings']);
	await assert.rejects(sync.finish(), /conflict/i);
	assert.equal(calls.includes('apply:task'), false);
	clear();
	await sync.finish();
	assert.deepEqual(calls.slice(-2), ['apply:task', 'turnOn']);
});

test('cancelling a restore stops the task without applying it', async () => {
	const { sync, calls } = fixture(['settings']);
	await sync.start();
	await sync.cancel();
	assert.equal(calls.at(-1), 'stop:task');
	assert.equal(calls.includes('apply:task'), false);
	assert.equal(calls.includes('turnOn'), false);
});

test('a conflict can be resolved explicitly before applying', async () => {
	const { sync, calls } = fixture(['settings']);
	await sync.start();
	await sync.resolve('settings', 'remote');
	await sync.finish();
	assert.ok(calls.indexOf('accept:settings:remote') < calls.indexOf('apply:task'));
});

test('a merge error stops the task and does not enable sync', async () => {
	const calls: string[] = [];
	const sync = new OnboardingSync({
		async create() { return 'task'; },
		async merge() { throw new Error('offline'); },
		async conflicts() { return []; },
		async accept() {},
		async apply() { calls.push('apply'); },
		async stop() { calls.push('stop'); },
		async turnOn() { calls.push('turnOn'); },
	});
	await assert.rejects(sync.start(), /offline/);
	assert.deepEqual(calls, ['stop']);
});

test('a failed apply is not retried because some resources may already have changed', async () => {
	const calls: string[] = [];
	const sync = new OnboardingSync({
		async create() { return 'task'; },
		async merge() {},
		async conflicts() { return []; },
		async accept() {},
		async apply() { calls.push('apply'); throw new Error('partial'); },
		async stop() { calls.push('stop'); },
		async turnOn() { calls.push('turnOn'); },
	});
	await sync.start();
	await assert.rejects(sync.finish(), /partial/);
	await assert.rejects(sync.finish());
	assert.deepEqual(calls, ['apply', 'stop']);
});

test('a failed cancellation cannot reuse the invalidated task or start another', async () => {
	const sync = new OnboardingSync({
		async create() { return 'task'; }, async merge() {}, async conflicts() { return []; },
		async accept() {}, async apply() {}, async stop() { throw new Error('stop failed'); }, async turnOn() {},
	});
	await sync.start();
	await assert.rejects(sync.cancel(), /stop failed/);
	await assert.rejects(sync.start());
	await assert.rejects(sync.finish());
	await assert.rejects(sync.cancel());
});

test('a failed cleanup after a merge error prevents a second restore', async () => {
	const sync = new OnboardingSync({
		async create() { return 'task'; }, async merge() { throw new Error('merge failed'); }, async conflicts() { return []; },
		async accept() {}, async apply() {}, async stop() { throw new Error('stop failed'); }, async turnOn() {},
	});
	await assert.rejects(sync.start(), /merge failed/);
	await assert.rejects(sync.start());
	await assert.rejects(sync.finish());
});

test('a failed activation can be retried without applying the restored data again', async () => {
	const calls: string[] = [];
	const sync = new OnboardingSync({
		async create() { return 'task'; }, async merge() {}, async conflicts() { return []; },
		async accept() {}, async apply() { calls.push('apply'); }, async stop() {},
		async turnOn() { calls.push('turnOn'); if (calls.length === 2) { throw new Error('offline'); } },
	});
	await sync.start();
	await assert.rejects(sync.finish(), /offline/);
	await sync.finish();
	assert.deepEqual(calls, ['apply', 'turnOn', 'turnOn']);
});

test('two overlapping starts cannot create two sync tasks', async () => {
	const { sync, calls } = fixture();
	await Promise.allSettled([sync.start(), sync.start()]);
	assert.equal(calls.filter(call => call === 'create').length, 1);
	await sync.cancel();
});

test('the sync channel stages the chosen conflict without applying it prematurely', async () => {
	const calls: { command: string; args: unknown }[] = [];
	const profile = { id: 'default', name: 'Default' };
	const preview = { localResource: { path: '/local' }, remoteResource: { path: '/remote' }, previewResource: { path: '/preview' } };
	const channel = {
		async call(command: string, args?: unknown): Promise<any> {
			calls.push({ command, args });
			if (command === 'createManualSyncTask') { return 'task'; }
			if (command === '_getInitialData') { return ['hasConflicts', [{ profile, syncResource: 'settings', conflicts: [preview] }], undefined]; }
		},
	};
	const driver = new OnboardingSyncChannelDriver(channel, { async call<T>(): Promise<T> { return undefined as T; } }, '/private/account/sync');
	assert.equal(await driver.create(), 'task');
	assert.deepEqual(calls[0], { command: 'createManualSyncTask', args: { strict: true } });
	const [id] = await driver.conflicts();
	assert.deepEqual(driver.describe(), [{ id, resource: 'settings', profile: 'Default', item: undefined }]);
	await driver.accept(id, 'remote');
	assert.deepEqual(calls.at(-1), { command: 'accept', args: [{ profile, syncResource: 'settings' }, preview.remoteResource, undefined, false] });
});

test('individual files in the same profile have distinct relative labels without exposing contents', async () => {
	const previews = ['skills/review/preview/SKILL.md', 'skills/deploy/preview/SKILL.md'].map(name => ({
		previewResource: { path: `/private/account/sync/piProfile/preview/${name}` },
		localResource: { path: `/local/${name}` }, remoteResource: { path: `/remote/${name}` },
	}));
	const channel = {
		async call(command: string, _args?: any): Promise<any> {
			if (command === '_getInitialData') { return ['hasConflicts', [{ profile: { name: 'Default' }, syncResource: 'piProfile', conflicts: previews }]]; }
			if (command === 'resolveContent') { throw new Error('conflict content must not be sent to the setup'); }
		},
	};
	const driver = new OnboardingSyncChannelDriver(channel, { async call<T>(): Promise<T> { return undefined as T; } }, '/private/account/sync');
	await driver.conflicts();
	const details = driver.describe();
	assert.deepEqual(details.map(item => item.item), ['skills/review/preview/SKILL.md', 'skills/deploy/preview/SKILL.md']);
	assert.equal('preview' in driver, false);
});

test('a replaced conflict cannot inherit the identifier of an earlier conflict', async () => {
	let resource = '/first';
	const channel = {
		async call(command: string): Promise<any> {
			if (command === '_getInitialData') {
				return ['hasConflicts', [{ profile: { id: 'default' }, syncResource: 'settings', conflicts: [{ previewResource: { path: resource } }] }]];
			}
		},
	};
	const driver = new OnboardingSyncChannelDriver(channel, { async call<T>(): Promise<T> { return undefined as T; } }, '/private/account/sync');
	const [oldId] = await driver.conflicts();
	resource = '/second';
	const [newId] = await driver.conflicts();
	assert.notEqual(oldId, newId);
	await assert.rejects(driver.accept(oldId, 'remote'));
});

test('a preview outside the sync folder never exposes its absolute path', async () => {
	const channel = {
		async call(command: string): Promise<any> {
			if (command === '_getInitialData') {
				return ['hasConflicts', [{ profile: { isDefault: true }, syncResource: 'piProfile', conflicts: [{ previewResource: { path: '/private/user/secrets/preview/file' } }] }]];
			}
		},
	};
	const driver = new OnboardingSyncChannelDriver(channel, { async call<T>(): Promise<T> { return undefined as T; } }, '/private/account/sync');
	await driver.conflicts();
	assert.equal(driver.describe()[0].item, undefined);
});
