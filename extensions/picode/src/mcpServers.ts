/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The MCP servers the owner declares, as the file **pi** reads.
 *
 * pi has had MCP of its own since 0.99: it reads `<agent dir>/mcp.json` — which for PiCode is
 * `data/pi-agent/mcp.json`, **inside the product**, never the machine's `~/.config/mcp/mcp.json` —
 * and, for a trusted project, `<project>/.pi/mcp.json`. This module is the translation between the
 * row in the settings (`picode.mcp.servers`, a form) and that file, in the shape pi documents: a
 * `mcpServers` object whose entries are either a remote server (`type`, `url`) or a local one
 * (`command`, `args`).
 *
 * The file may already hold things that are not ours — the owner may have added a server by hand,
 * or an older adapter left its own keys there, which pi ignores — so the merge keeps every entry it
 * does not own.
 *
 * What reads this file, and who runs what: the connector hands these entries to the **editor** as MCP
 * definitions, the editor runs them (`mcp-provider.ts`), and their tools reach pi through the bridge
 * (`mcp.ts`). pi's own MCP reads the same file — the terminal does, and `pi mcp` does — but the editor's
 * chat does **not** run pi's own MCP: that made every server run twice, and the owner decided the editor
 * owns them. The measurement and the decision date from pi 0.9.9.2.
 *
 * No `vscode` import: the translation can be exercised by running it.
 */

/** One server as the settings row holds it. */
export interface McpServerSetting {
	readonly name: string;
	readonly transport: string;
	readonly target: string;
	readonly args: string;
	readonly key: string;
}

/** One server as pi's file declares it. */
export type McpServerEntry =
	| { readonly type: 'http'; readonly url: string; readonly headers?: Record<string, string>; readonly oauth?: Record<string, unknown> }
	| { readonly command: string; readonly args: readonly string[] };

/**
 * The shape a server name must have — the one the settings row is validated against, and the one an
 * imported name is sanitized into.
 *
 * The dot is deliberately absent: pi's own MCP validates names with `^[A-Za-z0-9_-]+$` and refuses
 * the rest, so a name this pattern let through with a dot would be written to `mcp.json` and never
 * connect. The leading letter-or-digit rule is PiCode's, stricter than pi's, and harmless.
 */
export const NAME_PATTERN = /^[a-z0-9][a-z0-9_-]*$/i;

/**
 * The arguments of a local server's command, as the row writes them.
 *
 * Split on spaces, and quoted pieces kept together (`"C:\\Program Files\\x"`) because a path with a
 * space is the common case and splitting it would start a command that does not exist.
 */
export function splitArguments(args: string): string[] {
	const pieces: string[] = [];
	let current = '';
	let quoted = false;
	for (const character of args) {
		if (character === '"') {
			quoted = !quoted;
			continue;
		}
		if (character === ' ' && !quoted) {
			if (current.length > 0) {
				pieces.push(current);
				current = '';
			}
			continue;
		}
		current += character;
	}
	if (current.length > 0) {
		pieces.push(current);
	}
	return pieces;
}

/** pi's published schema for `mcp.json` (pi 1.8): editors validate and complete the file against it. */
export const MCP_SCHEMA_URL = 'https://pi.dev/schemas/mcp.schema.json';

/** MCP's stateless revision (pi 1.8): pi falls back to it on its own; `"protocol"` asks for it from the start. */
export const LATEST_MCP_PROTOCOL = '2026-07-28';

/** The file's root with its `$schema` first, as pi documents it; one the owner set is kept. */
export function withMcpSchema(root: Record<string, unknown>): Record<string, unknown> {
	const { $schema, ...rest } = root;
	return { $schema: typeof $schema === 'string' && $schema.length > 0 ? $schema : MCP_SCHEMA_URL, ...rest };
}

/** A command that names one program file, spaces and all (`C:\Program Files\node\node.exe`). */
const PROGRAM_FILE = /\.(exe|cmd|bat|com|ps1|js|mjs|cjs|py|sh)$/i;

/**
 * A local server's command with its arguments apart.
 *
 * pi spawns `command` as one program: since pi 1.8 (cross-spawn 7.1.2) that holds on Windows too,
 * so `"command": "npx -y foo"` with no `args` stops starting there, as it never started on Linux.
 * The command is split only when `args` is empty and it is not a program path on its own — one
 * that ends like a program file, or one `isFile` finds on disk — so a path with spaces is kept.
 */
