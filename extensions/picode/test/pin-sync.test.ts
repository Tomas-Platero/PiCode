/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * One pi, named once.
 *
 * `node --test` runs this file directly (Node's own type stripping). The rule being pinned
 * here: the version the build installs (`build/distribution/runtime.json`, the pin
 * `build/pi-runtime.sh`
 * reads) and the version the source declares as its own dependency (`package.json`,
 * what the SDK's types are checked against) are the **same pi**. Two numbers that can drift apart
 * is the state this whole unification closed: a compile against one version and a runtime on
 * another. Exact — no ranges: the pin's whole point is that a build six months from now is the
 * pi that was measured.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { test } from 'node:test';
import { registerHooks } from 'node:module';

registerHooks({
	resolve(specifier, context, next) {
		return next(specifier.startsWith('.') && !/\.[cm]?[jt]s$/.test(specifier) ? `${specifier}.ts` : specifier, context);
	},
});
const { PRODUCT_INNER } = await import('../src/product-inner.ts');
const { PRODUCT_PACKAGES } = await import('../src/product-packages.ts');
const { agentManifest } = await import('../src/updates-check.ts');

const REPO = path.resolve(import.meta.dirname, '..', '..', '..');
const readJson = (file: string): Record<string, unknown> => JSON.parse(readFileSync(file, 'utf8'));

test('the pin and the source dependency name the same exact pi', () => {
	const pin = readJson(path.join(REPO, 'build', 'distribution', 'runtime.json'));
	const source = readJson(path.join(REPO, 'package.json'));
	const declared = (source['devDependencies'] as Record<string, string> | undefined)?.['@earendil-works/pi-coding-agent'];

	assert.equal(typeof pin['version'], 'string', 'the pin must carry a version');
	assert.match(pin['version'] as string, /^\d+\.\d+\.\d+$/, 'the pin is exact, never a range');
	assert.equal(declared, pin['version'], 'the source dependency must be the pinned pi, exactly');
});

test('everything a pinned piece brings is listed at an exact version', () => {
	const pin = readJson(path.join(REPO, 'build', 'distribution', 'runtime.json'))['version'] as string;
	const list = readFileSync(path.join(REPO, 'updates', 'stable', 'agent', `${pin}.json`), 'utf8');
	assert.notEqual(agentManifest(list, pin), undefined, 'the app must accept the list the build installs from: node build/piece-lists.mjs agent');
	assert.deepEqual(Object.keys(PRODUCT_INNER), PRODUCT_PACKAGES.map(pkg => `${pkg.name}@${pkg.version}`), 'node build/piece-lists.mjs packages');
	const tested = readJson(path.join(REPO, 'updates', 'stable', 'tested-packages.json'))['inner'] as Record<string, unknown>;
	for (const [key, inner] of Object.entries(PRODUCT_INNER)) {
		if (key in tested) { assert.deepEqual(tested[key], inner, `the published list and the release agree on ${key}`); }
	}
});
