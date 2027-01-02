/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as assert from 'assert';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, suite, test } from 'node:test';
import { adoptParkedData, RESTORED_MARK, restoreParkedData } from '../picodeParkedData.js';

/** An interrupted update leaves two copies of the agent's data: no conversation may be lost. */
suite('PiCode parked data', () => {

	let data: string;

	function write(content: string, ...file: string[]): void {
		const target = join(data, ...file);
		mkdirSync(dirname(target), { recursive: true });
		writeFileSync(target, content);
	}
	const read = (...file: string[]) => readFileSync(join(data, ...file), 'utf8');
	const parked = ['recovered', '20261231-101010', 'pi-agent'];
	const restore = () => restoreParkedData(data, () => { });

	beforeEach(() => { data = mkdtempSync(join(tmpdir(), 'picode-parked-')); });
	afterEach(() => { rmSync(data, { recursive: true, force: true }); });

	test('nothing recovered: the profile is left alone', () => {
		write('now', 'pi-agent', 'settings.json');
		assert.deepStrictEqual(restore(), []);
		assert.strictEqual(read('pi-agent', 'settings.json'), 'now');
	});

	test('a new empty profile gives way to the recovered one, and is kept', () => {
		write('empty', 'pi-agent', 'settings.json');
		write('mine', ...parked, 'settings.json');
		write('chat', ...parked, 'sessions', 'project', 'old.jsonl');
		assert.deepStrictEqual(restore(), ['replaced']);
		assert.strictEqual(read('pi-agent', 'settings.json'), 'mine');
		assert.strictEqual(read('pi-agent', 'sessions', 'project', 'old.jsonl'), 'chat');
		assert.strictEqual(read('recovered', '20261231-101010', 'pi-agent-replaced', 'settings.json'), 'empty');
	});

	test('with conversations on both sides, the missing ones come back and the current ones win', () => {
		write('now', 'pi-agent', 'settings.json');
		write('new chat', 'pi-agent', 'sessions', 'project', 'new.jsonl');
		write('current', 'pi-agent', 'sessions', 'project', 'same.jsonl');
		write('before', ...parked, 'settings.json');
		write('old chat', ...parked, 'sessions', 'project', 'old.jsonl');
		write('stale', ...parked, 'sessions', 'project', 'same.jsonl');
		write('x', ...parked, 'npm', 'package.json');
		assert.deepStrictEqual(restore(), ['merged']);
		assert.strictEqual(read('pi-agent', 'settings.json'), 'now');
		assert.strictEqual(read('pi-agent', 'sessions', 'project', 'new.jsonl'), 'new chat');
		assert.strictEqual(read('pi-agent', 'sessions', 'project', 'same.jsonl'), 'current');
		assert.strictEqual(read('pi-agent', 'sessions', 'project', 'old.jsonl'), 'old chat');
		assert.strictEqual(existsSync(join(data, 'pi-agent', 'npm')), false);
		assert.strictEqual(read(...parked, 'settings.json'), 'before');
	});

	test('an empty recovered copy never replaces the profile in use', () => {
		write('now', 'pi-agent', 'settings.json');
		write('before', ...parked, 'settings.json');
		assert.deepStrictEqual(restore(), ['merged']);
		assert.strictEqual(read('pi-agent', 'settings.json'), 'now');
	});

	test('it is used once: a conversation deleted afterwards does not come back', () => {
		write('new', 'pi-agent', 'sessions', 'new.jsonl');
		write('old', ...parked, 'sessions', 'old.jsonl');
		restore();
		rmSync(join(data, 'pi-agent', 'sessions', 'old.jsonl'));
		assert.deepStrictEqual(restore(), []);
		assert.strictEqual(existsSync(join(data, 'pi-agent', 'sessions', 'old.jsonl')), false);
		assert.ok(existsSync(join(data, 'recovered', '20261231-101010', RESTORED_MARK)));
	});

	test('two recovered copies: the newest takes over and the older one fills the gaps', () => {
		write('empty', 'pi-agent', 'settings.json');
		write('newer', ...parked, 'settings.json');
		write('b', ...parked, 'sessions', 'b.jsonl');
		write('older', 'recovered', '20261130-101010', 'pi-agent', 'settings.json');
		write('a', 'recovered', '20261130-101010', 'pi-agent', 'sessions', 'a.jsonl');
		assert.deepStrictEqual(restore(), ['replaced', 'merged']);
		assert.strictEqual(read('pi-agent', 'settings.json'), 'newer');
		assert.strictEqual(read('pi-agent', 'sessions', 'a.jsonl'), 'a');
		assert.strictEqual(read('pi-agent', 'sessions', 'b.jsonl'), 'b');
	});

	suite('PiCode opens right after the cut', () => {
		let app: string;
		const at = (...file: string[]) => join(app, ...file);
		const put = (content: string, ...file: string[]) => { mkdirSync(dirname(at(...file)), { recursive: true }); writeFileSync(at(...file), content); };
		const open = (setupRunning: () => boolean | undefined = () => false) => { adoptParkedData(at('data'), setupRunning, () => { }); return restoreParkedData(at('data'), () => { }); };
		beforeEach(() => { app = data; });

		test('no data folder yet: the parked one goes back whole', () => {
			put('chat', '_', 'data', 'pi-agent', 'sessions', 'old.jsonl');
			put('x', '_', 'data', 'onboarding.json');
			open();
			assert.strictEqual(readFileSync(at('data', 'pi-agent', 'sessions', 'old.jsonl'), 'utf8'), 'chat');
			assert.ok(existsSync(at('data', 'onboarding.json')));
			assert.strictEqual(existsSync(at('_', 'data')), false);
		});

		test('a new data folder: the parked conversations come back and nothing is lost', () => {
			put('empty', 'data', 'pi-agent', 'settings.json');
			put('chat', '_', 'data', 'pi-agent', 'sessions', 'old.jsonl');
			assert.deepStrictEqual(open(), ['replaced']);
			assert.strictEqual(readFileSync(at('data', 'pi-agent', 'sessions', 'old.jsonl'), 'utf8'), 'chat');
		});

		test('the installer is still working, or nobody can tell: the parked data is not touched', () => {
			put('chat', '_', 'data', 'pi-agent', 'sessions', 'old.jsonl');
			open(() => true);
			open(() => undefined);
			assert.ok(existsSync(at('_', 'data', 'pi-agent', 'sessions', 'old.jsonl')));
			assert.strictEqual(existsSync(at('data')), false);
		});
	});

	test('cut between the two moves: the profile being replaced goes back', () => {
		write('empty', 'recovered', '20261231-101010', 'pi-agent-replaced', 'settings.json');
		write('chat', ...parked, 'sessions', 'old.jsonl');
		assert.deepStrictEqual(restore(), ['replaced']);
		assert.strictEqual(read('pi-agent', 'sessions', 'old.jsonl'), 'chat');
	});
});