export function splitStdioCommand(command: string, args: readonly string[], isFile: (candidate: string) => boolean = () => false): { command: string; args: string[] } {
	const trimmed = command.trim();
	if (args.length > 0 || PROGRAM_FILE.test(trimmed) || isFile(trimmed)) {
		return { command: trimmed, args: [...args] };
	}
	const pieces = splitArguments(trimmed);
	return pieces.length > 1 ? { command: pieces[0], args: pieces.slice(1) } : { command: trimmed, args: [...args] };
}

/** Whether the row describes a server pi could use. */
export function isUsableServer(server: McpServerSetting | undefined | null): boolean {
	return !!server
		&& typeof server.name === 'string' && NAME_PATTERN.test(server.name.trim())
		&& typeof server.target === 'string' && server.target.trim().length > 0;
}

/**
 * One server, in the shape pi's `mcp.json` reads.
 *
 * A remote server with a token carries it as an `Authorization` header, and one without carries
 * `oauth: {}` — the empty object, not `auth: "oauth"`. Those two spellings are the whole point:
 * pi's own MCP refuses `auth: "oauth"` (`auth.provider must be a provider name`) and refuses
 * `oauth: false`, while it reads `oauth: {}` as "this one signs in" (`usesOAuth`, `runtime.js:36`);
 * and `pi-mcp-adapter` maps that same object back to `auth: "oauth"` for itself (`config.ts:1215`).
 * One entry, both readers.
 */
