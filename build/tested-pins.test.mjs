import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { isRecorded, pinnedCombination, recordTestedCombination } from './tested-pins.mjs';

const combination = { pi: '1.8.0', 'gentle-pi': '5.2.1', 'gentle-engram': '0.8.0', 'pi-intercom': '0.19.0', 'pi-web-access': '0.48.0', engram: '3.7.2', 'gentle-ai': '5.2.0' };

test('only complete exact combinations are added once to the tested feed', () => {
	const feed = { combinations: [], tested: [] };
	const next = { combinations: [], tested: [combination] };
	assert.deepEqual(recordTestedCombination(feed, combination), next);
	assert.deepEqual(recordTestedCombination(next, combination), next);
	assert.throws(() => recordTestedCombination(feed, { ...combination, pi: 'latest' }));
	assert.throws(() => recordTestedCombination(feed, { pi: '1.8.0' }));
	assert.throws(() => recordTestedCombination({ combinations: [] }, combination));
});

test('a combination is recorded only when every version matches, the Gentle AI program included', () => {
	assert.equal(isRecorded({ tested: [combination] }, combination), true);
	assert.equal(isRecorded({ tested: [combination] }, { ...combination, 'gentle-ai': '5.3.0' }), false);
});

test('the list older PiCode versions read stays empty', () => {
	assert.deepEqual(JSON.parse(readFileSync(new URL('../updates/stable/tested-packages.json', import.meta.url), 'utf8')).combinations, []);
});

test('new rows keep naming pi-intercom: released PiCode versions skip a row without it', () => {
	assert.equal(pinnedCombination(fileURLToPath(new URL('..', import.meta.url)))['pi-intercom'], '0.19.0');
});
