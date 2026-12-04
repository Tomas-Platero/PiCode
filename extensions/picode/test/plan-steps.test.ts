/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import type { TodoRow } from '../src/agent-todo.ts';
import { savedSteps, StepsRecorder, stepsDocument } from '../src/plan-steps.ts';

const row = (id: number, title: string, status: TodoRow['status'], note?: string): TodoRow => ({ id, title, status, ...(note === undefined ? {} : { note }) });

test('a step list is saved in full with its conversation, and a new plan gets its own file', () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'picode-steps-'));
	try {
		const recorder = new StepsRecorder(() => dir);
		const long = 'Spec S1-S11 in odd/tasks/translate-every-string-of-the-editor.md';
		const first = recorder.record('s1', [row(1, long, 'in_progress'), row(2, 'Implement', 'pending')], Date.UTC(2026, 11, 4, 11, 37));
		const moved = recorder.record('s1', [row(1, long, 'done'), row(2, 'Implement', 'in_progress', 'halfway')], Date.UTC(2026, 11, 4, 11, 40));
		assert.equal(moved, first);
		const text = fs.readFileSync(first!, 'utf8');
		assert.ok(text.includes(long), 'the step is not cut');
		assert.ok(text.includes('halfway'));
		assert.ok(text.includes('1/2'));
		const other = recorder.record('s1', [row(1, 'Something else', 'pending')], Date.UTC(2026, 11, 4, 12, 0));
		assert.notEqual(other, first);
		assert.deepEqual(savedSteps(dir, 's1'), [other, first]);
		assert.equal(recorder.latest(), other);
		assert.equal(recorder.record('s1', [], Date.now()), undefined);
		assert.deepEqual(savedSteps(dir, 'nobody'), []);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('a dropped step reads as crossed out', () => {
	assert.ok(stepsDocument([row(1, 'Old idea', 'dropped')], 0).includes('~~Old idea~~'));
});
