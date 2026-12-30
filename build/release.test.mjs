/*
 * Tests for build/release.mjs whats-new-history: keeping a release's summary once its page is gone.
 *
 *   node --test build/release.test.mjs
 */

import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { verifyUpdateSignature } from '../src/vs/platform/update/node/updateSignature.ts';

const SCRIPT = fileURLToPath(new URL('./release.mjs', import.meta.url));

const BODY = [
	'## 🧪 The experimental channel', '', 'Channel text.', '', '---', '',
	'## What changed', '', '### 🐛 Fixed', '', '- Updates no longer get stuck', '', '---', '',
	'## What\'s Changed', '* raw changelog',
].join('\n');

function withHistory(run) {
	const dir = mkdtempSync(join(tmpdir(), 'whats-new-'));
	try {
		run({ dir, history: join(dir, 'whats-new.json'), body: join(dir, 'body.md') });
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

function keep(history, body, version, extra = []) {
	execFileSync(process.execPath, [SCRIPT, 'whats-new-history', '--history', history, '--version', version, '--body', body, ...extra]);
}

const read = history => JSON.parse(readFileSync(history, 'utf8')).versions;

test('keeps the summary of a replaced release, without the page around it', () => {
	withHistory(({ history, body }) => {
		writeFileSync(body, BODY);
		keep(history, body, 'v0.7.4-experimental');
		assert.deepEqual(read(history), [{ version: '0.7.4-experimental', notes: '### 🐛 Fixed\n\n- Updates no longer get stuck' }]);
	});
});

test('keeps versions newest first, replaces a version kept twice, and caps the list', () => {
	withHistory(({ history, body }) => {
		writeFileSync(body, BODY);
		for (const version of ['0.7.9', '0.7.10', '0.7.3', '0.7.9']) {
			keep(history, body, version, ['--max', '2']);
		}
		assert.deepEqual(read(history).map(entry => entry.version), ['0.7.10', '0.7.9']);
	});
});

test('leaves the file alone when the page has no summary', () => {
	withHistory(({ history, body }) => {
		writeFileSync(body, '## What\'s Changed\n* raw changelog');
		keep(history, body, '0.7.4');
		assert.equal(existsSync(history), false);
	});
});

test('refuses to run without a version it can order', () => {
	withHistory(({ history, body }) => {
		writeFileSync(body, BODY);
		assert.throws(() => keep(history, body, 'latest'));
		assert.equal(existsSync(history), false);
	});
});

/* update-feed: what lets the updater trust a full download. */

function signingKey() {
	const { publicKey, privateKey } = generateKeyPairSync('ed25519');
	return {
		publicKey: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
		privateKey: privateKey.export({ format: 'pem', type: 'pkcs8' }),
	};
}

function writeFeed(out, env, extra = []) {
	return spawnSync(process.execPath, [SCRIPT, 'update-feed', '--version', '1.2.3', '--commit', 'c'.repeat(40), '--url', 'https://x.test/a.zip',
		'--sha256', 'a'.repeat(64), '--picode-version', '1.0.8', '--quality', 'stable', '--kind', 'release',
		'--platform', 'win32', '--arch', 'x64', '--target', 'archive', '--out', out, ...extra],
		{ encoding: 'utf8', env: { ...process.env, HOTFIX_SIGNING_KEY: '', ...env } });
}

test('update-feed signs the feed, and only the same details verify', () => {
	const dir = mkdtempSync(join(tmpdir(), 'picode-feed-'));
	try {
		const { publicKey, privateKey } = signingKey();
		const run = writeFeed(dir, { HOTFIX_SIGNING_KEY: privateKey });
		assert.equal(run.status, 0, run.stderr);
		const feed = JSON.parse(readFileSync(join(dir, 'stable', 'win32', 'x64', 'archive', 'latest.json'), 'utf8'));
		const path = 'stable/win32/x64/archive';
		assert.equal(verifyUpdateSignature(feed, path, publicKey), true);
		assert.equal(verifyUpdateSignature({ ...feed, sha256hash: 'b'.repeat(64) }, path, publicKey), false, 'another file');
		assert.equal(verifyUpdateSignature({ ...feed, productVersion: '9.9.9' }, path, publicKey), false, 'another version');
		assert.equal(verifyUpdateSignature(feed, 'insider/win32/x64/archive', publicKey), false, 'another channel');
		assert.equal(verifyUpdateSignature(feed, path, signingKey().publicKey), false, 'another key');
		assert.equal(verifyUpdateSignature({ ...feed, signature: undefined }, path, publicKey), false, 'no signature');
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

const SHA = 'd'.repeat(64);
const delta = (from, to) => ({ url: `https://x.test/${from}.zip`, sha256hash: SHA, from, to });

test('update-feed lists the small packages that lead to the release, and names the last one', () => {
	const dir = mkdtempSync(join(tmpdir(), 'picode-feed-'));
	try {
		const list = join(dir, 'deltas.json');
		const write = (deltas, kind = 'minor') => {
			writeFileSync(list, JSON.stringify(deltas));
			return writeFeed(dir, {}, ['--unsigned', '--kind', kind, '--deltas', list]);
		};
		const good = write([delta('1.0.6', '1.0.7'), delta('1.0.7', '1.0.8')]);
		assert.equal(good.status, 0, good.stderr);
		const feed = JSON.parse(readFileSync(join(dir, 'stable', 'win32', 'x64', 'archive', 'latest.json'), 'utf8'));
		assert.deepEqual(feed.delta, { url: 'https://x.test/1.0.7.zip', sha256hash: SHA, from: '1.0.7' });
		assert.deepEqual(feed.deltas.map(item => item.to), ['1.0.7', '1.0.8']);

		assert.notEqual(write([]).status, 0, 'none');
		assert.notEqual(write([delta('1.0.5', '1.0.6'), delta('1.0.7', '1.0.8')]).status, 0, 'one is missing');
		assert.notEqual(write([delta('1.0.6', '1.0.7')]).status, 0, 'it ends in another release');
		assert.notEqual(write([delta('1.0.7', '1.0.8')], 'release').status, 0, 'a full release');
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('carry-deltas brings the earlier small packages along, as far as they are intact', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'picode-carry-'));
	const server = createServer((request, response) => {
		response.statusCode = request.url === '/missing.zip' ? 404 : 200;
		response.end(`package ${request.url}`);
	});
	await new Promise(done => server.listen(0, '127.0.0.1', done));
	try {
		const at = (name, from, to) => ({ url: `http://127.0.0.1:${server.address().port}/${name}.zip`, sha256hash: createHash('sha256').update(`package /${name}.zip`).digest('hex'), from, to });
		const carry = async (deltas, out) => {
			writeFileSync(join(dir, 'latest.json'), JSON.stringify({ picodeVersion: '1.0.3', deltas }));
			await promisify(execFile)(process.execPath, [SCRIPT, 'carry-deltas', '--feed', join(dir, 'latest.json'), '--out', join(dir, out)]);
			return JSON.parse(readFileSync(join(dir, out, 'chain.json'), 'utf8')).map(item => item.from);
		};
		assert.deepEqual(await carry([at('a', '1.0.1', '1.0.2'), at('b', '1.0.2', '1.0.3')], 'all'), ['1.0.1', '1.0.2']);
		assert.equal(readFileSync(join(dir, 'all', 'PiCode-win32-x64-1.0.3-update-from-1.0.2.zip'), 'utf8'), 'package /b.zip');
		assert.deepEqual(await carry([at('a', '1.0.0', '1.0.1'), at('missing', '1.0.1', '1.0.2'), at('b', '1.0.2', '1.0.3')], 'gap'), ['1.0.2'], 'nothing before a hole');
		assert.deepEqual(await carry([{ ...at('b', '1.0.2', '1.0.3'), sha256hash: SHA }], 'altered'), [], 'an altered one is left out');
		assert.deepEqual(await carry(undefined, 'none'), []);
		assert.deepEqual(await carry([[7, 8], [8, 9], [9, 10], [10, 11], [11, 3]].map(([from, to]) => at('a', `1.0.${from}`, `1.0.${to}`)), 'many'), ['1.0.8', '1.0.9', '1.0.10', '1.0.11'], 'room is left for the new one');
	} finally {
		server.close();
		rmSync(dir, { recursive: true, force: true });
	}
});

test('update-feed refuses the retired beta and experimental channels', () => {
	const dir = mkdtempSync(join(tmpdir(), 'picode-feed-'));
	try {
		for (const quality of ['beta', 'experimental']) {
			const run = writeFeed(dir, {}, ['--unsigned', '--quality', quality]);
			assert.notEqual(run.status, 0, quality);
			assert.equal(existsSync(join(dir, quality)), false, quality);
		}
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('update-feed refuses to write an unsigned feed unless asked to', () => {
	const dir = mkdtempSync(join(tmpdir(), 'picode-feed-'));
	try {
		const refused = writeFeed(dir, {});
		assert.notEqual(refused.status, 0);
		assert.match(refused.stderr, /HOTFIX_SIGNING_KEY/);
		assert.equal(existsSync(join(dir, 'stable')), false);

		const unsigned = writeFeed(dir, {}, ['--unsigned']);
		assert.equal(unsigned.status, 0, unsigned.stderr);
		const feed = JSON.parse(readFileSync(join(dir, 'stable', 'win32', 'x64', 'archive', 'latest.json'), 'utf8'));
		assert.equal(feed.signature, undefined);

		const stillUnsigned = writeFeed(dir, { HOTFIX_SIGNING_KEY: signingKey().privateKey }, ['--unsigned']);
		assert.equal(stillUnsigned.status, 0, stillUnsigned.stderr);
		const asked = JSON.parse(readFileSync(join(dir, 'stable', 'win32', 'x64', 'archive', 'latest.json'), 'utf8'));
		assert.equal(asked.signature, undefined, '--unsigned wins over a key in the environment');
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('the updater checks the signature before it trusts a feed', () => {
	const service = readFileSync(fileURLToPath(new URL('../src/vs/platform/update/electron-main/abstractUpdateService.ts', import.meta.url)), 'utf8');
	const check = service.indexOf('verifyUpdateSignature(update, feedPath, publicKey)');
	assert.ok(check !== -1, 'nothing checks the signature');
	assert.ok(check < service.indexOf('normalizeVersion(update.productVersion)'), 'the feed is read before it is checked');
});

test('check-signing-key says whether the key belongs to the product', () => {
	const { publicKey, privateKey } = signingKey();
	const check = (key, pub) => spawnSync(process.execPath, [SCRIPT, 'check-signing-key', '--public-key', pub], { encoding: 'utf8', env: { ...process.env, HOTFIX_SIGNING_KEY: key } });
	assert.equal(check(privateKey, publicKey).status, 0);
	assert.notEqual(check(privateKey, signingKey().publicKey).status, 0, 'another key');
	assert.notEqual(check('', publicKey).status, 0, 'no key');
});
