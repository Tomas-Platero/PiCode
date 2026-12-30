/*
 * Tests for the small update package and for the script that swaps a build into place.
 *
 *   node --test build/hotfix.test.mjs
 *
 * They run the real tools on small throwaway trees: nothing here is mocked, so what passes
 * is what the release pipeline and the editor will do.
 */

import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { applyDelta, isDeltaPathAllowed, readManifest, validateManifest } from '../src/vs/platform/update/node/deltaPackage.ts';
import { isRebuildNoise } from './hotfix.mjs';
import { deltaSteps } from '../src/vs/platform/update/node/deltaChain.ts';
import { couldNotPlaceUpdate, failedUpdate, forgetStagedUpdate, keepInstallerFiles, readStagedUpdate, rememberStagedUpdate } from '../src/vs/platform/update/node/stagedUpdate.ts';
import { archiveSwapCommand, archiveSwapScript, archiveSwapScriptPath } from '../src/vs/platform/update/electron-main/archiveSwapScript.ts';

const HOTFIX = join(dirname(fileURLToPath(import.meta.url)), 'hotfix.mjs');
const root = mkdtempSync(join(tmpdir(), 'picode-hotfix-test-'));
after(async () => {
	// The last console of a swap test can take a moment to let go of its folder.
	for (let tries = 0; tries < 20; tries++) {
		try {
			rmSync(root, { recursive: true, force: true });
			return;
		} catch {
			await new Promise(resolve => setTimeout(resolve, 500));
		}
	}
});

function write(base, file, content) {
	const target = join(base, file);
	mkdirSync(dirname(target), { recursive: true });
	writeFileSync(target, content);
}

function hotfix(...args) {
	return spawnSync(process.execPath, [HOTFIX, ...args], { encoding: 'utf8' });
}

/** A tiny build with the same shape as a real one: allowed folders plus things that never travel. */
function makeBuild(name, overrides = {}) {
	const dir = join(root, name);
	const files = {
		'PiCode.exe': 'engine',
		'resources/app/product.json': JSON.stringify({ nameShort: 'PiCode', version: '1.0.0', picodeVersion: '0.4.0', commit: 'a', date: 'd1', checksums: { x: '1' } }),
		'resources/app/package.json': JSON.stringify({ name: 'picode', version: '1.0.0' }),
		'resources/app/out/main.js': 'main v1',
		'resources/app/out/vs/workbench.css': 'css v1',
		'resources/app/extensions/picode/out/a.js': 'ext v1',
		'resources/app/node_modules.asar': 'asar v1',
		'resources/pi-runtime/pi.js': 'pi v1',
		...overrides,
	};
	for (const [file, content] of Object.entries(files)) {
		if (content !== null) {
			write(dir, file, content);
		}
	}
	return dir;
}

describe('which paths a small update may touch', () => {
	test('allows everything PiCode puts next to Electron', () => {
		for (const path of ['resources/app/node_modules.asar', 'resources/app/node_modules/x.js', 'resources/pi-runtime/pi.js', 'resources/memory/engram.exe', 'resources/gentle-ai/v5.4.0/gentle-ai.exe', 'bin/picode', 'resources/app/out/a.js', 'resources/app/extensions/x/y.js', 'resources/app/resources/icon.png', 'resources/onboarding/index.html', 'resources/app/product.json']) {
			assert.equal(isDeltaPathAllowed(path), true, path);
		}
	});

	test('refuses Electron, the profile and anything that could escape', () => {
		for (const path of ['PiCode.exe', 'ffmpeg.dll', 'locales/es.pak', 'data/settings.json', 'unins000.exe', 'resources', 'resources/', '../x.js', 'resources/app/out/../../x.js', '/etc/passwd', 'C:/Windows/x.js', '']) {
			assert.equal(isDeltaPathAllowed(path), false, path);
		}
	});

	test('a manifest that names a forbidden path is refused whole', () => {
		const hash = 'a'.repeat(64);
		assert.throws(() => validateManifest({ schema: 1, kind: 'hotfix', from: 'a', to: 'b', files: [{ path: 'PiCode.exe', sha256: hash, size: 1 }], removed: [] }), { code: 'path' });
		assert.throws(() => validateManifest({ schema: 2, kind: 'hotfix', from: 'a', to: 'b', files: [], removed: [] }), { code: 'manifest' });
		assert.throws(() => validateManifest({ schema: 1, kind: 'weird', from: 'a', to: 'b', files: [], removed: [] }), { code: 'manifest' });
	});
});

