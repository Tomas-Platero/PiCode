/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** What travels to the cloud for safe copies and memory: packed, bounded, and without secrets. */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { holdsSecrets, openBundle, packBundle, restoreBundle, safeRelativePath } from '../src/cloud-bundle.ts';

test('a bundle opens back to what went in, and only as its own kind', () => {
	const body = packBundle('memory', { hello: 'world' });
	assert.deepEqual(openBundle('memory', body), { hello: 'world' });
	assert.equal(openBundle('restore', body), undefined);
	assert.equal(openBundle('memory', 'rubbish'), undefined);
});

test('keys, passwords and environment files never travel', () => {
	for (const file of ['.env', 'app/.env.local', 'certs/server.pem', 'deploy.key', '.ssh/id_rsa', 'credentials.json', 'config/secrets.yml', '.npmrc', 'auth.json']) {
		assert.equal(holdsSecrets(file), true, file);
	}
	for (const file of ['src/environment.ts', 'src/keyboard.ts', 'docs/auth.md']) {
		assert.equal(holdsSecrets(file), false, file);
	}
});

test('a restore point carries the files as the answer left them, leaving out secrets and deletions', () => {
	const bundle = restoreBundle({ label: 'add login', createdAt: 5, project: 'shop' }, [
		{ path: 'a.txt', content: Buffer.from('A') },
		{ path: '.env', content: Buffer.from('TOKEN=1') },
		{ path: 'gone.txt', content: undefined },
	]);
	assert.deepEqual(bundle?.files, [{ path: 'a.txt', content: Buffer.from('A').toString('base64') }]);
	assert.equal(bundle?.skipped, 1);
});

test('files that would not fit are left out and counted; nothing to send is nothing', () => {
	const bundle = restoreBundle({ label: 'x', createdAt: 1, project: 'p' }, [
		{ path: 'small.txt', content: Buffer.from('ok') },
		{ path: 'huge.bin', content: randomBytes(5000) },
	], 1000);
	assert.deepEqual(bundle?.files.map(file => file.path), ['small.txt']);
	assert.equal(bundle?.skipped, 1);
	assert.equal(restoreBundle({ label: 'x', createdAt: 1, project: 'p' }, [{ path: '.env', content: Buffer.from('a') }]), undefined);
});

test('a path from the cloud can never leave the folder it is written into', () => {
	assert.equal(safeRelativePath('src/a.ts'), 'src/a.ts');
	for (const bad of ['../a', 'a/../../b', '/etc/passwd', 'C:/Windows/x', 'a\\..\\..\\b', '', 'a//b']) {
		assert.equal(safeRelativePath(bad), undefined, bad);
	}
});
