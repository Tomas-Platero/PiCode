/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appConnectorRows, withAppConnectors } from '../src/app-connectors.ts';

const notion = { name: 'notion', enabled: true, mcpServers: [{ name: 'notion-api' }] };

test('an app is one row, whatever the chat calls its servers', () => {
	const servers = [
		{ name: 'mine', on: true, origin: 'profile' },
		{ name: 'notion_api', on: true, origin: 'discovered' },
		{ name: 'from_a_package', on: true, origin: 'discovered' },
	];
	assert.deepEqual(withAppConnectors(servers, [notion], { notion: 'signedIn' }).map(row => [row.name, row.origin]),
		[['mine', 'profile'], ['from_a_package', 'discovered'], ['notion', 'app']]);
});

test('a server the person added stays, even with the name of an app\'s server', () => {
	const rows = withAppConnectors([{ name: 'notion-api', on: true, origin: 'profile' }], [notion], {});
	assert.deepEqual(rows.map(row => row.origin), ['profile', 'app']);
});

test('the same list comes out before and after the chat starts', () => {
	const mine = { name: 'mine', on: true, origin: 'profile' };
	assert.deepEqual(withAppConnectors([mine], [notion], {}), withAppConnectors([mine, { name: 'notion_api', on: true, origin: 'discovered' }], [notion], {}));
});

test('an app says whether it waits for its sign-in, is off, or is not known yet', () => {
	const signIn = (state?: string) => appConnectorRows([notion], state === undefined ? {} : { notion: state })[0]?.signIn;
	assert.equal(signIn('signedOut'), 'needed');
	assert.equal(signIn('signedIn'), 'ok');
	assert.equal(signIn('none'), 'ok');
	assert.equal(signIn(), 'unknown');
	assert.deepEqual(appConnectorRows([{ ...notion, enabled: false }], { notion: 'signedOut' }), [{ name: 'notion', on: false, origin: 'app' }]);
	assert.deepEqual(appConnectorRows([notion], { notion: 'unavailable' }), []);
});

test('an answer with another shape adds nothing', () => {
	assert.deepEqual(withAppConnectors([], undefined, {}), []);
	assert.deepEqual(withAppConnectors([], [null, {}, { name: 3 }], {}), []);
});
