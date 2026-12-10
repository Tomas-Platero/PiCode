import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';

const hooks = registerHooks({ resolve(specifier, context, next) {
	return next(specifier === './picodeOnboardingSyncDriver.js' ? './picodeOnboardingSyncDriver.ts' : specifier, context);
} });
const { createOnboardingSyncSession } = await import('../../../src/vs/code/electron-main/picodeOnboardingSyncSession.ts');
hooks.deregister();

test('session verifies account before opening window and never merges or applies on preparation', async () => {
	const events: string[] = [];
	const channel = { async call(command: string): Promise<any> { events.push(command); } };
	const session = await createOnboardingSyncSession({
		async verifyAccount() { events.push('authorize'); return { uid: 'user', token: 'private', authenticationProviderId: 'picode' }; },
		async openWindow() { events.push('open'); return { async dispose() { events.push('close'); } }; },
		async channels() { return { sync: channel, auto: channel, account: channel }; }, syncHomePath: '/sync',
	}, new AbortController().signal);
	assert.deepEqual(events, ['authorize', 'open', '_getInitialData', 'updateAccount']);
	await session.dispose(); await session.dispose();
	assert.deepEqual(events, ['authorize', 'open', '_getInitialData', 'updateAccount', '_getInitialData', 'close']);
});

test('a failed authorization cannot open a workbench or touch the sync account', async () => {
	let opened = false;
	await assert.rejects(createOnboardingSyncSession({
		async verifyAccount() { throw new Error('not Pro'); },
		async openWindow() { opened = true; throw new Error(); },
		async channels() { throw new Error(); }, syncHomePath: '/sync',
	}, new AbortController().signal));
	assert.equal(opened, false);
});

test('failed channel initialization closes the dedicated window', async () => {
	let closed = 0;
	await assert.rejects(createOnboardingSyncSession({
		async verifyAccount() { return { uid: 'user', token: 'private', authenticationProviderId: 'picode' }; },
		async openWindow() { return { async dispose() { closed++; } }; },
		async channels() { throw new Error('crashed'); }, syncHomePath: '/sync',
	}, new AbortController().signal));
	assert.equal(closed, 1);
});

test('cancelling an active preview stops its task without applying or enabling sync', async () => {
	const events: string[] = [];
	const abort = new AbortController();
	const channel = { async call(command: string): Promise<any> {
		events.push(command);
		if (command === 'createManualSyncTask') { return 'task'; }
	} };
	const session = await createOnboardingSyncSession({
		async verifyAccount() { return { uid: 'user', token: 'private', authenticationProviderId: 'picode' }; },
		async openWindow() { return { async dispose() { events.push('close'); } }; },
		async channels() { return { sync: channel, auto: channel, account: channel }; }, syncHomePath: '/sync',
	}, abort.signal);
	await session.driver.create();
	abort.abort();
	await session.dispose();
	assert.equal(events.filter(event => event === 'manualSync/stop').length, 1);
	assert.equal(events.includes('manualSync/apply'), false);
	assert.equal(events.includes('turnOn'), false);
	assert.equal(events.at(-1), 'close');
});

test('a crashed utility window aborts the active preview', async () => {
	const lifetime = new AbortController();
	const events: string[] = [];
	const channel = { async call(command: string): Promise<any> { events.push(command); if (command === 'createManualSyncTask') { return 'task'; } } };
	const session = await createOnboardingSyncSession({
		async verifyAccount() { return { uid: 'user', token: 'private', authenticationProviderId: 'picode' }; },
		async openWindow() { return { signal: lifetime.signal, async dispose() {} }; },
		async channels() { return { sync: channel, auto: channel, account: channel }; }, syncHomePath: '/sync',
	}, new AbortController().signal);
	await session.driver.create();
	lifetime.abort();
	await new Promise(resolve => setImmediate(resolve));
	assert.equal(events.filter(event => event === 'manualSync/stop').length, 1);
	await session.dispose();
	assert.equal(events.filter(event => event === 'manualSync/stop').length, 1);
	assert.equal(events.includes('turnOn'), false);
});

test('the sync account is bound before automatic sync can start', async () => {
	const events: string[] = [];
	const channel = { async call(command: string): Promise<any> { events.push(command); } };
	const session = await createOnboardingSyncSession({
		async verifyAccount() { return { uid: 'user', token: 'private', authenticationProviderId: 'picode' }; },
		async openWindow() { return { async dispose() {} }; },
		async channels() { return { sync: channel, auto: channel, account: channel }; },
		async bindAccount(uid: string) { events.push(`bind:${uid}`); }, syncHomePath: '/sync',
	}, new AbortController().signal);
	await session.driver.turnOn();
	assert.ok(events.includes('bind:user'));
	assert.ok(events.indexOf('bind:user') < events.indexOf('turnOn'));
	await session.dispose();
});

test('does not replace a sync account already in use', async () => {
	const events: string[] = [];
	const accountChannel = { async call(command: string): Promise<any> { events.push(command); if (command === '_getInitialData') { return { accountId: 'other', token: 'private', authenticationProviderId: 'picode' }; } } };
	await assert.rejects(createOnboardingSyncSession({
		async verifyAccount() { return { uid: 'user', token: 'private', authenticationProviderId: 'picode' }; },
		async openWindow() { return { async dispose() {} }; },
		async channels() { return { sync: accountChannel, auto: accountChannel, account: accountChannel }; }, syncHomePath: '/sync',
	}, new AbortController().signal));
	assert.equal(events.includes('updateAccount'), false);
});
