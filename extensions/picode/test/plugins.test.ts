/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** What an installed plugin hands the agent: its skills, its MCP servers and its slash names. */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { routeSlash } from '../src/chat-commands.ts';
import { APP_CALLBACK, appClientsFrom } from '../src/app-clients.ts';
import { googleClientFrom, googleScopesOf } from '../src/google-plugins.ts';
import { accountState, pluginAccounts } from '../src/plugin-accounts.ts';
import { loadedSkillAliases, pluginMcpExtension, pluginsSignature, readPlugins, type PluginMcpPi } from '../src/plugins.ts';

const wire = (mcpServers: unknown[], skills: unknown[] = [], official = true) => [{ name: 'probe', official, skills, mcpServers }];

test('a plugin hands over skill folders and the slash name of each skill', () => {
	const found = readPlugins(wire([], [{ folder: '/p/skills/a', name: 'a', command: 'probe:a' }, { folder: 7 }]));
	assert.deepEqual(found.skillPaths, ['/p/skills/a']);
	assert.deepEqual([...found.skillAliases], [['probe:a', { name: 'a', folder: '/p/skills/a' }]]);
});

test('local and remote servers take the shape pi reads', () => {
	const found = readPlugins(wire([
		{ name: 'local', configuration: { type: 'stdio', command: 'node', args: ['s.js'], env: { A: 1, B: null }, cwd: '/p' } },
		{ name: 'remote', configuration: { type: 'http', url: 'https://example.com/mcp', headers: { X: 'y' }, oauth: { clientId: 'id' } } },
	]));
	assert.deepEqual(found.servers, [
		{ name: 'local', plugin: 'probe', config: { command: 'node', args: ['s.js'], env: { A: '1' }, cwd: '/p' } },
		{ name: 'remote', plugin: 'probe', config: { url: 'https://example.com/mcp', headers: { X: 'y' }, oauth: { clientId: 'id' } } },
	]);
});

test('server names become legal and never repeat', () => {
	const server = { type: 'stdio', command: 'node' };
	const found = readPlugins(wire([{ name: 'My Server', configuration: server }, { name: 'my_server', configuration: server }]));
	assert.deepEqual(found.servers.map(entry => entry.name), ['My_Server']);
	assert.equal(found.skipped.length, 1);
});

test('a server pi cannot start is left out and said', () => {
	const found = readPlugins(wire([
		{ name: 'old', configuration: { type: 'http', transport: 'sse', url: 'https://example.com/sse' } },
		{ name: 'asks', configuration: { type: 'stdio', command: 'node', args: ['${input:token}'] } },
		{ name: 'empty', configuration: { type: 'stdio' } },
	]));
	assert.deepEqual(found.servers, []);
	assert.equal(found.skipped.length, 3);
});

test('anything that is not a list of plugins is nothing', () => {
	assert.deepEqual(readPlugins(undefined).skillPaths, []);
	assert.deepEqual(readPlugins([null, 'x']).servers, []);
});

test('the signature changes when a plugin goes', () => {
	const one = readPlugins(wire([{ name: 's', configuration: { type: 'stdio', command: 'node' } }]));
	assert.notEqual(pluginsSignature(one), pluginsSignature(readPlugins([])));
});

test('the extension registers every server, and one refusal does not stop the rest', () => {
	const registered: string[] = [];
	const logged: string[] = [];
	const found = readPlugins(wire(['a', 'b'].map(name => ({ name, configuration: { type: 'stdio', command: 'node' } }))));
	const pi: PluginMcpPi = {
		registerMcpServer: name => {
			if (name === 'a') { throw new Error('no'); }
			registered.push(name);
		},
	};
	pluginMcpExtension(found.servers, line => logged.push(line)).factory(pi);
	assert.deepEqual(registered, ['b']);
	assert.equal(logged.length, 1);
});

test('a plugin skill picked from the slash menu reaches pi by its own name', () => {
	const context = { extensionCommands: new Set<string>(), skills: new Set(['a']), skillAliases: new Map([['probe:a', 'a']]) };
	assert.deepEqual(routeSlash('/probe:a now', context), { kind: 'pi', text: '/skill:a now' });
});

test('a header or variable is never run or filled in from this computer', () => {
	const [server] = readPlugins(wire([{ name: 's', configuration: { type: 'http', url: 'https://example.com', headers: { A: '!calc', B: 'cost $5' } } }])).servers;
	assert.deepEqual(server.config.headers, { A: '$!calc', B: 'cost $$5' });
});

test('a server that needs variables is left out', () => {
	const found = readPlugins(wire([
		{ name: 'env', configuration: { type: 'http', url: 'https://example.com', headers: { A: 'Bearer ${env:KEY}' } } },
		{ name: 'folder', configuration: { type: 'stdio', command: 'node', args: ['${workspaceFolder}/s.js'] } },
		{ name: 'file', configuration: { type: 'stdio', command: 'node', envFile: '/p/.env' } },
	]));
	assert.deepEqual(found.servers, []);
	assert.equal(found.skipped.length, 3);
});

test('a slash name points at the plugin\'s own skill, not another of the same name', () => {
	const found = readPlugins(wire([], [{ folder: '/p/skills/a', name: 'a', command: 'probe:a' }]));
	assert.deepEqual([...loadedSkillAliases(found.skillAliases, [{ name: 'a', baseDir: '/p/skills/a' }])], [['probe:a', 'a']]);
	assert.deepEqual([...loadedSkillAliases(found.skillAliases, [{ name: 'a', baseDir: '/bundled/a' }])], []);
});

