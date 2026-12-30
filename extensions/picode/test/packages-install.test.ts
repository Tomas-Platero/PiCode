/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The editor's own package installer, run on its own.
 *
 * The fixtures mirror the situation the installer exists for: a profile whose settings declare
 * packages the disk does not hold. pi's own loader would install each missing one with its own
 * npm process — and on Windows every one of those flashes a console window — so the editor
 * installs the whole missing set first, in one hidden run, and the loader finds nothing to do.
 */

import assert from 'assert';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { tmpdir } from 'node:os';
import { test } from 'node:test';

/**
 * Why the imports below arrive through a hook and not a plain statement.
 *
 * Running a `.ts` file directly, Node strips types but resolves imports as ESM — and ESM has
 * no extensionless resolution, so the sources' `from './packages-registry'` (which the
 * compiler requires extensionless) cannot be found. The hook adds the extension the runtime
 * needs for exactly the relative specifiers that lack one, in this test process only; the
 * compiled build is untouched. The same hook every other test here registers — and it must be
 * registered before the sources are imported, which is why they arrive dynamically below.
 */
registerHooks({
	resolve(specifier, context, nextResolve) {
		if (specifier.startsWith('.') && !/\.[cm]?[jt]s$/.test(specifier)) {
			return nextResolve(`${specifier}.ts`, context);
		}
		return nextResolve(specifier, context);
	},
});

const {
	ensureProfilePackages,
	patchGentleAgentWrites,
	patchGentleNanProvider,
	removeStaleAgentWrites,
	withExactProductDependencies,
	untestedInner,
	withInnerVersions,
	isSafeNpmInstallSpec,
	runtimeFamilyPins,
	scanDeclaredPackages,
	scanRuntimeFamily,
} = await import('../src/packages-install.ts');
const { parseSettings } = await import('../src/packages-data.ts');

test('npm manifest pins product dependencies to installed versions without changing other packages', () => {
	const text = JSON.stringify({ dependencies: { 'gentle-pi': '^5.1.0', 'pi-lens': '^1.0.0' } });
	const result = withExactProductDependencies(text, { 'gentle-pi': '5.2.1' });
	assert.deepEqual(JSON.parse(result), { dependencies: { 'gentle-pi': '5.2.1', 'pi-lens': '^1.0.0' } });
	assert.throws(() => withExactProductDependencies('{broken', { 'gentle-pi': '5.2.1' }));
});

test('what a product package brings is held at the tested versions, and only inside it', () => {
	const inner = { 'pi-web-access@1.0.0': { 'undici@7.1.0': '7.1.0' }, 'pi-web-access@1.1.0': { 'undici@7.2.0': '7.2.0' }, 'gentle-engram@1.0.0': {} };
	const overrides = (text: string | undefined): unknown => JSON.parse(text!).overrides;
	const first = withInnerVersions('{"dependencies":{"undici":"6.0.0"}}', { 'pi-web-access': '1.0.0', 'gentle-engram': '1.0.0' }, inner);
	assert.deepEqual(JSON.parse(first!), { dependencies: { undici: '6.0.0' }, overrides: { 'pi-web-access': { 'undici@7.1.0': '7.1.0' } } });
	assert.equal(withInnerVersions(first, { 'pi-web-access': '1.0.0' }, inner), first, 'nothing to write twice');
	assert.deepEqual(overrides(withInnerVersions(first, { 'pi-web-access': '1.1.0' }, inner)), { 'pi-web-access': { 'undici@7.2.0': '7.2.0' } }, 'a new version replaces the list');
	assert.equal(withInnerVersions(first, { 'pi-web-access': '9.9.9' }, inner), first, 'a version without a list keeps the one it was installed with');
	assert.deepEqual(overrides(withInnerVersions('{"overrides":{"semver":"7.0.0","pi-web-access":{"left-pad":"1.0.0"}}}', { 'pi-web-access': '1.0.0' }, inner)),
		{ semver: '7.0.0', 'pi-web-access': { 'left-pad': '1.0.0', 'undici@7.1.0': '7.1.0' } }, 'what the person wrote stays');
	const theirs = '{"overrides":{"pi-web-access":"0.1.0"}}';
	assert.equal(withInnerVersions(theirs, { 'pi-web-access': '1.0.0' }, inner), theirs);
});

