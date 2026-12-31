/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Importing from other programs with an agent: Claude Code, Codex, Cursor, Hermes, Zed, OpenCode,
 * Gemini CLI, Windsurf and GitHub Copilot (docs/IMPORTAR.md).
 *
 * Each keeps some of the same five things in its own place and shape: instructions, skills, agents,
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
import { parseYaml } from './import-yaml';
import { INSTRUCTIONS_FILE, writeInstructions } from './instructions';
import { normalizedServerEntry } from './mcpServers';

export type AssistantId = 'claude' | 'codex' | 'cursor' | 'hermes' | 'zed' | 'opencode' | 'gemini' | 'windsurf' | 'copilot';

export const ASSISTANTS: readonly { readonly id: AssistantId; readonly name: string }[] = [
	{ id: 'claude', name: 'Claude Code' },
	{ id: 'codex', name: 'Codex' },
	{ id: 'cursor', name: 'Cursor' },
	{ id: 'hermes', name: 'Hermes' },
	{ id: 'zed', name: 'Zed' },
	{ id: 'opencode', name: 'OpenCode' },
	{ id: 'gemini', name: 'Gemini CLI' },
	{ id: 'windsurf', name: 'Windsurf' },
	{ id: 'copilot', name: 'GitHub Copilot' },
];

export function isAssistant(value: unknown): value is AssistantId {
	return ASSISTANTS.some(assistant => assistant.id === value);
}

/** Where to look: the person's home, and the folders the programs let people move. */
export interface AssistantRoots {
	readonly home: string;
	readonly env: Readonly<Record<string, string | undefined>>;
	readonly platform?: string;
}

export function defaultAssistantRoots(): AssistantRoots {
	return { home: os.homedir(), env: process.env, platform: process.platform };
}

type Entry = Record<string, unknown>;

