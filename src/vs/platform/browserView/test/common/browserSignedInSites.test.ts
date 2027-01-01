/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { test } from 'node:test';
import { originsBySession, websiteName, websiteOrigin } from '../../common/browserSignedInSites.js';

test('only web pages have a website', () => {
	assert.deepStrictEqual(
		['https://github.com/login?x=1', 'http://localhost:3000/a', 'about:blank', 'file:///c:/a.html', 'data:text/html,a', 'javascript:alert(1)', ''].map(websiteOrigin),
		['https://github.com', 'http://localhost:3000', undefined, undefined, undefined, undefined, undefined]);
});

test('the name shows where the page really is', () => {
	assert.deepStrictEqual(
		['https://github.com/login', 'https://github.com@evil.example/login', 'https://gіthub.com/', 'http://shop.example/', 'https://a.example:8443/'].map(websiteName),
		['github.com', 'evil.example', 'xn--gthub-n2e.com', 'http://shop.example', 'a.example:8443']);
});

test('a damaged list reads as what is left of it', () => {
	assert.deepStrictEqual([...originsBySession('{"global":["https://a.example","https://a.example/x",3,"file:///x"],"other":1}')], [['global', new Set(['https://a.example'])]]);
	assert.deepStrictEqual([undefined, '', 'no', 'null', '[]'].map(raw => originsBySession(raw).size), [0, 0, 0, 0, 0]);
});
