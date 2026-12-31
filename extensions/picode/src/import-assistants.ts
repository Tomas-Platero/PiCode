/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Importing from Claude Code, Codex and Cursor (docs/IMPORTAR.md).
 *
 * Each keeps the same five things in its own place and shape: instructions, skills, agents,
 * commands and MCP servers. They are read into one shape here, offered in the Import window and
 * written the way PiCode reads them. The rules of `import-catalog.ts` hold: read-only on the source,
 * what PiCode already has wins, and a broken source is an empty catalog. Sign-in files are never read.
 *
 * What an agent may do is never widened: a tool without an equivalent here is left out, and an agent
 * whose list ends up empty can only read.
 *
 * No `vscode` import, so `node --test` runs this file directly.
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { EDITOR_COMMANDS, TERMINAL_ONLY_COMMANDS } from './chat-commands';
import { frontmatterList, frontmatterText, parseFrontmatter } from './customizations';
import { addMissing, chosenIds, copySkills, failed, isDirectory, isProgramFile, isWhole, listDirectory, outcome, profileHoldings, readJsonObject, writeJson, type CatalogCategory, type CatalogItem, type CategoryOutcome, type ImportChoice, type ImportOutcome, type SourceCatalog } from './import-catalog';
import { parseToml } from './import-toml';
import { INSTRUCTIONS_FILE, writeInstructions } from './instructions';
import { normalizedServerEntry } from './mcpServers';

export type AssistantId = 'claude' | 'codex' | 'cursor';

export const ASSISTANTS: readonly { readonly id: AssistantId; readonly name: string }[] = [
	{ id: 'claude', name: 'Claude Code' },
	{ id: 'codex', name: 'Codex' },
	{ id: 'cursor', name: 'Cursor' },
];

export function isAssistant(value: unknown): value is AssistantId {
	return ASSISTANTS.some(assistant => assistant.id === value);
}

/** Where to look: the person's home, and the folders the programs let people move. */
export interface AssistantRoots {
	readonly home: string;
	readonly env: Readonly<Record<string, string | undefined>>;
}

export function defaultAssistantRoots(): AssistantRoots {
	return { home: os.homedir(), env: process.env };
}

type Entry = Record<string, unknown>;

/** Everything one of these programs holds, in PiCode's own shape. */
interface AssistantSetup {
	readonly found: boolean;
	readonly instructions: string;
	readonly skillsDir: string;
	/** Name to the text of its agent file. */
	readonly agents: ReadonlyMap<string, { readonly text: string; readonly description?: string }>;
	/** Name to the text of its prompt file. */
	readonly commands: ReadonlyMap<string, { readonly text: string; readonly description?: string }>;
	readonly servers: ReadonlyMap<string, Entry>;
}

const SAFE_NAME = /^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u;

function record(value: unknown): Entry {
	return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Entry : {};
}

function readText(file: string): string {
	try {
		return readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
	} catch {
		return '';
	}
}

function filesIn(dir: string, extension: string): string[] {
	try {
		return readdirSync(dir, { withFileTypes: true }).filter(entry => entry.isFile() && entry.name.toLowerCase().endsWith(extension)).map(entry => entry.name).sort();
	} catch {
		return [];
	}
}

/* ------------------------------------------------------------------ *
 * Instructions
 * ------------------------------------------------------------------ */

/** Without the parts Gentle AI writes for that program: PiCode brings its own. */
export function withoutManagedBlocks(text: string): string {
	return text.replace(/<!--\s*gentle-ai:([\w-]+)\s*-->[\s\S]*?<!--\s*\/gentle-ai:\1\s*-->/g, '').replace(/\n{3,}/g, '\n\n').trim();
}

/** The lines PiCode does not have yet, with their own spacing, so lists and headings still read well. */
export function missingInstructions(mine: string, theirs: string): { text: string; added: number; skipped: number } {
	const have = new Set(mine.split(/\r?\n/).map(line => line.trim()).filter(line => line !== ''));
	let added = 0;
	let skipped = 0;
	const kept = theirs.split(/\r?\n/).filter(line => {
		if (line.trim() === '') {
			return true;
		}
		if (have.has(line.trim())) {
			skipped += 1;
			return false;
		}
		added += 1;
		return true;
	});
	return { text: kept.join('\n').replace(/\n{3,}/g, '\n\n').trim(), added, skipped };
}

/* ------------------------------------------------------------------ *
 * Agents and commands
 * ------------------------------------------------------------------ */

