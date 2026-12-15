/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	findNextWindowsPath,
	getWindowsPathFromLinkHref,
	matchWindowsPathAt,
	trimWindowsPath,
	WINDOWS_PATH_LINK_SCHEME,
} from '../../common/chatWindowsPath.js';

test('detects a Windows drive path', () => {
	const path = 'D:\\repositorios\\PiCode\\PiCode-Win32-x64\\PiCode.exe';
	assert.equal(matchWindowsPathAt(path), path);
	assert.equal(matchWindowsPathAt(`Open ${path} now`), undefined);
	assert.equal(findNextWindowsPath(`Open ${path} now`), 'Open '.length);
});

test('detects a UNC path', () => {
	const path = '\\\\server\\share\\folder\\file.txt';
	assert.equal(matchWindowsPathAt(path), path);
	assert.equal(findNextWindowsPath(`Open ${path}`), 'Open '.length);
});

test('getWindowsPathFromLinkHref round-trips an encoded path', () => {
	const path = 'D:\\repositorios\\PiCode\\PiCode-Win32-x64\\PiCode.exe';
	const href = `${WINDOWS_PATH_LINK_SCHEME}:${encodeURIComponent(path)}`;
	assert.equal(getWindowsPathFromLinkHref(href), path);
	assert.equal(getWindowsPathFromLinkHref(undefined), undefined);
	assert.equal(getWindowsPathFromLinkHref('https://example.com'), undefined);
});

test('trimWindowsPath removes trailing punctuation', () => {
	assert.equal(trimWindowsPath('D:\\repositorios\\PiCode\\PiCode.exe.,;:'), 'D:\\repositorios\\PiCode\\PiCode.exe');
	assert.equal(trimWindowsPath('\\\\server\\share\\file.txt.,;:'), '\\\\server\\share\\file.txt');
	assert.equal(matchWindowsPathAt('D:\\repositorios\\PiCode\\PiCode.exe.'), 'D:\\repositorios\\PiCode\\PiCode.exe');
});
