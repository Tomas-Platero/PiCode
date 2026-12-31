/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Importing from Claude Code, Codex and Cursor, run against throwaway homes: what each one offers,
 * the shape it arrives in, and that nothing PiCode already has is replaced and no sign-in is read.
 */

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

registerHooks({
	resolve(specifier, context, nextResolve) {
		if (specifier.startsWith('.') && !/\.[cm]?[jt]s$/.test(specifier)) {
			return nextResolve(`${specifier}.ts`, context);
		}
		return nextResolve(specifier, context);
	},
});

const { agentFromMarkdown, applyAssistantImport, scanAssistant, withoutManagedBlocks } = await import('../src/import-assistants.ts');
const { parseToml } = await import('../src/import-toml.ts');
const { importApply, importScan } = await import('../src/onboarding-host.ts');

function write(file: string, value: unknown): void {
	mkdirSync(join(file, '..'), { recursive: true });
	writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
}

function setup() {
	const home = mkdtempSync(join(tmpdir(), 'picode-assistants-'));
	const to = join(home, 'picode');
	mkdirSync(to);
	return { home, to, roots: { home, env: {} as Record<string, string | undefined> } };
}

const ids = (catalog: any, category: string) => catalog.categories.find((entry: any) => entry.id === category)?.items.map((item: any) => item.id);
const text = (...parts: string[]) => readFileSync(join(...parts), 'utf8');

function claude(home: string): void {
	const dir = join(home, '.claude');
	write(join(dir, 'CLAUDE.md'), '<!-- gentle-ai:persona -->\nManaged.\n<!-- /gentle-ai:persona -->\n\n# Mine\n\n- Use tabs.\n  - Always.\n');
	write(join(dir, 'skills', 'review', 'SKILL.md'), '---\nname: review\ndescription: >\n  Looks at\n  changes.\n---\nBody');
	write(join(dir, 'skills', '_shared', 'notes.md'), 'not a skill');
	write(join(dir, 'agents', 'tester.md'), '---\nname: tester\ndescription: Runs the tests\ntools: Read, Bash, Task, mcp__docs__search\nmodel: sonnet\n---\nRun them.');
	write(join(dir, 'agents', 'jd-judge-a.md'), '---\nname: jd-judge-a\n---\nManaged.');
	write(join(dir, 'agents', '.gentle-ai-native-agent-ownership.json'), { files: { 'jd-judge-a.md': 'x' } });
	write(join(dir, 'commands', 'ship.md'), '---\ndescription: Ships it\nallowed-tools: Bash\n---\nShip $ARGUMENTS');
	write(join(dir, 'commands', 'compact.md'), 'Taken by PiCode');
	write(join(dir, '.credentials.json'), { token: 'never-read' });
	write(join(home, '.claude.json'), { oauthAccount: { token: 'never-read' }, mcpServers: {
		docs: { type: 'stdio', command: 'npx', args: ['-y', 'docs'], env: { DOCS_API_KEY: 'abc' } },
		web: { type: 'http', url: 'https://example.test/mcp', headers: { Authorization: 'Bearer ${WEB_TOKEN}' } },
		old: { type: 'sse', url: 'https://example.test/sse' },
		engram: { command: 'engram' },
	} });
}

test('Claude Code: everything arrives in the shape PiCode reads', () => {
	const { home, to, roots } = setup();
	claude(home);
	const catalog = scanAssistant('claude', to, roots);
	assert.equal(catalog.found, true);
	assert.deepEqual(catalog.categories.map((category: any) => [category.id, category.count]), [['instructions', 3], ['skills', 1], ['agents', 1], ['commands', 1], ['mcp', 2]]);
	assert.equal(catalog.categories[1].items[0].description, 'Looks at changes.');
	assert.deepEqual(catalog.categories[4].items, [{ id: 'docs', label: 'docs', secret: true }, { id: 'web', label: 'web' }]);
	assert.ok(!JSON.stringify(catalog).includes('abc'), 'a key never travels to the window');

	const result = applyAssistantImport({ id: 'claude', to, roots, choice: { instructions: 'all', skills: ['review'], agents: ['tester'], commands: ['ship'], mcp: ['docs', 'web'] } });
	assert.deepEqual(result.categories.map((category: any) => [category.category, category.added]), [['instructions', 3], ['skills', 1], ['agents', 1], ['commands', 1], ['mcp', 2]]);
	assert.equal(text(to, 'APPEND_SYSTEM.md'), '# Mine\n\n- Use tabs.\n  - Always.\n');
	assert.ok(existsSync(join(to, 'skills', 'review', 'SKILL.md')));
	assert.equal(text(to, 'agents', 'tester.md'), '---\nname: tester\ndescription: Runs the tests\ntools:\n  - read\n  - bash\n  - mcp__docs__search\n---\n\nRun them.\n');
	assert.equal(text(to, 'prompts', 'ship.md'), '---\ndescription: "Ships it"\n---\nShip $ARGUMENTS\n');
	assert.deepEqual(JSON.parse(text(to, 'mcp.json')).mcpServers, {
		docs: { command: 'npx', args: ['-y', 'docs'], env: { DOCS_API_KEY: 'abc' } },
		web: { type: 'http', url: 'https://example.test/mcp', headers: { Authorization: 'Bearer ${WEB_TOKEN}' } },
	});
	assert.deepEqual(scanAssistant('claude', to, roots).categories, [], 'nothing is offered twice');
	for (const file of readdirSync(to, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile())) {
		assert.ok(!text(file.parentPath, file.name).includes('never-read'));
	}
});

