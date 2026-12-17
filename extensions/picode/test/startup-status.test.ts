import * as assert from 'assert';
import { test } from 'node:test';
import { setStartupState, startupStatus, trackStartup } from '../src/startup-status.ts';

test('a tracked step is starting while it runs and ready after it returns', async () => {
	setStartupState('pi', 'waiting');
	setStartupState('gentle', 'waiting');
	let during: string | undefined;
	const value = await trackStartup(['pi', 'gentle'], async () => {
		during = startupStatus().pi;
		return 42;
	});
	assert.strictEqual(value, 42);
	assert.strictEqual(during, 'starting');
	assert.strictEqual(startupStatus().pi, 'ready');
	assert.strictEqual(startupStatus().gentle, 'ready');
});

test('a failing step is recorded as failed and the error still reaches the caller', async () => {
	setStartupState('pi', 'waiting');
	await assert.rejects(trackStartup(['pi'], async () => { throw new Error('no runtime'); }), /no runtime/);
	assert.strictEqual(startupStatus().pi, 'failed');
});

test('the answer is a copy: changing it does not change what is tracked', () => {
	const copy = startupStatus() as { memory: string };
	copy.memory = 'failed';
	assert.notStrictEqual(startupStatus().memory, 'failed');
});
