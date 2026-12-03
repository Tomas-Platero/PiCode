/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The schemas the editor validates pi's files with are the ones the pinned pi ships.
 *
 * `schemas/` holds copies (the editor needs them beside the connector, without network); this test
 * compares them with the pinned pi's own whenever that pi is the one installed for the source,
 * so a pi update that changes a schema cannot leave the editor checking files against the old one.
 */

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { test } from 'node:test';

const REPO = path.resolve(import.meta.dirname, '..', '..', '..');
const CONNECTOR = path.resolve(import.meta.dirname, '..');
const INSTALLED = path.join(REPO, 'node_modules', '@earendil-works', 'pi-coding-agent');
const readJson = (file: string): Record<string, unknown> => JSON.parse(readFileSync(file, 'utf8'));

test('every schema the connector registers is a file it carries', () => {
	const manifest = readJson(path.join(CONNECTOR, 'package.json'));
	const validations = (manifest['contributes'] as { jsonValidation?: { url: string }[] }).jsonValidation ?? [];
	assert.ok(validations.length > 0);
	for (const { url } of validations) {
		assert.ok(existsSync(path.join(CONNECTOR, url)), `${url} is registered but missing`);
	}
});

test('the copies are the pinned pi\'s own schemas', t => {
	const pin = readJson(path.join(REPO, 'build', 'distribution', 'runtime.json'))['version'];
	const installed = existsSync(path.join(INSTALLED, 'package.json')) ? readJson(path.join(INSTALLED, 'package.json'))['version'] : undefined;
	if (installed !== pin) {
		t.skip(`pi ${String(pin)} is not installed for the source (found ${String(installed)})`);
		return;
	}
	for (const name of ['mcp', 'models', 'settings']) {
		const file = `${name}.schema.json`;
		assert.deepEqual(readJson(path.join(CONNECTOR, 'schemas', file)), readJson(path.join(INSTALLED, 'schemas', file)), `schemas/${file} is behind pi ${String(pin)}: copy it again`);
	}
});
