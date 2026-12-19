/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { piLaunchSpec, sessionsDirOf } from '../launch.js';

const paths = { execPath: 'C:\\PiCode\\PiCode.exe', cliPath: 'C:\\PiCode\\resources\\pi-runtime\\cli.js', profileDir: 'C:\\PiCode\\data\\pi-agent' };

test('pi runs as Node inside the editor binary, against the PiCode profile only', () => {
	const spec = piLaunchSpec(paths);
	assert.equal(spec.command, paths.execPath);
	assert.deepEqual(spec.args, [paths.cliPath, '--mode', 'rpc']);
	assert.equal(spec.env?.['ELECTRON_RUN_AS_NODE'], '1');
	assert.equal(spec.env?.['PI_CODING_AGENT_DIR'], paths.profileDir);
	assert.equal((spec as { shell?: boolean }).shell, undefined, 'never through a shell');
});

test('resuming passes the id as its own argument', () => {
	assert.deepEqual(piLaunchSpec(paths, { resumeId: 'abc-1234567' }).args.slice(-2), ['--session', 'abc-1234567']);
});

test('new session defaults pass the model and thinking level as arguments', () => {
	const spec = piLaunchSpec(paths, {
		model: { provider: 'omni', modelId: 'deepseek/deepseek-v4-flash' },
		thinking: 'high',
	});
	assert.deepEqual(spec.args.slice(-4), ['--model', 'omni/deepseek/deepseek-v4-flash', '--thinking', 'high']);
	const plain = piLaunchSpec(paths, {});
	assert.ok(!plain.args.includes('--model'));
	assert.ok(!plain.args.includes('--thinking'));
});

test('the sessions folder is inside the PiCode profile', () => {
	assert.equal(sessionsDirOf(paths.profileDir), join(paths.profileDir, 'sessions'));
});

test('plan mode loads the bridge extension and gives each session its own flag file', () => {
	const withPlan = { ...paths, planExtensionPath: 'C:\\PiCode\\data\\extension.mjs', planFlagDir: 'C:\\PiCode\\data\\plan-flags' };
	const spec = piLaunchSpec(withPlan, { sessionId: 's-1' });
	assert.deepEqual(spec.args.slice(-2), ['--extension', withPlan.planExtensionPath]);
	assert.equal(spec.env?.['PICODE_MOBILE_PLAN_FILE'], join(withPlan.planFlagDir, 's-1.flag'));
});
