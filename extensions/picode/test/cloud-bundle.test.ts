/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** What travels to the cloud for safe copies and memory: packed, bounded, and without secrets. */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { holdsSecrets, openBundle, packBundle, partsBody, readParts, restoreBundle, safeRelativePath, splitBody } from '../src/cloud-bundle.ts';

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

test('a memory too big for one upload is cut into parts the server takes, and joins back', () => {
	const memory = { export: randomBytes(2_000_000).toString('base64') };
	const body = packBundle('memory', memory);
	const parts = splitBody(body);
	assert.ok(parts.length > 1);
	// The server keeps one upload in one record of at most this many bytes.
	for (const part of parts) {
		assert.ok(part.length <= 1_000_000, String(part.length));
	}
	assert.deepEqual(openBundle('memory', parts.join('')), memory);
});

test('the list of parts is read back, and nothing else passes for one', () => {
	const parts = [{ resource: 'picodeMemory-1', ref: 'a' }, { resource: 'picodeMemory-2', ref: 'b' }];
	assert.deepEqual(readParts(partsBody(parts)), parts);
	assert.equal(readParts(packBundle('memory', {})), undefined);
	assert.equal(readParts('rubbish'), undefined);
	assert.equal(readParts(partsBody([{ resource: '../manifest', ref: 'a' }])), undefined);
});

test('a restore point is small enough to be stored', () => {
	const bundle = restoreBundle({ label: 'x', createdAt: 1, project: 'p' }, [
		{ path: 'small.txt', content: Buffer.from('ok') },
		{ path: 'photo.jpg', content: randomBytes(900_000) },
	]);
	assert.ok(packBundle('restore', bundle).length <= 1_000_000);
	assert.equal(bundle?.skipped, 1);
});
