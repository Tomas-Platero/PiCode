/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { join } from 'path';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../base/test/common/utils.js';
import { archiveSwapCommand, archiveSwapScriptPath } from '../../electron-main/archiveSwapScript.js';

suite('ArchiveSwapScript', () => {

	ensureNoDisposablesAreLeakedInTestSuite();

	test('starts the swap script hidden, by name and from outside the folder it moves', () => {
		// `detached` would make Windows drop `windowsHide` and open a visible console
		// (an empty `find.exe` tab) for the whole portable update.
		const parent = join('C:', 'my & apps');
		const script = archiveSwapScriptPath(join(parent, 'PiCode'), 42);
		const { args, options } = archiveSwapCommand(script);
		assert.strictEqual(script, join(parent, 'picode-update-42.cmd'));
		assert.deepStrictEqual(options, { windowsHide: true, stdio: 'ignore', cwd: parent });
		assert.deepStrictEqual(args.slice(2, 4), ['start', '/b']);
		assert.strictEqual(args.at(-1), '.\\picode-update-42.cmd');
	});
});
