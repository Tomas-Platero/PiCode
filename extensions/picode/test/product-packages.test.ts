/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The packages the product pins in the profile, and the environment it fixes, run on their own.
 *
 * Both modules are rules about names, versions and bytes, so every rule is exercised without a
 * profile, an editor or a process.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import * as path from 'node:path';
import { test } from 'node:test';
import { CHILD_INJECTION_ENV, HOST_ENV, PRODUCT_ENV, applyProductEnv, configHomeEnv, subagentInjectionEnv, withProductEnv } from '../src/product-env.ts';

// `product-packages.ts` imports a sibling the way the compiler wants it (no extension); the
// runtime needs the extension, which this hook adds in this process only.
registerHooks({
	resolve(specifier, context, nextResolve) {
		if (specifier.startsWith('.') && !/\.[cm]?[jt]s$/.test(specifier)) {
			return nextResolve(`${specifier}.ts`, context);
		}
		return nextResolve(specifier, context);
	},
});

const { pointChildPiAtThisPi } = await import('../src/product-env.ts');
const { DISPLACED_PACKAGE_NAMES, GENTLE_PI_TERMINAL_EXTENSIONS, PRODUCT_PACKAGES, isNewerRelease, isProductPackage, productEntry, switchedOff, withProductPackages, withProductPackageVersion } = await import('../src/product-packages.ts');

const GENTLE_PI = { source: 'npm:gentle-pi@5.5.0', extensions: [...GENTLE_PI_TERMINAL_EXTENSIONS], themes: [] };

test('the packaged review runtime matches the gentle-pi version shipped by the product', () => {
	const pin = JSON.parse(readFileSync(new URL('../../../build/distribution/gentle-ai.json', import.meta.url), 'utf8')) as { gentlePiVersion: string; gentleAiVersion: string };
	assert.equal(pin.gentlePiVersion, PRODUCT_PACKAGES.find(pkg => pkg.name === 'gentle-pi')?.version);
	assert.match(pin.gentleAiVersion, /^\d+\.\d+\.\d+$/);
});

test('the product pins gentle-pi, gentle-engram and pi-web-access at exact versions', () => {
	assert.deepEqual(PRODUCT_PACKAGES.map(pkg => `${pkg.name}@${pkg.version}`), ['gentle-pi@5.5.0', 'gentle-engram@0.10.0', 'pi-web-access@0.49.0']);
	for (const pkg of PRODUCT_PACKAGES) {
		assert.match(pkg.version, /^\d+\.\d+\.\d+$/, `${pkg.name} is pinned exactly, never a range`);
	}
});

test('gentle-pi loses its terminal experience and keeps the rest; gentle-engram is whole', () => {
	assert.deepEqual(productEntry(PRODUCT_PACKAGES[0]!), GENTLE_PI);
	assert.equal(productEntry(PRODUCT_PACKAGES[1]!), 'npm:gentle-engram@0.10.0');
	for (const name of ['startup-banner', 'gentle-notifications', 'pi-pretty', 'gentle-herdr-activity', 'gentle-stats', 'gentle-shell', 'runtime-metrics', 'gentle-music', 'gentle-voice', 'gentle-design']) {
		assert.ok(GENTLE_PI_TERMINAL_EXTENSIONS.includes(`!extensions/${name}.ts`), `${name} is excluded`);
	}
	assert.ok(GENTLE_PI_TERMINAL_EXTENSIONS.includes('!extensions/history/**'));
	// Only exclusions: pi reads that as "everything except these".
	assert.ok(GENTLE_PI_TERMINAL_EXTENSIONS.every(pattern => pattern.startsWith('!')));
});

test('gentle-pi does not move the temporary folder of a process that several chats share', () => {
	// Its session scratch points TEMP at a folder of one chat and deletes it when the next one opens.
	assert.ok(GENTLE_PI_TERMINAL_EXTENSIONS.includes('!extensions/session-scratch.ts'));
	// A profile written before this gets the exclusion on the next start.
	const before = { ...GENTLE_PI, extensions: GENTLE_PI_TERMINAL_EXTENSIONS.filter(pattern => pattern !== '!extensions/session-scratch.ts') };
	const result = withProductPackages(JSON.stringify({ packages: [before] }));
	assert.equal(result.changed, true);
	assert.deepEqual(JSON.parse(result.text!).packages[0], GENTLE_PI);
});

