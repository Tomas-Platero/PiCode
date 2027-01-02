/*
 * Tests for build/pins.mjs: the rules that decide whether PiCode can take a newer version.
 *
 *   node --test build/pins.test.mjs
 */

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { excludeExtensions, extensionEntryPoints, gentleCompanion, isBreakingStep, isMitLicense, isPublishedModule, innerChanges, nextRuntimePin, satisfies, tarFiles } from './pins.mjs';
import { innerVersions } from './piece-lists.mjs';
import { moveDirectory, testDependencySpecs } from './test-deps.mjs';

test('a runtime candidate keeps its package and the notes of earlier versions', () => {
	assert.deepEqual(nextRuntimePin({ package: '@earendil-works/pi-coding-agent', version: '1.8.0', note: 'Previous review.' }, '1.9.0'), {
		package: '@earendil-works/pi-coding-agent', version: '1.9.0', note: 'Pi 1.9.0: taken by `build/pins.mjs` after the connector tests, their types and the installed-package smoke. Earlier: Previous review.'
	});
	assert.throws(() => nextRuntimePin({ version: '1.8.0' }, 'latest'));
});

test('a major, or the minor of a 0.x, is a step that may break', () => {
	assert.equal(isBreakingStep('4.5.0', '4.5.1'), false);
	assert.equal(isBreakingStep('4.5.0', '4.6.0'), false);
	assert.equal(isBreakingStep('4.5.0', '5.0.0'), true);
	assert.equal(isBreakingStep('0.18.1', '0.18.2'), false);
	assert.equal(isBreakingStep('0.18.1', '0.19.0'), true);
});

test('peer ranges are read the way npm reads them', () => {
	assert.equal(satisfies('1.4.0', '*'), true);
	assert.equal(satisfies('1.4.0', '>=1.2.0'), true);
	assert.equal(satisfies('1.4.0', '>=1.5.0'), false);
	assert.equal(satisfies('1.4.0', '^1.2.0'), true);
	assert.equal(satisfies('1.4.0', '^2.0.0'), false);
	assert.equal(satisfies('0.4.0', '^0.3.0'), false);
	assert.equal(satisfies('1.4.0', '~1.4.0'), true);
	assert.equal(satisfies('1.5.0', '~1.4.0'), false);
	assert.equal(satisfies('1.4.0', '1.x'), true);
	assert.equal(satisfies('1.4.0', '>=1.0.0 <1.4.0'), false);
	assert.equal(satisfies('1.4.0', '^0.9.0 || ^1.0.0'), true);
	assert.equal(satisfies('1.4.0', 'workspace:*'), undefined);
});

test('pi loads each declared file and each top-level entry of a declared folder', () => {
	const files = ['index.ts', 'extensions/a.ts', 'extensions/history/index.ts', 'extensions/history/store.ts', 'lib/x.ts'];
	assert.deepEqual(extensionEntryPoints({ pi: { extensions: ['./extensions'] } }, files), ['extensions/a.ts', 'extensions/history/']);
	assert.deepEqual(extensionEntryPoints({ pi: { extensions: ['./index.ts'] } }, files), ['index.ts']);
	assert.deepEqual(extensionEntryPoints({}, files), []);
});

test('a new gentle-pi extension is excluded from the editor once, and the rest of the list stays', () => {
	const source = readFileSync(new URL('../extensions/picode/src/product-packages.ts', import.meta.url), 'utf8');
	const next = excludeExtensions(source, ['extensions/brand-new.ts', 'extensions/folder/', 'extensions/gentle-tower.ts'], '9.9.9');
	assert.equal(next.split("'!extensions/brand-new.ts',").length, 2);
	assert.equal(next.split("'!extensions/folder/**',").length, 2);
	assert.equal(next.split("'!extensions/gentle-tower.ts',").length, 2, 'an extension already excluded is not repeated');
	assert.equal(next.replace(/\r?\n\t\/\/ New in 9\.9\.9[^\n]*\r?\n\t'!extensions\/brand-new\.ts',\r?\n\t'!extensions\/folder\/\*\*',/, ''), source);
	assert.equal(excludeExtensions(source, ['extensions/gentle-tower.ts'], '9.9.9'), source);
	assert.throws(() => excludeExtensions('', ['extensions/a.ts'], '9.9.9'));
});

test('the memory engine keeps its licence check: MIT with any copyright line, nothing else', () => {
	const license = readFileSync(new URL('./distribution/LICENSE-engram.txt', import.meta.url), 'utf8');
	assert.equal(isMitLicense(license.replace('2026', '2027')), true);
	assert.equal(isMitLicense('Apache License\nVersion 2.0'), false);
	assert.equal(isMitLicense(`${license}\nThe Software may not be sold.`), false);
});

