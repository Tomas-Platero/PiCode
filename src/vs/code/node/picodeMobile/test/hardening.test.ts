/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isPairingLink } from '../pairingUri.js';
import { promptGuardProblem } from '../protocol.js';
import { mobileStateDir } from '../settings.js';

const here = dirname(fileURLToPath(import.meta.url));
const bridgeDir = join(here, '..');

test('the phone cannot change how much PiCode asks: every spelling of the mode commands is refused', () => {
	const refused = [
		'/gentle:mode yolo', '/gentle:yolo on', '/gentle:customize', '/gentle:super-yolo', '/gentle:permissions',
		'/gentle mode auto', '/gentle  yolo', '  /gentle:mode normal', '\n/GENTLE:MODE auto', '/gentle:mode',
		'/gen\u200btle:mode yolo', '\u202e/gentle:yolo', '\uff0fgentle:mode auto', '/gentle:Mode\u00a0auto', '/gentle\tmode auto',
	];
	for (const message of refused) {
		for (const type of ['prompt', 'steer', 'follow_up']) {
			assert.ok(promptGuardProblem({ type, message }), `${type} ${JSON.stringify(message)} must be refused`);
		}
	}
});

test('ordinary prompts, other commands and other kinds of message pass the guard', () => {
	const allowed = [
		'hello', 'please explain /gentle:mode to me', 'what does yolo mean?', '/gentle:status', '/gentle:models list',
		'/gentle:modes are fine as a word', '/gentle:yolo-ish', '/skill:web-preview', '', '/', 'run the tests',
	];
	// "/gentle:modes" and "/gentle:yolo-ish" are different words, not the mode commands.
	for (const message of allowed) {
		assert.equal(promptGuardProblem({ type: 'prompt', message }), undefined, JSON.stringify(message));
	}
	assert.equal(promptGuardProblem({ type: 'abort' }), undefined);
	assert.equal(promptGuardProblem({ type: 'get_state', message: '/gentle:mode yolo' }), undefined, 'only prompts carry commands');
	assert.equal(promptGuardProblem({ type: 'prompt', message: 42 }), undefined);
});

test('a pairing link is recognised in any case and nothing else is', () => {
	assert.ok(isPairingLink({ scheme: 'picode', authority: 'pair' }, 'picode'));
	assert.ok(isPairingLink({ scheme: 'PiCode', authority: 'PAIR' }, 'picode'));
	assert.ok(!isPairingLink({ scheme: 'picode', authority: 'auth' }, 'picode'));
	assert.ok(!isPairingLink({ scheme: 'picode', authority: 'pairing' }, 'picode'));
	assert.ok(!isPairingLink({ scheme: 'https', authority: 'pair' }, 'picode'));
});

test('the phone state lives beside the editor data, never inside the profile that cloud sync reads', () => {
	for (const [userData, profile] of [
		['D:\\PiCode\\data\\user-data', 'D:\\PiCode\\data\\pi-agent'],
		['C:\\Users\\a\\AppData\\Roaming\\PiCode', 'C:\\PiCode\\data\\pi-agent'],
	]) {
		const state = mobileStateDir(userData);
		assert.ok(!state.toLowerCase().startsWith(profile.toLowerCase() + sep), `${state} must not sit under ${profile}`);
	}
	// The sync is an allowlist of profile folders and files: nothing of the phone is on it.
	const source = readFileSync(join(here, '..', '..', '..', '..', 'platform', 'userDataSync', 'common', 'piProfileSync.ts'), 'utf8');
	const lists = source.split('\n').filter(line => /PI_PROFILE_SYNCED_FOLDERS =|GENTLE_SYNCED_FILES =/.test(line)).join('\n');
	assert.ok(lists.length > 0, 'the allowlists are still where this test looks');
	assert.ok(!/mobile|devices|lastseen|\btls\b/i.test(lists), 'the phone is not on the sync allowlists');
});

test('the bridge writes nothing to any log, so no code or token can reach one', () => {
	const files = readdirSync(bridgeDir).filter(name => name.endsWith('.ts'));
	assert.ok(files.length > 10);
	for (const name of files) {
		const text = readFileSync(join(bridgeDir, name), 'utf8');
		const allowed = name === 'childMain.ts'; // says one fixed sentence when started by hand
		assert.ok(allowed || !/\bconsole\.\w+\(/.test(text), `${name} must not use console`);
	}
});
