/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The control panel's process list: only what the editor started, named for a person, and nothing
 * outside that tree is ever stoppable.
 */

import assert from 'assert';
import { registerHooks } from 'node:module';
import { describe, it } from 'node:test';
import type { RawProcess } from '../src/control-panel';

registerHooks({
	resolve(specifier, context, nextResolve) {
		if (specifier.startsWith('.') && !/\.[cm]?[jt]s$/.test(specifier)) {
			return nextResolve(`${specifier}.ts`, context);
		}
		return nextResolve(specifier, context);
	},
});

const { classifyProcess, descendantsOf, editorRoot, parsePsRows, parseWindowsRows, toPanelProcesses, withCpuShare, readInstalledPackages, folderBytes } = await import('../src/control-panel');

const row = (pid: number, ppid: number, name: string, commandLine = '', cpu = 0, memory = 1000): RawProcess => ({ pid, ppid, name, commandLine, cpu, memory });

const tree = [
	row(1, 0, 'explorer.exe'),
	row(10, 1, 'PiCode.exe'),
	row(11, 10, 'PiCode.exe'),
	row(12, 11, 'node.exe', 'node C:\\x\\@earendil-works\\pi\\cli.js --mode rpc', 40),
	row(13, 11, 'engram.exe', 'engram serve', 2),
	row(14, 12, 'conhost.exe'),
	row(15, 12, 'node.exe', 'npx -y @upstash/context7-mcp', 0),
	row(16, 11, 'powershell.exe', 'powershell', 1),
	row(99, 1, 'node.exe', 'node somebody-elses-server.js', 90),
];

