/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Importing a profile into one that already has settings, providers and logins adds what is
 * missing and never removes or replaces what the target already holds ("yours wins").
 */

import assert from 'assert';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { registerHooks } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

registerHooks({
	resolve(specifier, context, nextResolve) {
		if (specifier.startsWith('.') && !/\.[cm]?[jt]s$/.test(specifier)) {
			return nextResolve(`${specifier}.ts`, context);
		}
		return nextResolve(specifier, context);
	},
});

const { importProfile } = await import('../src/profile-import.ts');

function profiles(): { from: string; to: string; done: () => void } {
	const root = mkdtempSync(path.join(os.tmpdir(), 'picode-import-'));
	const from = path.join(root, 'from');
	const to = path.join(root, 'to');
	mkdirSync(from);
	mkdirSync(to);
	return { from, to, done: () => rmSync(root, { recursive: true, force: true }) };
}

const write = (dir: string, name: string, value: unknown): void => writeFileSync(path.join(dir, name), JSON.stringify(value));
const read = (dir: string, name: string): Record<string, unknown> => JSON.parse(readFileSync(path.join(dir, name), 'utf8'));

test('logins: imported providers are added and existing ones are kept as they were', () => {
	const p = profiles();
	try {
		write(p.to, 'auth.json', { 'openai-codex': { type: 'oauth', access: 'ours' }, nan: { type: 'api_key', key: 'ours' } });
		write(p.from, 'auth.json', { nan: { type: 'api_key', key: 'theirs' }, omni: { type: 'api_key', key: 'theirs' } });
		const report = importProfile({ from: p.from, to: p.to, selection: { credentials: true } });
		assert.strictEqual(report.failed, 0);
		assert.deepStrictEqual(read(p.to, 'auth.json'), {
			'openai-codex': { type: 'oauth', access: 'ours' },
			nan: { type: 'api_key', key: 'ours' },
			omni: { type: 'api_key', key: 'theirs' },
		});
	} finally {
		p.done();
	}
});

test('models: imported providers are added and existing providers are kept', () => {
	const p = profiles();
	try {
		write(p.to, 'models.json', { providers: { mine: { baseUrl: 'a', models: [{ id: 'x' }] } } });
		write(p.from, 'models.json', { providers: { mine: { baseUrl: 'b' }, omni: { baseUrl: 'c' } } });
		importProfile({ from: p.from, to: p.to, selection: { models: true } });
		assert.deepStrictEqual(read(p.to, 'models.json'), {
			providers: { mine: { baseUrl: 'a', models: [{ id: 'x' }] }, omni: { baseUrl: 'c' } },
		});
	} finally {
		p.done();
	}
});

test('settings: existing values win, missing keys and packages are added', () => {
	const p = profiles();
	try {
		write(p.to, 'settings.json', { defaultProvider: 'openai-codex', defaultModel: 'gpt', packages: ['npm:gentle-pi', { source: 'npm:a' }] });
		write(p.from, 'settings.json', { defaultProvider: 'omni', theme: 'dark', packages: ['npm:gentle-pi@1.0.0', 'npm:a', 'npm:b'] });
		importProfile({ from: p.from, to: p.to, selection: { settings: true } });
		const settings = read(p.to, 'settings.json');
		assert.strictEqual(settings['defaultProvider'], 'openai-codex');
		assert.strictEqual(settings['defaultModel'], 'gpt');
		assert.strictEqual(settings['theme'], 'dark');
		assert.deepStrictEqual(settings['packages'], ['npm:gentle-pi', { source: 'npm:a' }, 'npm:b']);
	} finally {
		p.done();
	}
});

test('an empty target still receives the file as it was', () => {
	const p = profiles();
	try {
		write(p.from, 'auth.json', { omni: { type: 'api_key', key: 'k' } });
		const report = importProfile({ from: p.from, to: p.to, selection: { credentials: true } });
		assert.strictEqual(report.copied, 1);
		assert.deepStrictEqual(read(p.to, 'auth.json'), { omni: { type: 'api_key', key: 'k' } });
	} finally {
		p.done();
	}
});

const { profileModelsSignature } = await import('../src/profile-models-signature.ts');

test('the models signature moves when a provider is added, not when a token is refreshed', () => {
	const p = profiles();
	try {
		write(p.to, 'auth.json', { nan: { type: 'api_key', key: 'a' } });
		write(p.to, 'models.json', { providers: { omni: { baseUrl: 'x' } } });
		const before = profileModelsSignature(p.to);
		write(p.to, 'auth.json', { nan: { type: 'api_key', key: 'b' } });
		assert.strictEqual(profileModelsSignature(p.to), before);
		write(p.to, 'auth.json', { nan: { type: 'api_key', key: 'b' }, 'openai-codex': { type: 'oauth' } });
		assert.notStrictEqual(profileModelsSignature(p.to), before);
	} finally {
		p.done();
	}
});
