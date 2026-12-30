import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { isRecorded, pinnedCombination, recordInner, recordTestedCombination } from './tested-pins.mjs';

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

test('the feed keeps what the last versions of each package bring', () => {
	let feed = { tested: [] };
	for (const minor of [1, 2, 3, 4, 5, 6]) { feed = recordInner(feed, { [`one@1.${minor}.0`]: { [`x@${minor}.0.0`]: `${minor}.0.0` }, 'two@1.0.0': {} }); }
	assert.deepEqual(Object.keys(feed.inner).sort(), ['one@1.2.0', 'one@1.3.0', 'one@1.4.0', 'one@1.5.0', 'one@1.6.0', 'two@1.0.0']);
});
