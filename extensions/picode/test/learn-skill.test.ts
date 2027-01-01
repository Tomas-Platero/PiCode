/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** Learning a skill from a chat: shown first, saved only with a click, never over another one. */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import type { LearnSkillHooks, LearnSkillPi } from '../src/learn-skill.ts';

registerHooks({
	resolve(specifier, context, nextResolve) {
		if (specifier.startsWith('.') && !/\.[cm]?[jt]s$/.test(specifier)) {
			return nextResolve(`${specifier}.ts`, context);
		}
		return nextResolve(specifier, context);
	},
});

const { DEFAULT_SKILL_LABELS: labels, learnSkillExtension, looksSecret, SAVE_SKILL_TOOL, skillName } = await import('../src/learn-skill.ts');
const { EDITOR_COMMANDS } = await import('../src/chat-commands.ts');

const SKILL = { name: 'Publish Release', description: 'Publishes: a "release".', instructions: '1. Build\n2. Tag' };

function setup(answer: string | undefined, overrides: Partial<LearnSkillHooks> = {}) {
	const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'picode-learn-'));
	const project = path.join(profile, 'project');
	const log: string[] = [];
	const options: (readonly string[])[] = [];
	let tool: Parameters<LearnSkillPi['registerTool']>[0] | undefined;
	learnSkillExtension({
		profileDir: () => profile,
		projectDir: () => project,
		taken: () => ['find-skills'],
		show: async file => { log.push(`show ${fs.existsSync(file)}`); },
		read: file => fs.readFileSync(file, 'utf8'),
		close: async () => { log.push('close'); },
		ask: async (title, given) => { log.push(title); options.push(given); return answer; },
		saved: () => { log.push('saved'); },
		...overrides,
	}).factory({ registerTool: definition => { tool = definition; } });
	const run = (params: unknown = SKILL) => tool!.execute('id', params);
	const drafts = () => fs.existsSync(path.join(profile, 'skill-drafts')) ? fs.readdirSync(path.join(profile, 'skill-drafts')) : [];
	return { profile, project, log, options, run, drafts, tool: () => tool! };
}

test('the draft is shown, then asked, then saved for every project', async () => {
	const { profile, log, options, run, drafts, tool } = setup(labels.everywhere);
	const result = await run();
	assert.equal(tool().name, SAVE_SKILL_TOOL);
	assert.deepEqual(log, ['show true', 'Save “publish-release” as a skill?', 'saved', 'close']);
	assert.deepEqual(options, [[labels.everywhere, labels.project, labels.notNow]]);
	assert.equal(result.details.outcome, 'saved');
	assert.equal(result.details.file, path.join(profile, 'skills', 'publish-release', 'SKILL.md'));
	assert.equal(fs.readFileSync(result.details.file!, 'utf8'), '---\nname: publish-release\ndescription: "Publishes: a \'release\'."\n---\n\n1. Build\n2. Tag\n');
	assert.deepEqual(drafts(), []);
});

test('saved for this project only; without a project that is not offered', async () => {
	const { project, run } = setup(labels.project);
	assert.equal((await run()).details.file, path.join(project, '.pi', 'skills', 'publish-release', 'SKILL.md'));
	const alone = setup(labels.notNow, { projectDir: () => undefined });
	await alone.run();
	assert.deepEqual(alone.options, [[labels.everywhere, labels.notNow]]);
});

test('Not now, no answer or an answer in words save nothing', async () => {
	for (const [answer, outcome] of [[labels.notNow, 'declined'], [undefined, 'declined'], ['Make it shorter', 'changes']] as const) {
		const { profile, log, run, drafts } = setup(answer);
		const result = await run();
		assert.equal(result.details.outcome, outcome);
		assert.ok(!fs.existsSync(path.join(profile, 'skills')));
		assert.ok(!log.includes('saved'));
		assert.deepEqual(drafts(), []);
	}
	assert.match((await setup('Make it shorter').run()).content[0].text, /Make it shorter/);
});

test('what the person changed in the draft is what is saved', async () => {
	const edited = setup(labels.everywhere, { read: () => '---\nname: My Way\ndescription: mine\n---\nMine' });
	const file = (await edited.run()).details.file!;
	assert.equal(file, path.join(edited.profile, 'skills', 'my-way', 'SKILL.md'));
	assert.equal(fs.readFileSync(file, 'utf8'), '---\nname: my-way\ndescription: mine\n---\nMine');
	const emptied = setup(labels.everywhere, { read: () => '' });
	assert.equal((await emptied.run()).details.outcome, 'skipped');
	assert.ok(!fs.existsSync(path.join(emptied.profile, 'skills')));
});

test('a skill that is there is never replaced', async () => {
	const { profile, options, run } = setup(labels.everywhere);
	assert.equal((await run({ ...SKILL, name: 'Find skills' })).details.outcome, 'skipped');
	fs.mkdirSync(path.join(profile, 'skills', 'publish-release'), { recursive: true });
	assert.equal((await run()).details.outcome, 'skipped');
	assert.deepEqual(options, []);
	assert.deepEqual(fs.readdirSync(path.join(profile, 'skills', 'publish-release')), []);
});

test('a draft with a key is not even written', async () => {
	const { options, run, drafts } = setup(labels.everywhere);
	const result = await run({ ...SKILL, instructions: `Use ghp_${'a'.repeat(36)}` });
	assert.equal(result.details.outcome, 'skipped');
	assert.deepEqual([options, drafts()], [[], []]);
	assert.ok(!result.content[0].text.includes('ghp_'));
	assert.ok(!looksSecret('Set OPENAI_API_KEY, then open https://example.test/a and postgres://user:${PASS}@host'));
	assert.ok(looksSecret('postgres://user:hunter22@host'));
});

test('missing parts, or the agent of the computer, save nothing', async () => {
	assert.equal((await setup(labels.everywhere).run({ name: 'x' })).details.outcome, 'skipped');
	assert.equal((await setup(labels.everywhere, { profileDir: () => undefined }).run()).details.outcome, 'skipped');
});

test('names are lowercase words joined with hyphens', () => {
	assert.deepEqual(['Publicar versión!', '../../x', '--A  b--', '日本', 3].map(skillName), ['publicar-version', 'x', 'a-b', '', '']);
});

test('/learn is in the chat’s list', () => {
	assert.ok(EDITOR_COMMANDS.some(command => command.name === 'learn'));
});
