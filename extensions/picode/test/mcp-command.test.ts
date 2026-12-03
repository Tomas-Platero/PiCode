/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * A local MCP server written as one line (`npx -y foo`) gets its arguments apart, because pi 1.8
 * runs the command as one program on Windows too. Paths with spaces and given arguments stay.
 */

import assert from 'assert';
import { test } from 'node:test';
import { mcpServersTextWithProtocol, serverFileEntry } from '../src/mcp-add.ts';
import { LATEST_MCP_PROTOCOL, MCP_SCHEMA_URL, mcpServerEntry, normalizedServerEntry, normalizedServersFile, splitStdioCommand } from '../src/mcpServers.ts';

test('a command with its arguments inside is split', () => {
	assert.deepStrictEqual(splitStdioCommand('npx -y @upstash/context7-mcp', []), { command: 'npx', args: ['-y', '@upstash/context7-mcp'] });
});

test('quotes keep a piece whole', () => {
	assert.deepStrictEqual(splitStdioCommand('"C:\\Program Files\\nodejs\\npx.cmd" -y foo', []), { command: 'C:\\Program Files\\nodejs\\npx.cmd', args: ['-y', 'foo'] });
});

test('arguments already given are never touched', () => {
	assert.deepStrictEqual(splitStdioCommand('npx -y foo', ['bar']), { command: 'npx -y foo', args: ['bar'] });
});

test('a program path with spaces stays whole', () => {
	assert.deepStrictEqual(splitStdioCommand('C:\\Program Files\\nodejs\\node.exe', []), { command: 'C:\\Program Files\\nodejs\\node.exe', args: [] });
	assert.deepStrictEqual(splitStdioCommand('C:\\My Tools\\server', [], candidate => candidate === 'C:\\My Tools\\server'), { command: 'C:\\My Tools\\server', args: [] });
});

test('a single word stays as it is', () => {
	assert.deepStrictEqual(splitStdioCommand('  uvx  ', []), { command: 'uvx', args: [] });
});

test('the file is repaired on the next write, keeping every other key', () => {
	const repaired = normalizedServersFile({
		$schema: 'x',
		mcpServers: {
			joined: { command: 'npx -y foo', env: { A: '1' }, protocol: '2026-07-28' },
			apart: { command: 'npx', args: ['-y', 'bar'] },
			remote: { type: 'http', url: 'https://example.test/mcp' },
		},
	});
	assert.deepStrictEqual(repaired, {
		$schema: 'x',
		mcpServers: {
			joined: { command: 'npx', args: ['-y', 'foo'], env: { A: '1' }, protocol: '2026-07-28' },
			apart: { command: 'npx', args: ['-y', 'bar'] },
			remote: { type: 'http', url: 'https://example.test/mcp' },
		},
	});
	assert.deepStrictEqual(normalizedServerEntry({ command: 'npx -y foo', args: [] }), { command: 'npx', args: ['-y', 'foo'] });
});

test('the settings row and the Add server flow write it split', () => {
	assert.deepStrictEqual(mcpServerEntry({ name: 'a', transport: 'stdio', target: 'npx -y foo', args: '', key: '' }), { command: 'npx', args: ['-y', 'foo'] });
	assert.deepStrictEqual(serverFileEntry({ name: 'a', transport: 'stdio', command: 'npx -y foo', args: [] }), { command: 'npx', args: ['-y', 'foo'] });
	// What already worked keeps working: a command and its arguments given apart.
	assert.deepStrictEqual(mcpServerEntry({ name: 'a', transport: 'stdio', target: 'npx', args: '-y foo', key: '' }), { command: 'npx', args: ['-y', 'foo'] });
});

test('the newest MCP version is switched per server, and nothing else moves', () => {
	const existing = { mcpServers: { docs: { type: 'http', url: 'https://example.test/mcp', enabled: false }, other: { command: 'uvx' } } };
	const on = mcpServersTextWithProtocol(existing, 'docs');
	assert.ok(on !== undefined);
	assert.strictEqual(on.latest, true);
	assert.deepStrictEqual(JSON.parse(on.text), { $schema: MCP_SCHEMA_URL, mcpServers: { docs: { type: 'http', url: 'https://example.test/mcp', enabled: false, protocol: LATEST_MCP_PROTOCOL }, other: { command: 'uvx' } } });
	const off = mcpServersTextWithProtocol(JSON.parse(on.text), 'docs');
	assert.ok(off !== undefined);
	assert.strictEqual(off.latest, false);
	assert.deepStrictEqual(JSON.parse(off.text), { $schema: MCP_SCHEMA_URL, ...existing });
	assert.strictEqual(mcpServersTextWithProtocol(existing, 'missing'), undefined);
});