test('gentle-pi NaN fallback accepts the CommonJS module-not-found error only once', () => {
	const before = 'async function loadCompletionsApi() {\n  const stable = await import("@earendil-works/pi-ai/api/openai-completions.lazy").catch((error: unknown) => {\n    const code = (error as { code?: unknown } | null)?.code;\n    if (code !== "ERR_MODULE_NOT_FOUND" && code !== "ERR_PACKAGE_PATH_NOT_EXPORTED") throw error;\n    return undefined;\n  });\n  if (stable) return stable.openAICompletionsApi();\n  return (await import("@earendil-works/pi-ai/compat")).openAICompletionsApi();\n}';
	const after = before.replace('code !== "ERR_PACKAGE_PATH_NOT_EXPORTED"', 'code !== "ERR_PACKAGE_PATH_NOT_EXPORTED" && code !== "MODULE_NOT_FOUND"');
	assert.equal(patchGentleNanProvider(before), after);
	assert.equal(patchGentleNanProvider(after), after);
	assert.equal(patchGentleNanProvider('const unrelated = true;'), 'const unrelated = true;');
});

/** gentle-pi's own write of one agent, as it ships in 5.3. */
const AGENT_WRITE = `function waitForManagedAssetsLock(milliseconds: number): void {
	Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

function replaceManagedAssetFileAtomically(path: string, content: string): void {
	const temporaryPath = join(dirname(path), \`.\${randomUUID()}.tmp\`);
	try {
		writeFileSync(temporaryPath, content, { encoding: "utf8", flag: "wx" });
		renameSync(temporaryPath, path);
	} finally {
		try {
			unlinkSync(temporaryPath);
		} catch {
			// Renamed.
		}
	}
}
`;

test('gentle-pi waits for an agent file that is in use instead of giving up', async t => {
	const dir = mkdtempSync(path.join(tmpdir(), 'picode-agent-write-'));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const patched = patchGentleAgentWrites(AGENT_WRITE);
	assert.notEqual(patched, AGENT_WRITE);
	assert.equal(patchGentleAgentWrites(patched), patched, 'applied once');
	assert.equal(patchGentleAgentWrites('const unrelated = true;'), 'const unrelated = true;');

	// The function as written, over a rename that Windows refuses the first times.
	const load = (source: string, refusals: number, code: string) => {
		let left = refusals;
		const body = stripTypeScriptTypes(source);
		return new Function('join', 'dirname', 'randomUUID', 'writeFileSync', 'unlinkSync', 'renameSync', `${body}\nreturn replaceManagedAssetFileAtomically;`)(
			path.join, path.dirname, randomUUID, writeFileSync, unlinkSync, (from: string, to: string) => {
				if (left-- > 0) { throw Object.assign(new Error(`${code}: rename`), { code }); }
				renameSync(from, to);
			}) as (file: string, text: string) => void;
	};
	const agent = path.join(dir, 'review-reliability.md');
	writeFileSync(agent, 'old');
	assert.throws(() => load(AGENT_WRITE, 2, 'EPERM')(agent, 'new'), /EPERM/, 'what gentle-pi does on its own');
	load(patched, 2, 'EPERM')(agent, 'new');
	assert.equal(readFileSync(agent, 'utf8'), 'new');
	assert.throws(() => load(patched, 1, 'ENOSPC')(agent, 'newer'), /ENOSPC/, 'any other error is still an error');
	assert.deepEqual(readdirSync(dir), ['review-reliability.md'], 'no temporary file stays');
});

