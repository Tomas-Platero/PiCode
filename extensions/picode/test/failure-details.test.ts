/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** A failed update has to say why, and the report is public: the reason goes in, the person does not. */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { failureDetails, failureReason, withoutPersonalData } from '../src/failure-details.ts';

test('npm: the code and what it means, never the pointer to its log', () => {
	assert.equal(failureReason([
		'npm warn deprecated something',
		'npm error code EBUSY',
		'npm error syscall rename',
		'npm error path C:\\Users\\Ana\\npm\\node_modules\\gentle-engram',
		'npm error errno -4082',
		'npm error EBUSY: resource busy or locked',
		'npm error A complete log of this run can be found in: C:\\Users\\Ana\\npm-cache\\_logs\\x-debug-0.log',
	].join('\r\n')), 'npm error code EBUSY: EBUSY: resource busy or locked');
	assert.equal(failureReason('npm error code E1\nnpm error command failed\nnpm error command C:\\x.cmd'), 'npm error code E1: command failed');
	assert.equal(failureReason('fatal: one\nfatal: repository not found\n'), 'fatal: repository not found');
	assert.equal(failureReason(' \n'), undefined);
});

test('paths go, except the package that failed', () => {
	assert.equal(withoutPersonalData("rename 'C:\\Users\\Ana Gil\\AppData\\npm\\node_modules\\gentle-engram\\bin' -> 'D:\\Client X\\old'"), "rename '<path>/node_modules/gentle-engram/bin' -> '<path>'");
	assert.equal(withoutPersonalData('open C:/Users/Ana/a.json and D:\\Client X\\b.json'), 'open <path><path>');
	assert.equal(withoutPersonalData('at \\\\server\\Client X\\file'), 'at <path>');
	assert.equal(withoutPersonalData('at file:///C:/Users/Ana/node_modules/x.js:1:2'), 'at <address>');
	assert.equal(withoutPersonalData("open '/home/ana/.npmrc'"), "open '<path>'");
});

test('private addresses, emails, keys and names go; the public registry stays', () => {
	assert.equal(withoutPersonalData('GET https://registry.npmjs.org/gentle-engram?token=abc'), 'GET https://registry.npmjs.org/gentle-engram');
	assert.equal(withoutPersonalData('GET https://ana:pass@npm.client.example/x'), 'GET <address>');
	assert.equal(withoutPersonalData('getaddrinfo ENOTFOUND npm.client.example'), 'getaddrinfo ENOTFOUND <address>');
	assert.equal(withoutPersonalData('getaddrinfo ENOTFOUND registry.npmjs.org'), 'getaddrinfo ENOTFOUND registry.npmjs.org');
	assert.equal(withoutPersonalData('connect ECONNREFUSED 10.0.0.4:8080'), 'connect ECONNREFUSED <address>');
	assert.equal(withoutPersonalData('ana.gil@client.example'), '<email>');
	assert.equal(withoutPersonalData('_authToken=npm_abcdefghijk'), '_authToken=<hidden>');
	assert.equal(withoutPersonalData('Bearer abc.def'), 'Bearer <hidden>');
	assert.equal(withoutPersonalData('Denied to ANA on PC-ANA, not Anabel', ['PC-ANA', 'Ana']), 'Denied to <name> on <name>, not Anabel');
	assert.equal(withoutPersonalData('gentle-engram 0.9.0 -> 0.10.0'), 'gentle-engram 0.9.0 -> 0.10.0');
});

test('the details carry the cause once, clean, and stay short enough for a link', () => {
	const at = new Date('2026-12-28T10:00:00Z');
	const base = { message: 'Package x could not be updated.', environment: ['PiCode 5.1.7'], names: ['Ana'], at };
	assert.equal(failureDetails({ ...base, cause: ['Locked for Ana', 'Locked for Ana', base.message] }), 'Package x could not be updated.\n\nCause:\nLocked for <name>\n\nPiCode 5.1.7\n2026-12-28T10:00:00.000Z');
	assert.equal(failureDetails({ ...base, cause: [] }), 'Package x could not be updated.\n\nPiCode 5.1.7\n2026-12-28T10:00:00.000Z');
	const long = failureDetails({ ...base, cause: [...Array.from({ length: 400 }, (_, i) => `line ${i}`), 'the last one'] });
	assert.ok(long.length < 1_400 && long.includes('the last one') && !long.includes('line 1\n'));
});