/** Everything one of these programs holds, in PiCode's own shape. */
interface AssistantSetup {
	readonly found: boolean;
	readonly instructions: string;
	/** Name to the folder of each skill. */
	readonly skills: ReadonlyMap<string, string>;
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

/** The tools of these programs, by the names PiCode gives the same things. */
const TOOL_NAMES: Readonly<Record<string, string>> = {
	read: 'read', notebookread: 'read', write: 'write', edit: 'edit', multiedit: 'edit', bash: 'bash', shell: 'bash',
	grep: 'grep', glob: 'find', ls: 'ls', websearch: 'web_search', webfetch: 'fetch_content',
	// OpenCode
	list: 'ls', patch: 'edit',
	// Gemini CLI
	read_file: 'read', read_many_files: 'read', write_file: 'write', replace: 'edit', run_shell_command: 'bash', grep_search: 'grep',
	search_file_content: 'grep', list_directory: 'ls', google_web_search: 'web_search', web_fetch: 'fetch_content',
	// GitHub Copilot
	view: 'read', search: 'grep find', execute: 'bash', powershell: 'bash', web: 'web_search fetch_content',
};
const ALL_TOOLS = ['read', 'grep', 'find', 'ls', 'bash', 'edit', 'write'];
const READ_TOOLS = ['read', 'grep', 'find', 'ls'];

/** A tool by its names here. One limited to certain uses (`Bash(git:*)`) has no equivalent. */
function toolName(raw: string): string[] {
	const name = raw.trim();
	if (/^mcp__.+__.+$/.test(name) && !name.includes('*')) {
		return [name];
	}
	return Object.prototype.hasOwnProperty.call(TOOL_NAMES, name.toLowerCase()) ? TOOL_NAMES[name.toLowerCase()].split(' ') : [];
}

function toolNames(raw: readonly string[]): string[] {
	return [...new Set(raw.flatMap(toolName))];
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

/**
 * What OpenCode's rules leave an agent: the last one about a tool decides. Asking first, or allowing
 * only some uses, cannot be kept, so the tool is left out. `undefined` when nothing is limited.
 */
function ruledTools(header: Entry): string[] | undefined {
	const rules: { action: string; allow: boolean; whole: boolean }[] = [];
	for (const [action, on] of Object.entries(record(header['tools']))) {
		rules.push({ action, allow: on === true, whole: true });
	}
	for (const key of ['permission', 'permissions']) {
		const value = header[key];
		if (typeof value === 'string') {
			rules.push({ action: '*', allow: value === 'allow', whole: true });
		} else if (Array.isArray(value)) {
			for (const rule of value.map(record)) {
				rules.push({ action: String(rule['action']), allow: rule['effect'] === 'allow', whole: (rule['resource'] ?? '*') === '*' });
			}
		} else {
			for (const [action, effect] of Object.entries(record(value))) {
				rules.push(typeof effect === 'string' ? { action, allow: effect === 'allow', whole: true } : { action, allow: Object.values(record(effect)).every(each => each === 'allow'), whole: true });
			}
		}
	}
	const kept = ALL_TOOLS.filter(tool => {
		let allowed = true;
		for (const { action, allow, whole } of rules) {
			const about = action === '*' || toolName(action).includes(tool) || (action === 'edit' && tool === 'write');
			if (about && (whole || !allow)) {
				allowed = allow;
			}
		}
		return allowed;
	});
	return kept.length === ALL_TOOLS.length ? undefined : kept.length === 0 ? READ_TOOLS : kept;
}

/** An agent written in Markdown as PiCode reads it. Its model stays behind. */
export function agentFromMarkdown(fallback: string, text: string): { name: string; description?: string; text: string } | undefined {
	const parsed = parseFrontmatter(text);
	const name = frontmatterText(parsed, 'name') ?? fallback;
	if (parsed.body === '' || !SAFE_NAME.test(name)) {
		return undefined;
	}
	const description = headerText(text, 'description');
	const header = parseYaml(/^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? '') as Entry;
	// One that runs somewhere else has nothing to run here, and the main agent of OpenCode is not a helper.
	if (header['kind'] === 'remote' || header['mode'] === 'primary') {
		return undefined;
	}
	const nested = typeof header['tools'] === 'object' && header['tools'] !== null && !Array.isArray(header['tools']);
	const listed = nested ? [] : frontmatterList(parsed, 'tools');
	const none = Array.isArray(header['tools']) && header['tools'].length === 0;
	const denied = frontmatterList(parsed, 'disallowedTools');
	const readOnly = frontmatterText(parsed, 'readonly') === 'true' || frontmatterText(parsed, 'permissionMode') === 'plan';
	let tools: string[] | undefined = nested || header['permission'] !== undefined || header['permissions'] !== undefined ? ruledTools(header) : none ? READ_TOOLS : undefined;
	if (readOnly || denied.length > 0 || (listed.length > 0 && !listed.includes('*'))) {
		// `Bash(rm:*)` denied can only be honoured by leaving the whole tool out.
		const out = new Set(toolNames(denied.map(tool => tool.replace(/\(.*$/, ''))));
		tools = (listed.length > 0 && !listed.includes('*') ? toolNames(listed) : tools ?? ALL_TOOLS).filter(tool => !out.has(tool) && (!readOnly || READ_TOOLS.includes(tool)));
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
		const fallback = file.slice(0, -extension.length).replace(/\.agent$/i, '');
		const text = readText(path.join(dir, file));
		const agent = extension === '.md' ? agentFromMarkdown(fallback, text) : agentFromToml(fallback, text);
		if (agent !== undefined && !agents.has(agent.name)) {
			agents.set(agent.name, agent);
		}
	}
	return agents;
}

/** One with the name of a command PiCode already has could never be used. */
function usableCommand(name: string): boolean {
	return SAFE_NAME.test(name) && !TERMINAL_ONLY_COMMANDS.has(name) && !EDITOR_COMMANDS.some(command => command.name === name);
}

function commandsIn(dir: string): Map<string, { text: string; description?: string }> {
	const commands = new Map<string, { text: string; description?: string }>();
	for (const file of filesIn(dir, '.md')) {
		const name = file.slice(0, -3);
		const text = readText(path.join(dir, file));
		const body = parseFrontmatter(text).body;
		if (body === '' || !usableCommand(name)) {
			continue;
		}
		const description = headerText(text, 'description');
		const hint = headerText(text, 'argument-hint');
		const header = [...(description === undefined ? [] : [`description: ${JSON.stringify(headerValue(description))}`]), ...(hint === undefined ? [] : [`argument-hint: ${JSON.stringify(hint)}`])];
		commands.set(name, { text: `${header.length === 0 ? '' : `---\n${header.join('\n')}\n---\n`}${body}\n`, ...(description === undefined ? {} : { description }) });
	}
	return commands;
}

/** The commands of Gemini CLI: TOML files, in folders that are part of the name. */
export function commandFromGemini(text: string): { text: string; description?: string } | undefined {
	const parsed = parseToml(text);
	if (typeof parsed['prompt'] !== 'string' || parsed['prompt'].trim() === '') {
		return undefined;
	}
	const own = parsed['prompt'].trim();
	// What Gemini CLI runs or reads before asking, PiCode is asked to run or read.
	const body = `${own}${own.includes('{{args}}') ? '' : '\n\n$ARGUMENTS'}`
		.replace(/!\{([^{}]*(?:\{\{args\}\}[^{}]*)*)\}/g, (_match, command: string) => `(the output of \`${command.trim()}\`)`)
		.replace(/@\{([^{}]*)\}/g, (_match, file: string) => `(the content of \`${file.trim()}\`)`)
		.replace(/\{\{args\}\}/g, () => '$ARGUMENTS');
	if (/[!@]\{/.test(body)) {
		return undefined;
	}
	const description = typeof parsed['description'] === 'string' && parsed['description'].trim() !== '' ? parsed['description'].trim() : undefined;
	return { text: `${description === undefined ? '' : `---\ndescription: ${JSON.stringify(headerValue(description))}\n---\n`}${body}\n`, ...(description === undefined ? {} : { description }) };
}

function geminiCommandsIn(dir: string, prefix = '', depth = 0): Map<string, { text: string; description?: string }> {
	const commands = new Map<string, { text: string; description?: string }>();
	for (const file of filesIn(dir, '.toml')) {
		const name = `${prefix}${file.slice(0, -5)}`;
		const command = commandFromGemini(readText(path.join(dir, file)));
		if (command !== undefined && usableCommand(name)) {
			commands.set(name, command);
		}
	}
	for (const folder of depth > 4 ? [] : listDirectory(dir).filter(name => isDirectory(path.join(dir, name)))) {
		for (const [name, command] of geminiCommandsIn(path.join(dir, folder), `${prefix}${folder}-`, depth + 1)) {
			if (!commands.has(name)) {
				commands.set(name, command);
			}
		}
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
 * The programs
 * ------------------------------------------------------------------ */

type Skills = Map<string, string>;

function skillsIn(...dirs: string[]): Skills {
	const skills: Skills = new Map();
	for (const dir of dirs) {
		for (const name of listDirectory(dir)) {
			if (!name.startsWith('.') && !skills.has(name) && existsSync(path.join(dir, name, 'SKILL.md'))) {
				skills.set(name, path.join(dir, name));
			}
		}
	}
	return skills;
}

/** Hermes sorts its skills into folders, and brings many of its own: those stay out. */
function hermesSkills(dir: string): Skills {
	const own = new Set(readText(path.join(dir, '.bundled_manifest')).split(/\r?\n/).map(line => line.split(':')[0].trim()).filter(name => name !== ''));
	const all = skillsIn(dir, ...listDirectory(dir).filter(name => !name.startsWith('.') && !existsSync(path.join(dir, name, 'SKILL.md'))).map(name => path.join(dir, name)));
	return new Map([...all].filter(([name, folder]) => !own.has(name) && !own.has(headerText(readText(path.join(folder, 'SKILL.md')), 'name') ?? name)));
}

/** Only the servers' part of Hermes's settings is read. Its keys live in another file, which is not. */
function hermesServers(text: string): unknown {
	const part = /^mcp_servers:[^\n]*(?:\r?\n(?:[ \t-][^\n]*|#[^\n]*|(?=\r?\n)))*/m.exec(text)?.[0];
	return part === undefined ? undefined : parseYaml(part)['mcp_servers'];
}

/** Any other way of writing a server, as Claude Code writes it. */
function eachServer(map: unknown, change: (server: Entry) => Entry | undefined): Entry {
	return Object.fromEntries(Object.entries(record(map)).flatMap(([name, raw]) => {
		const server = change(record(raw));
		return server === undefined ? [] : [[name, server]];
	}));
}

function configHome(roots: AssistantRoots): string {
	return roots.env['XDG_CONFIG_HOME'] || path.join(roots.home, '.config');
}

/** The files every session of GitHub Copilot reads, not those for certain files only. */
function copilotInstructions(dir: string): string {
	const extra = filesIn(path.join(dir, 'instructions'), '.instructions.md').map(file => readText(path.join(dir, 'instructions', file)))
		.filter(text => ['**', undefined].includes(frontmatterText(parseFrontmatter(text), 'applyTo')))
		.map(text => parseFrontmatter(text).body);
	return [readText(path.join(dir, 'copilot-instructions.md')), ...extra].map(text => text.trim()).filter(text => text !== '').join('\n\n');
}

function readSetup(id: AssistantId, roots: AssistantRoots): AssistantSetup {
	if (id === 'claude') {
		const moved = roots.env['CLAUDE_CONFIG_DIR'];
		const dir = moved || path.join(roots.home, '.claude');
		const settings = moved ? path.join(moved, '.claude.json') : path.join(roots.home, '.claude.json');
		return {
			found: isDirectory(dir) || existsSync(settings),
			instructions: withoutManagedBlocks(readText(path.join(dir, 'CLAUDE.md'))),
			skills: skillsIn(path.join(dir, 'skills')),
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
			skills: skillsIn(path.join(dir, 'skills')),
			agents: agentsIn(path.join(dir, 'agents'), '.toml'),
			commands: commandsIn(path.join(dir, 'prompts')),
			servers: serversFrom(parseToml(readText(path.join(dir, 'config.toml')))['mcp_servers'], roots),
		};
	}
	const nothing = { instructions: '', skills: new Map(), agents: new Map(), commands: new Map() };
	if (id === 'hermes') {
		const usual = roots.platform === 'win32' ? path.join(roots.env['LOCALAPPDATA'] || path.join(roots.home, 'AppData', 'Local'), 'hermes') : path.join(roots.home, '.hermes');
		const dir = roots.env['HERMES_HOME'] || usual;
		return {
			...nothing,
			found: isDirectory(dir),
			// What the person told it about themselves. Its own notes and its character stay there.
			instructions: readText(path.join(dir, 'memories', 'USER.md')).split(/^\s*§\s*$/m).map(entry => entry.trim()).filter(entry => entry !== '').map(entry => entry.includes('\n') || /^[-*#]/.test(entry) ? entry : `- ${entry}`).join('\n'),
			skills: hermesSkills(path.join(dir, 'skills')),
			servers: serversFrom(hermesServers(readText(path.join(dir, 'config.yaml'))), roots),
		};
	}
	if (id === 'zed') {
		const dir = roots.platform === 'win32' ? path.join(roots.env['APPDATA'] || path.join(roots.home, 'AppData', 'Roaming'), 'Zed') : path.join(roots.platform === 'darwin' ? path.join(roots.home, '.config') : configHome(roots), 'zed');
		return {
			...nothing,
			found: isDirectory(dir),
			instructions: withoutManagedBlocks(readText(path.join(dir, 'AGENTS.md'))),
			servers: serversFrom(eachServer(readJsonObject(path.join(dir, 'settings.json'))?.['context_servers'], server => {
				// It used to keep the program and its arguments together.
				const command = record(server['command']);
				return typeof command['path'] === 'string' ? { ...server, command: command['path'], args: command['args'], env: command['env'] } : server;
			}), roots),
		};
	}
	if (id === 'opencode') {
		const dir = roots.env['OPENCODE_CONFIG_DIR'] || path.join(configHome(roots), 'opencode');
		const servers = Object.assign({}, ...['config.json', 'opencode.json', 'opencode.jsonc'].map(file => {
			const mcp = record(readJsonObject(path.join(dir, file))?.['mcp']);
			const inner = record(mcp['servers']);
			return typeof inner['command'] === 'undefined' && typeof inner['url'] === 'undefined' && Object.keys(inner).length > 0 ? inner : mcp;
		})) as Entry;
		return {
			found: isDirectory(dir),
			instructions: withoutManagedBlocks(readText(path.join(dir, 'AGENTS.md'))),
			skills: skillsIn(path.join(dir, 'skills'), path.join(dir, 'skill')),
			agents: new Map([...agentsIn(path.join(dir, 'agent'), '.md'), ...agentsIn(path.join(dir, 'agents'), '.md')]),
			commands: new Map([...commandsIn(path.join(dir, 'command')), ...commandsIn(path.join(dir, 'commands'))]),
			servers: serversFrom(eachServer(servers, server => {
				const text = JSON.stringify(server);
				// A value kept in another file would arrive as the text of its reference.
				if (text.includes('{file:')) {
					return undefined;
				}
				const { type: _type, ...own } = JSON.parse(text.replace(/\{env:([^}]+)\}/g, '$${$1}')) as Entry;
				return Array.isArray(own['command']) ? { ...own, command: own['command'][0], args: own['command'].slice(1), env: own['environment'] } : own;
			}), roots),
		};
	}
	if (id === 'gemini') {
		const dir = path.join(roots.env['GEMINI_CLI_HOME'] || roots.home, '.gemini');
		return {
			found: isDirectory(dir),
			instructions: withoutManagedBlocks(readText(path.join(dir, 'GEMINI.md'))),
			skills: skillsIn(path.join(dir, 'skills')),
			agents: agentsIn(path.join(dir, 'agents'), '.md'),
			commands: geminiCommandsIn(path.join(dir, 'commands')),
			servers: serversFrom(eachServer(readJsonObject(path.join(dir, 'settings.json'))?.['mcpServers'], server => {
				// Those that sign in with a Google account of their own cannot do it from here.
				if (typeof server['authProviderType'] === 'string' && server['authProviderType'] !== 'dynamic_discovery') {
					return undefined;
				}
				const named = JSON.parse(JSON.stringify(server).replace(/\$([A-Za-z_]\w*)|%([A-Za-z_]\w*)%/g, (_match, posix?: string, windows?: string) => `\${${posix ?? windows}}`)) as Entry;
				return typeof named['httpUrl'] === 'string' ? { ...named, url: named['httpUrl'], type: 'http' } : typeof named['command'] !== 'string' && named['type'] !== 'http' ? { ...named, type: 'sse' } : named;
			}), roots),
		};
	}
	if (id === 'windsurf') {
		const dir = path.join(roots.home, '.codeium', 'windsurf');
		return {
			...nothing,
			found: isDirectory(dir),
			instructions: withoutManagedBlocks(readText(path.join(dir, 'memories', 'global_rules.md'))),
			skills: skillsIn(path.join(dir, 'skills')),
			commands: commandsIn(path.join(dir, 'global_workflows')),
			servers: serversFrom(eachServer(readJsonObject(path.join(dir, 'mcp_config.json'))?.['mcpServers'], server => ({ ...server, url: server['serverUrl'] ?? server['url'] })), roots),
		};
	}
	if (id === 'copilot') {
		const dir = roots.env['COPILOT_HOME'] || path.join(roots.home, '.copilot');
		return {
			...nothing,
			found: isDirectory(dir),
			instructions: withoutManagedBlocks(copilotInstructions(dir)),
			skills: skillsIn(path.join(dir, 'skills')),
			agents: agentsIn(path.join(dir, 'agents'), '.md'),
			servers: serversFrom(readJsonObject(path.join(dir, 'mcp-config.json'))?.['mcpServers'], roots),
		};
	}
	const dir = path.join(roots.home, '.cursor');
	return {
		found: isDirectory(dir),
		// Cursor keeps the person's own rules in its account, not in a file.
		instructions: '',
		skills: skillsIn(path.join(dir, 'skills')),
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

/** What one of these programs holds that PiCode does not have yet. Read-only. */
export function scanAssistant(id: AssistantId, profile: string, roots: AssistantRoots = defaultAssistantRoots()): SourceCatalog {
	const setup = readSetup(id, roots);
	const own = { ...profileHoldings(profile), ...holdings(profile) };
	const ownSkills = new Set([...own.skills].map(name => name.toLowerCase()));
	const described = (name: string, description: string | undefined): CatalogItem => ({ id: name, label: name, ...(description === undefined ? {} : { description: headerValue(description) }) });
	const skills = [...setup.skills].filter(([name]) => !ownSkills.has(name.toLowerCase())).map(([name, folder]) => described(name, headerText(readText(path.join(folder, 'SKILL.md')), 'description')));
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
	const skills = chosenIds(choice, 'skills').filter(name => setup.skills.has(name)).map(name => copySkills(path.dirname(setup.skills.get(name)!), path.join(to, 'skills'), [name]));
	if (skills.length > 0) {
		results.push(skills.find(skill => skill.status === 'failed') ?? outcome('skills', skills.reduce((sum, skill) => sum + skill.added, 0), skills.reduce((sum, skill) => sum + skill.skipped, 0)));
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
