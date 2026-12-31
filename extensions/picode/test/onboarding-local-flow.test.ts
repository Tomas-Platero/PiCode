/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved. Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/// <reference lib="dom" />

import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { chromium } from 'playwright';

test('continuing without an account offers local import without scanning until requested', async t => {
	const chrome = process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : chromium.executablePath();
	if (!existsSync(chrome)) {
		t.skip('A local Chromium browser is not available');
		return;
	}
	let browser;
	try {
		browser = await chromium.launch({ executablePath: chrome, headless: true });
	} catch {
		t.skip('The local Chromium browser could not be started');
		return;
	}
	t.after(() => browser.close());
	const page = await browser.newPage();
	page.setDefaultTimeout(5000);
	await page.addInitScript(() => {
		const mock = window as any;
		mock.calls = [];
		mock.pending = [];
		mock.completed = 0;
		mock.deferScans = false;
		mock.deferApply = false;
		mock.nextPlan = 'pro';
		const snapshot = { accountAvailable: true, layout: 'editor', runtime: 'internal', providers: [], packages: [], orphanCredentials: [], extras: { mcp: true, context: true, voice: false }, voiceAvailable: false };
		mock.picode = {
			bootstrap: async () => ({ mode: 'first-run', snapshot, systemLanguages: ['en'], syncAvailable: true }),
			command: async (name: string, payload: any) => {
				mock.calls.push({ name, payload });
				if (name === 'importScan' && mock.deferScans) {
					return await new Promise(resolve => mock.pending.push({ source: payload.source, resolve })).finally(() => { mock.completed++; });
				}
				if (name === 'importApply' && mock.deferApply) {
					return await new Promise(resolve => { mock.resolveApply = resolve; });
				}
				const catalog = { pi: { found: true, categories: [{ id: 'preferences', count: 1, items: [{ id: 'settings', label: 'Settings' }], bulk: true }] }, vscode: [] };
				const result = { categories: [{ category: 'preferences', status: 'done', added: 1, skipped: 0 }], queuedExtensions: [] };
				return { ok: true, snapshot, data: name === 'importScan' ? catalog : name === 'importApply' ? result : {} };
			},
			finish: async () => { },
			onShowImport: () => () => { },
			account: { onState: () => () => { }, onEvent: () => () => { }, signIn: async () => ({ ok: true, email: 'person@example.test', plan: mock.nextPlan }), signOut: async () => ({ ok: true }) },
			sync: {
				start: async () => {
					if (mock.syncHangs) { mock.syncCalls.push('start'); return new Promise(resolve => { mock.releaseSync = () => resolve({ ok: true, conflicts: [] }); }); }
					mock.syncCalls.push('start'); return mock.syncFails ? { ok: false, error: 'Offline' } : { ok: true, conflicts: [{ id: 'one', resource: 'settings', profile: '', item: undefined }] }; },
				resolve: async (id: string, side: string) => { mock.syncCalls.push(`${id}:${side}`); return { ok: true, conflicts: [] }; },
				finish: async () => { mock.syncCalls.push('finish'); return { ok: true, snapshot: { ...snapshot, layout: 'agent' } }; },
				cancel: async () => ({ ok: true }),
				abort: async () => { mock.syncCalls.push('abort'); return { ok: true }; },
			},
			signIn: { onEvent: () => () => { } },
		};
	});
	await page.goto(new URL('../../../resources/onboarding/index.html', import.meta.url).href);
	await page.getByRole('button', { name: 'Continue without an account' }).click();
	assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Bring your setup');
	assert.equal(await page.evaluate(() => (window as any).calls.some((call: any) => call.name === 'importScan')), false);
	await page.getByRole('radio', { name: 'Pi', exact: true }).focus();
	await page.keyboard.press('ArrowRight');
	assert.equal(await page.getByRole('radio', { name: 'VS Code', exact: true }).getAttribute('aria-checked'), 'true');
	assert.equal(await page.evaluate(() => (window as any).calls.some((call: any) => call.name === 'importScan')), false);
	await page.getByRole('button', { name: 'Continue', exact: true }).click();
	await page.waitForFunction(() => (window as any).calls.some((call: any) => call.name === 'importScan'));
	assert.equal(await page.evaluate(() => (window as any).calls.find((call: any) => call.name === 'importScan').payload.source), 'vscode');
	assert.equal(await page.evaluate(() => (window as any).calls.find((call: any) => call.name === 'importScan').payload.product), 'code');
	await page.waitForFunction(() => document.activeElement?.matches('.imp-heading h2'));
	assert.equal(await page.locator('#import-view').getAttribute('role'), 'dialog');
	assert.equal(await page.locator('.imp-source.is-active strong').textContent(), 'VS Code');
	await page.locator('.imp-close').click();
	assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Continue');
	await page.getByRole('radio', { name: 'VSCodium', exact: true }).click();
	await page.getByRole('button', { name: 'Continue', exact: true }).click();
	assert.equal(await page.locator('.imp-source.is-active strong').textContent(), 'VSCodium');
	await page.locator('.imp-close').click();
	// The less common programs: looked for only when chosen, and only those found are shown.
	await page.evaluate(() => { (window as any).deferScans = true; (window as any).calls = []; });
	await page.getByRole('radio', { name: 'Other apps', exact: true }).click();
	assert.equal(await page.evaluate(() => (window as any).calls.length), 0);
	await page.getByRole('button', { name: 'Continue', exact: true }).click();
	await page.waitForFunction(() => (window as any).pending.length === 1);
	await page.evaluate(() => {
		const mock = window as any;
		const has = (source: string, name: string, found: boolean) => ({ source, name, found, categories: found ? [{ id: 'skills', count: 1, items: [{ id: 'a', label: 'a' }] }] : [] });
		mock.pending[0].resolve({ ok: true, data: { pi: { found: true, categories: [] }, vscode: [], assistants: [has('claude', 'Claude Code', true), has('hermes', 'Hermes', true), has('zed', 'Zed', false)] } });
		mock.pending = [];
		mock.deferScans = false;
	});
	await page.waitForFunction(() => document.querySelector('.imp-source.is-active strong')?.textContent === 'Hermes');
	await page.evaluate(() => { (window as any).completed = 0; });
	assert.equal(await page.evaluate(() => (window as any).calls[0].payload.source), undefined);
	assert.equal(await page.locator('.imp-source', { hasText: 'Zed' }).count(), 0);
	await page.locator('.imp-close').click();
	await page.getByRole('radio', { name: 'Pi', exact: true }).click();
	await page.getByRole('button', { name: 'Continue', exact: true }).click();
	await page.getByRole('checkbox', { name: 'Preferences' }).check();
	assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Preferences');
	await page.evaluate(() => { (window as any).deferApply = true; });
	await page.getByRole('button', { name: 'Import 1' }).click();
	assert.equal(await page.locator('.imp-close').isDisabled(), true);
	assert.equal(await page.locator('.imp-source').first().isDisabled(), true);
	assert.equal(await page.getByRole('checkbox', { name: 'Preferences' }).isDisabled(), true);
	await page.keyboard.press('Escape');
	assert.equal(await page.locator('#import-view').isVisible(), true);
	await page.evaluate(() => (window as any).resolveApply({ ok: true, data: { categories: [{ category: 'preferences', status: 'done', added: 1, skipped: 0 }], queuedExtensions: [] } }));
	await page.getByRole('button', { name: 'Import more' }).click();
	assert.equal(await page.locator('.step.active h1').textContent(), 'Bring your setup');
	await page.getByRole('radio', { name: 'VSCodium', exact: true }).click();
	await page.getByRole('button', { name: 'Continue', exact: true }).click();
	assert.equal(await page.locator('.imp-source.is-active strong').textContent(), 'VSCodium');
	await page.locator('.imp-close').click();
	await page.evaluate(() => { (window as any).deferApply = false; });
	await page.getByRole('radio', { name: 'Pi', exact: true }).click();
	await page.getByRole('button', { name: 'Continue', exact: true }).click();
	await page.getByRole('checkbox', { name: 'Preferences' }).check();
	await page.getByRole('button', { name: 'Import 1' }).click();
	await page.getByRole('button', { name: 'Done' }).click();
	assert.equal(await page.locator('.step.active').getAttribute('data-step'), 'layout');
	await page.locator('#back').click();
	await page.getByRole('button', { name: 'Start from scratch' }).click();
	assert.equal(await page.locator('.step.active').getAttribute('data-step'), 'layout');

	await page.locator('#back').click();
	await page.evaluate(() => { (window as any).deferScans = true; });
	await page.getByRole('radio', { name: 'VS Code', exact: true }).click();
	await page.getByRole('button', { name: 'Continue', exact: true }).click();
	await page.waitForFunction(() => (window as any).pending.length === 1);
	await page.locator('.imp-close').click();
	await page.getByRole('radio', { name: 'Pi', exact: true }).click();
	await page.getByRole('button', { name: 'Continue', exact: true }).click();
	await page.waitForFunction(() => (window as any).pending.length === 2);
	await page.evaluate(() => {
		const pending = (window as any).pending;
		pending[1].resolve({ ok: true, data: { pi: { found: true, categories: [] }, vscode: [] } });
	});
	await page.waitForFunction(() => document.querySelector('.imp-source.is-active strong')?.textContent?.includes('agent'));
	await page.evaluate(() => {
		const pending = (window as any).pending;
		pending[0].resolve({ ok: true, data: { vscode: [{ product: 'code', name: 'VS Code', found: true, categories: [] }] } });
	});
	await page.waitForFunction(() => (window as any).completed === 2);
	assert.match(await page.locator('.imp-source.is-active strong').textContent() ?? '', /agent/i);
	await page.locator('.imp-close').click();
	await page.getByRole('button', { name: 'Back', exact: true }).click();
	await page.getByRole('button', { name: 'Sign in or sign up' }).click();
	await page.getByRole('heading', { name: 'Restore your setup' }).waitFor();
	assert.equal(await page.locator('.account-plan').textContent(), 'Pro');
	// Stuck while connecting: "Not now" still leaves at once, and a late answer changes nothing.
	await page.evaluate(() => { (window as any).syncCalls = []; (window as any).syncHangs = true; });
	await page.getByRole('button', { name: 'Turn on sync' }).click();
	await page.getByRole('button', { name: 'Not now' }).click();
	assert.deepEqual(await page.evaluate(() => (window as any).syncCalls), ['start', 'abort']);
	assert.equal(await page.getByRole('heading', { name: 'Restore your setup' }).count(), 0);
	await page.evaluate(() => { (window as any).syncHangs = false; (window as any).releaseSync(); });
	await page.waitForTimeout(200);
	assert.equal(await page.getByRole('heading', { name: 'This is already set' }).count(), 0);
	await page.getByRole('button', { name: 'Back', exact: true }).click();
	await page.getByRole('button', { name: 'Sign out', exact: true }).click();
	await page.getByRole('button', { name: 'Sign in or sign up' }).click();
	await page.getByRole('heading', { name: 'Restore your setup' }).waitFor();
	await page.evaluate(() => { (window as any).syncCalls = []; });
	await page.evaluate(() => { (window as any).syncFails = true; });
	await page.getByRole('button', { name: 'Turn on sync' }).click();
	// The technical reason stays out of sight: the person reads what happened and what to do.
	assert.equal(await page.getByRole('alert').textContent(), "I couldn't bring your settings from the cloud this time. Try again, or carry on without them: nothing has changed.");
	assert.equal(await page.locator('.step.active').getAttribute('data-step'), 'welcome');
	await page.evaluate(() => { (window as any).syncFails = false; (window as any).syncCalls = []; });
	await page.getByRole('button', { name: 'Try again' }).click();
	// A restored setup says what came back and offers the short way through what is left.
	await page.getByRole('heading', { name: 'This is already set' }).waitFor();
	assert.deepEqual(await page.evaluate(() => (window as any).syncCalls), ['start', 'one:remote', 'finish']);
	await page.getByRole('button', { name: 'Continue with what\'s left' }).click();
	assert.equal(await page.locator('.step.active').getAttribute('data-step'), 'provider');
	await page.locator('#back').click();
	await page.getByRole('heading', { name: 'This is already set' }).waitFor();
	await page.getByRole('button', { name: 'Review everything' }).click();
	assert.equal(await page.locator('.step.active').getAttribute('data-step'), 'layout');
	await page.locator('#back').click();
	await page.getByRole('button', { name: 'Back', exact: true }).click();
	await page.getByRole('button', { name: 'Sign out', exact: true }).click();
	await page.evaluate(() => { (window as any).nextPlan = 'free'; });
	await page.getByRole('button', { name: 'Sign in or sign up' }).click();
	await page.locator('.account-card').getByText('person@example.test').waitFor();
	assert.equal(await page.locator('.account-plan').count(), 0);
	assert.equal(await page.getByRole('heading', { name: 'Restore your setup' }).count(), 0);
	await page.getByRole('button', { name: 'Sign out', exact: true }).click();
	await page.evaluate(() => { (window as any).nextPlan = undefined; });
	await page.getByRole('button', { name: 'Sign in or sign up' }).click();
	await page.locator('.account-card').getByText('person@example.test').waitFor();
	assert.equal(await page.locator('.account-plan').count(), 0);

	const noAccount = await browser.newPage();
	await noAccount.addInitScript(() => {
		const mock = window as any;
		const snapshot = { accountAvailable: false, layout: 'editor', runtime: 'internal', providers: [], packages: [], orphanCredentials: [] };
		mock.picode = {
			bootstrap: async () => ({ mode: 'first-run', snapshot, systemLanguages: ['en'] }),
			command: async () => ({ ok: true, snapshot, data: {} }),
			onShowImport: () => () => { },
			account: { onState: () => () => { } },
		};
	});
	await noAccount.goto(new URL('../../../resources/onboarding/index.html', import.meta.url).href);
	await noAccount.locator('#next').click();
	assert.equal(await noAccount.locator('.step.active h1').textContent(), 'Bring your setup');
	assert.equal(await noAccount.evaluate(() => document.activeElement?.textContent), 'Bring your setup');

	const noSync = await browser.newPage();
	await noSync.addInitScript(() => {
		const mock = window as any;
		const snapshot = { accountAvailable: true, layout: 'editor', runtime: 'internal', providers: [], packages: [], orphanCredentials: [] };
		mock.picode = {
			bootstrap: async () => ({ mode: 'first-run', snapshot, systemLanguages: ['en'] }),
			command: async () => ({ ok: true, snapshot, data: {} }),
			onShowImport: () => () => { },
			account: { onState: () => () => { }, onEvent: () => () => { }, signIn: async () => ({ ok: true, email: 'person@example.test', plan: 'pro' }) },
		};
	});
	await noSync.goto(new URL('../../../resources/onboarding/index.html', import.meta.url).href);
	await noSync.getByRole('button', { name: 'Sign in or sign up' }).click();
	await noSync.locator('.account-card').getByText('person@example.test').waitFor();
	assert.equal(await noSync.getByRole('button', { name: 'Turn on sync' }).count(), 0);

	const standalone = await browser.newPage();
	await standalone.addInitScript(() => {
		const mock = window as any;
		mock.calls = [];
		mock.finished = false;
		const snapshot = { accountAvailable: false, layout: 'editor', runtime: 'internal', providers: [], packages: [], orphanCredentials: [] };
		mock.picode = {
			bootstrap: async () => ({ mode: 'import', snapshot, systemLanguages: ['en'] }),
			command: async (name: string, payload: any) => {
				mock.calls.push({ name, payload });
				const catalog = { pi: { found: true, categories: [{ id: 'preferences', count: 1, items: [{ id: 'settings', label: 'Settings' }], bulk: true }] }, vscode: [] };
				return { ok: true, snapshot, data: name === 'importScan' ? catalog : { categories: [{ category: 'preferences', status: 'done', added: 1, skipped: 0 }] } };
			},
			finish: async () => { mock.finished = true; },
			onShowImport: () => () => { },
			account: { onState: () => () => { } },
		};
	});
	await standalone.goto(new URL('../../../resources/onboarding/index.html', import.meta.url).href);
	await standalone.getByRole('checkbox', { name: 'Preferences' }).check();
	assert.equal(await standalone.evaluate(() => (window as any).calls.find((call: any) => call.name === 'importScan').payload.source), undefined);
	await standalone.getByRole('button', { name: 'Import 1' }).click();
	await standalone.getByRole('button', { name: 'Import more' }).click();
	assert.equal(await standalone.locator('#import-view').isVisible(), true);
	await standalone.getByRole('checkbox', { name: 'Preferences' }).check();
	await standalone.getByRole('button', { name: 'Import 1' }).click();
	await standalone.getByRole('button', { name: 'Done' }).click();
	assert.equal(await standalone.evaluate(() => (window as any).finished), true);
});
