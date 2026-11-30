/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The Artifacts page's reading of its data, run on its own: junk from the connector or the cloud
 * draws nothing, a link is matched to its file, and the tabs, the search and the type filter leave
 * the cards a person expects.
 */

import assert from 'assert';
import { test } from 'node:test';
import { artifactsOf, type IPicodeArtifact, shareOfArtifact, sharesOf, shareUrl, sizeLabel, visibleArtifacts } from '../picodeArtifactsData.js';

const a = (over: Partial<IPicodeArtifact>): IPicodeArtifact => ({
	id: 'x', path: 'C:\\p\\x.md', name: 'x.md', kind: 'document', sessionId: 's1', sessionLabel: 'Write the plan', createdAt: 1, size: 10, ...over,
});

const plan = a({ id: '1', name: 'plan.md', kind: 'document', sessionId: 's1', sessionLabel: 'Write the plan' });
const cat = a({ id: '2', name: 'cat.png', kind: 'image', sessionId: 's2', sessionLabel: 'Draw a cat', size: 2048 });
const site = a({ id: '3', name: 'landing.html', kind: 'page', sessionId: 's2', sessionLabel: 'Draw a cat' });
const all = [plan, cat, site];
const link = { id: 'AAAAAAAAAAAAAAAAAAAAAA', name: 'cat.png', size: 2048, createdAt: 5 };

test('junk from the connector or the cloud draws nothing', () => {
	assert.deepStrictEqual(artifactsOf(undefined), []);
	assert.deepStrictEqual(artifactsOf([{ id: 1 }, { ...plan, kind: 'code' }]), []);
	assert.deepStrictEqual(artifactsOf([plan]), [plan]);
	assert.deepStrictEqual(sharesOf({ shares: [{ ...link, id: '../x' }, link] }), [link]);
	assert.deepStrictEqual(sharesOf('nope'), []);
});

test('a link belongs to the file with its name and size', () => {
	assert.strictEqual(shareOfArtifact(cat, [link]), link);
	assert.strictEqual(shareOfArtifact({ ...cat, size: 1 }, [link]), undefined);
	const newer = { ...link, id: 'BBBBBBBBBBBBBBBBBBBBBB', createdAt: 9 };
	assert.strictEqual(shareOfArtifact(cat, [link, newer]), newer);
});

test('tabs, search and the type filter', () => {
	assert.deepStrictEqual(visibleArtifacts(all, [], { tab: 'all', query: '' }), all);
	assert.deepStrictEqual(visibleArtifacts(all, [], { tab: 'session', sessionId: 's2', query: '' }), [cat, site]);
	assert.deepStrictEqual(visibleArtifacts(all, [], { tab: 'session', query: '' }), []);
	assert.deepStrictEqual(visibleArtifacts(all, [link], { tab: 'shared', query: '' }), [cat]);
	assert.deepStrictEqual(visibleArtifacts(all, [], { tab: 'all', query: 'CAT' }), [cat, site]);
	assert.deepStrictEqual(visibleArtifacts(all, [], { tab: 'all', query: 'draw landing' }), [site]);
	assert.deepStrictEqual(visibleArtifacts(all, [], { tab: 'all', query: '', kind: 'image' }), [cat]);
});

test('sizes and links read the way a person reads them', () => {
	assert.strictEqual(sizeLabel(512), '512 B');
	assert.strictEqual(sizeLabel(12_800), '13 KB');
	assert.strictEqual(sizeLabel(3_565_158), '3.4 MB');
	assert.strictEqual(shareUrl('https://www.getpicode.app/', 'abc'), 'https://www.getpicode.app/s/abc');
});