test('a half-written agent left by a closed chat is removed, a recent one is not', t => {
	const profile = mkdtempSync(path.join(tmpdir(), 'picode-agent-tmp-'));
	t.after(() => rmSync(profile, { recursive: true, force: true }));
	removeStaleAgentWrites(profile); // no agents yet
	const agents = path.join(profile, 'agents');
	mkdirSync(agents);
	const names = ['.67ad8b93-bde7-4abe-9cd7-b0cc44594951.tmp', '.00000000-0000-4000-8000-000000000000.tmp', 'mine.tmp', 'worker.md'];
	names.forEach(name => writeFileSync(path.join(agents, name), 'x'));
	const old = new Date(Date.now() - 120_000);
	[names[0], names[2], names[3]].forEach(name => utimesSync(path.join(agents, name), old, old));
	removeStaleAgentWrites(profile);
	assert.deepEqual(readdirSync(agents).sort(), names.slice(1).sort());
});

/* ------------------------------------------------------------------ *
 * The spec whitelist: what may reach npm's shell
 * ------------------------------------------------------------------ */

test('a plain, scoped and pinned npm spec passes the whitelist', () => {
	assert.equal(isSafeNpmInstallSpec('pi-memory'), true);
	assert.equal(isSafeNpmInstallSpec('@tintinweb/pi-subagents'), true);
	assert.equal(isSafeNpmInstallSpec('pi-web-access@1.2.3'), true);
	assert.equal(isSafeNpmInstallSpec('@scope/pkg@^1.0.0'), true);
	assert.equal(isSafeNpmInstallSpec('pkg@>=1.0.0'), true);
});

test('a git+https source passes the whitelist', () => {
	assert.equal(isSafeNpmInstallSpec('git+https://github.com/HazAT/pi-interactive-subagents'), true);
});

test('shell metacharacters are rejected, with the reason the refusal names', () => {
	for (const hostile of [
		'pkg; rm -rf /',
		'pkg && calc',
		'pkg`whoami`',
		'pkg$(calc)',
		'pkg|calc',
		'pkg&calc',
		"pkg' ; calc",
		'pkg" ; calc',
		'pkg\ncalc',
		'--legacy-peer-deps',
		'-h',
		'pkg ../../elsewhere',
	]) {
		assert.equal(isSafeNpmInstallSpec(hostile), false, `expected rejection: ${hostile}`);
	}
});

/* ------------------------------------------------------------------ *
 * The scan: what the settings declare against what the disk holds
 * ------------------------------------------------------------------ */

function scanIoFixture(directories: Set<string>, versions: Map<string, string>) {
	return {
		directoryExists: (dir: string): boolean => directories.has(dir),
		manifestVersion: (dir: string): string | undefined => versions.get(dir),
	};
}

const NPM_ROOT = 'C:\\profile\\npm\\node_modules';
const GIT_ROOT = 'C:\\profile\\git';
const join = (parts: string[]): string => parts.join('\\');

test('a missing declared npm package becomes one spec; installed ones and local paths do not', () => {
	const settings = parseSettings(JSON.stringify({
		packages: [
			'npm:pi-notes',
			'npm:pi-lens',
			'npm:specpi@2.0.0',
			'local:tools/skill',
		],
	}));
	const scan = scanDeclaredPackages(
		settings,
		NPM_ROOT,
		GIT_ROOT,
		scanIoFixture(
			new Set([
				join([NPM_ROOT, 'pi-notes']),
				join([NPM_ROOT, 'specpi']),
			]),
			new Map([[join([NPM_ROOT, 'specpi']), '2.0.0']]),
		),
	);
	assert.deepEqual(scan.specs, ['pi-lens']);
	assert.deepEqual(scan.gitClones, []);
	assert.equal(scan.present, 2); // pi-notes, specpi at its pinned version
	assert.equal(scan.skipped, 1); // the local path is not installable
});

