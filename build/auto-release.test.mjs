/*
 * Tests for build/auto-release.mjs: a release needs the owner, and what the daily agent may not touch.
 *
 *   node --test build/auto-release.test.mjs
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ledgerVersions, nextPatch, onlyGrows, onlyVersionLines, protectedFiles, releaseDecision } from './auto-release.mjs';

const change = { subject: 'feat: show the new models (#500)', files: ['src/a.ts'] };

test('nothing is released without the owner, whoever made it', () => {
	assert.deepEqual(releaseDecision({ commits: [change], approval: 'sí, publícala' }), { allowed: true, blockers: [] });
	for (const approval of [undefined, '', '  ', '--urgent']) {
		assert.match(releaseDecision({ commits: [change], approval }).blockers.join(), /owner has not approved/);
	}
});

test('a release with nothing new in PiCode does not go out', () => {
	for (const commits of [[], [{ subject: 'docs', files: ['docs/a.md', 'build/pins.mjs'] }]]) {
		assert.equal(releaseDecision({ commits, approval: 'sí' }).allowed, false);
	}
});

test('only the last number of a version moves', () => {
	assert.equal(nextPatch('4.0.9'), '4.0.10');
	assert.throws(() => nextPatch('4.0'));
});

test('the agent cannot change its own brakes, the pipelines or the update feed', () => {
	const closed = ['.github/workflows/release.yml', 'build/auto-release.mjs', 'build/release.mjs', 'build/pins.mjs', 'build/piece-lists.mjs', 'updates/stable/tested-packages.json', 'docs/AGENTE-DIARIO.md', '.claude/settings.json'];
	assert.deepEqual(protectedFiles([...closed, 'src/a.ts', 'docs/NOVEDADES-MOTOR.md', 'build/distribution/runtime.json']), closed);
});

test('product.json may change its versions and nothing else', () => {
	const header = '--- a/product.json\n+++ b/product.json\n@@ -2 +2 @@\n';
	assert.equal(onlyVersionLines(`${header}-\t"version": "1.0.0",\n+\t"version": "1.0.1",\n-\t"picodeVersion": "4.0.4",\n+\t"picodeVersion": "4.0.5",`), true);
	assert.equal(onlyVersionLines(`${header}-\t"updateUrl": "https://a",\n+\t"updateUrl": "https://b",`), false);
	assert.equal(onlyVersionLines(''), true);
});

test('the owner\'s rules and their log only grow', () => {
	const header = file => `--- a/${file}\n+++ b/${file}\n@@ -2 +2 @@\n`;
	assert.equal(onlyGrows(''), true);
	assert.equal(onlyGrows(`${header('REGISTRO.md')}+* **2026-01-03** · Third.`), true);
	assert.equal(onlyGrows(`${header('REGISTRO.md')}-* **2026-01-01** · First.`), false);
	assert.equal(onlyGrows(`${header('AGENTS.md')}-* **One rule:** yes\n+* **One rule:** no`), false);
	// A rule does not leave the file every session reads, not even for the log.
	assert.equal(onlyGrows(`${header('AGENTS.md')}-* **One rule:** yes\n${header('REGISTRO.md')}+* **One rule:** yes`), false);
});

test('the ledger is read by piece and version', () => {
	assert.deepEqual([...ledgerVersions('| Pieza | Versión |\n| --- | --- |\n| pi | 1.9.1 | x |\n| `gentle-pi` | 5.3.0 | y |\n| pi | pronto | z |')], ['pi@1.9.1', 'gentle-pi@5.3.0']);
});
