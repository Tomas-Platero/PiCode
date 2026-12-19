/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PerformanceMonitor, parsePs, parseTasklist, type PerformanceSources } from '../performance.js';
import { parseClientMessage } from '../protocol.js';

function fake(overrides: Partial<PerformanceSources> = {}) {
	let clock = 1_000;
	let busy = 0;
	let idle = 0;
	const sources: PerformanceSources = {
		cpuTimes: () => ({ cores: 8, times: { idle, total: busy + idle } }),
		totalMemory: () => 16 * 1024 ** 3,
		freeMemory: () => 6 * 1024 ** 3,
		uptimeSec: () => 3600.4,
		now: () => clock,
		picodeUsage: async () => ({ memory: 2 * 1024 ** 3, processes: 9 }),
		sleep: async (ms) => { clock += ms; busy += ms * 0; idle += ms * 8; },
		imageName: 'PiCode.exe',
		...overrides,
	};
	return { sources, advance: (ms: number, busyShare: number) => { clock += ms; busy += ms * 8 * busyShare; idle += ms * 8 * (1 - busyShare); } };
}

test('a first reading measures over a short window and reports memory and PiCode usage', async () => {
	const { sources } = fake();
	const snapshot = await new PerformanceMonitor(sources).sample();
	assert.equal(snapshot.cores, 8);
	assert.equal(snapshot.cpuPercent, 0);
	assert.deepEqual(snapshot.memory, { total: 16 * 1024 ** 3, used: 10 * 1024 ** 3 });
	assert.deepEqual(snapshot.picode, { memory: 2 * 1024 ** 3, processes: 9 });
	assert.equal(snapshot.uptimeSec, 3600);
});

test('processor load is the busy share between two readings', async () => {
	const { sources, advance } = fake();
	const monitor = new PerformanceMonitor(sources);
	await monitor.sample();
	advance(2000, 0.25);
	assert.equal((await monitor.sample()).cpuPercent, 25);
	advance(2000, 1);
	assert.equal((await monitor.sample()).cpuPercent, 100);
});

test('readings that come too close reuse the last load instead of measuring noise', async () => {
	const { sources, advance } = fake();
	const monitor = new PerformanceMonitor(sources);
	await monitor.sample();
	advance(2000, 0.5);
	assert.equal((await monitor.sample()).cpuPercent, 50);
	advance(100, 0);
	assert.equal((await monitor.sample()).cpuPercent, 50);
});

test('several phones asking at once share one measurement', async () => {
	let reads = 0;
	const { sources } = fake({ picodeUsage: async () => { reads++; return undefined; } });
	const monitor = new PerformanceMonitor(sources);
	const results = await Promise.all([monitor.sample(), monitor.sample(), monitor.sample()]);
	assert.equal(reads, 1);
	assert.equal(results[0], results[1]);
	assert.equal('picode' in results[0], false);
});

test('tasklist and ps rows add up and ignore other programs and junk', () => {
	assert.deepEqual(parseTasklist('"PiCode.exe","1","Console","1","123,456 K"\r\n"PiCode.exe","2","Console","1","1,000 K"\r\n'), { memory: (123456 + 1000) * 1024, processes: 2 });
	assert.equal(parseTasklist('INFO: No tasks are running which match the specified criteria.\r\n'), undefined);
	assert.deepEqual(parsePs('  2048 PiCode\n  1024 /opt/PiCode/PiCode\n  999 other\n', 'PiCode'), { memory: 3072 * 1024, processes: 2 });
	assert.equal(parsePs('  999 other\n', 'PiCode'), undefined);
});

test('the phone asks with get_performance and nothing else', () => {
	assert.deepEqual(parseClientMessage({ type: 'get_performance' }), { type: 'get_performance' });
});
