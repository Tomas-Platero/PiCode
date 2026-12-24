/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * What the editor's installed plugins give the agent (docs/PLUGINS.md): skill folders, and MCP
 * servers registered for the session only, so nothing is written into the person's `mcp.json`.
 * The editor answers `picode.plugins.list`; this file trusts nothing about that answer's shape.
 */

import { APP_CALLBACK, registeredAppOf, type AppClients } from './app-clients.ts';
import { googleScopesOf, type GoogleClient } from './google-plugins.ts';

/** The command the workbench answers with the enabled plugins. */
export const PLUGINS_LIST_COMMAND = 'picode.plugins.list';

export interface PluginMcpServer {
	readonly name: string;
	readonly plugin: string;
	readonly config: Record<string, unknown>;
}

export interface PluginSkill {
	readonly name: string;
	readonly folder: string;
}

export interface AgentPlugins {
	readonly skillPaths: readonly string[];
	/** `plugin:skill`, as the slash menu writes it, to the skill it names. */
	readonly skillAliases: ReadonlyMap<string, PluginSkill>;
	readonly servers: readonly PluginMcpServer[];
	/** What was left out, one line each, for the log. */
	readonly skipped: readonly string[];
	/** Plugins with a server this copy of PiCode has no registered app for. */
	readonly unavailable: ReadonlySet<string>;
}

export const NO_PLUGINS: AgentPlugins = { skillPaths: [], skillAliases: new Map(), servers: [], skipped: [], unavailable: new Set() };

export interface PluginMcpPi {
	registerMcpServer(name: string, config: never): void;
}

