/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { writePlanModeExtension } from '../planModeExtension.js';

test('the plan-mode extension blocks writes while its flag is on and adds the hidden instruction', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'plan-ext-test-'));
	const previous = process.env['PICODE_MOBILE_PLAN_FILE'];
	try {
		const file = writePlanModeExtension(dir);
		const flag = join(dir, 'session.flag');
		process.env['PICODE_MOBILE_PLAN_FILE'] = flag;
		const loaded = await import(`${pathToFileURL(file).href}?v=${Date.now()}`) as { default: (pi: unknown) => void };
		const handlers = new Map<string, (event?: Record<string, unknown>) => unknown>();
		loaded.default({ on: (name: string, handler: (event?: Record<string, unknown>) => unknown) => { handlers.set(name, handler); } });
		const toolCall = handlers.get('tool_call')!;
		const before = handlers.get('before_agent_start')!;
		const context = handlers.get('context')!;

		// Off by default: no block, no instruction.
		assert.equal(toolCall({ toolName: 'write', input: {} }), undefined);
		assert.equal(before({ messageType: 'user' }), undefined);

		writeFileSync(flag, 'on');
		assert.equal((toolCall({ toolName: 'edit', input: {} }) as { block?: boolean }).block, true);
		assert.equal(toolCall({ toolName: 'bash', input: { command: 'ls -la' } }), undefined);
		assert.equal((toolCall({ toolName: 'bash', input: { command: 'rm -rf dist' } }) as { block?: boolean }).block, true);
		const instruction = before({ messageType: 'user' }) as { message?: { customType?: string; display?: boolean; content?: string } };
		assert.equal(instruction.message?.customType, 'picode-plan-mode');
		assert.equal(instruction.message?.display, false);
		assert.match(String(instruction.message?.content), /PLAN MODE/);
		assert.equal(before({ messageType: 'background' }), undefined, 'only user prompts get the instruction');

		writeFileSync(flag, 'off');
		assert.equal(toolCall({ toolName: 'write', input: {} }), undefined);
		const filtered = context({
			messages: [
				{ customType: 'picode-plan-mode', content: 'old' },
				{ role: 'user', content: 'hola' },
			],
		}) as { messages: unknown[] };
		assert.equal(filtered.messages.length, 1, 'the hidden plan instruction is dropped when the mode is off');
	} finally {
		if (previous === undefined) delete process.env['PICODE_MOBILE_PLAN_FILE'];
		else process.env['PICODE_MOBILE_PLAN_FILE'] = previous;
		rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
	}
});