test('a stale exact pin is reinstalled, so pi never reinstalls it with its own window', () => {
	const settings = parseSettings(JSON.stringify({ packages: ['npm:specpi@2.0.0'] }));
	const scan = scanDeclaredPackages(
		settings,
		NPM_ROOT,
		GIT_ROOT,
		scanIoFixture(
			new Set([join([NPM_ROOT, 'specpi'])]),
			new Map([[join([NPM_ROOT, 'specpi']), '1.0.0']]),
		),
	);
	assert.deepEqual(scan.specs, ['specpi@2.0.0']);
	assert.equal(scan.present, 0);
});

test('a missing git declaration becomes one clone into the profile git root', () => {
	const settings = parseSettings(JSON.stringify({ packages: ['git:github.com/SomeOne/pi-widgets'] }));
	const scan = scanDeclaredPackages(
		settings,
		NPM_ROOT,
		GIT_ROOT,
		scanIoFixture(new Set(), new Map()),
	);
	assert.deepEqual(scan.gitClones, [{
		url: 'https://github.com/SomeOne/pi-widgets',
		target: join([GIT_ROOT, 'github.com', 'SomeOne', 'pi-widgets']),
	}]);
	assert.deepEqual(scan.specs, []);
});

test('a declaration no parser and no whitelist accepts is refused, not installed', () => {
	const settings = parseSettings(JSON.stringify({ packages: ['npm:pkg;calc'] }));
	const scan = scanDeclaredPackages(
		settings,
		NPM_ROOT,
		GIT_ROOT,
		scanIoFixture(new Set(), new Map()),
	);
	assert.deepEqual(scan.specs, []);
	assert.equal(scan.failedBeforeSpawn, 1);
	assert.equal(scan.rejected.length, 1);
	assert.match(scan.rejected[0]!, /pkg;calc/);
});

/* ------------------------------------------------------------------ *
 * The ensure: one hidden process for the whole missing set
 * ------------------------------------------------------------------ */

interface RecordedCall {
	readonly file: string;
	readonly args: readonly string[];
	readonly options: { readonly cwd: string; readonly windowsHide: boolean };
}

function fakeSpawn(ok = true): { spawn: (file: string, args: readonly string[], options: { cwd: string; windowsHide: boolean }) => Promise<{ ok: boolean; stderr: string }>; calls: RecordedCall[] } {
	const calls: RecordedCall[] = [];
	const spawn = (file: string, args: readonly string[], options: { cwd: string; windowsHide: boolean }) => {
		calls.push({ file, args: [...args], options });
		return Promise.resolve({ ok, stderr: ok ? '' : 'npm error 404 not found' });
	};
	return { spawn, calls };
}

test('profile reconciliation patches only the installed NaN provider, including repeat runs', async () => {
	const profileDir = path.join('profile', 'nan-fix');
	const target = path.join(profileDir, 'npm', 'node_modules', 'gentle-pi', 'lib', 'nan-provider.ts');
	let source = 'async function loadCompletionsApi() { try { await import("@earendil-works/pi-ai/api/openai-completions.lazy"); } catch (error) { if (code !== "ERR_MODULE_NOT_FOUND" && code !== "ERR_PACKAGE_PATH_NOT_EXPORTED") throw error; return import("@earendil-works/pi-ai/compat"); } }';
	const writes: string[] = [];
	const io = {
		readSettingsText: (file: string) => file === target ? source : file === path.join(profileDir, 'settings.json') ? '{"packages":[]}' : undefined,
		writeText: (file: string, text: string) => { writes.push(file); if (file === target) { source = text; } },
		directoryExists: () => false,
		manifestVersion: () => undefined,
	};
	await ensureProfilePackages({ profileDir, productPackages: [], io });
	await ensureProfilePackages({ profileDir, productPackages: [], io });
	assert.deepEqual(writes.filter(file => file.includes('node_modules')), [target]);
	assert.match(source, /code !== "MODULE_NOT_FOUND"/);
});

