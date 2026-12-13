/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { suite, test } from 'node:test';
import { npmInstallCommand } from '../../npm/installCommand.ts';

suite('npmInstallCommand', () => {
	test('keeps an explicit install or ci', () => {
		assert.strictEqual(npmInstallCommand('install'), 'install');
		assert.strictEqual(npmInstallCommand('ci'), 'ci');
	});

	test('installs cleanly when started from anything else, such as `npm run`', () => {
		assert.strictEqual(npmInstallCommand('run-script'), 'ci');
		assert.strictEqual(npmInstallCommand('exec'), 'ci');
		assert.strictEqual(npmInstallCommand(undefined), 'ci');
	});
});