test('a profile with no settings gets every product package declared', () => {
	const result = withProductPackages(undefined);
	assert.equal(result.changed, true);
	assert.deepEqual(JSON.parse(result.text!), { packages: [GENTLE_PI, 'npm:gentle-engram@0.10.0', 'npm:pi-web-access@0.49.0'] });
});

test('other entries and other keys stay exactly where they were', () => {
	const source = JSON.stringify({ theme: 'Abyss', packages: ['npm:pi-lens', { source: 'npm:other', extensions: ['x.ts'] }], keepLast: true });
	const result = withProductPackages(source);
	const parsed = JSON.parse(result.text!);
	assert.deepEqual(Object.keys(parsed), ['theme', 'packages', 'keepLast']);
	assert.deepEqual(parsed.packages, ['npm:pi-lens', { source: 'npm:other', extensions: ['x.ts'] }, GENTLE_PI, 'npm:gentle-engram@0.10.0', 'npm:pi-web-access@0.49.0']);
});

test('a ranged, unpinned or differently filtered declaration is put back as the product pins it, in place', () => {
	const source = JSON.stringify({ packages: ['npm:gentle-pi', 'npm:pi-lens', { source: 'npm:gentle-engram@^0.1.0', extensions: [] }] });
	const result = withProductPackages(source);
	assert.equal(result.changed, true);
	assert.deepEqual(JSON.parse(result.text!).packages, [GENTLE_PI, 'npm:pi-lens', 'npm:gentle-engram@0.10.0', 'npm:pi-web-access@0.49.0']);
});

test('a duplicate declaration is dropped', () => {
	const source = JSON.stringify({ packages: ['npm:gentle-engram@0.1.15', 'npm:gentle-engram', 'npm:gentle-pi@4.2.0'] });
	const parsed = JSON.parse(withProductPackages(source).text!);
	assert.deepEqual(parsed.packages, ['npm:gentle-engram@0.10.0', GENTLE_PI, 'npm:pi-web-access@0.49.0']);
});

test('a profile that already declares them as pinned is left byte for byte alone', () => {
	const source = `${JSON.stringify({ packages: [GENTLE_PI, 'npm:gentle-engram@0.10.0', 'npm:pi-web-access@0.49.0'] }, undefined, '\t')}\n`;
	const result = withProductPackages(source);
	assert.equal(result.changed, false);
	assert.equal(result.text, source);
});

test('a name that merely contains a product name is not the product package', () => {
	const source = JSON.stringify({ packages: ['npm:gentle-pi-extras', 'git:github.com/someone/gentle-pi'] });
	const parsed = JSON.parse(withProductPackages(source).text!);
	assert.deepEqual(parsed.packages, ['npm:gentle-pi-extras', 'git:github.com/someone/gentle-pi', GENTLE_PI, 'npm:gentle-engram@0.10.0', 'npm:pi-web-access@0.49.0']);
});

test('a settings file that is not a JSON object is never replaced by a guess', () => {
	for (const text of ['{ not json ', '[]', '"npm:gentle-pi"']) {
		const result = withProductPackages(text);
		assert.equal(result.changed, false);
		assert.equal(result.text, text);
	}
});

test('the pin is a floor: a newer exact version the owner took from the app is kept, an older one is raised', () => {
	const source = JSON.stringify({ packages: ['npm:gentle-pi@99.0.0', 'npm:gentle-engram@0.0.1', 'npm:pi-web-access@99.1.2'] });
	const parsed = JSON.parse(withProductPackages(source).text!);
	assert.deepEqual(parsed.packages, [
		// The filter still comes from the product, whatever the version.
		{ ...GENTLE_PI, source: 'npm:gentle-pi@99.0.0' },
		productEntry(PRODUCT_PACKAGES[1]!),
		'npm:pi-web-access@99.1.2',
	]);
});

test('a range or a prerelease above the floor is not an update the owner took: it goes back to the floor', () => {
	const source = JSON.stringify({ packages: ['npm:gentle-pi@^99.0.0', 'npm:gentle-engram@99.0.0-beta.1'] });
	const parsed = JSON.parse(withProductPackages(source).text!);
	assert.deepEqual(parsed.packages.slice(0, 2), [GENTLE_PI, productEntry(PRODUCT_PACKAGES[1]!)]);
});

test('the app moves one product package up, and never below the floor', () => {
	const moved = withProductPackageVersion(undefined, 'gentle-engram', '99.0.0');
	assert.equal(moved.changed, true);
	assert.ok(JSON.parse(moved.text!).packages.includes('npm:gentle-engram@99.0.0'));
	for (const [name, version] of [['gentle-engram', '0.0.1'], ['gentle-engram', 'latest'], ['gentle-engram', '^99.0.0'], ['pi-lens', '99.0.0']]) {
		assert.deepEqual(withProductPackageVersion('{}', name!, version!), { text: '{}', changed: false }, `${name}@${version}`);
	}
});

