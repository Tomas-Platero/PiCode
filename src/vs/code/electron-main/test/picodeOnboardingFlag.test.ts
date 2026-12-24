/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as assert from 'assert';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ONBOARDING_VERSION, hasOwnContent, leavingIsSkip, majorVersion, onboardingReason, readOnboardingFlag, SETUP_LANGUAGES, setupLanguageFor, writeOnboardingFlag } from '../picodeOnboardingFlag.js';

/**
 * The start-up contract, as tests: a first run asks, every later run does not, an upgrade asks
 * once more, and the answer survives being read by a process that has never seen the writer.
 */
suite('PiCode onboarding flag', () => {

	let dataDir: string;

	setup(() => {
		dataDir = mkdtempSync(join(tmpdir(), 'picode-onboarding-'));
	});

	teardown(() => {
		rmSync(dataDir, { recursive: true, force: true });
	});

	test('closing a finished setup opened from the editor is not a skip', () => {
		const done = { completed: true };
		assert.strictEqual(leavingIsSkip('first-run', undefined), true);
		assert.strictEqual(leavingIsSkip('update', done), true);
		assert.strictEqual(leavingIsSkip('setup', done), false);
		assert.strictEqual(leavingIsSkip('import', done), false);
		assert.strictEqual(leavingIsSkip('setup', { completed: true, skipped: true }), true);
	});

	test('only work of the person makes a computer not empty', () => {
		const user = join(dataDir, 'User');
		const profile = join(dataDir, 'pi-agent');
		mkdirSync(user, { recursive: true });
		mkdirSync(join(profile, 'sessions'), { recursive: true });
		// What the setup itself writes does not count.
		writeFileSync(join(user, 'settings.json'), '{}');
		assert.strictEqual(hasOwnContent(dataDir, profile), false);
		mkdirSync(join(profile, 'sessions', 'project'));
		assert.strictEqual(hasOwnContent(dataDir, profile), true);
		assert.strictEqual(hasOwnContent(dataDir, undefined), false);
		writeFileSync(join(user, 'keybindings.json'), '[]');
		assert.strictEqual(hasOwnContent(dataDir, undefined), true);
	});

	test('a missing flag is a first run', () => {
		assert.strictEqual(readOnboardingFlag(dataDir), undefined);
		assert.strictEqual(onboardingReason(undefined, '1.142.1'), 'first-run');
	});

	test('a recorded flag stops the setup, on the same major version', () => {
		writeOnboardingFlag(dataDir, '1.142.1');
		const flag = readOnboardingFlag(dataDir);
		assert.deepStrictEqual(flag, { completed: true, onboardingVersion: ONBOARDING_VERSION, productVersion: '1.142.1' });
		assert.strictEqual(onboardingReason(flag, '1.142.9'), undefined);
	});

	test('the steps left unfinished are recorded, known ids only, in the setup order', () => {
		writeOnboardingFlag(dataDir, '1.142.1', undefined, true, ['look', 'memory', 'bogus', 'memory', 'provider']);
		const flag = readOnboardingFlag(dataDir);
		assert.deepStrictEqual(flag?.pending, ['provider', 'memory', 'look']);
		writeFileSync(join(dataDir, 'onboarding.json'), JSON.stringify({ completed: true, pending: 'memory' }));
		assert.strictEqual(readOnboardingFlag(dataDir)?.pending, undefined);
	});

	test('a setup finished with nothing pending leaves no reminder behind', () => {
		writeOnboardingFlag(dataDir, '1.142.1', undefined, true, ['memory']);
		writeOnboardingFlag(dataDir, '1.142.1', undefined, false, []);
		assert.strictEqual(readOnboardingFlag(dataDir)?.pending, undefined);
	});

	test('what was seen and kept, and where a closed setup stopped, come back as written', () => {
		writeOnboardingFlag(dataDir, '1.142.1', undefined, true, { pending: ['provider'], seen: ['look', 'layout', 'bogus'], kept: ['layout'], at: 'packages' });
		const flag = readOnboardingFlag(dataDir);
		assert.deepStrictEqual([flag?.pending, flag?.seen, flag?.kept, flag?.at], [['provider'], ['layout', 'look'], ['layout'], 'packages']);
		writeOnboardingFlag(dataDir, '1.142.1', undefined, false, { seen: ['layout'], at: 'done' });
		const finished = readOnboardingFlag(dataDir);
		assert.deepStrictEqual([finished?.seen, finished?.at], [['layout'], undefined]);
	});

	test('a skipped setup is recorded as done and as skipped', () => {
		writeOnboardingFlag(dataDir, '1.142.1', undefined, true);
		const flag = readOnboardingFlag(dataDir);
		assert.deepStrictEqual(flag, { completed: true, onboardingVersion: ONBOARDING_VERSION, productVersion: '1.142.1', skipped: true });
		assert.strictEqual(onboardingReason(flag, '1.142.1'), undefined);
	});

	test('a major version change runs the setup again, in update mode', () => {
		writeOnboardingFlag(dataDir, '1.142.1');
		assert.strictEqual(onboardingReason(readOnboardingFlag(dataDir), '2.0.0'), 'update');
	});

	test('a change in the setup itself runs it again, in update mode', () => {
		writeFileSync(join(dataDir, 'onboarding.json'), JSON.stringify({ completed: true, onboardingVersion: ONBOARDING_VERSION - 1, productVersion: '1.142.1' }));
		assert.strictEqual(onboardingReason(readOnboardingFlag(dataDir), '1.142.1'), 'update');
	});

	test('a flag that is not completed is still a first run', () => {
		writeFileSync(join(dataDir, 'onboarding.json'), JSON.stringify({ completed: false }));
		assert.strictEqual(onboardingReason(readOnboardingFlag(dataDir), '1.142.1'), 'first-run');
	});

	test('an unreadable flag opens the setup instead of crashing the start', () => {
		writeFileSync(join(dataDir, 'onboarding.json'), '{ this is not json');
		assert.strictEqual(readOnboardingFlag(dataDir), undefined);
		assert.strictEqual(onboardingReason(readOnboardingFlag(dataDir), '1.142.1'), 'first-run');
	});

	test('the flag is written where the next start reads it, with a newline', () => {
		writeOnboardingFlag(dataDir, '1.142.1');
		const text = readFileSync(join(dataDir, 'onboarding.json'), 'utf8');
		assert.ok(text.endsWith('\n'));
		assert.strictEqual(JSON.parse(text).completed, true);
	});

	test('the first run takes the language the setup would pick for this computer', () => {
		const pick = (...system: string[]) => setupLanguageFor(system, SETUP_LANGUAGES);
		assert.strictEqual(pick('es-ES', 'en-US'), 'es');
		assert.strictEqual(pick('pt-BR'), 'pt-br');
		assert.strictEqual(pick('zh-Hant-HK'), 'zh-tw');
		assert.strictEqual(pick('zh-Hans-SG'), 'zh-cn');
		assert.strictEqual(pick('en-GB', 'es-ES'), 'en', 'English first means English');
		assert.strictEqual(pick('sv-SE', 'fr-FR'), 'fr', 'the next language on the list');
		assert.strictEqual(pick(), 'en');
	});

	test('a version with no major part answers an empty major version', () => {
		assert.strictEqual(majorVersion(undefined), '');
		assert.strictEqual(majorVersion(''), '');
		assert.strictEqual(majorVersion('1'), '1');
		assert.strictEqual(majorVersion('1.142.1-insider'), '1');
	});
});
