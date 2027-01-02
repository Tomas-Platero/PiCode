/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License. See License.txt
 *--------------------------------------------------------------------------------------------*/

/**
 * The Memory page's tools, run on their own: which project names are the same project written two
 * ways, and what was saved around one memory.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aroundMarkdown, duplicateProjects, engramText } from '../src/memory-tools.ts';

test('names that differ only in case or separators are one project, kept under the fullest', () => {
	assert.deepEqual(duplicateProjects([{ name: 'demo_app', count: 1 }, { name: 'demo-app', count: 2 }, { name: 'other', count: 5 }]),
		[{ to: 'demo-app', from: ['demo_app'] }]);
	assert.deepEqual(duplicateProjects([{ name: 'app', count: 1 }, { name: 'apps', count: 1 }]), []);
});

test('a memory reads with what came before and after it', () => {
	const text = aroundMarkdown({ before: [{ title: 'First', type: 'decision' }], after: null });
	assert.match(text, /## Around this memory/);
	assert.match(text, /Before[\s\S]*First/);
	assert.doesNotMatch(text, /After/);
	assert.equal(aroundMarkdown({ before: null, after: [] }), '');
	assert.equal(aroundMarkdown(undefined), '');
});

test('the engine\'s own update banner is not part of its answer', () => {
	assert.equal(engramText('Update available: 3.7.2 -> 3.8.0\nTo update:\n  go install x\n  or: https://y\n\nExported\n'), 'Exported');
	// The wording since engram 3.11.0.
	assert.equal(engramText('Update available: 3.11.0 -> 3.12.0\nTo update: run `engram version --verbose` for instructions by installation method.\n\nExported\n'), 'Exported');
});