describe('making and applying a package', () => {
	const oldDir = makeBuild('old');
	const newDir = makeBuild('new', {
		'resources/app/product.json': JSON.stringify({ nameShort: 'PiCode', version: '1.0.1', picodeVersion: '0.4.1', commit: 'b', date: 'd2', checksums: { x: '2' } }),
		'resources/app/package.json': JSON.stringify({ name: 'picode', version: '1.0.1' }),
		'resources/app/out/main.js': 'main v2',
		'resources/app/out/vs/workbench.css': null,
		'resources/app/out/vs/new.css': 'brand new',
	});
	const pair = (extra = []) => ['--old', oldDir, '--new', newDir, '--from', '0.4.0', '--to', '0.4.1', '--kind', 'hotfix', ...extra];

	test('a package holds only what changed, and old + package equals new', () => {
		const out = join(root, 'delta-ok');
		const made = hotfix('make', ...pair(), '--out', out);
		assert.equal(made.status, 0, made.stderr);
		const manifest = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8'));
		assert.deepEqual(manifest.files.map(file => file.path).sort(), ['resources/app/out/main.js', 'resources/app/out/vs/new.css', 'resources/app/package.json', 'resources/app/product.json']);
		assert.deepEqual(manifest.removed.map(file => file.path), ['resources/app/out/vs/workbench.css']);
		assert.equal(existsSync(join(out, 'files', 'resources/app/extensions/picode/out/a.js')), false, 'unchanged files do not travel');

		const check = hotfix('check', '--old', oldDir, '--new', newDir, '--delta', out);
		assert.equal(check.status, 0, check.stderr);
	});

	test('dependencies, the agent, the memory engine and Gentle AI travel in a package', () => {
		const files = { 'resources/app/node_modules.asar': 'asar v2', 'resources/pi-runtime/pi.js': 'pi v2', 'resources/memory/engram.exe': 'engine v2', 'resources/gentle-ai/v2/gentle-ai.exe': 'gentle v2' };
		const changed = makeBuild('new-programs', files);
		const out = join(root, 'delta-programs');
		const made = hotfix('make', '--old', oldDir, '--new', changed, '--from', '0.4.0', '--to', '0.4.1', '--kind', 'minor', '--out', out);
		assert.equal(made.status, 0, made.stderr);
		assert.deepEqual(JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8')).files.map(file => file.path), Object.keys(files).sort());
		assert.equal(hotfix('check', '--old', oldDir, '--new', changed, '--delta', out).status, 0);
	});

	test('a file the person already has as the package brings it does not stop the update', () => {
		const files = { 'resources/pi-runtime/pi.js': 'pi v2', 'resources/pi-runtime/extra.js': 'new in v2', 'resources/app/out/vs/workbench.css': null };
		const changed = makeBuild('new-agent', files);
		const out = join(root, 'delta-agent');
		assert.equal(hotfix('make', '--old', oldDir, '--new', changed, '--from', '0.4.0', '--to', '0.4.1', '--kind', 'minor', '--out', out).status, 0);
		const target = cpTree(oldDir, 'target-agent');
		write(target, 'resources/pi-runtime/pi.js', 'pi v2');
		write(target, 'resources/pi-runtime/extra.js', 'new in v2');
		rmSync(join(target, 'resources/app/out/vs/workbench.css'));
		const applied = hotfix('apply', '--target', target, '--delta', out, '--from', '0.4.0');
		assert.equal(applied.status, 0, applied.stderr);
		write(target, 'resources/pi-runtime/pi.js', 'a third version');
		assert.equal(hotfix('apply', '--target', target, '--delta', out, '--from', '0.4.0').status, 1, 'any other content still does');
	});

	test('an installed copy takes the same package and stays an installed copy', async () => {
		const out = join(root, 'delta-installed');
		assert.equal(hotfix('make', ...pair(), '--out', out).status, 0);
		const manifest = await readManifest(out);
		const product = 'resources/app/product.json';
		const installed = name => {
			const target = cpTree(oldDir, name);
			write(target, product, JSON.stringify({ ...JSON.parse(readFileSync(join(oldDir, product), 'utf8')), target: 'user' }, undefined, '\t'));
			write(target, 'unins000.exe', 'uninstaller');
			return target;
		};
		const target = installed('target-installed');
		await applyDelta({ targetDir: target, deltaDir: out, manifest, expectedFrom: '0.4.0', installTarget: 'user' });
		assert.deepEqual(JSON.parse(readFileSync(join(target, product), 'utf8')), { ...JSON.parse(readFileSync(join(newDir, product), 'utf8')), target: 'user' });
		assert.equal(readFileSync(join(target, 'unins000.exe'), 'utf8'), 'uninstaller');
		assert.equal(readFileSync(join(target, 'resources/app/out/main.js'), 'utf8'), 'main v2');

		await assert.rejects(applyDelta({ targetDir: installed('target-installed-2'), deltaDir: out, manifest, expectedFrom: '0.4.0' }), { code: 'base' }, 'a portable update never lands on an installed copy');
		await assert.rejects(applyDelta({ targetDir: cpTree(oldDir, 'target-installed-3'), deltaDir: out, manifest, expectedFrom: '0.4.0', installTarget: 'user' }), { code: 'base' });
	});

	test('a release that changes Electron is not offered as a package', () => {
		for (const [file, content] of [['PiCode.exe', 'engine v2'], ['ffmpeg.dll', 'new'], ['locales/es.pak', 'new']]) {
			const changed = makeBuild(`new-${file.replaceAll('/', '_')}`, { [file]: content });
			const made = hotfix('make', '--old', oldDir, '--new', changed, '--from', '0.4.0', '--to', '0.4.1', '--kind', 'hotfix', '--out', join(root, 'delta-no'));
			assert.equal(made.status, 3, `${file}: ${made.stderr}`);
			assert.match(made.stderr, /full download/);
		}
	});

	test('a change to the product identity is refused, a version bump is not', () => {
		const changed = makeBuild('new-identity', { 'resources/app/product.json': JSON.stringify({ nameShort: 'Other', version: '1.0.1', picodeVersion: '0.4.1', commit: 'b', date: 'd2', checksums: { x: '2' } }) });
		const made = hotfix('make', '--old', oldDir, '--new', changed, '--from', '0.4.0', '--to', '0.4.1', '--kind', 'hotfix', '--out', join(root, 'delta-id'));
		assert.equal(made.status, 3, made.stderr);
	});

	test('a payload that was altered after the package was made is refused', () => {
		const out = join(root, 'delta-tamper');
		assert.equal(hotfix('make', ...pair(), '--out', out).status, 0);
		writeFileSync(join(out, 'files', 'resources/app/out/main.js'), 'main EVIL');
		const applied = hotfix('apply', '--target', cpTree(oldDir, 'target-tamper'), '--delta', out, '--from', '0.4.0');
		assert.equal(applied.status, 1);
		assert.match(applied.stderr, /does not match its hash/);
	});

	test('a copy that is not the release the package expects is refused, and left untouched', () => {
		const out = join(root, 'delta-base');
		assert.equal(hotfix('make', ...pair(), '--out', out).status, 0);
		const target = cpTree(oldDir, 'target-base');
		writeFileSync(join(target, 'resources/app/out/main.js'), 'edited by the user');
		const applied = hotfix('apply', '--target', target, '--delta', out, '--from', '0.4.0');
		assert.equal(applied.status, 1);
		assert.equal(readFileSync(join(target, 'resources/app/out/main.js'), 'utf8'), 'edited by the user');
		assert.equal(hotfix('apply', '--target', cpTree(oldDir, 'target-ver'), '--delta', out, '--from', '0.3.0').status, 1, 'wrong release');
	});

	test('the signature is required when the product has a key, and a changed manifest breaks it', () => {
		const { privateKey, publicKey } = generateKeyPairSync('ed25519');
		const keyFile = join(root, 'test-key.pem');
		writeFileSync(keyFile, privateKey.export({ type: 'pkcs8', format: 'pem' }));
		const publicKeyB64 = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');

		const signed = join(root, 'delta-signed');
		assert.equal(hotfix('make', ...pair(['--key', keyFile]), '--out', signed).status, 0);
		assert.equal(hotfix('check', '--old', oldDir, '--new', newDir, '--delta', signed, '--public-key', publicKeyB64).status, 0);

		const unsigned = join(root, 'delta-unsigned');
		assert.equal(hotfix('make', ...pair(), '--out', unsigned).status, 0);
		assert.equal(hotfix('check', '--old', oldDir, '--new', newDir, '--delta', unsigned, '--public-key', publicKeyB64).status, 1, 'unsigned');

		const tampered = join(root, 'delta-signed-tampered');
		cpSync(signed, tampered, { recursive: true });
		writeFileSync(join(tampered, 'manifest.json'), readFileSync(join(tampered, 'manifest.json'), 'utf8').replace('0.4.1', '0.4.2'));
		assert.equal(hotfix('check', '--old', oldDir, '--new', newDir, '--delta', tampered, '--public-key', publicKeyB64).status, 1, 'tampered manifest');

		const other = generateKeyPairSync('ed25519').publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
		assert.equal(hotfix('check', '--old', oldDir, '--new', newDir, '--delta', signed, '--public-key', other).status, 1, 'someone else\'s key');
	});

	function cpTree(from, name) {
		const to = join(root, name);
		cpSync(from, to, { recursive: true });
		return to;
	}
});

describe('files a rebuild changes without changing what they do', () => {
	/** A minimal Windows binary: a link time, a checksum and a version string, nothing else. */
	function binary(linkTime, checksum, version) {
		const buffer = Buffer.alloc(512);
		buffer.write('MZ', 0, 'latin1');
		buffer.writeUInt32LE(0x80, 0x3c);
		buffer.write('PE\0\0', 0x80, 'latin1');
		buffer.writeUInt32LE(linkTime, 0x80 + 8);
		buffer.writeUInt16LE(240, 0x80 + 20);
		buffer.writeUInt16LE(0x20b, 0x80 + 24);
		buffer.writeUInt32LE(checksum, 0x80 + 24 + 64);
		buffer.write(`FileVersion ${version}`, 0x180, 'utf16le');
		return buffer;
	}
	/** An asar archive holding the given files, in the given order. */
	function asar(files) {
		let offset = 0;
		const entries = {};
		for (const [name, content] of files) {
			entries[name] = { size: content.length, offset: String(offset) };
			offset += content.length;
		}
		const json = Buffer.from(JSON.stringify({ files: entries }));
		const headerSize = 8 + json.length;
		const head = Buffer.alloc(16);
		head.writeUInt32LE(4, 0);
		head.writeUInt32LE(headerSize, 4);
		head.writeUInt32LE(headerSize - 4, 8);
		head.writeUInt32LE(json.length, 12);
		return Buffer.concat([head, json, ...files.map(([, content]) => Buffer.from(content))]);
	}
	const product = (version, commit) => JSON.stringify({ nameShort: 'PiCode', version, picodeVersion: '0.4.0', commit, date: 'd', checksums: {} });
	const launcher = (version, commit) => `COMMIT="${commit}"\nVERSION="${version}"\nexec app "$@"\n`;
	const oldDir = makeBuild('noise-old', {
		'resources/app/product.json': product('1.0.7', 'aaaaaaaa'),
		'PiCode.exe': binary(1000, 11, '1.0.7'),
		'bin/picode': launcher('1.0.7', 'aaaaaaaa'),
		'bin/picode-cli.exe': 'cli built once',
		'resources/app/node_modules.asar': asar([['a.js', 'one'], ['b.js', 'two']]),
	});
	const rebuilt = {
		'resources/app/product.json': product('1.0.8', 'bbbbbbbb'),
		'PiCode.exe': binary(2000, 22, '1.0.8'),
		'bin/picode': launcher('1.0.8', 'bbbbbbbb'),
		'bin/picode-cli.exe': 'cli built twice',
		'resources/app/node_modules.asar': asar([['b.js', 'two'], ['a.js', 'one']]),
	};
	const args = (newDir, out, extra = []) => ['--old', oldDir, '--new', newDir, '--from', '0.4.0', '--to', '0.4.1', '--kind', 'hotfix', '--out', out, ...extra];

	test('a rebuild of the same sources is a small package that keeps the person\'s copies', () => {
		const newDir = makeBuild('noise-new', rebuilt);
		const out = join(root, 'delta-noise');
		const vouch = ['--rebuilt-unchanged', 'bin/picode-cli.exe'];
		const made = hotfix('make', ...args(newDir, out, vouch));
		assert.equal(made.status, 0, made.stderr);
		const manifest = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8'));
		assert.deepEqual(manifest.files.map(file => file.path), ['bin/picode', 'resources/app/product.json'], 'the binaries stay; the launcher is text and travels');
		const check = hotfix('check', '--old', oldDir, '--new', newDir, '--delta', out, ...vouch);
		assert.equal(check.status, 0, check.stderr);
		assert.match(check.stdout, /3 kept/);
	});

	/** Gentle AI as a build carries it: the program and the record of what it was built from. */
	const gentle = (program, record = {}, { version = '5.4.0', pin = {} } = {}) => ({
		'resources/gentle-ai/pin.json': JSON.stringify({ gentlePiVersion: '5.5.0', gentleAiVersion: '5.4.0', goModuleChecksum: 'h1:one', ...pin }),
		[`resources/gentle-ai/v${version}/gentle-ai.exe`]: program,
		[`resources/gentle-ai/v${version}/integrity.json`]: `${JSON.stringify({
			version, method: 'go-sumdb-source-build', binarySha256: createHash('sha256').update(program).digest('hex'),
			moduleChecksum: 'h1:one', goVersion: 'go1.25.14', ...record,
		})}\n`,
	});
	const gentleOld = makeBuild('gentle-old', { 'resources/app/product.json': product('1.0.7', 'aaaaaaaa'), ...gentle('built in gai-1gEIQA') });
	const gentleArgs = (newDir, out) => ['--old', gentleOld, '--new', newDir, '--from', '0.4.0', '--to', '0.4.1', '--kind', 'hotfix', '--out', out];

	test('Gentle AI compiled again from the same source stays as the person has it', () => {
		const newDir = makeBuild('gentle-new', { 'resources/app/product.json': product('1.0.8', 'bbbbbbbb'), ...gentle('built in gai-Zk93xT') });
		const out = join(root, 'delta-gentle');
		const made = hotfix('make', ...gentleArgs(newDir, out));
		assert.equal(made.status, 0, made.stderr);
		const manifest = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8'));
		assert.deepEqual(manifest.files.map(file => file.path), ['resources/app/product.json'], 'neither the program nor its record travels');
		const check = hotfix('check', '--old', gentleOld, '--new', newDir, '--delta', out);
		assert.equal(check.status, 0, check.stderr);
		assert.match(check.stdout, /2 kept/, 'the program and its record are kept together');
	});

	test('a newer gentle-pi around the same Gentle AI still makes a small package', () => {
		const newDir = makeBuild('gentle-pi-newer', { 'resources/app/product.json': product('1.0.8', 'bbbbbbbb'), ...gentle('built in gai-Zk93xT', {}, { pin: { gentlePiVersion: '5.6.0' } }) });
		const out = join(root, 'delta-gentle-pi');
		const made = hotfix('make', ...gentleArgs(newDir, out));
		assert.equal(made.status, 0, made.stderr);
		const check = hotfix('check', '--old', gentleOld, '--new', newDir, '--delta', out);
		assert.equal(check.status, 0, check.stderr);
		assert.match(check.stdout, /2 kept/);
	});

	test('Gentle AI built from anything else, or not matching its record, travels', () => {
		for (const [name, files] of [
			['source', gentle('built in gai-Zk93xT', { moduleChecksum: 'h1:two' })],
			['compiler', gentle('built in gai-Zk93xT', { goVersion: 'go1.25.15' })],
			['method', gentle('built in gai-Zk93xT', { method: 'signed-release' })],
			['record', gentle('built in gai-Zk93xT', { binarySha256: 'f'.repeat(64) })],
			['version', gentle('built in gai-Zk93xT', {}, { version: '5.4.1' })],
			['pin', gentle('built in gai-1gEIQA', {}, { pin: { goModuleChecksum: 'h1:two' } })],
			['unreadable', { ...gentle('built in gai-Zk93xT'), 'resources/gentle-ai/v5.4.0/integrity.json': 'not json' }],
		]) {
			const newDir = makeBuild(`gentle-${name}`, { 'resources/app/product.json': product('1.0.8', 'bbbbbbbb'), ...files });
			const out = join(root, `delta-gentle-${name}`);
			const made = hotfix('make', ...gentleArgs(newDir, out));
			assert.equal(made.status, 0, `${name}: ${made.stderr}`);
			assert.ok(readFileSync(join(out, 'manifest.json'), 'utf8').includes('resources/gentle-ai/'), name);
			// The person may hold another build of the same Gentle AI, kept by an earlier small update.
			const target = join(root, `target-gentle-${name}`);
			cpSync(gentleOld, target, { recursive: true });
			write(target, 'resources/gentle-ai/v5.4.0/gentle-ai.exe', 'built in gai-another');
			const applied = hotfix('apply', '--target', target, '--delta', out, '--from', '0.4.0');
			assert.equal(applied.status, 0, `${name}: ${applied.stderr}`);
		}
	});

	test('a real change hidden among the stamps is never kept', () => {
		const vouch = ['--rebuilt-unchanged', 'bin/picode-cli.exe'];
		for (const [file, content, extra] of [
			['bin/picode', `${launcher('1.0.8', 'bbbbbbbb')}echo more\n`, vouch],
			['resources/app/node_modules.asar', asar([['b.js', 'two'], ['a.js', 'ONE']]), vouch],
			['bin/picode-cli.exe', 'cli built twice', []],
		]) {
			const newDir = makeBuild(`noise-real-${file.replaceAll('/', '_')}`, { ...rebuilt, [file]: content });
			const out = join(root, 'delta-noise-real');
			const made = hotfix('make', ...args(newDir, out, extra));
			assert.equal(made.status, 0, `${file}: ${made.stderr}`);
			assert.ok(JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8')).files.some(item => item.path === file), file);
		}
		const engine = makeBuild('noise-real-engine', { ...rebuilt, 'PiCode.exe': Buffer.concat([binary(2000, 22, '1.0.8').subarray(0, 500), Buffer.from('new code!!!!')]) });
		assert.equal(hotfix('make', ...args(engine, join(root, 'delta-noise-engine'), vouch)).status, 3, 'Electron still needs the full download');
	});
});

describe('a Windows program whose version text changed its length', () => {
	/** A binary with a code section, a resource section (an icon and the version text) and one after it. */
	function program({ version, code = 'uses library 5.1.9', icon = 'icon' }) {
		const align = value => Math.ceil(value / 512) * 512;
		const texts = [[3, Buffer.from(icon)], [16, Buffer.from(version, 'utf16le')]];
		const address = 0x3000;
		// One directory level for the types, whose entries point straight at the data.
		const head = 16 + texts.length * 8;
		const rsrc = Buffer.alloc(head + texts.length * 16 + texts.reduce((sum, [, data]) => sum + data.length, 0));
		rsrc.writeUInt16LE(texts.length, 14);
		let at = head + texts.length * 16;
		texts.forEach(([type, data], index) => {
			const entry = head + index * 16;
			rsrc.writeUInt32LE(type, 16 + index * 8);
			rsrc.writeUInt32LE(entry, 20 + index * 8);
			rsrc.writeUInt32LE(address + at, entry);
			rsrc.writeUInt32LE(data.length, entry + 4);
			data.copy(rsrc, at);
			at += data.length;
		});
		const sections = [['.text', 0x1000, Buffer.from(code)], ['.rsrc', address, rsrc], ['.reloc', 0x9000, Buffer.from('relocations')]];
		const header = Buffer.alloc(1024);
		header.write('MZ', 0, 'latin1');
		header.writeUInt32LE(0x80, 0x3c);
		header.write('PE\0\0', 0x80, 'latin1');
		header.writeUInt16LE(0x8664, 0x84);
		header.writeUInt16LE(sections.length, 0x86);
		header.writeUInt16LE(240, 0x94);
		header.writeUInt16LE(0x20b, 0x98);
		header.writeUInt32LE(address, 0x98 + 112 + 16);
		let raw = 1024;
		const bodies = sections.map(([name, rva, data], index) => {
			const entry = 0x98 + 240 + index * 40;
			const body = Buffer.alloc(align(data.length));
			data.copy(body);
			header.write(name, entry, 'latin1');
			header.writeUInt32LE(data.length, entry + 8);
			header.writeUInt32LE(rva, entry + 12);
			header.writeUInt32LE(body.length, entry + 16);
			header.writeUInt32LE(raw, entry + 20);
			raw += body.length;
			return body;
		});
		return Buffer.concat([header, ...bodies]);
	}
	const same = (before, after) => isRebuildNoise('PiCode.exe', program(before), program(after), ['a'.repeat(40), '1.151.9', '5.1.9'], ['b'.repeat(40), '1.151.10', '5.1.10']);

	test('is the same program, however long the text is', () => {
		assert.equal(same({ version: '5.1.9' }, { version: '5.1.10' }), true);
		assert.equal(same({ version: '5.1.9' }, { version: `5.1.10 ${'long '.repeat(200)}` }), true, 'what comes after it moves');
	});

	test('is another program when its code or its icon changed', () => {
		assert.equal(same({ version: '5.1.9' }, { version: '5.1.10', code: 'uses library 5.1.8' }), false);
		assert.equal(same({ version: '5.1.9' }, { version: '5.1.10', icon: 'another' }), false);
	});
});

describe('someone who skipped versions', () => {
	const step = (from, to) => ({ url: `https://x.test/${from}-${to}.zip`, sha256hash: 'a'.repeat(64), from, to });
	const update = { version: 'c', picodeVersion: '5.2.0', delta: { url: 'https://x.test/last.zip', sha256hash: 'a'.repeat(64), from: '5.1.9' }, deltas: [step('5.1.7', '5.1.8'), step('5.1.8', '5.1.9'), step('5.1.9', '5.2.0')] };
	const path = (current, feed = update) => deltaSteps(feed, current)?.map(item => `${item.from}>${item.to}`);

	test('takes every small package between their version and the new one, in order', () => {
		assert.deepEqual(path('5.1.9'), ['5.1.9>5.2.0']);
		assert.deepEqual(path('5.1.7'), ['5.1.7>5.1.8', '5.1.8>5.1.9', '5.1.9>5.2.0']);
	});

	test('downloads the whole version when the packages do not lead there', () => {
		assert.equal(path('5.1.6'), undefined, 'too far behind');
		assert.equal(path('5.2.0'), undefined, 'already there');
		assert.equal(path(undefined), undefined);
		assert.equal(path('5.1.7', { ...update, deltas: [step('5.1.7', '5.1.8'), step('5.1.9', '5.2.0')] }), undefined, 'one is missing');
		assert.equal(path('5.1.7', { ...update, deltas: [step('5.1.7', '5.1.8'), step('5.1.8', '5.1.7')] }), undefined, 'going round in circles');
	});

	test('reads a feed that names a single package', () => {
		assert.deepEqual(path('5.1.9', { ...update, deltas: undefined }), ['5.1.9>5.2.0']);
	});

	test('two packages applied one after another give the last build', async () => {
		const versions = ['1.0.0', '1.0.1', '1.0.2'].map((version, index) => makeBuild(`chain-${index}`, {
			'resources/app/product.json': JSON.stringify({ nameShort: 'PiCode', version, picodeVersion: version, commit: String(index), date: 'd', checksums: {} }),
			'resources/app/out/main.js': `main v${index}`,
			[`resources/pi-runtime/only-in-${index}.js`]: 'x',
		}));
		const target = join(root, 'target-chain');
		cpSync(versions[0], target, { recursive: true });
		for (const index of [0, 1]) {
			const out = join(root, `delta-chain-${index}`);
			assert.equal(hotfix('make', '--old', versions[index], '--new', versions[index + 1], '--from', `1.0.${index}`, '--to', `1.0.${index + 1}`, '--kind', 'minor', '--out', out).status, 0);
			await applyDelta({ targetDir: target, deltaDir: out, manifest: await readManifest(out), expectedFrom: `1.0.${index}` });
		}
		assert.equal(readFileSync(join(target, 'resources/app/out/main.js'), 'utf8'), 'main v2');
		assert.equal(existsSync(join(target, 'resources/pi-runtime/only-in-2.js')), true);
		assert.equal(existsSync(join(target, 'resources/pi-runtime/only-in-0.js')), false);
	});
});

describe('an update that waits beside the app', () => {
	const update = { version: 'new-commit', picodeVersion: '0.4.1' };
	/** An app and the build prepared beside it. */
	function waiting(name, commit = 'new-commit') {
		const app = makeBuild(join(name, 'PiCode'));
		const stagingDir = `${app}.update`;
		makeBuild(join(name, 'PiCode.update'), { 'resources/app/product.json': JSON.stringify({ commit, version: '1.151.18' }) });
		return { app, stagingDir };
	}
	const read = app => readStagedUpdate(app, 'PiCode.exe', '1.151.9');

	test('is found again when PiCode opens, until it is forgotten', async () => {
		const { app, stagingDir } = waiting('ready');
		assert.equal(await read(app), undefined, 'nothing was remembered yet');
		await rememberStagedUpdate(app, { stagingDir, update });
		assert.deepEqual(await read(app), { stagingDir, update });
		assert.equal(await readStagedUpdate(app, 'PiCode.exe', '1.151.18'), undefined, 'it is the version already running');
		assert.equal(await readStagedUpdate(app, 'PiCode.exe', '1.152.0'), undefined, 'a later one was installed by hand meanwhile');
		await forgetStagedUpdate(app);
		assert.equal(await read(app), undefined);
	});

	test('is not used when the folder is gone, is another build, or did not come up before', async () => {
		const other = waiting('other', 'another-commit');
		await rememberStagedUpdate(other.app, { stagingDir: other.stagingDir, update });
		assert.equal(await read(other.app), undefined, 'another build');

		const failed = waiting('failed');
		await rememberStagedUpdate(failed.app, { stagingDir: failed.stagingDir, update });
		write(failed.app, 'data/.update-failed', 'new-commit\r\n');
		assert.equal(await failedUpdate(failed.app), 'new-commit');
		assert.equal(await read(failed.app), undefined, 'it failed');

		const gone = waiting('gone');
		await rememberStagedUpdate(gone.app, { stagingDir: gone.stagingDir, update });
		rmSync(gone.stagingDir, { recursive: true });
		assert.equal(await read(gone.app), undefined, 'the folder is gone');
		write(gone.app, 'data/.update-ready.json', JSON.stringify({ folder: '../../elsewhere', update }));
		assert.equal(await read(gone.app), undefined, 'never a folder somewhere else');
	});

	test('a folder that could not be moved is remembered only by the build it happened to', () => {
		const { app } = waiting('held');
		assert.equal(couldNotPlaceUpdate(app, 'current-commit'), false);
		write(app, 'data/.update-not-placed', 'current-commit\r\n');
		assert.equal(couldNotPlaceUpdate(app, 'current-commit'), true);
		assert.equal(couldNotPlaceUpdate(app, 'new-commit'), false);
		assert.equal(existsSync(join(app, 'data/.update-not-placed')), false);
	});

	test('an installed copy keeps its uninstaller, and nothing else of the old build', async () => {
		const { app, stagingDir } = waiting('installer');
		for (const file of ['unins000.exe', 'unins000.dat', 'tools/inno_updater.exe', 'old-library.dll', 'data/profile.json']) {
			write(app, file, file);
		}
		await keepInstallerFiles(app, stagingDir);
		for (const file of ['unins000.exe', 'unins000.dat', 'tools/inno_updater.exe']) {
			assert.equal(readFileSync(join(stagingDir, file), 'utf8'), file);
		}
		assert.equal(existsSync(join(stagingDir, 'old-library.dll')), false);
		assert.equal(existsSync(join(stagingDir, 'data')), false);
	});
});

describe('the release kind', () => {
	const kind = (...args) => execFileSync(process.execPath, [join(dirname(HOTFIX), 'release.mjs'), 'kind', ...args], { encoding: 'utf8' }).trim();

	test('no small package means a release; an override always wins', () => {
		assert.equal(kind('--delta', 'no'), 'release');
		assert.equal(kind('--delta', 'yes', '--override', 'hotfix'), 'hotfix');
		assert.equal(kind('--delta', 'no', '--override', 'minor'), 'minor');
	});
});

// The script starts the build with `start`, which opens a console window per run: on a desktop
// that is a window popping up mid-work, so these run in CI only (set CI=1 to run them here).
describe('the swap script (Windows)', { skip: process.platform !== 'win32' || !process.env.CI }, () => {
	let counter = 0;

	/** A fake installation: `PiCode.cmd` stands in for the executable. */
	function scenario(newBuildIsHealthy, folder = 'swap') {
		const base = join(root, `${folder}-${counter++}`);
		const app = join(base, 'app');
		const staging = join(base, 'app.update');
		write(app, 'PiCode.cmd', '@echo off\r\necho old> "%~dp0old-started.txt"\r\nexit\r\n');
		write(app, 'version.txt', 'old');
		write(app, 'data/profile.txt', 'the owner\'s settings');
		write(staging, 'version.txt', 'new');
		write(staging, 'PiCode.cmd', newBuildIsHealthy
			? '@echo off\r\nif exist "%~dp0update-verify" (\r\n  if not exist "%~dp0data" mkdir "%~dp0data"\r\n  echo ok> "%~dp0data\\.update-ok"\r\n  del "%~dp0update-verify"\r\n)\r\nexit\r\n'
			: '@echo off\r\nrem a build that never comes up\r\nexit\r\n');
		const script = archiveSwapScriptPath(app, counter);
		writeFileSync(script, archiveSwapScript(app, staging, 'PiCode.cmd', 4999999, newBuildIsHealthy ? 20 : 2, 'new-commit', 'old-commit'));
		return { base, app, script };
	}

	const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

	/**
	 * Runs the script the way the editor does: started by a process that then quits, whose working
	 * folder is the folder being replaced (on Windows the editor always moves into its own folder).
	 * The script deletes itself when it is done.
	 */
	function swap(app, script, onPending = () => { }) {
		const { command, args, options } = archiveSwapCommand(script);
		const starter = `process.chdir(${JSON.stringify(app)});
			const { status } = require('node:child_process').spawnSync(${JSON.stringify(command)}, ${JSON.stringify(args)}, ${JSON.stringify(options)});
			process.exit(status ?? 1);`;
		const started = spawnSync(process.execPath, ['-e', starter], { stdio: 'ignore', timeout: 30000 }); // no pipes: the script would hold them
		assert.equal(started.status, 0);
		finished(app, script, onPending);
	}

	function finished(app, script, onPending = () => { }) {
		for (let tries = 0; tries < 240 && existsSync(script); tries++) {
			if (existsSync(join(app, 'update-verify'))) {
				onPending();
			}
			sleep(500);
		}
		assert.equal(existsSync(script), false, 'the script finished and deleted itself');
	}

	test('a build that comes up replaces the old one and keeps the profile', () => {
		const { app, script, base } = scenario(true);
		write(app, 'my notes & 50%! ñ.txt', 'mine');
		write(app, 'my folder/inside.txt', 'mine too');
		swap(app, script);
		assert.equal(readFileSync(join(app, 'version.txt'), 'utf8'), 'new');
		assert.equal(readFileSync(join(app, 'data/profile.txt'), 'utf8'), 'the owner\'s settings');
		assert.equal(readFileSync(join(app, 'my notes & 50%! ñ.txt'), 'utf8'), 'mine', 'what the person kept there stays');
		assert.equal(readFileSync(join(app, 'my folder/inside.txt'), 'utf8'), 'mine too');
		assert.equal(existsSync(`${app}.old`), false, 'the old build is cleaned up once the new one proved itself');
		assert.equal(existsSync(join(app, 'update-verify')), false);
		assert.equal(existsSync(base), true);
	});

	test('a build that never comes up is replaced by the old one, profile included', () => {
		const { app, script } = scenario(false);
		swap(app, script);
		assert.equal(readFileSync(join(app, 'version.txt'), 'utf8'), 'old', 'the old build is back');
		assert.equal(readFileSync(join(app, 'data/.update-failed'), 'utf8').trim(), 'new-commit', 'and knows which one did not come up');
		assert.equal(readFileSync(join(app, 'data/profile.txt'), 'utf8'), 'the owner\'s settings');
		sleep(1500); // the old build is started again by the script
		assert.equal(existsSync(join(app, 'old-started.txt')), true, 'and it was started');
		assert.equal(existsSync(`${app}.bad`), false);
		assert.equal(existsSync(`${app}.old`), false);
	});

	test('a folder with accents and symbols in its name is replaced too', () => {
		const { app, script } = scenario(true, 'José & co! 100% (ñ) [1]');
		// A real program that ends at once: Windows cannot open a `.cmd` under such a path.
		cpSync(join(process.env.SystemRoot, 'System32', 'where.exe'), join(`${app}.update`, 'PiCode.exe'));
		writeFileSync(script, readFileSync(script, 'utf8').replace('EXE=PiCode.cmd', 'EXE=PiCode.exe'));
		swap(app, script, () => writeFileSync(join(app, 'data', '.update-ok'), 'ok'));
		assert.equal(readFileSync(join(app, 'version.txt'), 'utf8'), 'new');
		assert.equal(readFileSync(join(app, 'data/profile.txt'), 'utf8'), 'the owner\'s settings');
	});

	test('files the editor keeps open inside its folder do not stop the swap', () => {
		const { app, script, base } = scenario(true);
		const { command, args, options } = archiveSwapCommand(script);
		// Electron's own files are open and inheritable, which Node cannot reproduce: 19 is
		// shared for reading and writing, and inheritable.
		const starter = join(base, 'starter.ps1');
		writeFileSync(starter, `$ErrorActionPreference = 'Stop'
$held = New-Object IO.FileStream('${join(app, 'version.txt')}', [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]19)
$info = New-Object Diagnostics.ProcessStartInfo('${command}', '${args.map(arg => arg.includes(' ') ? `"${arg}"` : arg).join(' ').replaceAll("'", "''")}')
$info.UseShellExecute = $false; $info.CreateNoWindow = $true; $info.WorkingDirectory = '${options.cwd}'
[Diagnostics.Process]::Start($info).WaitForExit()
$held.Close()
`);
		const started = spawnSync(command, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', starter], { stdio: 'ignore', timeout: 30000 });
		assert.equal(started.status, 0);
		finished(app, script);
		assert.equal(readFileSync(join(app, 'version.txt'), 'utf8'), 'new');
	});

	test('when the folder cannot be moved, the old build is opened again', () => {
		const { app, script } = scenario(true);
		writeFileSync(script, readFileSync(script, 'utf8').replace('lss 30', 'lss 2'));
		// Something outside the editor keeps working inside the folder.
		const holder = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { cwd: app, stdio: 'ignore' });
		try {
			swap(app, script);
			sleep(1500);
			assert.equal(readFileSync(join(app, 'version.txt'), 'utf8'), 'old');
			assert.equal(existsSync(join(app, 'old-started.txt')), true, 'nobody is left with a closed editor');
			assert.equal(readFileSync(join(app, 'data/.update-not-placed'), 'utf8').trim(), 'old-commit', 'an installed copy will use its installer');
			assert.equal(existsSync(`${app}.update`), true);
		} finally {
			holder.kill();
		}
	});

	test('going back closes only the build that failed, never another copy with the same name', () => {
		const { app, script } = scenario(false);
		const lines = readFileSync(script, 'utf8');
		assert.doesNotMatch(lines, /taskkill/i);
		// Another copy, running from its own folder, under the name the script is told to close.
		const other = join(dirname(app), 'other');
		mkdirSync(other);
		cpSync(process.execPath, join(other, 'PiCode.exe'));
		const running = spawn(join(other, 'PiCode.exe'), ['-e', 'setTimeout(() => {}, 120000)'], { stdio: 'ignore' });
		try {
			swap(app, script);
			assert.equal(readFileSync(join(app, 'version.txt'), 'utf8'), 'old');
			process.kill(running.pid, 0); // throws when it is gone
		} finally {
			running.kill();
		}
	});
});

before(() => { });