test('what PiCode already has stays as it is', () => {
	const { home, to, roots } = setup();
	claude(home);
	write(join(to, 'APPEND_SYSTEM.md'), 'Mine first.\n- Use tabs.\n');
	write(join(to, 'skills', 'review', 'SKILL.md'), 'own');
	write(join(to, 'agents', 'mine.md'), '---\nname: Tester\n---\nown');
	write(join(to, 'prompts', 'ship.md'), 'own');
	write(join(to, 'mcp.json'), { other: 1, mcpServers: { docs: { command: 'own' } } });
	assert.deepEqual(scanAssistant('claude', to, roots).categories.map((category: any) => [category.id, category.count]), [['instructions', 2], ['mcp', 1]]);
	applyAssistantImport({ id: 'claude', to, roots, choice: { instructions: 'all', skills: ['review', '../../x'], agents: ['tester'], commands: ['ship'], mcp: ['docs', 'web'] } });
	assert.equal(text(to, 'APPEND_SYSTEM.md'), 'Mine first.\n- Use tabs.\n\n# Mine\n\n  - Always.\n');
	assert.equal(text(to, 'skills', 'review', 'SKILL.md'), 'own');
	assert.ok(!existsSync(join(to, 'agents', 'tester.md')));
	assert.equal(text(to, 'prompts', 'ship.md'), 'own');
	const mcp = JSON.parse(text(to, 'mcp.json'));
	assert.deepEqual([mcp.other, mcp.mcpServers.docs, mcp.mcpServers.web.url], [1, { command: 'own' }, 'https://example.test/mcp']);
});

test('a servers file PiCode cannot read is not written over', () => {
	const { home, to, roots } = setup();
	claude(home);
	write(join(to, 'mcp.json'), '{ "mcpServers": { half');
	assert.equal(applyAssistantImport({ id: 'claude', to, roots, choice: { mcp: ['docs'] } }).categories[0].status, 'failed');
	assert.equal(text(to, 'mcp.json'), '{ "mcpServers": { half');
});

test('Codex: its own file format is read', () => {
	const { home, to, roots } = setup();
	const dir = join(home, '.codex');
	write(join(dir, 'AGENTS.md'), 'Be brief.');
	write(join(dir, 'auth.json'), { token: 'never-read' });
	write(join(dir, 'skills', '.system', 'SKILL.md'), 'theirs');
	write(join(dir, 'skills', 'deploy', 'SKILL.md'), 'x');
	write(join(dir, 'agents', 'judge.toml'), 'name = "judge"\ndescription = "Looks, and says: no"\nsandbox_mode = "read-only"\ndeveloper_instructions = """\nJudge it.\nTwice.\n"""\n');
	write(join(dir, 'prompts', 'plan-week.md'), 'Plan $1');
	write(join(dir, 'config.toml'), [
		'model = "x" # comment', 'when = 2026-01-01T00:00:00Z', '[mcp_servers.docs]', 'command = "npx"', 'args = [', '  "-y", # one', '  \'docs\',', ']', 'env_vars = ["HOME_DIR"]',
		'startup_timeout_sec = 20', '[mcp_servers.docs.env]', 'A = "1"', '[mcp_servers."my web"]', 'url = "https://example.test/mcp"', 'bearer_token_env_var = "WEB"', 'enabled = false',
		'env_http_headers = { "X-Org" = "ORG" }', '',
	].join('\r\n'));
	const catalog = scanAssistant('codex', to, roots);
	assert.deepEqual([ids(catalog, 'skills'), ids(catalog, 'agents'), ids(catalog, 'commands'), ids(catalog, 'mcp')], [['deploy'], ['judge'], ['plan-week'], ['docs', 'my web']]);
	applyAssistantImport({ id: 'codex', to, roots, choice: { agents: ['judge'], mcp: ['docs', 'my web'] } });
	assert.equal(text(to, 'agents', 'judge.md'), '---\nname: judge\ndescription: Looks, and says: no\ntools:\n  - read\n  - grep\n  - find\n  - ls\n---\n\nJudge it.\nTwice.\n');
	assert.deepEqual(JSON.parse(text(to, 'mcp.json')).mcpServers, {
		docs: { command: 'npx', args: ['-y', 'docs'], env: { HOME_DIR: '${HOME_DIR}', A: '1' } },
		'my web': { type: 'http', url: 'https://example.test/mcp', headers: { 'X-Org': '${ORG}', Authorization: 'Bearer ${WEB}' }, enabled: false },
	});
});