/** Tools of Claude Code and Cursor, by the name PiCode gives the same thing. */
const TOOL_NAMES: Readonly<Record<string, string>> = {
	read: 'read', notebookread: 'read', write: 'write', edit: 'edit', multiedit: 'edit', bash: 'bash', shell: 'bash',
	grep: 'grep', glob: 'find', ls: 'ls', websearch: 'web_search', webfetch: 'fetch_content',
};
const ALL_TOOLS = ['read', 'grep', 'find', 'ls', 'bash', 'edit', 'write'];
const READ_TOOLS = ['read', 'grep', 'find', 'ls'];

/** A tool by its name here. One limited to certain uses (`Bash(git:*)`) has no equivalent: `undefined`. */
function toolName(raw: string): string | undefined {
	const name = raw.trim();
	if (/^mcp__.+__.+$/.test(name) && !name.includes('*')) {
		return name;
	}
	return Object.prototype.hasOwnProperty.call(TOOL_NAMES, name.toLowerCase()) ? TOOL_NAMES[name.toLowerCase()] : undefined;
}

function toolNames(raw: readonly string[]): string[] {
	return [...new Set(raw.map(toolName).filter((name): name is string => name !== undefined))];
}

/** A header line's value: one line, and nothing that would read as a list or a quoted text. */
function headerValue(text: string): string {
	return text.replace(/\s+/g, ' ').trim().replace(/^["'[]+/, '');
}

function agentFile(name: string, description: string | undefined, tools: readonly string[] | undefined, body: string): string {
	return ['---', `name: ${name}`, ...(description === undefined ? [] : [`description: ${headerValue(description)}`]), ...(tools === undefined ? [] : ['tools:', ...tools.map(tool => `  - ${tool}`)]), '---', '', body.trim(), ''].join('\n');
}

/** A header text, also when it is written on the lines below (`description: >`). */
function headerText(text: string, key: string): string | undefined {
	const value = frontmatterText(parseFrontmatter(text), key);
	if (value === undefined || !/^[>|][+-]?\d*$/.test(value)) {
		return value;
	}
	const block = new RegExp(`^${key}:[^\\n]*\\r?\\n((?:[ \\t]+[^\\n]*(?:\\r?\\n|$)|\\r?\\n)*)`, 'm').exec(text)?.[1].replace(/\s+/g, ' ').trim();
	return block === undefined || block === '' ? undefined : block;
}

/** An agent written in Markdown (Claude Code, Cursor) as PiCode reads it. Its model stays behind. */
export function agentFromMarkdown(fallback: string, text: string): { name: string; description?: string; text: string } | undefined {
	const parsed = parseFrontmatter(text);
	const name = frontmatterText(parsed, 'name') ?? fallback;
	if (parsed.body === '' || !SAFE_NAME.test(name)) {
		return undefined;
	}
	const description = headerText(text, 'description');
	const listed = frontmatterList(parsed, 'tools');
	const denied = frontmatterList(parsed, 'disallowedTools');
	const readOnly = frontmatterText(parsed, 'readonly') === 'true' || frontmatterText(parsed, 'permissionMode') === 'plan';
	let tools: string[] | undefined;
	if (readOnly || denied.length > 0 || (listed.length > 0 && !listed.includes('*'))) {
		// `Bash(rm:*)` denied can only be honoured by leaving the whole tool out.
		const out = new Set(toolNames(denied.map(tool => tool.replace(/\(.*$/, ''))));
		tools = (listed.length > 0 && !listed.includes('*') ? toolNames(listed) : ALL_TOOLS).filter(tool => !out.has(tool) && (!readOnly || READ_TOOLS.includes(tool)));
		if (tools.length === 0) {
			tools = READ_TOOLS;
		}
	}
	return { name, ...(description === undefined ? {} : { description }), text: agentFile(name, description, tools, parsed.body) };
}

/** An agent of Codex (`agents/*.toml`) as PiCode reads it. */
export function agentFromToml(fallback: string, text: string): { name: string; description?: string; text: string } | undefined {
	const parsed = parseToml(text);
	const name = typeof parsed['name'] === 'string' ? parsed['name'].trim() : fallback;
	const body = parsed['developer_instructions'];
	if (typeof body !== 'string' || body.trim() === '' || !SAFE_NAME.test(name)) {
		return undefined;
	}
	const description = typeof parsed['description'] === 'string' ? parsed['description'] : undefined;
	return { name, ...(description === undefined ? {} : { description }), text: agentFile(name, description, parsed['sandbox_mode'] === 'read-only' ? READ_TOOLS : undefined, body) };
}

/** The agent files Gentle AI keeps for that program: PiCode has its own. */
function managedAgents(dir: string): Set<string> {
	return new Set(Object.keys(record(readJsonObject(path.join(dir, '.gentle-ai-native-agent-ownership.json'))?.['files'])).map(name => name.toLowerCase()));
}

function agentsIn(dir: string, extension: '.md' | '.toml'): Map<string, { text: string; description?: string }> {
	const agents = new Map<string, { text: string; description?: string }>();
	const managed = managedAgents(dir);
	for (const file of filesIn(dir, extension)) {
		if (managed.has(file.toLowerCase())) {
			continue;
		}
		const fallback = file.slice(0, -extension.length);
		const text = readText(path.join(dir, file));
		const agent = extension === '.md' ? agentFromMarkdown(fallback, text) : agentFromToml(fallback, text);
		if (agent !== undefined && !agents.has(agent.name)) {
			agents.set(agent.name, agent);
		}
	}
	return agents;
}

function commandsIn(dir: string): Map<string, { text: string; description?: string }> {
	const commands = new Map<string, { text: string; description?: string }>();
	for (const file of filesIn(dir, '.md')) {
		const name = file.slice(0, -3);
		const text = readText(path.join(dir, file));
		const body = parseFrontmatter(text).body;
		// One with the name of a command PiCode already has could never be used.
		if (body === '' || !SAFE_NAME.test(name) || TERMINAL_ONLY_COMMANDS.has(name) || EDITOR_COMMANDS.some(command => command.name === name)) {
			continue;
		}
		const description = headerText(text, 'description');
		const hint = headerText(text, 'argument-hint');
		const header = [...(description === undefined ? [] : [`description: ${JSON.stringify(headerValue(description))}`]), ...(hint === undefined ? [] : [`argument-hint: ${JSON.stringify(hint)}`])];
		commands.set(name, { text: `${header.length === 0 ? '' : `---\n${header.join('\n')}\n---\n`}${body}\n`, ...(description === undefined ? {} : { description }) });
	}
	return commands;
}

/* ------------------------------------------------------------------ *
 * MCP servers
 * ------------------------------------------------------------------ */

/** Servers PiCode already runs by itself. */
const BUILT_IN_SERVERS = new Set(['engram']);

function strings(value: unknown): Record<string, string> {
	return Object.fromEntries(Object.entries(record(value)).filter(([, text]) => ['string', 'number', 'boolean'].includes(typeof text)).map(([key, text]) => [key, String(text)]));
}

/** `${env:NAME}` and `${NAME:-text}` as PiCode reads them. */
function variables(value: unknown, roots: AssistantRoots): unknown {
	if (typeof value === 'string') {
		return value
			.replace(/\$\{env:([^}]+)\}/g, '${$1}')
			.replace(/\$\{userHome\}/g, () => roots.home)
			.replace(/\$\{(\w+):-([^}]*)\}/g, (_match, name: string, fallback: string) => roots.env[name] ? `\${${name}}` : fallback);
	}
	if (Array.isArray(value)) {
		return value.map(item => variables(item, roots));
	}
	return typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, variables(item, roots)])) : value;
}

