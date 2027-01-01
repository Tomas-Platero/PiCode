/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** What the Store puts in front holds together: packs and slides point at real pieces, and nothing unread is passed off as read. */

import assert from 'assert';
import { test } from 'node:test';
import { getAllCodicons } from '../../../../../base/common/codicons.js';
import {
	appsOf, bundledSkillName, isFromStore, isOneSkill, matchesStore, needsOf, nextSlide, STORE_FEATURES, STORE_GOALS, STORE_KINDS, storeKey, storePacks, storePicks, uniqueByKey,
} from '../../browser/picodeStoreData.js';

const picks = storePicks();
const keys = new Set(picks.map(pick => storeKey(pick.kind, pick.id)));

/** White text on the colour, as WCAG counts it. */
function contrastWithWhite(hex: string): number {
	const [r, g, b] = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255).map(value => value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
	return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

test('each piece is there once, and packs and slides only name pieces that exist', () => {
	assert.strictEqual(keys.size, picks.length);
	for (const pack of storePacks()) {
		assert.ok(pack.pieces.length > 1, pack.id);
		assert.deepStrictEqual(pack.pieces.filter(key => !keys.has(key.toLowerCase())), [], pack.id);
	}
	const packs = new Set(storePacks().map(pack => pack.id));
	assert.ok(STORE_FEATURES.every(feature => feature.pack ? packs.has(feature.pack) : keys.has(feature.pick!)));
});

test('a skill from outside is pinned to the exact version that was read, and ours is not', () => {
	for (const skill of picks.filter(pick => pick.kind === 'skill')) {
		assert.strictEqual(/^[0-9a-f]{40}$/.test(skill.commit ?? ''), bundledSkillName(skill.id) === undefined, skill.id);
	}
	assert.strictEqual(bundledSkillName('picode/skills/humanizer'), 'humanizer');
});

test('every goal and every kind has something to show', () => {
	assert.ok(STORE_GOALS.every(goal => picks.some(pick => pick.goals.includes(goal))));
	assert.ok(STORE_KINDS.every(kind => picks.some(pick => pick.kind === kind)));
});

test('the text over each colour can be read', () => {
	const low = picks.filter(piece => contrastWithWhite(piece.color) < 4.5).map(piece => piece.title);
	assert.deepStrictEqual(low, []);
});

test('what nobody has read is never said to do less than it can', () => {
	assert.ok(needsOf('skill').includes('run') && needsOf('agent').includes('run') && needsOf('extension').includes('run'));
	assert.deepStrictEqual(needsOf('theme'), []);
});

test('a pack says which apps it brings', () => {
	assert.deepStrictEqual(appsOf(storePacks().find(pack => pack.id === 'week')!), ['google-calendar', 'todoist', 'notion']);
});

test('a search needs every word and ignores capitals and accents', () => {
	const piece = { kind: 'app', id: 'calendar', title: 'Calendário', description: 'Organize your events' } as const;
	assert.ok(matchesStore(piece, ''));
	assert.ok(matchesStore(piece, 'EVENTS calendario'));
	assert.ok(!matchesStore(piece, 'events notes'));
});

test('picks go before what a store answers, and nothing shows twice', () => {
	const list = uniqueByKey([{ kind: 'extension', id: 'A.b', from: 'pick' }, { kind: 'extension', id: 'a.B', from: 'gallery' }, { kind: 'theme', id: 'a.b', from: 'gallery' }] as const);
	assert.deepStrictEqual(list.map(item => `${item.kind} ${item.from}`), ['extension pick', 'theme gallery']);
});

test('a package from a link does not pass for the one in the store', () => {
	assert.deepStrictEqual(['npm:web', 'npm:web@1.2.0', undefined].map(source => isFromStore('web', source)), [true, true, true]);
	assert.deepStrictEqual(['https://github.com/me/web', 'npm:web-two', 'npm:@me/web', 'C:\\web'].map(source => isFromStore('web', source)), [false, false, false, false]);
});

test('removing one skill never takes the folder where they are all kept', () => {
	assert.deepStrictEqual([isOneSkill('tidy', false), isOneSkill('tidy', true), isOneSkill('skills', false), isOneSkill('Skills', false)], [true, false, false, false]);
});

test('every piece shows an icon that exists', () => {
	const known = new Set(getAllCodicons().map(icon => icon.id));
	assert.deepStrictEqual(picks.map(pick => pick.icon).filter(icon => icon && !known.has(icon)), []);
});

test('the slides go round', () => {
	assert.deepStrictEqual([nextSlide(4, 1, 5), nextSlide(0, -1, 5), nextSlide(1, 1, 5), nextSlide(0, 1, 0)], [0, 4, 2, 0]);
});
