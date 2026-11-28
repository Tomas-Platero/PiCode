/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Passwords for pi's commands, run end to end without the editor: the real helper asks a real
 * channel, gets the answer only with the right token, and a cancelled question gives the program
 * nothing.
 */

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import * as path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { askKind, askpassEnv, startAskpassServer } from '../src/askpass.ts';

const run = promisify(execFile);
const helper = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'askpass', 'picode-askpass.js');

test('secret questions are masked, the rest are not', () => {
	assert.equal(askKind("Password for 'https://me@github.com': "), 'secret');
	assert.equal(askKind('Enter passphrase for key /home/me/.ssh/id_ed25519: '), 'secret');
	assert.equal(askKind('[sudo] password for me: '), 'secret');
	assert.equal(askKind("Username for 'https://github.com': "), 'text');
	assert.equal(askKind('Are you sure you want to continue connecting (yes/no/[fingerprint])? '), 'text');
});

test('git, ssh and sudo are pointed at the helper, with ssh told to use it', () => {
	const env = askpassEnv({ pipe: 'P', token: 'T' }, '/x/askpass', '/x/picode', 'linux');
	assert.equal(env.GIT_ASKPASS, path.join('/x/askpass', 'picode-askpass.sh'));
	assert.equal(env.SSH_ASKPASS, env.GIT_ASKPASS);
	assert.equal(env.SUDO_ASKPASS, env.GIT_ASKPASS);
	assert.equal(env.SSH_ASKPASS_REQUIRE, 'force');
	assert.equal(askpassEnv({ pipe: 'P', token: 'T' }, 'C:\\x', 'C:\\x\\PiCode.exe', 'win32').GIT_ASKPASS.endsWith('picode-askpass.cmd'), true);
});

test('the helper gets the answer for the question the program asked', async () => {
	const asked: string[] = [];
	const server = await startAskpassServer(async (prompt, kind) => {
		asked.push(`${kind}:${prompt}`);
		return 'hunter2';
	});
	try {
		const { stdout } = await run(process.execPath, [helper, "Password for 'https://me@example.com':"], { env: { ...process.env, PICODE_ASKPASS_PIPE: server.pipe, PICODE_ASKPASS_TOKEN: server.token } });
		assert.equal(stdout, 'hunter2\n');
		assert.deepEqual(asked, ["secret:Password for 'https://me@example.com':"]);
	} finally {
		server.dispose();
	}
});

test('a wrong token gets nothing and the question is never shown', async () => {
	let shown = false;
	const server = await startAskpassServer(async () => {
		shown = true;
		return 'secret';
	});
	try {
		await assert.rejects(run(process.execPath, [helper, 'Password:'], { env: { ...process.env, PICODE_ASKPASS_PIPE: server.pipe, PICODE_ASKPASS_TOKEN: 'not-the-token' } }));
		assert.equal(shown, false);
	} finally {
		server.dispose();
	}
});

test('a cancelled question makes the program fail instead of getting an empty password', async () => {
	const server = await startAskpassServer(async () => undefined);
	try {
		await assert.rejects(run(process.execPath, [helper, 'Password:'], { env: { ...process.env, PICODE_ASKPASS_PIPE: server.pipe, PICODE_ASKPASS_TOKEN: server.token } }));
	} finally {
		server.dispose();
	}
});
