/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License. See License.txt
 *--------------------------------------------------------------------------------------------*/

/**
 * Loading pi's extensions in a process apart first.
 *
 * What matters: it asks for the extensions this profile really loads and installs nothing, the
 * window gets its turn between one extension and the next, and a message, a broken process or a
 * pi without that loader never leave the window waiting or without its agent.
 */

import assert from 'assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { loadOneByOne, preloadElsewhere, preloadExtensions, type PreloadRequest } from '../src/agent-preload.ts';

const ROOT = path.resolve(os.tmpdir(), 'picode-preload');
const entry = path.join(ROOT, 'dist', 'index.js');
const a = path.join(ROOT, 'a.ts');
const b = path.join(ROOT, 'b.ts');
const request: PreloadRequest = { entry, agentDir: ROOT, cwd: ROOT, projectTrusted: false };

test('loads only the enabled files, with the folder\'s trust, and installs nothing', async () => {
	const loaded: string[][] = [];
	let trusted: boolean | undefined;
	let missing: string | undefined;
	const sdk = {
		SettingsManager: { create: (_cwd: string, _dir: string, options: { projectTrusted: boolean }) => { trusted = options.projectTrusted; return {}; } },
		DefaultPackageManager: class {
			async resolve(onMissing: () => Promise<string>) {
				missing = await onMissing();
				return { extensions: [{ path: a, enabled: true }, { path: b, enabled: false }, { path: 'builtin:mcp', enabled: true }] };
			}
		},
	};
	const found = await preloadExtensions(request, async url => url.endsWith('loader.js') ? { loadExtensionsCached: async (paths: string[]) => { loaded.push([...paths]); } } : sdk);
	assert.deepStrictEqual(found, [a]);
	assert.deepStrictEqual(loaded, [[a]]);
	assert.strictEqual(trusted, false);
	assert.strictEqual(missing, 'skip');
});

test('the window gets a turn between one extension and the next', async () => {
	const order: string[] = [];
	const loader = { loadExtensionsCached: async ([file]: string[]) => { order.push(file); setTimeout(() => order.push('window'), 0); } };
	await loadOneByOne(entry, [a, b], ROOT, new AbortController().signal, async () => loader);
	assert.deepStrictEqual(order, [a, 'window', b, 'window']);
});

test('a waiting message stops the gentle loading, and a pi without that loader is left alone', async () => {
	const waiting = new AbortController();
	const order: string[] = [];
	await loadOneByOne(entry, [a, b], ROOT, waiting.signal, async () => ({ loadExtensionsCached: async ([file]: string[]) => { order.push(file); waiting.abort(); } }));
	assert.deepStrictEqual(order, [a]);
	await loadOneByOne(entry, [a], ROOT, new AbortController().signal, async () => ({}));
});

test('the process apart answers, and one that breaks or is stopped gives nothing', async () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'picode-preload-'));
	const script = (name: string, body: string) => { const file = path.join(dir, name); fs.writeFileSync(file, body); return file; };
	const free = new AbortController().signal;
	assert.deepStrictEqual(await preloadElsewhere(script('ok.cjs', `process.on('message', r => process.send([r.cwd]));`), request, free), [ROOT]);
	assert.deepStrictEqual(await preloadElsewhere(script('bad.cjs', `throw new Error('broken');`), request, free), []);
	const waiting = new AbortController();
	setTimeout(() => waiting.abort(), 50);
	assert.deepStrictEqual(await preloadElsewhere(script('slow.cjs', `setInterval(() => { }, 1000);`), request, waiting.signal), []);
	assert.deepStrictEqual(await preloadElsewhere(script('late.cjs', ''), request, waiting.signal), []);
	fs.rmSync(dir, { recursive: true, force: true });
});