function optionsFor(profile: string, spawn: (file: string, args: readonly string[], options: { cwd: string; windowsHide: boolean }) => Promise<{ ok: boolean; stderr: string }>) {
	return {
		profileDir: profile,
		productPackages: [],
		spawn,
		io: {
			readSettingsText: (_file: string): string | undefined =>
				JSON.stringify({ packages: ['npm:alpha', 'npm:beta', 'npm:gamma'] }),
			directoryExists: (_dir: string): boolean => false,
			manifestVersion: (_dir: string): string | undefined => undefined,
		},
	};
}

test('three missing packages are installed by exactly one npm process, hidden', async () => {
	const { spawn, calls } = fakeSpawn();
	const profile = 'C:\\profiles\\throwaway';
	const outcome = await ensureProfilePackages(optionsFor(profile, spawn));
	assert.equal(calls.length, 1, 'one process, not one per package');
	assert.equal(calls[0]!.file, 'npm');
	assert.deepEqual(calls[0]!.args.slice(0, 4), ['install', '--save', '--no-audit', '--no-fund']);
	assert.deepEqual(calls[0]!.args.slice(4).sort(), ['alpha', 'beta', 'gamma']);
	assert.equal(calls[0]!.options.windowsHide, true);
	assert.equal(outcome.installed, 3);
	assert.equal(outcome.failed, 0);
	assert.ok(outcome.lines.some(line => /Installed 3 packages/.test(line)), outcome.lines.join('\n'));
});

test('a profile that is already whole spawns nothing and says nothing', async () => {
	const { spawn, calls } = fakeSpawn();
	const profile = 'C:\\profiles\\whole';
	const options = optionsFor(profile, spawn);
	const whole = scanIoFixture(
		new Set([
			join([profile, 'npm', 'node_modules', 'alpha']),
			join([profile, 'npm', 'node_modules', 'beta']),
			join([profile, 'npm', 'node_modules', 'gamma']),
		]),
		new Map(),
	);
	options.io.directoryExists = whole.directoryExists;
	const outcome = await ensureProfilePackages(options);
	assert.equal(calls.length, 0);
	assert.equal(outcome.installed, 0);
	assert.equal(outcome.present, 3);
	assert.deepEqual(outcome.lines, []);
});

test('a failed batch is retried one spec at a time, still hidden, and the failure is a sentence', async () => {
	const { spawn, calls } = fakeSpawn(false);
	const outcome = await ensureProfilePackages(optionsFor('C:\\profiles\\failing', spawn));
	// One batch attempt, then one per spec: four processes for three packages, every one hidden.
	assert.equal(calls.length, 4);
	assert.ok(calls.every(call => call.options.windowsHide === true));
	assert.equal(outcome.installed, 0);
	assert.equal(outcome.failed, 3);
	assert.ok(outcome.lines.some(line => /could not be installed/.test(line)), outcome.lines.join('\n'));
});

test('a refused spec never reaches the shell', async () => {
	const { spawn, calls } = fakeSpawn();
	const options = optionsFor('C:\\profiles\\hostile', spawn);
	options.io.readSettingsText = () => JSON.stringify({ packages: ['npm:pkg;calc', 'npm:alpha'] });
	const outcome = await ensureProfilePackages(options);
	assert.equal(calls.length, 1);
	assert.deepEqual(calls[0]!.args.slice(4), ['alpha']);
	assert.equal(outcome.rejected.length, 1);
});

test("with npm's CLI script the install runs as node over it: no shell, nothing to split on a space", async () => {
	const { spawn, calls } = fakeSpawn();
	const options = { ...optionsFor('C:\\profiles with spaces\\throwaway', spawn), npmCli: 'C:\\node\\npm-cli.js' };
	await ensureProfilePackages(options);
	assert.equal(calls.length, 1);
	assert.equal(calls[0]!.file, process.execPath, 'the CLI script runs under the editor binary, as Node');
	assert.deepEqual(calls[0]!.args, ['C:\\node\\npm-cli.js', 'install', '--save', '--no-audit', '--no-fund', 'alpha', 'beta', 'gamma']);
});


