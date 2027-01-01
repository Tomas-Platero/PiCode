/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { readFileSync } from 'node:fs';
import { suite, test } from 'node:test';
import { editorPartState, overallState } from '../../common/picodeUpdatesData.js';

suite('PiCode updates page', () => {
	test('an idle updater is up to date only after a check that finished', () => {
		assert.strictEqual(editorPartState({ type: 'idle' }, false), 'unknown');
		assert.strictEqual(editorPartState({ type: 'idle' }, true), 'current');
		assert.strictEqual(editorPartState({ type: 'idle', error: 'offline' }, true), 'failed');
	});

	test('every state of the editor updater has its answer', () => {
		const source = readFileSync(new URL('../../../../../platform/update/common/update.ts', import.meta.url), 'utf8');
		const types = [...source.slice(source.indexOf('enum StateType')).split('}')[0].matchAll(/= '([^']+)'/g)].map(match => match[1]);
		assert.deepStrictEqual(Object.fromEntries(types.map(type => [type, editorPartState({ type }, true)])), {
			'uninitialized': 'unknown',
			'idle': 'current',
			'disabled': 'off',
			'checking for updates': 'checking',
			'available for download': 'available',
			'downloading': 'working',
			'downloaded': 'available',
			'updating': 'working',
			'ready': 'restart',
			'overwriting': 'working',
			'cancelling': 'working',
			'restarting': 'working',
		});
	});

	test('the page never says all is well while a part is pending, failed or unread', () => {
		assert.strictEqual(overallState(['current', 'current', 'current']), 'current');
		assert.strictEqual(overallState(['off', 'current', 'current']), 'current');
		assert.strictEqual(overallState(['off', 'off', 'off']), 'off');
		assert.strictEqual(overallState(['current', 'unknown', 'current']), 'unknown');
		assert.strictEqual(overallState(['current', 'failed', 'unknown']), 'failed');
		assert.strictEqual(overallState(['available', 'failed', 'current']), 'available');
		assert.strictEqual(overallState(['restart', 'available', 'current']), 'restart');
		assert.strictEqual(overallState(['restart', 'checking', 'working']), 'working');
	});
});
