import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recordTestedCombination } from './tested-pins.mjs';

test('only complete exact combinations are added once to the tested feed', () => {
	const combination = { pi: '1.8.0', 'gentle-pi': '5.2.1', 'gentle-engram': '0.8.0', 'pi-intercom': '0.19.0', 'pi-web-access': '0.48.0', engram: '3.7.2' };
	const feed = { combinations: [] };
	const next = { combinations: [combination] };
	assert.deepEqual(recordTestedCombination(feed, combination), next);
	assert.deepEqual(recordTestedCombination(next, combination), next);
	assert.throws(() => recordTestedCombination(feed, { ...combination, pi: 'latest' }));
	assert.throws(() => recordTestedCombination(feed, { pi: '1.8.0' }));
});