test('newer means a newer exact release', () => {
	assert.equal(isNewerRelease('4.5.1', '4.5.0'), true);
	assert.equal(isNewerRelease('4.10.0', '4.9.9'), true);
	assert.equal(isNewerRelease('4.5.0', '4.5.0'), false);
	assert.equal(isNewerRelease('4.4.9', '4.5.0'), false);
	assert.equal(isNewerRelease('5.0.0-rc.1', '4.5.0'), false);
	assert.equal(isNewerRelease(undefined, '4.5.0'), false);
	assert.equal(isProductPackage('gentle-pi'), true);
	assert.equal(isProductPackage('pi-lens'), false);
});

test('an empty list of products changes nothing', () => {
	assert.deepEqual(withProductPackages('{}', [], []), { text: '{}', changed: false });
	assert.deepEqual(withProductPackages('{}', []), { text: '{}', changed: false });
});

test('packages that do what Gentle AI does are switched off: still declared, nothing loaded', () => {
	assert.deepEqual([...DISPLACED_PACKAGE_NAMES], ['@tintinweb/pi-subagents', 'github.com/HazAT/pi-interactive-subagents', 'pi-memory']);
	const source = JSON.stringify({ packages: ['npm:pi-lens', 'npm:@tintinweb/pi-subagents', 'git:github.com/HazAT/pi-interactive-subagents', 'npm:pi-memory@1.2.3'] });
	const packages = JSON.parse(withProductPackages(source).text!).packages;
	assert.equal(packages[0], 'npm:pi-lens');
	assert.deepEqual(packages[1], switchedOff('npm:@tintinweb/pi-subagents'));
	assert.deepEqual(packages[2], switchedOff('git:github.com/HazAT/pi-interactive-subagents'));
	assert.deepEqual(packages[3], switchedOff('npm:pi-memory@1.2.3'));
	assert.equal(switchedOff('x').extensions.length, 0);
});

test('a displaced package the owner already wrote as an object is the owner\'s choice and stays', () => {
	const own = { source: 'npm:pi-memory', extensions: ['extensions/only-this.ts'] };
	const once = JSON.parse(withProductPackages(JSON.stringify({ packages: [own] })).text!).packages;
	assert.deepEqual(once[0], own);
	// And what was switched off is not switched off again: a second run changes nothing.
	const first = withProductPackages(JSON.stringify({ packages: ['npm:pi-memory'] }));
	assert.equal(withProductPackages(first.text).changed, false);
});

test('the product fixes the install and the telemetry switches, and its values win', () => {
	assert.deepEqual({ ...PRODUCT_ENV }, { GENTLE_PI_SKIP_GENTLE_AI_INSTALL: '1', DO_NOT_TRACK: '1', GENTLE_AI_TELEMETRY: '0' });
	assert.deepEqual(withProductEnv({ A: '1', DO_NOT_TRACK: '0' }), { A: '1', ...PRODUCT_ENV });
});

test('applying the product environment sets it, and the host signal, on the target and nothing else', () => {
	const target: NodeJS.ProcessEnv = { KEEP: 'yes' };
	applyProductEnv(target);
	assert.deepEqual(target, { KEEP: 'yes', ...PRODUCT_ENV, ...HOST_ENV });
	assert.deepEqual({ ...HOST_ENV }, { GENTLE_SHELL_INTERACTIVE_HOST: '1' });
});

test('gentle-pi keeps its own files inside the profile, never in the pi of the machine', () => {
	const target: NodeJS.ProcessEnv = {};
	applyProductEnv(target, 'D:\PiCode\data\pi-agent');
	const home = target['GENTLE_PI_CONFIG_HOME'] ?? '';
	assert.ok(home.startsWith('D:\PiCode\data\pi-agent'), home);
	assert.ok(home.endsWith('gentle-ai'), home);
	assert.equal(configHomeEnv('/p')['GENTLE_PI_CONFIG_HOME']?.endsWith('gentle-ai'), true);
	const without: NodeJS.ProcessEnv = {};
	applyProductEnv(without);
	assert.equal(without['GENTLE_PI_CONFIG_HOME'], undefined, 'no profile, no home');
});