describe('control panel processes', () => {
	it('names each program for a person, not by its command line', () => {
		assert.deepStrictEqual(classifyProcess('engram.exe', 'engram serve'), { kind: 'memory', label: 'Memory engine', brand: 'engram' });
		assert.strictEqual(classifyProcess('node.exe', 'npx -y @upstash/context7-mcp').kind, 'mcp');
		assert.strictEqual(classifyProcess('node.exe', 'node C:\\x\\@earendil-works\\pi\\cli.js --mode rpc').label, 'Agent');
		assert.strictEqual(classifyProcess('powershell.exe', '').kind, 'terminal');
		assert.deepStrictEqual(classifyProcess('PiCode.exe', 'PiCode.exe --type=utility --utility-sub-type=node.mojom.NodeService --background'), { kind: 'editor', label: 'Helper' });
		assert.strictEqual(classifyProcess('PiCode.exe', 'PiCode.exe --type=renderer').label, 'Window');
		assert.deepStrictEqual(classifyProcess('node.exe', 'npx -y @supabase/mcp-server-supabase'), { kind: 'mcp', label: 'Connected tool', brand: 'supabase' });
		assert.deepStrictEqual(classifyProcess('git.exe', 'git status'), { kind: 'other', label: 'git' });
	});

	it('finds the main editor process from a helper below it', () => {
		assert.strictEqual(editorRoot(tree, 11, 'PiCode.exe'), 10);
		assert.strictEqual(editorRoot(tree, 10, 'PiCode.exe'), 10);
	});

	it('lists only what the editor started, never a neighbour program', () => {
		const pids = descendantsOf(tree, 10).map(item => item.pid).sort((a, b) => a - b);
		assert.deepStrictEqual(pids, [11, 12, 13, 14, 15, 16]);
		assert.ok(!pids.includes(99));
	});

	it('leaves out shell windows, shares CPU across cores and puts the busiest first', () => {
		const list = toPanelProcesses(tree, 10, 4);
		assert.ok(!list.some(item => item.pid === 14));
		assert.ok(list.some(item => item.pid === 10), 'the main editor process is listed too');
		assert.strictEqual(list[0].pid, 12);
		assert.strictEqual(list[0].cpu, 10);
		assert.ok(list.every(item => item.pid !== 99));
	});

	it('does not let the panel stop the editor itself or an unknown program', () => {
		const list = toPanelProcesses([...tree, row(17, 11, 'git.exe', 'git status')], 10, 4);
		assert.strictEqual(list.find(item => item.pid === 11)?.stoppable, false);
		assert.strictEqual(list.find(item => item.pid === 17)?.stoppable, false);
		assert.strictEqual(list.find(item => item.pid === 12)?.stoppable, true);
	});

	it('reads both the Windows and the ps output, and an empty or broken one as nothing', () => {
		assert.strictEqual(parseWindowsRows('{"pid":4,"ppid":0,"name":"a","commandLine":"","memory":1,"cpu":0}').length, 1);
		assert.deepStrictEqual(parseWindowsRows('not json'), []);
		const rows = parsePsRows('  PID  PPID  CPU   RSS NAME ARGS\n  42     1  3.5  2048 node node server.js\n');
		assert.deepStrictEqual(rows, [{ pid: 42, ppid: 1, cpu: 3.5, memory: 2048 * 1024, name: 'node', commandLine: 'node server.js' }]);
	});

	it('works out the processor share from the time used between two readings', () => {
		const before = { at: 1000, times: new Map([[7, 0]]) };
		// 1 s of processor time in 2 s of wall time: half of one core.
		const [shared] = withCpuShare([{ ...row(7, 1, 'a.exe'), cpuTime: 1e7 }], 3000, before);
		assert.strictEqual(shared.cpu, 50);
		// A program new since the last reading, or a first reading, has nothing to compare with.
		assert.strictEqual(withCpuShare([{ ...row(8, 1, 'b.exe'), cpuTime: 5e7 }], 3000, before)[0].cpu, 0);
		assert.strictEqual(withCpuShare([{ ...row(7, 1, 'a.exe'), cpuTime: 1e7 }], 3000, undefined)[0].cpu, 0);
	});

	it('lists the declared packages with their version and the space they take', async () => {
		const fs = await import('node:fs');
		const os = await import('node:os');
		const nodePath = await import('node:path');
		const dir = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'picode-cp-'));
		try {
			fs.writeFileSync(nodePath.join(dir, 'settings.json'), JSON.stringify({ packages: ['npm:pi-web-access@0.49.0', { source: 'npm:@scope/tool' }, 'git:github.com/x/y', 'npm:pi-web-access'] }));
			const pkg = nodePath.join(dir, 'npm', 'node_modules', 'pi-web-access');
			fs.mkdirSync(pkg, { recursive: true });
			fs.writeFileSync(nodePath.join(pkg, 'package.json'), JSON.stringify({ version: '0.49.0' }));
			fs.writeFileSync(nodePath.join(pkg, 'index.js'), 'x'.repeat(1000));
			const list = readInstalledPackages(dir);
			assert.deepStrictEqual(list.map(item => item.name), ['pi-web-access', '@scope/tool']);
			assert.strictEqual(list[0].version, '0.49.0');
			assert.ok((list[0].bytes ?? 0) >= 1000);
			assert.strictEqual(list[1].version, undefined);
			assert.strictEqual(folderBytes(pkg, 1), undefined, 'a tree past the bound is not guessed at');
			assert.deepStrictEqual(readInstalledPackages(nodePath.join(dir, 'missing')), []);
		} finally {
			fs.rmSync(dir, { recursive: true, force: true });
		}
	});

	it('tells apart helpers that look alike: an extension host, a terminals host, an extension\'s language server', () => {
		assert.strictEqual(classifyProcess('PiCode.exe', 'PiCode.exe --type=utility --utility-sub-type=node.mojom.NodeService --inspect-port=0').label, 'Extensions host');
		assert.deepStrictEqual(classifyProcess('PiCode.exe', 'PiCode.exe d:\\app\\data\\extensions\\dbaeumer.vscode-eslint-3.0.34-universal\\server\\out\\eslintServer.js --node-ipc'), { kind: 'editor', label: 'Language server', detail: 'vscode-eslint' });
		const host = row(30, 10, 'PiCode.exe', 'PiCode.exe --type=utility --utility-sub-type=node.mojom.NodeService');
		const shell = row(31, 30, 'powershell.exe', '');
		const list = toPanelProcesses([...tree, host, shell], 10, 4);
		assert.strictEqual(list.find(item => item.pid === 30)?.label, 'Terminals host');
	});

	it('does not list its own reading of the process list as something PiCode runs', () => {
		const own = row(40, 11, 'powershell.exe', 'powershell.exe -NoProfile -Command Get-CimInstance Win32_Process | ConvertTo-Json');
		assert.ok(!toPanelProcesses([...tree, own], 10, 4).some(item => item.pid === 40));
		const real = row(41, 11, 'powershell.exe', 'powershell.exe -NoLogo');
		assert.ok(toPanelProcesses([...tree, real], 10, 4).some(item => item.pid === 41 && item.kind === 'terminal'));
	});
});
