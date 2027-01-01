/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License. See License.txt
 *--------------------------------------------------------------------------------------------*/

/**
 * Preparing the agent before the first message, run on its own.
 *
 * What matters: it runs once and only after its delay, a message that arrives meanwhile waits for
 * it instead of loading the same thing twice, a message that arrives before it starts takes its
 * place, and a failure is logged without ever reaching the chat.
 */

import assert from 'assert';
import { test } from 'node:test';
import { createWarmup } from '../src/agent-warmup.ts';

const tick = () => new Promise<void>(resolve => setTimeout(resolve, 20));

test('runs the work once, after the delay', async () => {
	let runs = 0;
	const warmup = createWarmup(async () => { runs++; }, () => { });
	warmup.schedule(1);
	warmup.schedule(1);
	assert.strictEqual(runs, 0);
	await tick();
	assert.strictEqual(runs, 1);
});

test('a message that arrives while it runs waits for it', async () => {
	let finish!: () => void;
	const warmup = createWarmup(() => new Promise<void>(resolve => { finish = resolve; }), () => { });
	warmup.schedule(1);
	await tick();
	let waited = false;
	const message = warmup.settled().then(() => { waited = true; });
	await tick();
	assert.strictEqual(waited, false);
	finish();
	await message;
	assert.strictEqual(waited, true);
});

test('a message that arrives before it starts cancels it', async () => {
	let runs = 0;
	const warmup = createWarmup(async () => { runs++; }, () => { });
	warmup.schedule(1);
	await warmup.settled();
	await tick();
	assert.strictEqual(runs, 0);
});

test('a failure is logged and does not reach the message', async () => {
	const lines: string[] = [];
	const warmup = createWarmup(async () => { throw new Error('no runtime'); }, line => lines.push(line));
	warmup.schedule(1);
	await tick();
	await warmup.settled();
	assert.deepStrictEqual(lines, ['the agent could not be prepared in advance: no runtime']);
});

test('disposing before it starts cancels it', async () => {
	let runs = 0;
	const warmup = createWarmup(async () => { runs++; }, () => { });
	warmup.schedule(1);
	warmup.dispose();
	await tick();
	assert.strictEqual(runs, 0);
});

test('waiting for it to finish never cancels it', async () => {
	let runs = 0;
	const warmup = createWarmup(async () => { runs++; }, () => { });
	warmup.schedule(5);
	await warmup.finished();
	assert.strictEqual(runs, 1);
});

test('a cancelled preparation counts as finished', async () => {
	const warmup = createWarmup(async () => { }, () => { });
	warmup.schedule(50);
	const finished = warmup.finished();
	await warmup.settled();
	await finished;
});

test('a message that arrives while it runs tells it that someone is waiting', async () => {
	let signal: AbortSignal | undefined;
	const warmup = createWarmup(async waitedFor => { signal = waitedFor; }, () => { });
	warmup.schedule(1);
	await tick();
	assert.strictEqual(signal?.aborted, false);
	await warmup.settled();
	assert.strictEqual(signal?.aborted, true);
});
