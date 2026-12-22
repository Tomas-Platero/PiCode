/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// These settings decide who is signed in and what leaves the computer. Without the application
// scope a folder's `.vscode/settings.json` could set them, and every folder is trusted.
test('the account hand-over and the chat backup cannot be set by a folder', () => {
	const source = readFileSync(new URL('../../browser/picodeConfiguration.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
	// One registration per chunk: each starts with its key at the registry's indentation.
	const open = source.split(/\n\t\t(?='picode\.|\[)/)
		.filter(chunk => /^'picode\.(account\.\w+|sync\.chats)'/.test(chunk));
	assert.equal(open.length, 8);
	assert.deepEqual(open.filter(chunk => !chunk.includes('scope: ConfigurationScope.APPLICATION')).map(chunk => chunk.slice(0, chunk.indexOf(':'))), []);
});
