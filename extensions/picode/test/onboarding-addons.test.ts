/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/**
 * The setup's Add-ons step, as rules: what it writes for a picked package or extension, what it
 * refuses, and how it reads Open VSX's answer. Runs against a throwaway profile and a fake network.
 */

import assert from 'assert';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';

// Extensionless relative imports need the `.ts` the runtime resolves (see packages-registry.test.ts).
registerHooks({
	resolve(specifier, context, nextResolve) {
		return specifier.startsWith('.') && !/\.[cm]?[jt]s$/.test(specifier) ? nextResolve(`${specifier}.ts`, context) : nextResolve(specifier, context);
	},
});

const { addonsState, extensionSearchUrl, parseExtensionSearch, searchAgentPackages, searchEditorExtensions, setAddonExtension, setAddonPackage } = await import('../src/onboarding-addons.ts');

function paths() {
	const root = mkdtempSync(path.join(tmpdir(), 'picode-addons-'));
	const profileDir = path.join(root, 'profile');
	const userDataPath = path.join(root, 'user-data');
	const extensionsPath = path.join(root, 'extensions');
	for (const dir of [profileDir, userDataPath, extensionsPath]) { mkdirSync(dir, { recursive: true }); }
	return { distributionRoot: root, profileDir, userDataPath, extensionsPath };
}

const declared = (p: ReturnType<typeof paths>) => JSON.parse(readFileSync(path.join(p.profileDir, 'settings.json'), 'utf8')).packages;

test('a picked agent package is declared once and can be taken back', () => {
	const p = paths();
	setAddonPackage(p, '@scope/tool', true);
	setAddonPackage(p, '@scope/tool', true);
	assert.deepStrictEqual(declared(p), ['npm:@scope/tool']);
	assert.deepStrictEqual(addonsState(p).addedPackages, ['@scope/tool']);
	setAddonPackage(p, '@scope/tool', false);
	assert.deepStrictEqual(declared(p), []);
});

test("PiCode's own pinned packages show as included and are never removed from here", () => {
	const p = paths();
	writeFileSync(path.join(p.profileDir, 'settings.json'), JSON.stringify({ packages: ['npm:gentle-pi@5.1.0'] }));
	setAddonPackage(p, 'gentle-pi', true);
	setAddonPackage(p, 'gentle-pi', false);
	assert.deepStrictEqual(declared(p), ['npm:gentle-pi@5.1.0']);
	const state = addonsState(p);
	assert.deepStrictEqual(state.addedPackages, []);
	assert.ok(state.includedPackages.includes('gentle-pi'));
});

test("adding a package keeps PiCode's own entries, object form included, and lists what PiCode ships", () => {
	const p = paths();
	const gentle = { source: 'npm:gentle-pi@5.1.0', extensions: ['!extensions/x.ts'], themes: [] };
	writeFileSync(path.join(p.profileDir, 'settings.json'), JSON.stringify({ packages: [gentle, 'npm:pi-intercom@0.19.0'] }));
	setAddonPackage(p, 'pi-mcp-adapter', true);
	assert.deepStrictEqual(declared(p), [gentle, 'npm:pi-intercom@0.19.0', 'npm:pi-mcp-adapter']);
	setAddonPackage(p, 'pi-mcp-adapter', false);
	assert.deepStrictEqual(declared(p), [gentle, 'npm:pi-intercom@0.19.0']);
	const included = addonsState(paths()).includedPackages;
	for (const name of ['gentle-pi', 'gentle-engram', 'pi-intercom', 'pi-web-access']) {
		assert.ok(included.includes(name), name);
	}
	setAddonPackage(p, 'gentle-engram', true);
	assert.deepStrictEqual(declared(p), [gentle, 'npm:pi-intercom@0.19.0']);
});

test('names and ids that are not plain package names or extension ids are refused', () => {
	const p = paths();
	for (const bad of ['../evil', 'git:https://x', 'a b', '', 42]) {
		assert.throws(() => setAddonPackage(p, bad, true));
	}
	for (const bad of ['noDot', '../a.b', 'a.b/c', '']) {
		assert.throws(() => setAddonExtension(p, bad, true));
	}
});

test('a picked extension waits in the queue the editor installs from, beside imported ones', () => {
	const p = paths();
	const queue = path.join(p.userDataPath, 'picode-import', 'pending-extensions.json');
	mkdirSync(path.dirname(queue), { recursive: true });
	writeFileSync(queue, JSON.stringify(['imported.one']));
	setAddonExtension(p, 'ms-python.python', true);
	assert.deepStrictEqual(JSON.parse(readFileSync(queue, 'utf8')), ['imported.one', 'ms-python.python']);
	setAddonExtension(p, 'MS-Python.Python', false);
	assert.deepStrictEqual(JSON.parse(readFileSync(queue, 'utf8')), ['imported.one']);
});

test('installed extensions are read from the extensions folder', () => {
	const p = paths();
	mkdirSync(path.join(p.extensionsPath, 'esbenp.prettier-vscode-11.0.0'));
	assert.deepStrictEqual(addonsState(p).installedExtensions, ['esbenp.prettier-vscode']);
});

test("Open VSX's answer becomes rows; malformed entries and non-https icons are dropped", () => {
	const rows = parseExtensionSearch({
		extensions: [
			{ namespace: 'ms-python', name: 'python', displayName: 'Python', description: 'Python support', downloadCount: 10, files: { icon: 'https://open-vsx.org/icon.png' } },
			{ namespace: 'x', name: 'y', files: { icon: 'http://insecure/icon.png' } },
			{ namespace: 1, name: 'broken' },
		],
	});
	assert.deepStrictEqual(rows, [
		{ id: 'ms-python.python', name: 'Python', publisher: 'ms-python', description: 'Python support', downloads: 10, icon: 'https://open-vsx.org/icon.png' },
		{ id: 'x.y', name: 'y', publisher: 'x' },
	]);
	assert.match(extensionSearchUrl(''), /sortBy=downloadCount/);
	assert.match(extensionSearchUrl('go lang'), /query=go%20lang&.*sortBy=relevance/);
});

test('a quick filter narrows each gallery; an unknown one changes nothing', async () => {
	assert.match(extensionSearchUrl('', 'linters'), /category=Linters&.*sortBy=downloadCount/);
	assert.match(extensionSearchUrl('rust', 'languages'), /query=rust&category=Programming%20Languages&.*sortBy=relevance/);
	assert.strictEqual(extensionSearchUrl('', 'nope'), extensionSearchUrl(''));
	const asked: string[] = [];
	const fetchFn = async (url: string) => { asked.push(url); return { ok: true, status: 200, json: async () => ({ objects: [] }) }; };
	await searchAgentPackages('', fetchFn, 'mcp');
	await searchAgentPackages('adapter', fetchFn, 'web');
	await searchAgentPackages('', fetchFn, 'nope');
	assert.match(asked[0], /text=keywords(:|%3A)pi-package(\+|%20)mcp(&|$)/);
	assert.match(asked[1], /web(\+|%20)adapter/);
	assert.doesNotMatch(asked[2], /nope/);
});

test('an unreachable gallery gives an empty list, not an error', async () => {
	assert.deepStrictEqual(await searchEditorExtensions('x', async () => { throw new Error('offline'); }), []);
	assert.deepStrictEqual(await searchEditorExtensions('x', async () => ({ ok: false, status: 500, json: async () => ({}) })), []);
});