/** One server in the shape of PiCode's own file, or `undefined` when it cannot run here. */
function serverEntry(raw: unknown, roots: AssistantRoots): Entry | undefined {
	const from = variables(record(raw), roots) as Entry;
	const off = from['enabled'] === false || from['disabled'] === true ? { enabled: false } : {};
	if (typeof from['command'] === 'string' && from['command'].trim() !== '') {
		const forwarded = Array.isArray(from['env_vars']) ? from['env_vars'].map(item => typeof item === 'string' ? item : record(item)['name']).filter((name): name is string => typeof name === 'string') : [];
		const env = { ...Object.fromEntries(forwarded.map(name => [name, `\${${name}}`])), ...strings(from['env']) };
		return normalizedServerEntry({
			command: from['command'],
			args: Array.isArray(from['args']) ? from['args'].filter(arg => typeof arg === 'string' || typeof arg === 'number').map(String) : [],
			...(Object.keys(env).length === 0 ? {} : { env }),
			...(typeof from['cwd'] === 'string' ? { cwd: from['cwd'] } : {}),
			...off,
		}, isProgramFile);
	}
	const url = from['url'];
	// The old SSE transport is retired: PiCode cannot connect to those servers.
	if (typeof url !== 'string' || !/^https?:\/\//i.test(url) || from['type'] === 'sse') {
		return undefined;
	}
	const headers = {
		...strings(from['http_headers']),
		...Object.fromEntries(Object.entries(strings(from['env_http_headers'])).map(([name, variable]) => [name, `\${${variable}}`])),
		...(typeof from['bearer_token_env_var'] === 'string' ? { Authorization: `Bearer \${${from['bearer_token_env_var']}}` } : {}),
		...strings(from['headers']),
	};
	return { type: 'http', url, ...(Object.keys(headers).length === 0 ? {} : { headers }), ...off };
}

