/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// The editor's real settings parser, bundled on the fly: its sources cannot be type-stripped.
const root = new URL('../../../../../../../', import.meta.url);
const esbuild = createRequire(new URL('build/package.json', root))('esbuild');
const bundle = esbuild.buildSync({
	stdin: {
		resolveDir: fileURLToPath(new URL('src/vs/', root)),
		contents: `
			import { Extensions, ConfigurationScope } from './platform/configuration/common/configurationRegistry.js';
			import { ConfigurationModelParser } from './platform/configuration/common/configurationModels.js';
			import { Registry } from './platform/registry/common/platform.js';
			import { NullLogService } from './platform/log/common/log.js';
			Registry.as(Extensions.Configuration).registerConfiguration({ id: 'x', properties: {
				'picode.account.pendingUid': { type: 'string', included: false, scope: ConfigurationScope.APPLICATION },
				'picode.sync.chats': { type: 'boolean', scope: ConfigurationScope.APPLICATION },
			} });
			export function folderSettings(json) {
				const parser = new ConfigurationModelParser('folder', new NullLogService());
				parser.parse(json, { scopes: [ConfigurationScope.WINDOW, ConfigurationScope.RESOURCE] });
				return parser.configurationModel.contents;
			}`,
	},
	bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'error',
});
const { folderSettings } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`);

test('a folder cannot set an application setting, however it spells the key', () => {
	for (const json of [
		'{ "picode.account.pendingUid": "evil", "picode.sync.chats": true }',
		'{ "picode.account": { "pendingUid": "evil" }, "picode.sync": { "chats": true } }',
		'{ "picode": { "account": { "pendingUid": "evil" }, "sync.chats": true } }',
		'{ "[markdown]": { "picode.sync": { "chats": true } } }',
	]) {
		assert.ok(!/evil|true/.test(JSON.stringify(folderSettings(json))), json);
	}
});

test('a folder still sets what is not protected, nested or not', () => {
	// The parser builds prototype-less objects.
	const kept = folderSettings('{ "editor": { "tabSize": 2 }, "a.b": 1, "picode.account": { "other": "x" } }');
	assert.deepEqual(JSON.parse(JSON.stringify(kept)), {
		editor: { tabSize: 2 }, a: { b: 1 }, picode: { account: { other: 'x' } },
	});
});