export function mcpServerEntry(server: McpServerSetting): McpServerEntry {
	const key = typeof server.key === 'string' ? server.key.trim() : '';
	const headers = key.length === 0 ? undefined : { Authorization: `Bearer ${key}` };
	if (server.transport === 'stdio') {
		return splitStdioCommand(server.target, splitArguments(typeof server.args === 'string' ? server.args : ''));
	}
	return headers === undefined
		? { type: 'http', url: server.target.trim(), oauth: {} }
		: { type: 'http', url: server.target.trim(), headers };
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * One entry of the file's `mcpServers`, as it was read: the keys this module does not interpret
 * travel to the file untouched, which is what keeps a hand-written entry from being pruned.
 */
export type FileServerEntry = Record<string, unknown>;

/**
 * One server entry with the two keys pi's own MCP refuses repaired, and nothing else touched.
 *
 * Entries written for the old adapter carry `auth: "oauth"` (which pi rejects with
 * `auth.provider must be a provider name`) and `auth: false` / `oauth: false` (pi rejects the
 * second: `oauth must be an object`). Neither is needed by anything: the old adapter derives its
 * `auth` from the `oauth` object, so dropping the legacy spelling and keeping `oauth: {}` leaves
 * both readers working, and the entry stops being skipped.
 *
 * Deliberately conservative: an entry whose `auth` already names a provider is returned exactly as
 * it came. `oauth: false` — "this server must not sign in" — has no equivalent in pi's file and is
 * dropped, which is what makes the entry usable at all; a server that then has no `Authorization`
 * header will be asked to sign in the first time pi uses it.
 */
export function normalizedServerEntry(entry: FileServerEntry, isFile?: (candidate: string) => boolean): FileServerEntry {
	const next: FileServerEntry = { ...entry };
	// A local server written as one line (`npx -y foo`) gets its arguments apart: pi 1.8 no longer
	// starts it otherwise (`splitStdioCommand`). Arguments already given are never touched.
	const args = next['args'];
	if (typeof next['command'] === 'string' && (args === undefined || (Array.isArray(args) && args.length === 0))) {
		const split = splitStdioCommand(next['command'], [], isFile);
		if (split.args.length > 0) {
			next['command'] = split.command;
			next['args'] = split.args;
		}
	}
	const auth = next['auth'];
	if (auth !== undefined && !(isRecord(auth) && typeof auth['provider'] === 'string')) {
		const wantedSignIn = auth === 'oauth' || next['oauth'] === true;
		delete next['auth'];
		if (!isRecord(next['oauth'])) {
			if (wantedSignIn) {
				next['oauth'] = {};
			} else {
				delete next['oauth'];
			}
		}
	} else if (next['oauth'] !== undefined && !isRecord(next['oauth'])) {
		delete next['oauth'];
	}
	return next;
}

/**
 * The parsed file with every server entry normalized, and everything else exactly as it was.
 *
 * Applied where the file is read for writing, so a file that arrived with the old adapter's keys is
 * repaired by the next write instead of staying half-readable. A file that is not an object, or
 * whose `mcpServers` is not one, comes back untouched: there is nothing to normalize.
 */
export function normalizedServersFile(parsed: Record<string, unknown>, isFile?: (candidate: string) => boolean): Record<string, unknown> {
	const servers = parsed['mcpServers'];
	if (!isRecord(servers)) {
		return parsed;
	}
	const normalized: Record<string, unknown> = {};
	for (const [name, entry] of Object.entries(servers)) {
		normalized[name] = isRecord(entry) ? normalizedServerEntry(entry, isFile) : entry;
	}
	return { ...parsed, mcpServers: normalized };
}

/** The entry keys the settings form owns; everything else in a declared entry is not its to overwrite. */
const FORM_OWNED_KEYS = ['type', 'url', 'command', 'args', 'env', 'headers'] as const;

/**
 * One declared server's entry, over whatever the file already held for it.
 *
 * The form holds a name, a transport, a target, arguments and a token; the file can hold more —
 * `enabled`, `exposure`, `toolExposure`, and the `oauth` object the sign-in fills with a scope.
 * Replacing the entry with the form's own shape would delete all of it on every activation, so only
 * the keys the form actually speaks are overwritten, and `oauth` is merged key by key (the form
 * writes it empty; the sign-in puts `scope` in it).
 */
export function mergedServerEntry(previous: unknown, fresh: Record<string, unknown>): FileServerEntry {
	const merged: FileServerEntry = isRecord(previous) ? { ...previous } : {};
	for (const key of FORM_OWNED_KEYS) {
		delete merged[key];
	}
	Object.assign(merged, fresh);
	const before = isRecord(previous) && isRecord(previous['oauth']) ? previous['oauth'] : undefined;
	const now = isRecord(fresh['oauth']) ? fresh['oauth'] : undefined;
	if (before !== undefined && now !== undefined) {
		merged['oauth'] = { ...before, ...now };
	}
	return merged;
}

/**
 * The file's text with one server asking to sign in with a given scope, or `undefined` when the
 * file holds no such server.
 *
 * Only `oauth.scope` moves: the entry belongs to the owner (or to the form), and the sign-in is
 * repairing one field of it. `oauth` is created when the entry has none — that is what makes pi
 * treat the server as one that signs in — and kept an object otherwise, which is the shape pi's
 * own validator accepts.
 */
export function mcpServersTextWithOAuthScope(existing: unknown, name: string, scope: string): string | undefined {
	if (!isRecord(existing) || !isRecord(existing['mcpServers'])) {
		return undefined;
	}
	const servers = { ...existing['mcpServers'] };
	const entry = servers[name];
	if (!isRecord(entry)) {
		return undefined;
	}
	const oauth = isRecord(entry['oauth']) ? entry['oauth'] : {};
	servers[name] = { ...entry, oauth: { ...oauth, scope } };
	return `${JSON.stringify({ ...existing, mcpServers: servers }, null, 2)}\n`;
}

/**
 * The file's content: what the settings declare, over whatever else was already there.
 *
 * An entry with the same name is replaced — that is what editing the row means — and a name the
 * settings no longer declare is **removed**, because a server deleted from the form has to stop
 * being offered. What is left alone is everything that is not a server of ours: keys an older
 * adapter left behind, and any entry the owner added by hand in a shape this row cannot express.
 */
export function mcpServersFile(existing: unknown, servers: readonly McpServerSetting[]): Record<string, unknown> {
	const root = typeof existing === 'object' && existing !== null && !Array.isArray(existing)
		? { ...(existing as Record<string, unknown>) }
		: {};
	const previous = typeof root.mcpServers === 'object' && root.mcpServers !== null && !Array.isArray(root.mcpServers)
		? { ...(root.mcpServers as Record<string, unknown>) }
		: {};

	const declared = new Map<string, McpServerEntry>();
	for (const server of servers ?? []) {
		if (isUsableServer(server)) {
			declared.set(server.name.trim(), mcpServerEntry(server));
		}
	}

	const merged: Record<string, unknown> = {};
	for (const [name, entry] of Object.entries(previous)) {
		// Kept when the settings do not declare it: it is not ours to delete.
		if (!declared.has(name)) {
			merged[name] = entry;
		}
	}
	for (const [name, entry] of declared) {
		merged[name] = mergedServerEntry(previous[name], entry);
	}

	root.mcpServers = merged;
	return withMcpSchema(root);
}

/** What is written, as text: two-space indentation and a final newline, like the rest of the profile. */
export function mcpServersText(existing: unknown, servers: readonly McpServerSetting[]): string {
	return `${JSON.stringify(mcpServersFile(existing, servers), null, 2)}\n`;
}