test('Cursor: variables are written the way PiCode reads them', () => {
	const { home, to, roots } = setup();
	write(join(home, '.cursor', 'mcp.json'), { mcpServers: { a: { url: 'https://example.test/mcp', headers: { 'X-Key': '${env:KEY}' } }, b: { command: 'node', args: ['${userHome}/x.js'] } } });
	write(join(home, '.cursor', 'agents', 'reader.md'), '---\nname: reader\nreadonly: true\n---\nRead.');
	const catalog = scanAssistant('cursor', to, roots);
	assert.equal(catalog.categories.find((category: any) => category.id === 'mcp')?.items[0].secret, undefined);
	applyAssistantImport({ id: 'cursor', to, roots, choice: { agents: ['reader'], mcp: ['a', 'b'] } });
	const { a, b } = JSON.parse(text(to, 'mcp.json')).mcpServers;
	assert.equal(a.headers['X-Key'], '${KEY}');
	assert.deepEqual(b.args, [`${home}/x.js`]);
	assert.ok(!text(to, 'agents', 'reader.md').includes('bash'));
});

test('an agent never ends up with more tools than it had', () => {
	const tools = (header: string) => /tools:\n([\s\S]*?)---/.exec(agentFromMarkdown('x', `---\nname: x\n${header}\n---\nDo.`)!.text)?.[1].match(/- \S+/g)?.map(line => line.slice(2));
	assert.equal(tools('model: opus'), undefined);
	assert.deepEqual(tools('tools: Bash(git log:*)'), ['read', 'grep', 'find', 'ls']);
	assert.deepEqual(tools('disallowedTools: Write, Edit, Bash(rm:*)'), ['read', 'grep', 'find', 'ls']);
	assert.deepEqual(tools('tools: Read, Write\npermissionMode: plan'), ['read']);
	assert.equal(agentFromMarkdown('../x', '---\nname: ../x\n---\nDo.'), undefined);
});

test('a program that is not here, or is broken, offers nothing', () => {
	const { home, to, roots } = setup();
	assert.deepEqual([scanAssistant('cursor', to, roots).found, scanAssistant('cursor', to, roots).categories], [false, []]);
	write(join(home, '.codex', 'config.toml'), '[[[\nmcp_servers = 3\n');
	write(join(home, '.claude.json'), '{ nope');
	assert.deepEqual([scanAssistant('codex', to, roots).categories, scanAssistant('claude', to, roots).categories], [[], []]);
});

test('managed blocks go, the rest stays', () => {
	assert.equal(withoutManagedBlocks('a\n<!-- gentle-ai:x -->\n<!-- gentle-ai:y -->\nq\n<!-- /gentle-ai:y -->\n<!-- /gentle-ai:x -->\nb'), 'a\n\nb');
});

test('TOML: strings, escapes, dotted keys; a bad line does not hide the rest', () => {
	const parsed = JSON.parse(JSON.stringify(parseToml('a.b = "x\\ty\\u0041"\nbad = = 1\nc = \'C:\\dir\'\nd = """one \\\n   two"""\n[[list]]\nz = 1\n[t]\nn = 1_000\nok = [true, [1, 2], {k = "v"}]')));
	assert.deepEqual(parsed, { a: { b: 'x\tyA' }, c: 'C:\\dir', d: 'one two', t: { n: 1000, ok: [true, [1, 2], { k: 'v' }] } });
});

test('the setup host offers and imports the three programs', async () => {
	const { to } = setup();
	const paths = { profileDir: to } as any;
	const seen: string[] = [];
	const scanners = { pi: () => ({ source: 'pi' }) as any, vscode: () => [], assistant: ((id: string) => { seen.push(id); return { source: id } as any; }) as any };
	assert.deepEqual(importScan(paths, undefined, undefined, undefined, scanners).assistants.map((entry: any) => entry.source), ['claude', 'codex', 'cursor']);
	const one = importScan(paths, undefined, 'codex', undefined, scanners);
	assert.deepEqual([one.pi, one.vscode, one.assistants.map((entry: any) => entry.source)], [undefined, [], ['codex']]);
	assert.deepEqual(importScan(paths, undefined, 'pi', undefined, scanners).assistants, []);
	await assert.rejects(importApply(paths, { source: 'other', choice: {} }), /unknown import source/);
	assert.deepEqual((await importApply(paths, { source: 'cursor', choice: {} })).categories, []);
});