test('the host signal rides on this process only, never on an npm run', () => {
	assert.equal(withProductEnv({})['GENTLE_SHELL_INTERACTIVE_HOST'], undefined);
});

test('gentle-pi\'s child pi is the one this editor carries, when there is one', () => {
	const proc = { env: {} as NodeJS.ProcessEnv, argv: ['editor', '/ext-host.js'] };
	assert.equal(pointChildPiAtThisPi('/pi/dist/cli.js', () => true, proc), true);
	assert.equal(proc.argv[1], '/pi/dist/cli.js');
	assert.equal(proc.env['ELECTRON_RUN_AS_NODE'], '1');
	assert.equal(proc.argv[0], 'editor');
});

test('with no pi runtime at that path nothing is touched', () => {
	const proc = { env: {} as NodeJS.ProcessEnv, argv: ['editor', '/ext-host.js'] };
	assert.equal(pointChildPiAtThisPi('/pi/dist/cli.js', () => false, proc), false);
	assert.deepEqual(proc.argv, ['editor', '/ext-host.js']);
	assert.deepEqual(proc.env, {});
});

test('a profile that still declares the durable agent loses that declaration and keeps the rest', () => {
	const before = JSON.stringify({ packages: ['npm:pi-lens', 'npm:@earendil-works/pi-durable@1.4.0', { source: 'npm:@earendil-works/pi-durable' }] });
	const result = withProductPackages(before, []);
	assert.equal(result.changed, true);
	assert.deepEqual(JSON.parse(result.text ?? '{}').packages, ['npm:pi-lens']);
});

test('pi-deepseek-search leaves the profile: its web_search clashes with pi-web-access', () => {
	const before = JSON.stringify({ packages: ['npm:pi-lens', 'npm:pi-deepseek-search', { source: 'npm:pi-deepseek-search@0.3.0' }] });
	const result = withProductPackages(before, []);
	assert.equal(result.changed, true);
	assert.deepEqual(JSON.parse(result.text ?? '{}').packages, ['npm:pi-lens']);
});

test('pi-pretty leaves the profile: its read, find and grep clash with gentle-pi\'s', () => {
	const before = JSON.stringify({ packages: ['npm:pi-lens', 'npm:@heyhuynhgiabuu/pi-pretty', { source: 'npm:@heyhuynhgiabuu/pi-pretty@0.10.3' }] });
	const result = withProductPackages(before, []);
	assert.equal(result.changed, true);
	assert.deepEqual(JSON.parse(result.text ?? '{}').packages, ['npm:pi-lens']);
});

test('every subagent loads only what its agents use: gentle-pi\'s child extensions, codemode, memory and the model fallback', () => {
	const gentle = path.join('/profile', 'npm', 'node_modules', 'gentle-pi');
	const engram = path.join('/profile', 'npm', 'node_modules', 'gentle-engram');
	const fallback = path.join('/connector', 'out', 'subagent-model-fallback.js');
	const present = new Set([fallback, engram, ...['child-context.ts', 'nan-provider.ts', 'quiet-tools.ts'].map(name => path.join(gentle, 'extensions', name))]);
	const env = subagentInjectionEnv(gentle, fallback, file => present.has(file));
	assert.deepEqual(JSON.parse(env[CHILD_INJECTION_ENV]!), {
		version: 1,
		// The rest of the profile's packages stay out: loading them all cost each subagent ~5 s to start.
		noExtensions: true,
		extensionPaths: [path.join(gentle, 'extensions', 'child-context.ts'), path.join(gentle, 'extensions', 'nan-provider.ts'), path.join(gentle, 'extensions', 'quiet-tools.ts'), engram, fallback],
	});
	// Without the fallback file nothing changes: gentle-pi keeps its own list.
	assert.deepEqual(subagentInjectionEnv(gentle, fallback, () => false), {});
});

test('pi-intercom left the product: a profile that declares it loses the declaration', () => {
	for (const entry of ['npm:pi-intercom@0.19.0', 'npm:pi-intercom', { source: 'npm:pi-intercom@0.18.1' }]) {
		const source = JSON.stringify({ packages: [GENTLE_PI, entry, 'npm:pi-lens', 'npm:gentle-engram@0.10.0', 'npm:pi-web-access@0.49.0'] });
		const result = withProductPackages(source);
		assert.equal(result.changed, true);
		assert.deepEqual(JSON.parse(result.text!).packages, [GENTLE_PI, 'npm:pi-lens', 'npm:gentle-engram@0.10.0', 'npm:pi-web-access@0.49.0']);
	}
});
