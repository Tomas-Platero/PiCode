/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PICODE_OVERLAYS } from '../../common/picodeOverlays.js';

test('a web page steps aside for every window PiCode opens over the editor', () => {
	const known = new Set<string>(Object.values(PICODE_OVERLAYS).flat());
	const contrib = new URL('../../../', import.meta.url);
	const sheets = ['picode/', 'browserView/'].flatMap(folder => readdirSync(new URL(folder, contrib), { recursive: true, encoding: 'utf8' })
		.filter(file => file.endsWith('.css')).map(file => new URL(folder + file.replace(/\\/g, '/'), contrib)));
	const floating = new Set<string>();
	for (const sheet of sheets) {
		for (const [, selector, body] of readFileSync(sheet, 'utf8').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
			const name = /\.(picode-[\w-]+)\s*$/.exec(selector)?.[1];
			if (name !== undefined && Number(/z-index:\s*(\d+)/.exec(body)?.[1] ?? 0) >= 1000) {
				floating.add(name);
			}
		}
	}
	assert.ok(floating.has('picode-image-viewer'), 'the style sheets were not read');
	assert.deepStrictEqual([...floating].filter(name => !known.has(name)), []);
});
