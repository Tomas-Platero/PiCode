/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * "Checked": at the end of a task the agent lists what was asked and how it knows each point is
 * done. PiCode only shows a green tick when the command named as proof really ran and passed.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CommandProof, checkItems, reportChecksExtension, REPORT_CHECKS_TOOL } from '../src/report-checks.ts';

test('green only when the named command ran and passed after the last file change', () => {
	const proof = new CommandProof();
	proof.ran('npm   test', true);
	proof.ran('npm run lint', false);
	const judged = proof.judge([
		{ asked: 'tests pass', proof: 'ran the tests', command: 'npm test' },
		{ asked: 'no lint errors', proof: 'ran lint', command: 'npm run lint' },
		{ asked: 'looks nice', proof: 'I read it', command: undefined },
		{ asked: 'builds', proof: 'built it', command: 'npm run build' },
	]);
	assert.deepEqual(judged.map(item => item.verdict), ['proven', 'failed', 'claimed', 'claimed']);
});

test('a file changed after the command makes its proof old', () => {
	const proof = new CommandProof();
	proof.ran('npm test', true);
	proof.fileChanged();
	assert.equal(proof.judge([{ asked: 'a', proof: 'b', command: 'npm test' }])[0].verdict, 'claimed');
	proof.ran('cd app && npm test', true);
	assert.equal(proof.judge([{ asked: 'a', proof: 'b', command: 'npm test' }])[0].verdict, 'proven');
});

test('a command that merely mentions the proof does not count', () => {
	const proof = new CommandProof();
	proof.ran('echo "npm test"', true);
	assert.equal(proof.judge([{ asked: 'a', proof: 'b', command: 'npm test' }])[0].verdict, 'claimed');
});

test('items are cleaned: one line each, empty ones dropped, at most twelve', () => {
	assert.deepEqual(checkItems({ items: [{ asked: ' two\nlines ', proof: 'ok' }, { asked: '', proof: 'x' }, 7] }), [{ asked: 'two lines', proof: 'ok', command: undefined }]);
	assert.equal(checkItems({ items: Array.from({ length: 30 }, () => ({ asked: 'a', proof: 'b' })) }).length, 12);
	assert.deepEqual(checkItems(undefined), []);
});

test('the tool hands the items back, and says nothing when turned off', async () => {
	let tool: { name: string; execute(id: string, params: unknown): Promise<{ details: { items: unknown[] } }> } | undefined;
	reportChecksExtension({ enabled: () => false }).factory({ registerTool: registered => { tool = registered; } });
	assert.equal(tool?.name, REPORT_CHECKS_TOOL);
	assert.deepEqual((await tool!.execute('1', { items: [{ asked: 'a', proof: 'b' }] })).details.items, []);
});

test('a long command still earns its tick: it is never shortened before comparing', () => {
	const command = `node -e "require('assert').ok(true)" ${'x'.repeat(400)}`;
	const proof = new CommandProof();
	proof.ran(command, true);
	assert.equal(proof.judge(checkItems({ items: [{ asked: 'It works', proof: 'ran it', command }] }))[0].verdict, 'proven');
});
