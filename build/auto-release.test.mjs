/*
 * Tests for build/auto-release.mjs: when the daily agent may publish, and what it may not touch.
 *
 *   node --test build/auto-release.test.mjs
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ledgerVersions, nextPatch, onlyVersionLines, protectedFiles, releaseDecision } from './auto-release.mjs';

const agent = { subject: 'feat: show the new models (#500)', branch: 'auto/pi-models', files: ['src/a.ts'] };
const pin = { subject: 'deps(gentle): update gentle-pi (#499)', branch: 'bot/pin-gentle-pi', files: ['extensions/picode/src/product-packages.ts'] };
const base = { commits: [agent, pin], programChanged: false, hoursSinceRelease: 200, urgent: false };

test('the agent publishes its own work and the bot\'s', () => {
	assert.deepEqual(releaseDecision(base), { allowed: true, blockers: [] });
	assert.equal(releaseDecision({ ...base, commits: [pin], programChanged: true }).allowed, true);
});

test('work of the owner is never published by the agent', () => {
	for (const branch of ['feat/5.0', undefined, 'my-auto/x']) {
		assert.match(releaseDecision({ ...base, commits: [agent, { subject: 'feat: big thing', branch, files: ['src/b.ts'] }] }).blockers.join(), /big thing/);
	}
	assert.equal(releaseDecision({ ...base, commits: [agent, { subject: 'docs', branch: 'docs/x', files: ['docs/a.md', 'build/pins.mjs'] }] }).allowed, true);
});

test('versions the app already offers alone need no release', () => {
	assert.equal(releaseDecision({ ...base, commits: [pin] }).allowed, false);
	assert.equal(releaseDecision({ ...base, commits: [] }).allowed, false);
});

test('releases are a week apart, or a day when something is broken', () => {
	assert.equal(releaseDecision({ ...base, hoursSinceRelease: 167 }).allowed, false);
	assert.equal(releaseDecision({ ...base, hoursSinceRelease: 30, urgent: true }).allowed, true);
	assert.equal(releaseDecision({ ...base, hoursSinceRelease: 23, urgent: true }).allowed, false);
	assert.equal(releaseDecision({ ...base, hoursSinceRelease: NaN }).allowed, false);
});

test('only the last number of a version moves', () => {
	assert.equal(nextPatch('4.0.9'), '4.0.10');
	assert.throws(() => nextPatch('4.0'));
});

test('the agent cannot change its own brakes, the pipelines or the update feed', () => {
	const closed = ['.github/workflows/release.yml', 'build/auto-release.mjs', 'build/release.mjs', 'build/pins.mjs', 'updates/stable/tested-packages.json', 'docs/AGENTE-DIARIO.md', '.claude/settings.json'];
	assert.deepEqual(protectedFiles([...closed, 'src/a.ts', 'docs/NOVEDADES-MOTOR.md', 'build/distribution/runtime.json']), closed);
});

test('product.json may change its versions and nothing else', () => {
	const header = '--- a/product.json\n+++ b/product.json\n@@ -2 +2 @@\n';
	assert.equal(onlyVersionLines(`${header}-\t"version": "1.0.0",\n+\t"version": "1.0.1",\n-\t"picodeVersion": "4.0.4",\n+\t"picodeVersion": "4.0.5",`), true);
	assert.equal(onlyVersionLines(`${header}-\t"updateUrl": "https://a",\n+\t"updateUrl": "https://b",`), false);
	assert.equal(onlyVersionLines(''), true);
});

test('the ledger is read by piece and version', () => {
	assert.deepEqual([...ledgerVersions('| Pieza | Versión |\n| --- | --- |\n| pi | 1.9.1 | x |\n| `gentle-pi` | 5.3.0 | y |\n| pi | pronto | z |')], ['pi@1.9.1', 'gentle-pi@5.3.0']);
});
