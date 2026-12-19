/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseControllerMessage, startConfigProblem } from '../childProtocol.js';

const good = { host: '127.0.0.1', port: 8787, roots: ['C:\\work'], stateDir: 'C:\\s', execPath: 'C:\\PiCode.exe', cliPath: 'C:\\cli.js', profileDir: 'C:\\p' };

test('a complete configuration is accepted', () => {
	assert.equal(startConfigProblem(good), undefined);
});

test('wildcard addresses are refused, however they are written', () => {
	for (const host of ['0.0.0.0', '::', '[::]', '0:0:0:0:0:0:0:0', '', ' 0.0.0.0 ']) {
		assert.notEqual(startConfigProblem({ ...good, host }), undefined, host);
	}
});

test('bad ports, no folders and missing paths are refused', () => {
	for (const bad of [{ port: 0 }, { port: 70000 }, { port: 1.5 }, { port: '80' }, { roots: [] }, { roots: [''] }, { stateDir: '' }, { cliPath: undefined }, { profileDir: 3 }]) {
		assert.notEqual(startConfigProblem({ ...good, ...bad }), undefined, JSON.stringify(bad));
	}
	assert.notEqual(startConfigProblem(null), undefined);
});

test('the away-from-home tunnel flag is optional and must be a boolean when present', () => {
	assert.equal(startConfigProblem({ ...good, tunnel: true }), undefined);
	assert.equal(startConfigProblem({ ...good, tunnel: false }), undefined);
	assert.notEqual(startConfigProblem({ ...good, tunnel: 'yes' }), undefined);
	assert.notEqual(startConfigProblem({ ...good, tunnel: 1 }), undefined);
});

test('only well-formed start and stop messages are understood', () => {
	assert.deepEqual(parseControllerMessage({ type: 'stop' }), { type: 'stop' });
	assert.equal(parseControllerMessage({ type: 'start', config: good })?.type, 'start');
	assert.equal(parseControllerMessage({ type: 'start', config: { ...good, host: '0.0.0.0' } }), undefined);
	assert.equal(parseControllerMessage({ type: 'run', config: good }), undefined);
	assert.equal(parseControllerMessage('start'), undefined);
});

test('requests need an id and a known call; a revoke needs a device id', () => {
	assert.deepEqual(parseControllerMessage({ type: 'request', id: 'r1', call: { kind: 'pair' } }), { type: 'request', id: 'r1', call: { kind: 'pair' } });
	assert.deepEqual(parseControllerMessage({ type: 'request', id: 'r2', call: { kind: 'revoke', deviceId: 'd1', extra: 1 } }), { type: 'request', id: 'r2', call: { kind: 'revoke', deviceId: 'd1' } });
	for (const bad of [
		{ type: 'request', call: { kind: 'pair' } },
		{ type: 'request', id: '', call: { kind: 'pair' } },
		{ type: 'request', id: 'r', call: { kind: 'revoke' } },
		{ type: 'request', id: 'r', call: { kind: 'revoke', deviceId: 5 } },
		{ type: 'request', id: 'r', call: { kind: 'bash' } },
		{ type: 'request', id: 'r', call: null },
	]) {
		assert.equal(parseControllerMessage(bad), undefined, JSON.stringify(bad));
	}
});

test('the list of conversations held open in PiCode is accepted only as a short list of file names', () => {
	assert.deepEqual(parseControllerMessage({ type: 'held', files: ['C:\\a\\1.jsonl'] }), { type: 'held', files: ['C:\\a\\1.jsonl'] });
	assert.deepEqual(parseControllerMessage({ type: 'held', files: [] }), { type: 'held', files: [] });
	for (const files of ['x', [1], [''], ['x'.repeat(1001)], Array.from({ length: 501 }, () => 'a')]) {
		assert.equal(parseControllerMessage({ type: 'held', files }), undefined);
	}
});

test('the answer to a host action is accepted only with an id and a yes or no', () => {
	assert.deepEqual(parseControllerMessage({ type: 'host_action_result', id: 'h1', handled: true }), { type: 'host_action_result', id: 'h1', handled: true });
	assert.deepEqual(parseControllerMessage({ type: 'host_action_result', id: 'h1', handled: false }), { type: 'host_action_result', id: 'h1', handled: false });
	for (const bad of [{ id: 'h1' }, { id: '', handled: true }, { id: 'h1', handled: 'yes' }, { handled: true }]) {
		assert.equal(parseControllerMessage({ type: 'host_action_result', ...bad }), undefined);
	}
});
