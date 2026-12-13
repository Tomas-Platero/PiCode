/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { test } from 'node:test';
import { cleanEnhanced, conversationExcerpt, ENHANCE_SYSTEM_PROMPT, enhanceRequest, matchingMemories, projectInstructions, referencedPaths, workingSetOf } from '../src/prompt-enhance.ts';

const chat = [
	{ role: 'user', content: 'The login page crashes on submit', timestamp: 1 },
	{ role: 'assistant', content: [
		{ type: 'thinking', thinking: 'let me look' },
		{ type: 'text', text: 'Looking at the form.' },
		{ type: 'toolCall', id: '1', name: 'read', arguments: { path: 'src/login.ts' } },
		{ type: 'toolCall', id: '2', name: 'bash', arguments: { command: 'npm test' } },
	] },
	{ role: 'toolResult', toolCallId: '2', toolName: 'bash', isError: true, content: [{ type: 'text', text: 'TypeError: user is undefined' }] },
	{ role: 'assistant', content: [{ type: 'toolCall', id: '3', name: 'edit', arguments: { path: 'src/login.ts' } }, { type: 'text', text: 'Fixed the null check.' }] },
];

test('the conversation keeps who said what, oldest first, without thinking or tool calls', () => {
	assert.strictEqual(conversationExcerpt(chat), 'User: The login page crashes on submit\n\nAgent: Looking at the form.\n\nAgent: Fixed the null check.');
});

test('a long conversation loses its beginning, never its end', () => {
	const many = Array.from({ length: 50 }, (_, index) => ({ role: 'user', content: `message ${index} ${'x'.repeat(80)}` }));
	const excerpt = conversationExcerpt(many, 500);
	assert.ok(excerpt.includes('message 49'));
	assert.ok(!excerpt.includes('message 0 '));
	assert.ok(excerpt.length <= 500);
});

test('the working set lists changed and read files, commands and errors once each', () => {
	assert.deepStrictEqual(workingSetOf(chat), {
		read: ['src/login.ts'],
		changed: ['src/login.ts'],
		commands: ['npm test'],
		errors: ['bash: TypeError: user is undefined'],
	});
});

test('@paths are found in the draft, but not e-mail addresses or bare words', () => {
	assert.deepStrictEqual(referencedPaths('fix @src/login.ts and (@docs/README.md), ask me@example.com or @team'), ['src/login.ts', 'docs/README.md']);
	assert.deepStrictEqual(referencedPaths('fix login.ts like @src/cart.ts', ['/app/src/login.ts', '/app/src/login.ts']), ['/app/src/login.ts', 'src/cart.ts']);
});

test('the request carries the context sections and ends with the draft', () => {
	const request = enhanceRequest({
		draft: 'fix it',
		messages: chat,
		branch: 'feat/login',
		changedFiles: ['src/login.ts'],
		memories: [{ title: 'Login uses JWT', content: 'Tokens live in the session cookie.' }],
		files: [{ path: 'src/login.ts', text: 'export function login() {}' }],
	});
	for (const heading of ['## Recent conversation', '## What the agent did in this chat', '## Git', '## Project memories that match the draft', '## Files the draft mentions']) {
		assert.ok(request.includes(heading), heading);
	}
	assert.ok(request.includes('Branch: feat/login'));
	assert.ok(request.includes('- Login uses JWT: Tokens live in the session cookie.'));
	assert.ok(request.endsWith('## Draft\nfix it\n'));
});

test('a new chat with nothing around it still gets a request with only the draft', () => {
	const request = enhanceRequest({ draft: '  add dark mode  ' });
	assert.ok(!request.includes('## Recent conversation'));
	assert.ok(!request.includes('## Git'));
	assert.ok(request.endsWith('## Draft\nadd dark mode\n'));
});

test('the answer loses a fence or quotes around it, and nothing new keeps the draft', () => {
	assert.strictEqual(cleanEnhanced('```\nFix the crash in src/login.ts.\n```', 'fix it'), 'Fix the crash in src/login.ts.');
	assert.strictEqual(cleanEnhanced('"Fix the crash."', 'fix it'), 'Fix the crash.');
	assert.strictEqual(cleanEnhanced('Say "hi" and "bye".', 'x'), 'Say "hi" and "bye".');
	assert.strictEqual(cleanEnhanced('   ', 'fix it'), undefined);
	assert.strictEqual(cleanEnhanced('fix it', ' fix it '), undefined);
});

test('memories come from every open project, each title once, and engram being down is no memories', async () => {
	const asked: string[] = [];
	const fetcher = (async (url: string) => {
		asked.push(url);
		if (url.includes('project=down')) {
			throw new Error('ECONNREFUSED');
		}
		return { ok: true, json: async () => [{ title: 'Login uses JWT', content: 'Session cookie.' }, { title: 'Login uses JWT' }, { title: '' }] };
	}) as unknown as typeof fetch;
	const memories = await matchingMemories('fix   the login', ['app', 'web', 'down'], new AbortController().signal, fetcher, { ENGRAM_PORT: '7437' });
	assert.deepStrictEqual(memories, [{ title: 'Login uses JWT', content: 'Session cookie.' }]);
	assert.strictEqual(asked.length, 3);
	assert.ok(asked[0].includes('q=fix%20the%20login') && asked[0].includes('project=app'));
	assert.deepStrictEqual(await matchingMemories('  ', ['app'], new AbortController().signal, fetcher), []);
});

test('the project instructions come from AGENTS.md then CLAUDE.md, and the request carries them first', () => {
	const files: Record<string, string> = { 'D:/app/AGENTS.md': 'Write in English.', 'D:/app/CLAUDE.md': '  ' };
	const instructions = projectInstructions('D:/app/', file => files[file]);
	assert.strictEqual(instructions, '### AGENTS.md\nWrite in English.');
	assert.strictEqual(projectInstructions('D:/empty', () => undefined), '');
	const request = enhanceRequest({ draft: 'go', instructions });
	assert.ok(request.startsWith('## Project instructions\n### AGENTS.md\nWrite in English.'));
	assert.ok(!request.includes(ENHANCE_SYSTEM_PROMPT));
	assert.ok(ENHANCE_SYSTEM_PROMPT.includes('same language as the draft'));
});
