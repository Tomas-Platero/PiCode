/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFileSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

registerHooks({
	resolve(specifier, context, nextResolve) {
		if (specifier === 'vscode') { return { url: 'data:text/javascript,export const l10n = { t: text => text };', shortCircuit: true }; }
		return nextResolve(specifier.startsWith('.') && !/\.[cm]?[jt]s$/.test(specifier) ? `${specifier}.ts` : specifier, context);
	},
});

const { clearOldBackups } = await import('../src/memory-update.ts');

test('copies of replaced engines are cleared, and only those', () => {
	const root = mkdtempSync(join(tmpdir(), 'picode-engine-test-'));
	try {
		for (const name of ['engram.exe', 'engram.version', 'engram.exe.bak', 'engram.exe.bak.old-1', 'engram.exe.failed-1']) { writeFileSync(join(root, name), name); }
		clearOldBackups(join(root, 'engram.exe.bak'));
		assert.deepEqual(readdirSync(root).sort(), ['engram.exe', 'engram.exe.failed-1', 'engram.version']);
	} finally { rmSync(root, { recursive: true, force: true }); }
});

test('the copy of an engine that is still running makes room for the next one', { skip: process.platform !== 'win32' }, async () => {
	const root = mkdtempSync(join(tmpdir(), 'picode-engine-test-'));
	const backup = join(root, 'engram.exe.bak');
	copyFileSync(join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'PING.EXE'), backup);
	const running = spawn(backup, ['-n', '60', '127.0.0.1'], { stdio: 'ignore' });
	try {
		await new Promise((resolve, reject) => { running.once('spawn', resolve); running.once('error', reject); });
		clearOldBackups(backup);
		assert.equal(readdirSync(root).includes('engram.exe.bak'), false);
		assert.equal(readdirSync(root).length, 1);
	} finally {
		const gone = new Promise(resolve => running.once('exit', resolve));
		running.kill(); await gone;
		rmSync(root, { recursive: true, force: true, maxRetries: 10 });
	}
});