/* ------------------------------------------------------------------ *
 * The runtime's family: the profile carries it, at the runtime's version
 * ------------------------------------------------------------------ */

const RUNTIME = 'C:\dist\resources\pi-runtime';
const FAMILY_SCOPE = join([RUNTIME, 'node_modules', '@earendil-works']);

test('the family and its versions are read off the runtime, never listed by hand', () => {
	const versions = new Map([
		[join([FAMILY_SCOPE, 'pi-ai']), '1.4.0'],
		[join([FAMILY_SCOPE, 'pi-coding-agent']), '1.4.0'],
		// A dist-tag is not a version: nothing to pin the profile to.
		[join([FAMILY_SCOPE, 'pi-next']), 'next'],
	]);
	const io = {
		directoryExists: (): boolean => true,
		manifestVersion: (dir: string): string | undefined => versions.get(dir),
		listDirectory: (dir: string): readonly string[] =>
			dir === FAMILY_SCOPE ? ['pi-coding-agent', 'pi-ai', 'pi-next'] : [],
	};
	assert.deepEqual(runtimeFamilyPins(RUNTIME, io), [
		{ name: '@earendil-works/pi-ai', version: '1.4.0' },
		{ name: '@earendil-works/pi-coding-agent', version: '1.4.0' },
	]);
});

test('a runtime that is not there (a dev tree without the build step) pins nothing', () => {
	const missing = {
		directoryExists: (): boolean => false,
		manifestVersion: (): string | undefined => undefined,
		listDirectory: (): readonly string[] => [],
	};
	assert.deepEqual(runtimeFamilyPins(RUNTIME, missing), []);
});

const PINS = [
	{ name: '@earendil-works/pi-ai', version: '1.4.0' },
	{ name: '@earendil-works/pi-coding-agent', version: '1.4.0' },
];

test('a profile already on the runtime version declares the family and installs nothing', () => {
	const npmRoot = join(['C:\profile', 'npm', 'node_modules']);
	const installed = new Map([
		[join([npmRoot, '@earendil-works', 'pi-ai']), '1.4.0'],
		[join([npmRoot, '@earendil-works', 'pi-coding-agent']), '1.4.0'],
	]);
	const work = scanRuntimeFamily(npmRoot, PINS, {
		directoryExists: (dir: string): boolean => installed.has(dir),
		manifestVersion: (dir: string): string | undefined => installed.get(dir),
	});
	assert.deepEqual(work.specs, []);
	assert.deepEqual(work.declared, {
		'@earendil-works/pi-ai': '1.4.0',
		'@earendil-works/pi-coding-agent': '1.4.0',
	});
});

test('a stale or absent family version is one exact spec per package', () => {
	const npmRoot = join(['C:\profile', 'npm', 'node_modules']);
	const installed = new Map([[join([npmRoot, '@earendil-works', 'pi-ai']), '1.3.0']]);
	const work = scanRuntimeFamily(npmRoot, PINS, {
		// pi-coding-agent is declared but its directory is gone: still work, not silence.
		directoryExists: (): boolean => true,
		manifestVersion: (dir: string): string | undefined => installed.get(dir),
	});
	assert.deepEqual(work.specs, ['@earendil-works/pi-ai@1.4.0', '@earendil-works/pi-coding-agent@1.4.0']);
});

function familyProfileFixture(directory: string, installed: Map<string, string>, manifest: Record<string, unknown>) {
	const written: { file: string; text: string }[] = [];
	const files = new Map<string, string>([
		[join([directory, 'settings.json']), JSON.stringify({ packages: [] })],
		[join([directory, 'npm', 'package.json']), JSON.stringify(manifest, null, '\t')],
		// The product's MCP servers were already offered: these tests are about the family.
		[join([directory, 'product-seeds.json']), JSON.stringify({ mcpServers: ['context7'] })],
	]);
	return {
		written,
		io: {
			readSettingsText: (file: string): string | undefined => files.get(file),
			writeText: (file: string, text: string): void => {
				written.push({ file, text });
				files.set(file, text);
			},
			directoryExists: (dir: string): boolean => installed.has(dir),
			manifestVersion: (dir: string): string | undefined => installed.get(dir),
			listDirectory: (dir: string): readonly string[] => (dir === FAMILY_SCOPE ? ['pi-ai', 'pi-coding-agent'] : []),
		},
	};
}

