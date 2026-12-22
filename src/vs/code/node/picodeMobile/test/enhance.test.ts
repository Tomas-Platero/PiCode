/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanEnhanced, enhanceDraft } from '../enhance.js';
import type { BridgeSession } from '../session.js';

test('an enhanced draft loses a surrounding code fence or matching quotes', () => {
	assert.equal(cleanEnhanced('```markdown\nFix the login error\n```', 'fix login'), 'Fix the login error');
	assert.equal(cleanEnhanced('"Arregla el error del login"', 'arregla login'), 'Arregla el error del login');
});

test('an empty answer or the same draft leaves the draft alone', () => {
	assert.equal(cleanEnhanced('', 'fix'), '');
	assert.equal(cleanEnhanced('   ', 'fix'), '');
	assert.equal(cleanEnhanced('fix', 'fix'), '');
	assert.equal(cleanEnhanced('Make it clearer', 'clear'), 'Make it clearer');
});

test('enhance runs a short tool-free pi process on the chat model and returns the clean rewrite', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'enhance-test-'));
	try {
		const side = join(dir, 'args.json');
		const fake = join(dir, 'fake-cli.js');
		writeFileSync(fake, `
const fs = require('node:fs');
const side = ${JSON.stringify(side)};
fs.writeFileSync(side, JSON.stringify(process.argv.slice(2)));
let buffer = '';
const out = (record) => process.stdout.write(JSON.stringify(record) + '\\n');
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
	buffer += chunk;
	for (let at = buffer.indexOf('\\n'); at >= 0; at = buffer.indexOf('\\n')) {
		const line = buffer.slice(0, at);
		buffer = buffer.slice(at + 1);
		if (!line.trim()) continue;
		const msg = JSON.parse(line);
		if (msg.type === 'prompt') {
			out({ type: 'response', id: msg.id, command: 'prompt', success: true, data: { disposition: 'started' } });
			out({ type: 'message_end', message: { role: 'assistant', content: [{ type: 'text', text: '\`\`\`\\nRenvía el correo hoy\\n\`\`\`' }] } });
			out({ type: 'agent_settled' });
			setTimeout(() => process.exit(0), 50);
		}
	}
});
process.stdin.on('end', () => process.exit(0));
`);
		const session = {
			cwd: dir,
			proc: {
				request: async (command: { type: string }) => {
					if (command.type === 'get_state') return { type: 'response', command: 'get_state', success: true, data: { model: { provider: 'test', id: 'm1' } } };
					if (command.type === 'get_messages') return { type: 'response', command: 'get_messages', success: true, data: { messages: [] } };
					return { type: 'response', command: command.type, success: false, error: 'unexpected' };
				},
			},
		} as unknown as BridgeSession;
		const text = await enhanceDraft({ execPath: process.execPath, cliPath: fake, profileDir: dir }, session, 'manda correo');
		assert.equal(text, 'Renvía el correo hoy');
		const args = JSON.parse(readFileSync(side, 'utf8')) as string[];
		assert.ok(args.includes('--no-session'));
		assert.ok(args.includes('--no-tools'));
		assert.ok(args.includes('--no-extensions'));
		assert.deepEqual(args.slice(args.indexOf('--model'), args.indexOf('--model') + 2), ['--model', 'test/m1']);
	} finally {
		// The helper process may still be leaving its folder; only the async `rm` retries that on Windows.
		await rm(dir, { recursive: true, force: true, maxRetries: 40, retryDelay: 50 });
	}
});
