import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

test('the compatibility smoke runs against a temporary profile and rejects loader errors', () => {
	const root = mkdtempSync(join(tmpdir(), 'picode-pin-smoke-'));
	try {
		const runtime = join(root, 'runtime');
		const profile = join(root, 'profile');
		const dist = join(runtime, 'node_modules', '@earendil-works', 'pi-coding-agent', 'dist');
		const provider = join(profile, 'npm', 'node_modules', 'gentle-pi', 'lib');
		mkdirSync(join(dist, 'core', 'extensions'), { recursive: true });
		mkdirSync(provider, { recursive: true });
		writeFileSync(join(dist, '..', 'package.json'), '{"type":"module"}');
		writeFileSync(join(provider, 'nan-provider.ts'), 'export {};');
		const index = join(dist, 'index.js');
		writeFileSync(index, 'export class DefaultResourceLoader { async reload() {} getExtensions() { return { errors: [] }; } }');
		writeFileSync(join(dist, 'core', 'extensions', 'loader.js'), `export async function loadExtensions() { return { errors: [], runtime: { pendingNativeProviderRegistrations: [{provider: {id:'nan', getModels: () => [{}], streamSimple: () => ({result: async () => ({stopReason:'aborted'})})}}] } }; }`);
		const args = [resolve('build/smoke-pins.mjs'), runtime, profile, root];
		assert.doesNotThrow(() => execFileSync(process.execPath, args, { stdio: 'pipe' }));
		if (process.platform === 'win32') {
			// GitHub's runners name their temporary folder with a short name (`RUNNER~1`).
			const short = execFileSync('cmd.exe', ['/d', '/c', `for %I in ("${root}") do @echo %~sI`], { encoding: 'utf8', windowsVerbatimArguments: true }).trim();
			assert.doesNotThrow(() => execFileSync(process.execPath, args, { stdio: 'pipe', env: { ...process.env, TEMP: short, TMP: short } }));
		}
		writeFileSync(index, 'export class DefaultResourceLoader { async reload() {} getExtensions() { return { errors: ["broken"] }; } }');
		assert.throws(() => execFileSync(process.execPath, args, { stdio: 'pipe' }));
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
