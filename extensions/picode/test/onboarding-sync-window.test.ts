import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openOnboardingSyncWindow } from '../../../src/vs/code/electron-main/picodeOnboardingSyncWindow.ts';

test('closes the auxiliary window when readiness fails', async () => {
	let closed = 0;
	await assert.rejects(openOnboardingSyncWindow(async () => ({
		waitUntilReady: async () => { throw new Error('not ready'); },
		close: async () => { closed++; },
	})));
	assert.equal(closed, 1);
});

test('keeps the window alive until its owner disposes it', async () => {
	let closed = 0;
	const window = await openOnboardingSyncWindow(async () => ({
		waitUntilReady: async () => {},
		close: async () => { closed++; },
	}));
	assert.equal(closed, 0);
	await window.dispose();
	await window.dispose();
	assert.equal(closed, 1);
});

test('closes on cancellation while waiting for the sync utility', async () => {
	const abort = new AbortController();
	let closed = 0;
	const pending = openOnboardingSyncWindow(async () => ({
		waitUntilReady: () => new Promise<void>(() => {}),
		close: async () => { closed++; },
	}), { signal: abort.signal });
	await Promise.resolve();
	abort.abort();
	await assert.rejects(pending);
	assert.equal(closed, 1);
});

test('closes when the sync utility does not answer in time', async () => {
	let closed = 0;
	await assert.rejects(openOnboardingSyncWindow(async () => ({
		waitUntilReady: () => new Promise<void>(() => {}),
		close: async () => { closed++; },
	}), { timeoutMs: 5 }));
	assert.equal(closed, 1);
});

test('reports an unexpected window crash to the owner', async () => {
	const lifetime = new AbortController();
	const window = await openOnboardingSyncWindow(async () => ({
		waitUntilReady: async () => {},
		close: async () => {},
		signal: lifetime.signal,
	}));
	assert.equal(window.signal.aborted, false);
	lifetime.abort();
	assert.equal(window.signal.aborted, true);
	await window.dispose();
});

test('closes a window whose creation finishes after cancellation', async () => {
	const abort = new AbortController();
	let created!: (window: { waitUntilReady(): Promise<void>; close(): Promise<void> }) => void;
	let closed = 0;
	const pending = openOnboardingSyncWindow(() => new Promise(resolve => { created = resolve; }), { signal: abort.signal });
	abort.abort();
	await assert.rejects(pending);
	created({ waitUntilReady: async () => {}, close: async () => { closed++; } });
	await new Promise(resolve => setImmediate(resolve));
	assert.equal(closed, 1);
});

test('rejects readiness if the window crashes during the probe', async () => {
	const lifetime = new AbortController();
	let closed = 0;
	const pending = openOnboardingSyncWindow(async () => ({
		waitUntilReady: () => new Promise<void>(() => {}),
		close: async () => { closed++; },
		signal: lifetime.signal,
	}));
	await Promise.resolve();
	lifetime.abort();
	await assert.rejects(pending);
	assert.equal(closed, 1);
});
