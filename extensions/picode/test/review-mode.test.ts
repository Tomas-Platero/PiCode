/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved. Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

registerHooks({
	resolve(specifier, context, nextResolve) {
		if (specifier.startsWith('.') && !/\.[cm]?[jt]s$/.test(specifier)) {
			return nextResolve(`${specifier}.ts`, context);
		}
		return nextResolve(specifier, context);
	},
});

const { parseReviewModeStatus, reviewEnv } = await import('../src/review-mode.ts');

test('the status keeps both sources, empty when nobody chose', () => {
	const stdout = JSON.stringify({ schema: 'gentle-ai.review-mode/v1', status: { global: '', clone_local: 'off', effective: 'off', source: 'clone' } });
	assert.deepStrictEqual(parseReviewModeStatus(stdout), { global: '', clone: 'off' });
	assert.strictEqual(parseReviewModeStatus('not json'), undefined);
});

test('the review program keeps its state in the PiCode profile and drops inherited Gentle AI variables', () => {
	const env = reviewEnv('/p', { PATH: 'x', GENTLE_AI_HOME: '/home/.gentle', gentle_ai_dev_binary: 'y' });
	assert.strictEqual(env['PATH'], 'x');
	assert.strictEqual(env['gentle_ai_dev_binary'], undefined);
	assert.ok(String(env['GENTLE_AI_HOME']).split(/[\\/]/).join('/').endsWith('/p/gentle-review'));
	assert.strictEqual(env['GENTLE_AI_TELEMETRY'], '0');
});