/** Whether an entry holds a key written out, not the name of a variable. */
function holdsSecret(entry: Entry): boolean {
	return [...Object.entries(strings(entry['env'])), ...Object.entries(strings(entry['headers']))]
		.some(([name, value]) => /key|token|secret|pass|auth|credential|cookie/i.test(name) && value.replace(/\$\{[^}]*\}/g, '').replace(/^\s*(bearer|basic)\b/i, '').trim() !== '');
}

function serversFrom(map: unknown, roots: AssistantRoots): Map<string, Entry> {
	const servers = new Map<string, Entry>();
	for (const [name, raw] of Object.entries(record(map))) {
		const entry = BUILT_IN_SERVERS.has(name.toLowerCase()) || name === '__proto__' ? undefined : serverEntry(raw, roots);
		if (entry !== undefined) {
			servers.set(name, entry);
		}
	}
	return servers;
}

/* ------------------------------------------------------------------ *
 * The three programs
 * ------------------------------------------------------------------ */

function readSetup(id: AssistantId, roots: AssistantRoots): AssistantSetup {
	if (id === 'claude') {
		const moved = roots.env['CLAUDE_CONFIG_DIR'];
		const dir = moved || path.join(roots.home, '.claude');
		const settings = moved ? path.join(moved, '.claude.json') : path.join(roots.home, '.claude.json');
		return {
			found: isDirectory(dir) || existsSync(settings),
			instructions: withoutManagedBlocks(readText(path.join(dir, 'CLAUDE.md'))),
			skillsDir: path.join(dir, 'skills'),
			agents: agentsIn(path.join(dir, 'agents'), '.md'),
			commands: commandsIn(path.join(dir, 'commands')),
			servers: serversFrom(readJsonObject(settings)?.['mcpServers'], roots),
		};
	}
	if (id === 'codex') {
		const dir = roots.env['CODEX_HOME'] || path.join(roots.home, '.codex');
		return {
			found: isDirectory(dir),
			instructions: withoutManagedBlocks(readText(path.join(dir, 'AGENTS.md'))),
			skillsDir: path.join(dir, 'skills'),
			agents: agentsIn(path.join(dir, 'agents'), '.toml'),
			commands: commandsIn(path.join(dir, 'prompts')),
			servers: serversFrom(parseToml(readText(path.join(dir, 'config.toml')))['mcp_servers'], roots),
		};
	}
	const dir = path.join(roots.home, '.cursor');
	return {
		found: isDirectory(dir),
		// Cursor keeps the person's own rules in its account, not in a file.
		instructions: '',
		skillsDir: path.join(dir, 'skills'),
		agents: agentsIn(path.join(dir, 'agents'), '.md'),
		commands: commandsIn(path.join(dir, 'commands')),
		servers: serversFrom(readJsonObject(path.join(dir, 'mcp.json'))?.['mcpServers'], roots),
	};
}

/** The names PiCode's profile already uses for its agents and commands. */
function holdings(profile: string): { agents: Set<string>; commands: Set<string> } {
	const agents = new Set<string>();
	for (const folder of ['agents', 'subagents']) {
		for (const file of filesIn(path.join(profile, folder), '.md')) {
			agents.add(file.slice(0, -3).toLowerCase());
			const name = frontmatterText(parseFrontmatter(readText(path.join(profile, folder, file))), 'name');
			if (name !== undefined) {
				agents.add(name.toLowerCase());
			}
		}
	}
	return { agents, commands: new Set(filesIn(path.join(profile, 'prompts'), '.md').map(file => file.slice(0, -3).toLowerCase())) };
}

function skillsOf(dir: string): string[] {
	return listDirectory(dir).filter(name => !name.startsWith('.') && existsSync(path.join(dir, name, 'SKILL.md')));
}

