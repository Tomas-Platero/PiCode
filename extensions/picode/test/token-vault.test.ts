/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { runAccounts } from '../src/plugin-accounts.ts';
import { encrypted, noVault, routed, vaultKey } from '../src/token-vault.ts';

const GOOGLE = 'https://calendarmcp.googleapis.com/mcp/v1';
const OTHER = 'https://mcp.example.com/mcp';
const oauth = pathToFileURL(path.resolve(import.meta.dirname, '../../../node_modules/@earendil-works/pi-coding-agent/dist/extensions/mcp/oauth.js')).href;

test('the key is made once and kept', async () => {
	const kept = new Map<string, string>();
	const secrets = { get: async (k: string) => kept.get(k), store: async (k: string, v: string) => { kept.set(k, v); } };
	const first = await vaultKey(secrets);
	assert.equal(Buffer.from(first, 'base64').length, 32);
	assert.equal(await vaultKey(secrets), first);
});

test('a Google sign-in moves to the encrypted file and leaves no plain token; others stay', async () => {
	const home = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-'));
	try {
		const tokens = (secret: string) => ({ tokens: { access_token: secret, token_type: 'Bearer' } });
		const plain = path.join(home, 'mcp-auth.json');
		fs.writeFileSync(plain, JSON.stringify({ [`mcp__calendar|${GOOGLE}`]: tokens('SECRET-GOOGLE'), [`mcp__other|${OTHER}`]: tokens('SECRET-OTHER') }));
		const env = { ...process.env, PI_CODING_AGENT_DIR: home };
		const key = crypto.randomBytes(32).toString('base64');
		const servers = [{ name: 'calendar', url: GOOGLE, settings: { clientId: 'x' } }, { name: 'other', url: OTHER, settings: { clientId: 'y' } }];
		const { McpOAuthCredentialStore: Store } = await import(oauth);
		const { FileAuthStorageBackend: File } = await import(new URL('../../core/auth-storage.js', oauth).href);
		const vaultFile = path.join(home, 'plugin-auth.json');
		const store = (with_: string) => routed(new Store(encrypted(crypto, Buffer.from(with_, 'base64'), new File(vaultFile)), home), new Store(new File(plain)), url => url === GOOGLE);

		// The status look only reads; a Google sign-in still in the old file is seen.
		assert.deepEqual([...(await runAccounts('status', servers, oauth, env, undefined, key)).signedIn], ['calendar', 'other']);
		// The chat loads it: it moves, unreadable on disk.
		assert.deepEqual(store(key).forServer('calendar', GOOGLE).load(), tokens('SECRET-GOOGLE'));
		assert.doesNotMatch(fs.readFileSync(plain, 'utf8'), /SECRET-GOOGLE/);
		assert.match(fs.readFileSync(plain, 'utf8'), /SECRET-OTHER/);
		assert.doesNotMatch(fs.readFileSync(vaultFile, 'utf8'), /SECRET/);
		// The sign-in child reads the same file.
		assert.deepEqual([...(await runAccounts('status', servers, oauth, env, undefined, key)).signedIn], ['calendar', 'other']);
		// With another key it reads as signed out.
		assert.equal(store(crypto.randomBytes(32).toString('base64')).tokens('calendar', GOOGLE), undefined);
		// Signing out removes it from both.
		await runAccounts('signOut', servers, oauth, env, undefined, key);
		assert.doesNotMatch(fs.readFileSync(plain, 'utf8'), /SECRET/);
		assert.equal(store(key).tokens('calendar', GOOGLE), undefined);
	} finally {
		fs.rmSync(home, { recursive: true, force: true });
	}
});

test('a wrong key keeps what the file held, and without a key nothing is saved', () => {
	let file: string | undefined;
	const backend = { withLock: <T>(fn: (current: string | undefined) => { result: T; next?: string }) => { const { result, next } = fn(file); file = next ?? file; return result; } };
	const write = (key: Buffer, text: string) => encrypted(crypto, key, backend).withLock(() => ({ result: undefined, next: text }));
	write(crypto.randomBytes(32), 'first');
	const first = JSON.parse(file!).vault;
	const key = crypto.randomBytes(32);
	write(key, 'second');
	write(key, 'third');
	assert.equal(JSON.parse(file!).stale, first);
	assert.equal(encrypted(crypto, key, backend).withLock(current => ({ result: current })), 'third');
	assert.throws(() => noVault().forServer('calendar', GOOGLE).save({}));
});
