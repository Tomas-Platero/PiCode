/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { accessToken, authorizationUrl, durationMs, oneDriveEntries, pickedName, pickPhotos, readMicrosoftClient, safeName, signIn, type SecretStore } from '../src/cloud-native.ts';

const memory = (): SecretStore & { map: Map<string, string> } => {
	const map = new Map<string, string>();
	return { map, get: async key => map.get(key), store: async (key, value) => { map.set(key, value); }, delete: async key => { map.delete(key); } };
};

test('the sign-in page asks only for what each service needs, with PKCE', () => {
	const photos = new URL(authorizationUrl('google-photos', { clientId: 'g', clientSecret: 's' }, 'http://127.0.0.1:5/', 'st', 'ch'));
	assert.strictEqual(photos.searchParams.get('scope'), 'https://www.googleapis.com/auth/photospicker.mediaitems.readonly');
	assert.strictEqual(photos.searchParams.get('code_challenge_method'), 'S256');
	assert.strictEqual(photos.searchParams.get('access_type'), 'offline');
	const drive = new URL(authorizationUrl('onedrive', { clientId: 'm' }, 'http://localhost:5/', 'st', 'ch'));
	assert.strictEqual(drive.origin + drive.pathname, 'https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize');
	assert.strictEqual(drive.searchParams.get('scope'), 'Files.Read offline_access');
	assert.strictEqual(drive.searchParams.get('client_secret'), null);
});

test('the Microsoft key is read from the profile, and its absence means not available', () => {
	const profile = mkdtempSync(join(tmpdir(), 'cloud-native-'));
	assert.strictEqual(readMicrosoftClient(profile), undefined);
	writeFileSync(join(profile, 'microsoft-client.json'), '{"clientId":"abc"}');
	assert.deepStrictEqual(readMicrosoftClient(profile), { clientId: 'abc' });
});

test('a full sign-in: the browser comes back with the code, and the tokens are kept as a secret', async () => {
	const secrets = memory();
	const realFetch = globalThis.fetch;
	let sent: URLSearchParams | undefined;
	globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
		if (String(input).includes('token')) {
			sent = init?.body as URLSearchParams;
			return new Response(JSON.stringify({ access_token: 'A', refresh_token: 'R', expires_in: 3600 }), { status: 200 });
		}
		return realFetch(input, init);
	}) as typeof fetch;
	try {
		await signIn('onedrive', { clientId: 'm' }, secrets, page => {
			const address = new URL(page);
			const back = new URL(address.searchParams.get('redirect_uri')!.replace('localhost', '127.0.0.1'));
			back.searchParams.set('code', 'C');
			back.searchParams.set('state', address.searchParams.get('state')!);
			void realFetch(back);
		});
	} finally {
		globalThis.fetch = realFetch;
	}
	assert.strictEqual(sent?.get('code'), 'C');
	assert.ok((sent?.get('code_verifier') ?? '').length >= 43);
	assert.strictEqual(JSON.parse(secrets.map.get('picode.cloud.onedrive')!).access, 'A');
});

test('an old token is renewed with the refresh token; without a sign-in it says so', async () => {
	const secrets = memory();
	await assert.rejects(accessToken('onedrive', { clientId: 'm' }, secrets), /sign in first/);
	await secrets.store('picode.cloud.onedrive', JSON.stringify({ access: 'old', refresh: 'R', expires: Date.now() - 1 }));
	const realFetch = globalThis.fetch;
	globalThis.fetch = (async () => new Response(JSON.stringify({ access_token: 'new', expires_in: 3600 }), { status: 200 })) as typeof fetch;
	try {
		assert.strictEqual(await accessToken('onedrive', { clientId: 'm' }, secrets), 'new');
	} finally {
		globalThis.fetch = realFetch;
	}
	assert.strictEqual(JSON.parse(secrets.map.get('picode.cloud.onedrive')!).refresh, 'R');
});

test('OneDrive items read into entries, folders first; names are made safe to save', () => {
	assert.deepStrictEqual(oneDriveEntries([
		{ id: '2', name: 'b.txt', size: 5, lastModifiedDateTime: '2026-01-01T00:00:00Z', file: {} },
		{ id: '1', name: 'Docs', size: 900, folder: { childCount: 2 } },
	]), [
		{ id: '1', name: 'Docs', folder: true, path: '1' },
		{ id: '2', name: 'b.txt', folder: false, path: '2', modified: '2026-01-01T00:00:00Z', size: 5 },
	]);
	assert.strictEqual(safeName('a/b:c?.txt'), 'a_b_c_.txt');
	assert.strictEqual(safeName('...'), 'file');
	assert.strictEqual(durationMs('5s', 3000), 5000);
	assert.strictEqual(durationMs(undefined, 3000), 3000);
});

test('a picked HEIC or video frame comes as JPEG and is saved as .jpg; real JPEGs and PNGs keep their name', () => {
	const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
	const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
	assert.strictEqual(pickedName('IMG_0042.HEIC', jpeg), 'IMG_0042.jpg');
	assert.strictEqual(pickedName('clip.mp4', jpeg), 'clip.jpg');
	assert.strictEqual(pickedName('photo.JPG', jpeg), 'photo.JPG');
	assert.strictEqual(pickedName('shot.png', png), 'shot.png');
});

test('picking photos survives a dropped connection, asks for a fresh token each time, and ends the session', async () => {
	const folder = mkdtempSync(join(tmpdir(), 'cloud-photos-'));
	const realFetch = globalThis.fetch;
	const calls: string[] = [];
	let polls = 0;
	let tokens = 0;
	globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
		const url = String(input);
		calls.push(`${init?.method ?? 'GET'} ${url}`);
		if (url.endsWith('/sessions') && init?.method === 'POST') {
			return new Response(JSON.stringify({ id: 's1', pickerUri: 'https://photos.google.com/picker/s1', pollingConfig: { pollInterval: '0.001s' } }));
		}
		if (url.endsWith('/sessions/s1') && init?.method === 'DELETE') {
			return new Response(null, { status: 204 });
		}
		if (url.endsWith('/sessions/s1')) {
			polls += 1;
			if (polls === 1) {
				throw new TypeError('fetch failed');
			}
			return new Response(JSON.stringify({ mediaItemsSet: polls >= 3 }));
		}
		if (url.includes('/mediaItems?sessionId=s1')) {
			return new Response(JSON.stringify({ mediaItems: [{ id: 'p1', mediaFile: { baseUrl: 'https://lh3.example/p1', mimeType: 'image/heif', filename: 'IMG_1.HEIC' } }] }));
		}
		if (url === 'https://lh3.example/p1=w2048-h2048') {
			return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2]));
		}
		return new Response('', { status: 404 });
	}) as typeof fetch;
	try {
		const opened: string[] = [];
		const files = await pickPhotos(async () => `t${++tokens}`, folder, url => opened.push(url));
		assert.deepStrictEqual(opened, ['https://photos.google.com/picker/s1/autoclose']);
		assert.strictEqual(files.length, 1);
		assert.deepStrictEqual(readdirSync(folder), ['IMG_1.jpg']);
		assert.ok(polls >= 3, 'kept polling after the dropped connection');
		assert.ok(tokens >= 4, 'asked for a token for the session, each poll and the download');
		assert.ok(calls.some(call => call === 'DELETE https://photospicker.googleapis.com/v1/sessions/s1'));
	} finally {
		globalThis.fetch = realFetch;
	}
});