/** What one of these programs holds that PiCode does not have yet. Read-only. */
export function scanAssistant(id: AssistantId, profile: string, roots: AssistantRoots = defaultAssistantRoots()): SourceCatalog {
	const setup = readSetup(id, roots);
	const own = { ...profileHoldings(profile), ...holdings(profile) };
	const ownSkills = new Set([...own.skills].map(name => name.toLowerCase()));
	const described = (name: string, description: string | undefined): CatalogItem => ({ id: name, label: name, ...(description === undefined ? {} : { description: headerValue(description) }) });
	const skills = skillsOf(setup.skillsDir).filter(name => !ownSkills.has(name.toLowerCase())).map(name => described(name, headerText(readText(path.join(setup.skillsDir, name, 'SKILL.md')), 'description')));
	const agents = [...setup.agents].filter(([name]) => !own.agents.has(name.toLowerCase())).map(([name, agent]) => described(name, agent.description));
	const commands = [...setup.commands].filter(([name]) => !own.commands.has(name.toLowerCase())).map(([name, command]) => ({ ...described(name, command.description), label: `/${name}` }));
	const servers = [...setup.servers].filter(([name]) => !own.servers.has(name)).map(([name, entry]): CatalogItem => ({ id: name, label: name, ...(holdsSecret(entry) ? { secret: true } : {}) }));
	const instructions = missingInstructions(readText(path.join(profile, INSTRUCTIONS_FILE)), setup.instructions).added;
	const categories: CatalogCategory[] = [
		{ id: 'instructions', count: instructions, items: [], bulk: true },
		{ id: 'skills', count: skills.length, items: skills },
		{ id: 'agents', count: agents.length, items: agents },
		{ id: 'commands', count: commands.length, items: commands },
		{ id: 'mcp', count: servers.length, items: servers },
	];
	return { source: id, product: id, name: ASSISTANTS.find(assistant => assistant.id === id)!.name, found: setup.found, categories: categories.filter(category => category.count > 0) };
}

/** Writes the chosen files, never over one that is there. */
function writeChosen(category: string, dir: string, ids: readonly string[], files: ReadonlyMap<string, { readonly text: string }>, taken: ReadonlySet<string>): CategoryOutcome {
	let added = 0;
	let skipped = 0;
	try {
		mkdirSync(dir, { recursive: true });
		for (const id of ids) {
			const file = files.get(id);
			if (file === undefined) {
				continue;
			}
			const target = path.join(dir, `${id}.md`);
			if (taken.has(id.toLowerCase()) || existsSync(target)) {
				skipped += 1;
				continue;
			}
			writeFileSync(target, file.text, { encoding: 'utf8', flag: 'wx' });
			added += 1;
		}
	} catch {
		return failed(category, 'the target could not be written');
	}
	return outcome(category, added, skipped);
}

/** Brings the ticked items into PiCode's profile. */
export function applyAssistantImport(options: { id: AssistantId; to: string; choice: ImportChoice; roots?: AssistantRoots }): ImportOutcome {
	const { id, to, choice } = options;
	const setup = readSetup(id, options.roots ?? defaultAssistantRoots());
	const own = holdings(to);
	const results: CategoryOutcome[] = [];
	if (isWhole(choice, 'instructions')) {
		try {
			const mine = readText(path.join(to, INSTRUCTIONS_FILE));
			const fresh = missingInstructions(mine, setup.instructions);
			if (fresh.added > 0) {
				writeInstructions(to, `${mine.trim() === '' ? '' : `${mine.trimEnd()}\n\n`}${fresh.text}\n`);
			}
			results.push(outcome('instructions', fresh.added, fresh.skipped));
		} catch {
			results.push(failed('instructions', 'the target could not be written'));
		}
	}
	const skills = chosenIds(choice, 'skills').filter(name => existsSync(path.join(setup.skillsDir, path.basename(name), 'SKILL.md')));
	if (skills.length > 0) {
		results.push(copySkills(setup.skillsDir, path.join(to, 'skills'), skills));
	}
	const agents = chosenIds(choice, 'agents');
	if (agents.length > 0) {
		results.push(writeChosen('agents', path.join(to, 'agents'), agents, setup.agents, own.agents));
	}
	const commands = chosenIds(choice, 'commands');
	if (commands.length > 0) {
		results.push(writeChosen('commands', path.join(to, 'prompts'), commands, setup.commands, own.commands));
	}
	const servers = chosenIds(choice, 'mcp').filter(name => setup.servers.has(name));
	if (servers.length > 0) {
		const file = path.join(to, 'mcp.json');
		const current = readJsonObject(file);
		if (current === undefined && readText(file).trim() !== '') {
			// A file the person may be fixing by hand is not written over.
			results.push(failed('mcp', 'the target could not be read'));
		} else {
			const map = { ...record(current?.['mcpServers']) };
			const merged = addMissing(map, Object.fromEntries(servers.map(name => [name, setup.servers.get(name)!])));
			try {
				writeJson(file, { ...current, mcpServers: map });
				results.push(outcome('mcp', merged.added, merged.skipped));
			} catch {
				results.push(failed('mcp', 'the target could not be written'));
			}
		}
	}
	return { categories: results, queuedExtensions: [] };
}