const RUNTIME_VERSIONS = new Map([
	[join([FAMILY_SCOPE, 'pi-ai']), '1.4.0'],
	[join([FAMILY_SCOPE, 'pi-coding-agent']), '1.4.0'],
]);

test("the profile's manifest takes the runtime's exact versions, and one hidden run aligns the tree", async () => {
	const profile = 'C:\profiles\family';
	const npmRoot = join([profile, 'npm', 'node_modules']);
	const { spawn, calls } = fakeSpawn();
	const fixture = familyProfileFixture(
		profile,
		new Map([
			[join([npmRoot, '@earendil-works', 'pi-ai']), '1.3.0'],
			[join([npmRoot, '@earendil-works', 'pi-coding-agent']), '1.4.0'],
		]),
		{ private: true, dependencies: { 'some-other-package': '^1.0.0' } },
	);
	const options = {
		profileDir: profile,
		productPackages: [],
		runtimeRoot: RUNTIME,
		spawn,
		io: {
			...fixture.io,
			manifestVersion: (dir: string): string | undefined => RUNTIME_VERSIONS.get(dir) ?? fixture.io.manifestVersion(dir),
			listDirectory: (dir: string): readonly string[] => (dir === join([RUNTIME, 'node_modules', '@earendil-works']) ? ['pi-ai', 'pi-coding-agent'] : []),
		},
	};
	const outcome = await ensureProfilePackages(options);
	assert.equal(calls.length, 1, 'one process for the whole family');
	assert.deepEqual(calls[0]!.args.slice(0, 5), ['install', '--save-exact', '--no-audit', '--no-fund', '@earendil-works/pi-ai@1.4.0']);
	// pi-coding-agent is already on 1.4.0, so only the stale one is asked for.
	assert.deepEqual(calls[0]!.args.slice(5), []);
	assert.equal(calls[0]!.options.windowsHide, true);
	assert.equal(outcome.failed, 0);
	// The declaring is written by us, so it lands even though npm is the one that owns the file.
	const manifest = fixture.written.find(entry => entry.file === join([profile, 'npm', 'package.json']));
	assert.ok(manifest, 'the manifest was rewritten');
	const parsed = JSON.parse(manifest!.text);
	assert.deepEqual(parsed.dependencies, {
		'some-other-package': '^1.0.0',
		'@earendil-works/pi-ai': '1.4.0',
		'@earendil-works/pi-coding-agent': '1.4.0',
	});
});

test('a profile whole and already declaring the family costs nothing: no write, no process, no line', async () => {
	const profile = 'C:\profiles\family-whole';
	const npmRoot = join([profile, 'npm', 'node_modules']);
	const { spawn, calls } = fakeSpawn();
	const fixture = familyProfileFixture(
		profile,
		new Map([
			[join([npmRoot, '@earendil-works', 'pi-ai']), '1.4.0'],
			[join([npmRoot, '@earendil-works', 'pi-coding-agent']), '1.4.0'],
		]),
		{
			private: true,
			dependencies: {
				'@earendil-works/pi-ai': '1.4.0',
				'@earendil-works/pi-coding-agent': '1.4.0',
			},
		},
	);
	const outcome = await ensureProfilePackages({
		profileDir: profile,
		productPackages: [],
		runtimeRoot: RUNTIME,
		spawn,
		io: {
			...fixture.io,
			manifestVersion: (dir: string): string | undefined => RUNTIME_VERSIONS.get(dir) ?? fixture.io.manifestVersion(dir),
			listDirectory: (dir: string): readonly string[] => (dir === join([RUNTIME, 'node_modules', '@earendil-works']) ? ['pi-ai', 'pi-coding-agent'] : []),
		},
	});
	assert.equal(calls.length, 0);
	assert.deepEqual(fixture.written, []);
	assert.deepEqual(outcome.lines, []);
});

