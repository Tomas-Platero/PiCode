/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/**
 * PiCode proposes, the owner decides (docs/INSTRUCCIONES.md, F3): when the owner states a lasting
 * preference, a card offers to save the exact line to their instructions. Save writes it, Not now
 * leaves the file alone, and a written answer is saved in its place.
 *
 * `instruction-proposal.ts` has no `vscode` import, so `node --test` runs it directly.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import type { InstructionProposalHooks, InstructionProposalPi } from '../src/instruction-proposal.ts';

// The source imports its siblings without an extension, as the bundler expects.
registerHooks({
	resolve(specifier, context, nextResolve) {
		if (specifier.startsWith('.') && !/\.[cm]?[jt]s$/.test(specifier)) {
			return nextResolve(`${specifier}.ts`, context);
		}
		return nextResolve(specifier, context);
	},
});

const { NOT_NOW_CHOICE, PROPOSE_INSTRUCTION_TOOL, REMOVE_CHOICE, SAVE_CHOICE, instructionProposalExtension } = await import('../src/instruction-proposal.ts');

type Tool = Parameters<InstructionProposalPi['registerTool']>[0];

function setup(answer: string | undefined, overrides: Partial<InstructionProposalHooks> = {}, start = '') {
	const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'picode-proposal-'));
	if (start !== '') {
		fs.writeFileSync(path.join(profile, 'APPEND_SYSTEM.md'), start);
	}
	const asked: { title: string; options: readonly string[] }[] = [];
	let tool: Tool | undefined;
	const hooks: InstructionProposalHooks = {
		enabled: () => true,
		profileDir: () => profile,
		ask: async (title, options) => { asked.push({ title, options }); return answer; },
		...overrides,
	};
	instructionProposalExtension(hooks).factory({ registerTool: (definition: Tool) => { tool = definition; } });
	const text = () => { try { return fs.readFileSync(path.join(profile, 'APPEND_SYSTEM.md'), 'utf8'); } catch { return undefined; } };
	return { asked, tool: () => tool!, text };
}

test('the tool is registered under its name', () => {
	assert.equal(setup(SAVE_CHOICE).tool().name, PROPOSE_INSTRUCTION_TOOL);
});

test('the card shows the exact line, with Save and Not now', async () => {
	const { asked, tool } = setup(SAVE_CHOICE);
	await tool().execute('id', { line: 'Keep answers short.' });
	assert.deepEqual(asked, [{ title: 'Save to your instructions? “Keep answers short.”', options: [SAVE_CHOICE, NOT_NOW_CHOICE] }]);
});

test('Save adds the line after what was there', async () => {
	const { tool, text } = setup(SAVE_CHOICE, {}, 'Reply in Spanish.\n');
	const result = await tool().execute('id', { line: 'Keep answers short.' });
	assert.equal(text(), 'Reply in Spanish.\nKeep answers short.\n');
	assert.equal(result.details.outcome, 'saved');
	assert.equal(result.details.line, 'Keep answers short.');
});

test('Not now, or closing the card, leaves the file alone', async () => {
	for (const answer of [NOT_NOW_CHOICE, undefined]) {
		const { tool, text } = setup(answer, {}, 'Reply in Spanish.\n');
		const result = await tool().execute('id', { line: 'Keep answers short.' });
		assert.equal(text(), 'Reply in Spanish.\n');
		assert.equal(result.details.outcome, 'declined');
	}
});

test('a written answer is saved in place of the proposed line', async () => {
	const { tool, text } = setup('Keep answers under five lines.');
	const result = await tool().execute('id', { line: 'Keep answers short.' });
	assert.equal(text(), 'Keep answers under five lines.\n');
	assert.equal(result.details.outcome, 'saved');
	assert.equal(result.details.line, 'Keep answers under five lines.');
});

test('removing shows the line that goes, and Remove takes it out', async () => {
	const { asked, tool, text } = setup(REMOVE_CHOICE, {}, 'Reply in Spanish.\nKeep answers short.\n');
	const result = await tool().execute('id', { line: 'keep answers short.', remove: true });
	assert.deepEqual(asked[0].options, [REMOVE_CHOICE, NOT_NOW_CHOICE]);
	assert.equal(asked[0].title, 'Remove from your instructions? “Keep answers short.”');
	assert.equal(text(), 'Reply in Spanish.\n');
	assert.equal(result.details.outcome, 'removed');
});

test('a line that is not there cannot be removed, and no card shows', async () => {
	const { asked, tool } = setup(REMOVE_CHOICE, {}, 'Reply in Spanish.\n');
	const result = await tool().execute('id', { line: 'Keep answers short.', remove: true });
	assert.equal(asked.length, 0);
	assert.equal(result.details.outcome, 'skipped');
});

test('a line already saved is not proposed again', async () => {
	const { asked, tool } = setup(SAVE_CHOICE, {}, 'Keep answers short.\n');
	const result = await tool().execute('id', { line: 'Keep answers short.' });
	assert.equal(asked.length, 0);
	assert.equal(result.details.outcome, 'skipped');
});

test('the same preference is asked about once per conversation', async () => {
	const { asked, tool } = setup(NOT_NOW_CHOICE);
	await tool().execute('id', { line: 'Keep answers short.' });
	const again = await tool().execute('id2', { line: '  keep answers short. ' });
	assert.equal(asked.length, 1);
	assert.equal(again.details.outcome, 'skipped');
});

test('with suggestions off, or the agent installed on the computer, nothing is asked or written', async () => {
	for (const overrides of [{ enabled: () => false }, { profileDir: () => undefined }] as Partial<InstructionProposalHooks>[]) {
		const { asked, tool, text } = setup(SAVE_CHOICE, overrides);
		const result = await tool().execute('id', { line: 'Keep answers short.' });
		assert.equal(asked.length, 0);
		assert.equal(text(), undefined);
		assert.equal(result.details.outcome, 'skipped');
		assert.match(result.content[0].text, /follow/i, 'pi still follows the preference in this chat');
	}
});

test('an empty line is refused without a card', async () => {
	const { asked, tool } = setup(SAVE_CHOICE);
	const result = await tool().execute('id', { line: '   ' });
	assert.equal(asked.length, 0);
	assert.equal(result.details.outcome, 'skipped');
});