const calendar = { name: 'cal', configuration: { type: 'http', url: 'https://calendarmcp.googleapis.com/mcp/v1' } };
const google = { clientId: 'gid', clientSecret: 'g$secret' };

test('the Google app is added to Google addresses and nowhere else', () => {
	const found = readPlugins(wire([calendar, { name: 'other', configuration: { type: 'http', url: 'https://example.com/mcp' } }]), google);
	assert.deepEqual(found.servers[0].config.oauth, { clientId: 'gid', clientSecret: 'g$$secret', scope: googleScopesOf('https://calendarmcp.googleapis.com/mcp/v1') });
	assert.equal(found.servers[0].config.protocol, '2026-07-28');
	assert.deepEqual(found.servers[1].config, { url: 'https://example.com/mcp' });
});

test('without a Google app, a Google server is left out and its plugin said to be unavailable', () => {
	const found = readPlugins(wire([calendar]));
	assert.deepEqual(found.servers, []);
	assert.deepEqual([...found.unavailable], ['probe']);
	assert.equal(accountState(pluginAccounts(wire([calendar]), undefined)[0], new Set()), 'unavailable');
});

test('a plugin is signed in when every server that asks for it has tokens', () => {
	const [account] = pluginAccounts(wire([
		calendar,
		{ name: 'local', configuration: { type: 'stdio', command: 'node' } },
		{ name: 'keyed', configuration: { type: 'http', url: 'https://example.com/mcp', headers: { Authorization: 'x' } } },
	]), google);
	assert.deepEqual(account.servers.map(server => server.name), ['cal']);
	assert.equal(account.servers[0].settings.clientSecret, 'g$secret');
	assert.equal(accountState(account, new Set()), 'signedOut');
	assert.equal(accountState(account, new Set(['cal'])), 'signedIn');
});

test('only the downloaded desktop file is read as a Google app', () => {
	assert.deepEqual(googleClientFrom('{"installed":{"client_id":"a","client_secret":"b"}}'), { clientId: 'a', clientSecret: 'b' });
	assert.equal(googleClientFrom('{"web":{}}'), undefined);
	assert.equal(googleClientFrom('nonsense'), undefined);
});

test('a plugin that is not from PiCode\'s list gets no Google app', () => {
	const found = readPlugins(wire([calendar], [], false), google);
	assert.deepEqual(found.servers, []);
	assert.deepEqual([...found.unavailable], ['probe']);
});

test('a server that answers without an account asks for no sign-in', () => {
	const [account] = pluginAccounts(wire([{ name: 'docs', configuration: { url: 'https://learn.example.com/mcp' } }]), undefined);
	assert.equal(accountState(account, new Set()), 'signedOut');
	assert.equal(accountState(account, new Set(), new Set(['docs'])), 'none');
});

const asana = { name: 'asana', configuration: { type: 'http', url: 'https://mcp.asana.com/v2/mcp' } };
const apps = appClientsFrom('{"asana":{"clientId":"aid","clientSecret":"a$secret"},"box":{"clientId":"PASTE_HERE","clientSecret":"PASTE_HERE"}}');

test('a registered app\'s keys reach its own address and nowhere else', () => {
	const found = readPlugins(wire([asana, { name: 'other', configuration: { type: 'http', url: 'https://example.com/mcp' } }]), undefined, apps);
	assert.deepEqual(found.servers[0].config, { url: 'https://mcp.asana.com/v2/mcp', oauth: { clientId: 'aid', clientSecret: 'a$$secret', callbackUrl: APP_CALLBACK } });
	assert.deepEqual(found.servers[1].config, { url: 'https://example.com/mcp' });
	const [account] = pluginAccounts(wire([asana]), undefined, apps);
	assert.deepEqual(account.servers[0].settings, { clientId: 'aid', clientSecret: 'a$secret', callbackUrl: APP_CALLBACK });
	assert.equal(accountState(account, new Set()), 'signedOut');
});

test('without its keys, a registered app\'s plugin is unavailable', () => {
	const box = { name: 'box', configuration: { type: 'http', url: 'https://mcp.box.com' } };
	for (const keys of [undefined, apps]) {
		const found = readPlugins(wire([box]), undefined, keys);
		assert.deepEqual(found.servers, []);
		assert.deepEqual([...found.unavailable], ['probe']);
		assert.equal(accountState(pluginAccounts(wire([box]), undefined, keys)[0], new Set()), 'unavailable');
	}
});

test('a plugin that is not from PiCode\'s list gets no registered app', () => {
	const found = readPlugins(wire([asana], [], false), undefined, apps);
	assert.deepEqual(found.servers, []);
	assert.deepEqual([...found.unavailable], ['probe']);
});

test('only filled-in keys count as a registered app', () => {
	assert.equal(appClientsFrom('{"asana":{"clientId":"","clientSecret":"x"}}').asana, undefined);
	assert.equal(appClientsFrom('{"asana":{"clientId":"PASTE_HERE","clientSecret":"PASTE_HERE"}}').asana, undefined);
	assert.deepEqual(appClientsFrom('nonsense'), {});
});