test('a profile that never met the product servers gets Context7 once, and keeps it removed after', async () => {
	const profile = 'C:\profiles\mcp-offer';
	const { spawn } = fakeSpawn();
	const files = new Map<string, string>([[join([profile, 'settings.json']), JSON.stringify({ packages: [] })]]);
	const io = {
		readSettingsText: (file: string): string | undefined => files.get(file),
		writeText: (file: string, text: string): void => { files.set(file, text); },
		directoryExists: (): boolean => false,
		manifestVersion: (): string | undefined => undefined,
		listDirectory: (): readonly string[] => [],
	};
	const outcome = await ensureProfilePackages({ profileDir: profile, productPackages: [], spawn, io });
	assert.deepEqual(Object.keys(JSON.parse(files.get(join([profile, 'mcp.json']))!).mcpServers), ['context7']);
	assert.ok(outcome.lines.some(line => line.includes('context7')));
	// The owner removes it; the next start leaves it removed.
	files.set(join([profile, 'mcp.json']), JSON.stringify({ mcpServers: {} }));
	await ensureProfilePackages({ profileDir: profile, productPackages: [], spawn, io });
	assert.deepEqual(JSON.parse(files.get(join([profile, 'mcp.json']))!), { mcpServers: {} });
});

test('without a runtime root the run is exactly what it was: declarations only', async () => {
	const profile = 'C:\profiles\no-runtime';
	const npmRoot = join([profile, 'npm', 'node_modules']);
	const { spawn, calls } = fakeSpawn();
	const fixture = familyProfileFixture(profile, new Map(), { private: true });
	await ensureProfilePackages({
		profileDir: profile,
		productPackages: [],
		spawn,
		io: {
			...fixture.io,
			listDirectory: (): readonly string[] => ['pi-ai', 'pi-coding-agent'],
			manifestVersion: (dir: string): string | undefined => RUNTIME_VERSIONS.get(dir) ?? fixture.io.manifestVersion(dir),
		},
	});
	assert.equal(calls.length, 0);
	assert.deepEqual(fixture.written, []);
	assert.ok(npmRoot.length > 0);
});

test('finds what a product package brought at another version, and leaves the person\'s own alone', () => {
	const manifest = JSON.stringify({ dependencies: { 'pi-web-access': '1.0.0', undici: '6.0.0' }, overrides: { 'pi-web-access': { 'a@1.1.0': '1.1.0', 'b@2.0.0': '2.0.0', 'undici@7.0.0': '7.0.0' } } });
	const lock = (packages: object): string => JSON.stringify({ packages: { '': {}, 'node_modules/pi-web-access': { version: '1.0.0', dependencies: { a: '^1.0.0', undici: '*' }, optionalDependencies: { missing: '1' } }, ...packages } });
	assert.deepEqual(untestedInner(manifest, lock({
		'node_modules/a': { version: '1.0.0', dependencies: { b: '^2.0.0' } },
		'node_modules/b': { version: '1.0.0' },
		'node_modules/a/node_modules/b': { version: '2.0.0', dependencies: { a: '*' } },
		'node_modules/undici': { version: '6.0.0' },
		'node_modules/other': { version: '1.0.0', dependencies: { b: '*' } },
	})), ['a'], 'the nested b is the tested one; the outer b belongs to another package');
	assert.deepEqual(untestedInner(manifest, lock({ 'node_modules/a': { version: '1.1.0' } })), []);
	assert.deepEqual(untestedInner(manifest, undefined), []);
	assert.deepEqual(untestedInner('{"overrides":{"pi-web-access":{"a":"1.0.0"}}}', lock({ 'node_modules/a': { version: '1.0.0' } })), [], 'overrides the person wrote are not a tested list');
});
