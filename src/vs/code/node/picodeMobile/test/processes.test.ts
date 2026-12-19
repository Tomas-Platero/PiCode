/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyProcess, parsePsRows, parseWindowsRows, ProcessMonitor, toProcessItems, type ProcessSources, type RawProcess } from '../processes.js';
import { parseClientMessage } from '../protocol.js';

const raw = (pid: number, ppid: number, name: string, commandLine: string, memory = 1000, extra: Partial<RawProcess> = {}): RawProcess => ({ pid, ppid, name, commandLine, memory, cpu: 0, ...extra });

const ROWS: RawProcess[] = [
	raw(1, 0, 'explorer.exe', ''),
	raw(10, 1, 'PiCode.exe', 'C:\\Apps\\PiCode.exe'),
	raw(11, 10, 'PiCode.exe', 'PiCode.exe --type=renderer --secret-token=abc'),
	raw(12, 10, 'PiCode.exe', 'PiCode.exe --type=utility extension-host', 5000, { cpu: 40 }),
	raw(13, 12, 'PiCode.exe', 'C:\\Apps\\resources\\app\\extensions\\dbaeumer.vscode-eslint-3.0.34-universal\\server\\out\\eslintServer.js', 7000, { cpu: 20 }),
	raw(14, 10, 'node.exe', 'node C:\\x\\@earendil-works\\pi-coding-agent --mode rpc', 9000, { cpu: 80 }),
	raw(15, 14, 'node.exe', 'npx @modelcontextprotocol/server-sentry', 3000),
	raw(16, 10, 'conhost.exe', ''),
	raw(17, 10, 'powershell.exe', 'powershell -Command Get-CimInstance Win32_Process'),
	raw(18, 10, 'pwsh.exe', 'pwsh'),
	raw(99, 1, 'chrome.exe', '--type=renderer'),
];

test('only what the editor started is listed, named in plain words, busiest first', () => {
	const items = toProcessItems(ROWS, 10, 4);
	assert.deepEqual(items.map((i) => i.pid), [14, 12, 13, 15, 10, 11, 18]);
	const byPid = new Map(items.map((i) => [i.pid, i]));
	assert.deepEqual([byPid.get(14)!.kind, byPid.get(14)!.label], ['agent', 'Agent']);
	assert.equal(byPid.get(14)!.cpu, 20);
	assert.deepEqual([byPid.get(15)!.kind, byPid.get(15)!.label, byPid.get(15)!.brand], ['mcp', 'Connected tool', 'sentry']);
	assert.deepEqual([byPid.get(13)!.label, byPid.get(13)!.detail], ['Language server', 'vscode-eslint']);
	assert.equal(byPid.get(12)!.label, 'Extensions host');
	assert.equal(byPid.get(11)!.label, 'Window');
	assert.equal(byPid.get(18)!.kind, 'terminal');
	assert.ok(!byPid.has(99) && !byPid.has(1), 'another program is never listed');
	assert.ok(!byPid.has(16) && !byPid.has(17), 'console helpers and our own reading are left out');
});

test('no command line, path or secret reaches the phone', () => {
	const text = JSON.stringify(toProcessItems(ROWS, 10, 4));
	for (const secret of ['secret-token', 'C:\\\\Apps', 'eslintServer.js', 'Get-CimInstance', '--mode rpc']) assert.ok(!text.includes(secret), secret);
});

test('programs that are not the editor are named by their program', () => {
	assert.deepEqual(classifyProcess('git.exe', 'git status'), { kind: 'other', label: 'git' });
	assert.equal(classifyProcess('engram.exe', 'engram serve').kind, 'memory');
	assert.equal(classifyProcess('node.exe', 'node gentle-jobs run').kind, 'job');
});

test('Windows and ps rows are read, and junk is ignored', () => {
	assert.deepEqual(parseWindowsRows('[{"pid":5,"ppid":1,"name":"a.exe","commandLine":"x","memory":10,"cpuTime":100}]').map((r) => [r.pid, r.cpu]), [[5, 0]]);
	assert.deepEqual(parseWindowsRows('{"pid":6,"ppid":1,"name":"b.exe","commandLine":"","memory":1}').map((r) => r.pid), [6]);
	assert.deepEqual(parseWindowsRows('not json'), []);
	assert.deepEqual(parsePsRows('  PID  PPID  CPU  RSS NAME ARGS\n  7  1  12.5  2048 /usr/bin/node node server.js\n').map((r) => [r.pid, r.name, r.memory, r.cpu]), [[7, 'node', 2048 * 1024, 12.5]]);
});

function sources(rounds: RawProcess[][], clock: { t: number }): ProcessSources {
	let n = 0;
	return { readRows: async () => rounds[Math.min(n++, rounds.length - 1)], now: () => clock.t, ownPid: 2, ownName: 'PiCode.exe', cores: 2 };
}

test('the share of the processor is what a program used between two readings', async () => {
	const clock = { t: 0 };
	const a = [raw(1, 0, 'PiCode.exe', 'PiCode.exe', 100, { cpuTime: 0 }), raw(2, 1, 'node.exe', 'node --mode rpc', 100, { cpuTime: 0 })];
	const b = [raw(1, 0, 'PiCode.exe', 'PiCode.exe', 100, { cpuTime: 1e7 }), raw(2, 1, 'node.exe', 'node --mode rpc', 100, { cpuTime: 1e7 })];
	const monitor = new ProcessMonitor(sources([a, b], clock));
	assert.equal((await monitor.list()).items.every((i) => i.cpu === 0), true, 'the first reading has nothing to compare with');
	clock.t = 2000;
	const second = await monitor.list();
	assert.equal(second.items.find((i) => i.pid === 2)?.cpu, 25);
	assert.equal(second.available, true);
});

test('phones asking together or right after each other share one reading', async () => {
	const clock = { t: 0 };
	let reads = 0;
	const monitor = new ProcessMonitor({ readRows: async () => { reads++; return [raw(1, 0, 'PiCode.exe', 'PiCode.exe')]; }, now: () => clock.t, ownPid: 1, ownName: 'PiCode.exe', cores: 1 });
	await Promise.all([monitor.list(), monitor.list(), monitor.list()]);
	clock.t = 500;
	await monitor.list();
	assert.equal(reads, 1);
	clock.t = 1500;
	await monitor.list();
	assert.equal(reads, 2);
});

test('when the system will not say, the phone is told it could not look', async () => {
	const monitor = new ProcessMonitor({ readRows: async () => [], now: () => 0, ownPid: 1, ownName: 'PiCode.exe', cores: 1 });
	assert.deepEqual(await monitor.list(), { at: 0, items: [], available: false });
});

test('the phone asks with get_processes and cannot stop anything', () => {
	assert.deepEqual(parseClientMessage({ type: 'get_processes' }), { type: 'get_processes' });
	assert.equal(typeof parseClientMessage({ type: 'stop_process', pid: 5 }), 'string');
});