function record(value: unknown): Record<string, unknown> | undefined {
	return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function list(value: unknown): readonly unknown[] {
	return Array.isArray(value) ? value : [];
}

/**
 * pi runs a header or variable starting with `!` as a command and fills `$NAME` in from this
 * computer's environment. A plugin gets neither: its values are sent as written.
 */
function literal(value: string): string {
	const escaped = value.replace(/\$/g, '$$$$');
	return escaped.startsWith('!') ? `$${escaped}` : escaped;
}

function strings(value: unknown): Record<string, string> | undefined {
	const entries = Object.entries(record(value) ?? {})
		.filter(([, entry]) => typeof entry === 'string' || typeof entry === 'number')
		.map(([key, entry]) => [key, literal(String(entry))]);
	return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

/** The entry pi reads, or why there is none. */
function serverConfig(raw: unknown, google: GoogleClient | undefined, apps: AppClients | undefined): Record<string, unknown> | string {
	const source = record(raw);
	if (source === undefined) {
		return 'it has no settings';
	}
	// `${input:…}`, `${env:…}` and the like are the editor's to fill in, and nothing here does.
	if (JSON.stringify(source).includes('${') || typeof source.envFile === 'string') {
		return 'it needs variables this version cannot fill in';
	}
	if (typeof source.url === 'string' && source.url.length > 0) {
		if (source.transport === 'sse' || source.type === 'sse') {
			return 'it uses the old SSE transport';
		}
		const headers = strings(source.headers);
		const scope = googleScopesOf(source.url);
		if (scope !== undefined) {
			return google === undefined
				? NO_GOOGLE_APP
				: {
					url: source.url,
					oauth: { clientId: google.clientId, clientSecret: literal(google.clientSecret), scope },
					// Google's servers keep nothing between requests: only the newer protocol tells them, on each
					// one, that this editor can show their confirmation. Contacts does not speak it.
					...(new URL(source.url).hostname.endsWith('mcp.googleapis.com') ? { protocol: '2026-07-28' } : {}),
				};
		}
		const registered = registeredAppOf(source.url);
		if (registered !== undefined) {
			const app = apps?.[registered];
			return app === undefined
				? NO_REGISTERED_APP
				: { url: source.url, oauth: { clientId: app.clientId, clientSecret: literal(app.clientSecret), callbackUrl: APP_CALLBACK } };
		}
		const clientId = record(source.oauth)?.clientId;
		return {
			url: source.url,
			...(headers ? { headers } : {}),
			...(typeof clientId === 'string' ? { oauth: { clientId } } : {}),
		};
	}
	if (typeof source.command !== 'string' || source.command.length === 0) {
		return 'it has neither a command nor an address';
	}
	const env = strings(source.env);
	return {
		command: source.command,
		args: list(source.args).filter((arg): arg is string => typeof arg === 'string'),
		...(env ? { env } : {}),
		...(typeof source.cwd === 'string' ? { cwd: source.cwd } : {}),
	};
}

const NO_GOOGLE_APP = 'it needs a Google app this copy of PiCode does not have';
const NO_REGISTERED_APP = 'it needs an app registered with that service, and this copy of PiCode has none';

export function readPlugins(raw: unknown, google?: GoogleClient, apps?: AppClients): AgentPlugins {
	const unavailable = new Set<string>();
	const skillPaths: string[] = [];
	const skillAliases = new Map<string, PluginSkill>();
	const servers: PluginMcpServer[] = [];
	const skipped: string[] = [];
	// pi counts names that differ only in `-` and `_` as the same server.
	const taken = new Set<string>();
	for (const item of list(raw)) {
		const plugin = record(item);
		if (plugin === undefined || typeof plugin.name !== 'string') {
			continue;
		}
		for (const entry of list(plugin.skills)) {
			const skill = record(entry);
			if (typeof skill?.folder !== 'string') {
				continue;
			}
			skillPaths.push(skill.folder);
			if (typeof skill.command === 'string' && typeof skill.name === 'string') {
				skillAliases.set(skill.command, { name: skill.name, folder: skill.folder });
			}
		}
		for (const entry of list(plugin.mcpServers)) {
			const server = record(entry);
			if (typeof server?.name !== 'string') {
				continue;
			}
			const name = server.name.replace(/[^A-Za-z0-9_-]+/g, '_');
			const key = name.toLowerCase().replace(/-/g, '_');
			// Only PiCode's own plugins get PiCode's Google app and the other registered apps.
			const official = plugin.official === true;
			const config = serverConfig(server.configuration, official ? google : undefined, official ? apps : undefined);
			if (config === NO_GOOGLE_APP || config === NO_REGISTERED_APP) {
				unavailable.add(plugin.name);
			}
			if (typeof config === 'string') {
				skipped.push(`${plugin.name}: "${server.name}" left out, ${config}`);
			} else if (taken.has(key)) {
				skipped.push(`${plugin.name}: "${server.name}" left out, another plugin already has that name`);
			} else {
				taken.add(key);
				servers.push({ name, plugin: plugin.name, config });
			}
		}
	}
	return { skillPaths, skillAliases, servers, skipped, unavailable };
}

/** Changes whenever the session has to be built again. */
export function pluginsSignature(plugins: AgentPlugins): string {
	return JSON.stringify([plugins.skillPaths, [...plugins.skillAliases.keys()], plugins.servers]);
}

/** The slash names of the plugin skills pi really loaded: of two with one name, pi keeps the first. */
export function loadedSkillAliases(aliases: ReadonlyMap<string, PluginSkill>, skills: ReadonlyArray<{ readonly name: string; readonly baseDir?: string }>): Map<string, string> {
	const normalize = (folder: string) => folder.replace(/\\/g, '/').toLowerCase();
	return new Map([...aliases]
		.filter(([, wanted]) => skills.some(skill => skill.name === wanted.name && skill.baseDir !== undefined && normalize(skill.baseDir) === normalize(wanted.folder)))
		.map(([command, wanted]) => [command, wanted.name]));
}

export function pluginMcpExtension(servers: readonly PluginMcpServer[], log: (line: string) => void) {
	return {
		name: 'picode-plugins',
		factory(pi: PluginMcpPi): void {
			for (const server of servers) {
				try {
					pi.registerMcpServer(server.name, server.config as never);
				} catch (error) {
					log(`${server.plugin}: "${server.name}" could not be added: ${error instanceof Error ? error.message : String(error)}`);
				}
			}
		},
	};
}
