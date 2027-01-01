/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The Library's reading of its data, run on its own: junk from the connector or the cloud
 * draws nothing, a link is matched to its file, and the tabs, the search and the type filter leave
 * the cards a person expects.
 */

import assert from 'assert';
import { test } from 'node:test';
import { withoutDrawnCards } from '../../common/picodeDrawnCards.js';
import { answerFilesOf, artifactsOf, createdTogether, dayOf, EMPTY_LIBRARY, groupedBy, idsBetween, type IPicodeArtifact, librarySavedOf, passageOf, searchableInside, shareOfArtifact, sharesOf, shareUrl, sinceOf, sizeLabel, sortedArtifacts, visibleArtifacts, withIds } from '../../browser/picodeArtifactsData.js';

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

const names = (list: readonly IPicodeArtifact[]) => list.map(one => one.name);

test('only a web address is a link, and a link is never a shared file', () => {
	const web = a({ id: '9', kind: 'link', path: 'https://example.com/cat.png', name: 'cat.png', size: 2048 });
	assert.deepStrictEqual(artifactsOf([web, { ...web, path: 'command:evil' }]), [web]);
	assert.strictEqual(shareOfArtifact(web, [link]), undefined);
});

test('what was stored is read back, and junk starts an empty library', () => {
	assert.deepStrictEqual(librarySavedOf(undefined), EMPTY_LIBRARY);
	assert.deepStrictEqual(librarySavedOf('{nope'), EMPTY_LIBRARY);
	assert.deepStrictEqual(librarySavedOf(JSON.stringify({ favorites: ['1', 2, '1'], collections: [{ id: 'c', name: 'Launch', items: ['1'] }, { id: 'd', name: '' }], view: 'list', sort: 'odd' })),
		{ favorites: ['1'], hidden: [], collections: [{ id: 'c', name: 'Launch', items: ['1'] }], view: 'list', sort: 'newest' });
	assert.deepStrictEqual(withIds(['1', '2'], ['2', '3'], true), ['1', '2', '3']);
	assert.deepStrictEqual(withIds(['1', '2'], ['2', '3'], false), ['1']);
});

test('favorites and collections show their items; hidden ones show only in Hidden', () => {
	const saved = { ...EMPTY_LIBRARY, favorites: ['1', '2'], hidden: ['2'], collections: [{ id: 'c', name: 'Launch', items: ['2', '3'] }] };
	const at = (tab: Parameters<typeof visibleArtifacts>[2]['tab']) => names(visibleArtifacts(all, [], { tab, query: '', saved }));
	assert.deepStrictEqual(at('all'), ['plan.md', 'landing.html']);
	assert.deepStrictEqual(at('favorites'), ['plan.md']);
	assert.deepStrictEqual(at('collection:c'), ['landing.html']);
	assert.deepStrictEqual(at('collection:gone'), []);
	assert.deepStrictEqual(at('hidden'), ['cat.png']);
});

test('dates count from midnight, and the order is the one asked for', () => {
	const now = new Date(2027, 0, 10, 9, 0).getTime();
	const on = (day: number, hour = 12) => new Date(2027, 0, day, hour).getTime();
	assert.strictEqual(dayOf(on(10, 0), now), 'today');
	assert.strictEqual(dayOf(on(9, 23), now), 'yesterday');
	assert.strictEqual(dayOf(on(5), now), 'week');
	assert.strictEqual(dayOf(on(1), now), 'month');
	assert.strictEqual(dayOf(new Date(2026, 10, 1).getTime(), now), 'older');
	const old = a({ id: 'o', name: 'file 10', createdAt: on(1) }), fresh = a({ id: 'n', name: 'file 9', createdAt: on(10, 1) });
	assert.deepStrictEqual(visibleArtifacts([old, fresh], [], { tab: 'all', query: '', since: sinceOf('day', now) }), [fresh]);
	assert.strictEqual(sinceOf('any', now), undefined);
	assert.deepStrictEqual(sortedArtifacts([old, fresh], 'newest'), [fresh, old]);
	assert.deepStrictEqual(sortedArtifacts([fresh, old], 'oldest'), [old, fresh]);
	assert.deepStrictEqual(sortedArtifacts([old, fresh], 'name'), [fresh, old]);
	assert.deepStrictEqual(groupedBy(all, one => one.kind).map(group => [group.key, group.items.length]), [['document', 1], ['image', 1], ['page', 1]]);
});

test('what was made together is what the same request of the same session made', () => {
	const one = a({ id: '1', turn: 2 }), two = a({ id: '2', turn: 2 }), other = a({ id: '3', turn: 2, sessionId: 's2' });
	assert.deepStrictEqual(createdTogether([one, two, other], one), [two]);
	assert.deepStrictEqual(createdTogether([plan, cat], plan), []);
	assert.deepStrictEqual(idsBetween(['a', 'b', 'c', 'd'], 'c', 'a'), ['a', 'b', 'c']);
	assert.deepStrictEqual(idsBetween(['a', 'b'], 'gone', 'b'), ['b']);
	assert.deepStrictEqual(idsBetween(['a', 'b'], undefined, 'b'), ['b']);
});

test('a search inside reads plain text here only, and shows where the words are', () => {
	assert.deepStrictEqual(names(searchableInside([plan, cat, site, a({ path: '\\\\nas\\x.md' }), a({ name: 'b.docx' })])), ['plan.md', 'landing.html']);
	assert.strictEqual(passageOf('The budget is\n 300 (euros).', 'IS 300 ('), 'The budget is 300 (euros).');
	assert.strictEqual(passageOf('nothing here', 'budget'), undefined);
	assert.strictEqual(passageOf('anything', '  '), undefined);
	assert.match(passageOf(`${'x '.repeat(200)}needle${' y'.repeat(200)}`, 'needle')!, /^…x.*needle.*y…$/);
	assert.deepStrictEqual(names(visibleArtifacts(all, [], { tab: 'all', query: 'budget', inside: new Map([['1', '…budget…']]) })), ['plan.md']);
});

test('an answer shows cards for real files only, and its copy leaves the cards out', () => {
	const file = { path: 'C:\\p\\plan.md', name: 'plan.md', kind: 'document' };
	const text = JSON.stringify({ files: [file, { ...file, kind: 'link' }, { ...file, kind: 'virus' }, { name: 'x' }, null] });
	assert.deepStrictEqual(answerFilesOf(text), [file]);
	assert.deepStrictEqual(answerFilesOf('{"files":'), []);
	assert.deepStrictEqual(answerFilesOf('[]'), []);
	assert.strictEqual(withoutDrawnCards(`Done.\n\n\`\`\`picode-files\n${text}\n\`\`\`\n\nBye`), 'Done.\n\nBye');
	assert.strictEqual(withoutDrawnCards('```ts\nlet a;\n```'), '```ts\nlet a;\n```');
});