test('the tarball lister reads plain, prefixed and long names', () => {
	const block = (name, size, type = '0', prefix = '') => {
		const header = Buffer.alloc(512);
		header.write(name, 0);
		header.write(size.toString(8).padStart(11, '0'), 124);
		header.write(type, 156);
		header.write(prefix, 345);
		return header;
	};
	const pad = body => Buffer.concat([body, Buffer.alloc((512 - body.length % 512) % 512)]);
	const longPath = `package/${'deep/'.repeat(30)}file.ts`;
	const pax = Buffer.from(`${String(`path=${longPath}\n`.length + 4)} path=${longPath}\n`);
	const tar = Buffer.concat([
		block('package/package.json', 2), pad(Buffer.from('{}')),
		block('extensions/a.ts', 0, '0', 'package'),
		block('PaxHeader', pax.length, 'x'), pad(pax),
		block('truncated', 0),
		block('package/dir', 0, '5'),
		Buffer.alloc(1024),
	]);
	assert.deepEqual(tarFiles(gzipSync(tar)), ['package.json', 'extensions/a.ts', `${'deep/'.repeat(30)}file.ts`]);
});

test('the test dependencies come from the lockfile, aliases kept', () => {
	const lock = { packages: { 'node_modules/typescript': { name: '@typescript/typescript6', version: '6.0.2' }, 'node_modules/playwright': { version: '1.57.0' } } };
	assert.deepEqual(testDependencySpecs(lock, ['playwright', 'typescript']), ['playwright@1.57.0', 'typescript@npm:@typescript/typescript6@6.0.2']);
	assert.throws(() => testDependencySpecs(lock, ['missing']));
});

test('the installed test dependencies move in even when the temporary folder is on another drive', () => {
	const root = mkdtempSync(join(tmpdir(), 'picode-move-'));
	try {
		mkdirSync(join(root, 'from', 'a'), { recursive: true });
		writeFileSync(join(root, 'from', 'a', 'file'), 'x');
		moveDirectory(join(root, 'from'), join(root, 'to'), () => { throw Object.assign(new Error('cross-device'), { code: 'EXDEV' }); });
		assert.equal(readFileSync(join(root, 'to', 'a', 'file'), 'utf8'), 'x');
		assert.equal(existsSync(join(root, 'from')), false);
		assert.throws(() => moveDirectory(join(root, 'to'), join(root, 'other'), () => { throw Object.assign(new Error('denied'), { code: 'EPERM' }); }), /denied/);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test('the Gentle AI program is read from the package that asks for it, and must match the public record', () => {
	const sum = `h1:${'a'.repeat(43)}=`;
	const installer = [
		'export const INSTALLER_VERSION = "5.2.0";',
		'export const GENTLE_AI_WINDOWS_SOURCE_MODULE = "github.com/gentleman-programming/gentle-ai/v5";',
		`export const GENTLE_AI_WINDOWS_SOURCE_MODULE_CHECKSUM = "${sum}";`,
	];
	const companion = { gentleAiVersion: '5.2.0', goModule: 'github.com/gentleman-programming/gentle-ai/v5', goModuleChecksum: sum };
	assert.deepEqual(gentleCompanion(installer.join('\n')), companion);
	assert.throws(() => gentleCompanion(installer.slice(0, 2).join('\n')));
	assert.throws(() => gentleCompanion(installer.join('\n').replace('gentleman-programming', 'someone-else')));
	assert.equal(isPublishedModule(`1\n${companion.goModule} v5.2.0 ${sum}\n`, companion), true);
	assert.equal(isPublishedModule(`1\n${companion.goModule} v5.2.0/go.mod ${sum}\n`, companion), false);
	assert.equal(isPublishedModule(`1\n${companion.goModule} v5.2.0 h1:${'b'.repeat(43)}=\n`, companion), false);
});

test('what a package brings is read from its lockfile, newest first, without what it expects beside it', () => {
	const lock = { packages: {
		'': {}, 'node_modules/one': { version: '1.0.0' }, 'node_modules/b': { version: '1.2.0' }, 'node_modules/one/node_modules/b': { version: '1.10.0' },
		'node_modules/@s/a': { version: '2.0.0' }, 'node_modules/host': { version: '3.0.0', peer: true },
	} };
	assert.deepEqual(Object.entries(innerVersions(lock, 'one')), [['@s/a@2.0.0', '2.0.0'], ['b@1.10.0', '1.10.0'], ['b@1.2.0', '1.2.0']]);
});

test('the pull request says which inner packages are new, gone or at another version', () => {
	assert.deepEqual(innerChanges({ 'a@1.0.0': '', 'b@1.0.0': '', 'c@1.0.0': '' }, { 'a@1.0.0': '', 'b@1.1.0': '', '@s/d@1.0.0': '' }), [
		'Packages it did not bring before: `@s/d@1.0.0`.',
		'Packages it no longer brings: `c@1.0.0`.',
		'Packages inside it at another version: `b@1.1.0`.',
	]);
	assert.deepEqual(innerChanges({ 'a@1.0.0': '' }, { 'a@1.0.0': '' }), []);
});

test('no job of the pins workflow runs the live desktop tests on the elevated runner', () => {
	const workflow = readFileSync(new URL('../.github/workflows/pins.yml', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
	assert.match(workflow, /^env:\n {2}PICODE_SKIP_LIVE: '1'$/m);
});
