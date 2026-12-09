import assert from 'node:assert/strict';
import { test } from 'node:test';
import { authorizeSyncAccount } from '../../../src/vs/code/electron-main/picodeOnboardingSyncAccount.ts';

function fixture(plan = 'pro') {
	const requests: { url: string; init: RequestInit }[] = [];
	const saved: string[] = [];
	let encrypted = 'encrypted';
	const options = {
		readUid: () => 'uid', readEncryptedRefreshToken: () => encrypted, decrypt: async () => 'refresh',
		saveRotatedRefreshToken: async (_uid: string, _encrypted: string, value: string) => { saved.push(value); encrypted = 'new-encrypted'; return true; },
		firebaseApiKey: 'key', syncStoreUrl: 'https://example.test/api/', clientVersion: '1.2.3', timeoutMs: 200,
		fetch: async (url: string, init: RequestInit) => {
			requests.push({ url, init });
			return { ok: true, json: async () => requests.length === 1 ? { id_token: 'id-token', refresh_token: 'refresh', user_id: 'uid' } : { plan } };
		},
	};
	return { options, requests, saved };
}

test('authorizes only the live Pro account and sends the expected request formats', async () => {
	const { options, requests } = fixture();
	assert.deepEqual(await authorizeSyncAccount(options), { uid: 'uid', token: 'id-token', authenticationProviderId: 'picode' });
	assert.equal(requests[0].url, 'https://securetoken.googleapis.com/v1/token?key=key');
	assert.equal(String(requests[0].init.body), 'grant_type=refresh_token&refresh_token=refresh');
	assert.equal(requests[1].url, 'https://example.test/api/v1/account');
	assert.equal((requests[1].init.headers as Record<string, string>).Authorization, 'Bearer id-token');
	assert.equal((requests[1].init.headers as Record<string, string>)['X-Account-Type'], 'picode');
});

test('free and unknown plans cannot authorize sync', async () => {
	for (const plan of ['free', '', 'unknown', 'PRO']) { assert.equal(await authorizeSyncAccount(fixture(plan).options), undefined); }
});

test('rejects a changed or mismatched account', async () => {
	const { options, requests } = fixture();
	options.readUid = () => requests.length ? 'different' : 'uid';
	assert.equal(await authorizeSyncAccount(options), undefined);
});

test('a rotated refresh token must be safely persisted before authorization', async () => {
	const { options, saved } = fixture();
	let count = 0;
	options.fetch = async () => ({ ok: true, json: async () => ++count === 1 ? { id_token: 'id-token', refresh_token: 'rotated', user_id: 'uid' } : { plan: 'pro' } });
	assert.ok(await authorizeSyncAccount(options));
	assert.deepEqual(saved, ['rotated']);
	options.saveRotatedRefreshToken = async () => false;
	count = 0;
	assert.equal(await authorizeSyncAccount(options), undefined);
});

test('timeout, cancellation and unavailable services fail closed', async () => {
	const { options } = fixture();
	options.timeoutMs = 10;
	options.fetch = async () => new Promise<never>(() => {});
	assert.equal(await authorizeSyncAccount(options), undefined);
	const cancelled = new AbortController(); cancelled.abort();
	assert.equal(await authorizeSyncAccount({ ...options, signal: cancelled.signal }), undefined);
});

test('network errors, rejected requests and decryption failure never authorize', async () => {
	const offline = fixture();
	offline.options.fetch = async () => { throw new Error('secret must not escape'); };
	assert.equal(await authorizeSyncAccount(offline.options), undefined);
	const rejected = fixture();
	rejected.options.fetch = async () => ({ ok: false, json: async () => ({ plan: 'pro' }) });
	assert.equal(await authorizeSyncAccount(rejected.options), undefined);
	const invalidSecret = fixture();
	invalidSecret.options.decrypt = async () => { throw new Error('private data'); };
	assert.equal(await authorizeSyncAccount(invalidSecret.options), undefined);
});

test('an aborted Firebase request cannot continue to the account service', async () => {
	const { options } = fixture();
	const cancellation = new AbortController();
	let calls = 0;
	options.fetch = async () => {
		calls++;
		cancellation.abort();
		return { ok: true, json: async () => ({ id_token: 'id-token', refresh_token: 'refresh', user_id: 'uid' }) };
	};
	assert.equal(await authorizeSyncAccount({ ...options, signal: cancellation.signal }), undefined);
	assert.equal(calls, 1);
});
