/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Adding one MCP server to pi's own `mcp.json`, run on its own.
 *
 * The chat's management page lists pi's servers out of `<profile>/mcp.json` and each folder's
 * `.pi/mcp.json`; its "Add Server" button asks the connector to write the new one into the
 * **profile** file — the same file that list reads, in the shape pi's own MCP documents. The
 * editor's own add flow would put the entry in the editor's user `mcp.json`, a file and a
 * shape pi never reads, which is why this translation exists instead of that command.
 *
 * Like the other pure modules here: no `vscode` import, and the one local import carries its
 * extension (`./l10n.ts`), which is what `node --test` resolves and what the emit turns back into
 * `./l10n.js`. The file's shape mirrors `mcpServers.ts` — same key, same
 * two-space indent, same final newline — and the tests run the two side by side to keep them
 * that way.
 */

import { l10n } from './l10n.ts';
import { LATEST_MCP_PROTOCOL, splitStdioCommand, withMcpSchema } from './mcpServers.ts';

/** One server as the quick-pick flow collects it. */
export interface AddServerDraft {
	readonly name: string;
	readonly transport: 'stdio' | 'http';
	/** `stdio`: the command that starts the server. */
	readonly command?: string;
	/** `stdio`: the command's arguments, already split. */
	readonly args?: readonly string[];
	/** `http`: where the server answers. */
	readonly url?: string;
	/** `http`: the headers sent with every request. */
	readonly headers?: Record<string, string>;
	/** `stdio`: the environment the command runs with. */
	readonly env?: Record<string, string>;
}

/** One server as the file holds it, in the shape pi's own MCP documents. */
export type McpServerFileEntry =
	| { readonly type: 'http'; readonly url: string; readonly headers?: Record<string, string>; readonly oauth?: Record<string, never> }
	| { readonly command: string; readonly args: readonly string[]; readonly env?: Record<string, string> };

const NAME_PATTERN = /^[a-z0-9][a-z0-9_-]*$/i;

/** The one problem with a proposed name, or `undefined` when it can be used. */
export function validateServerName(name: string): string | undefined {
	const trimmed = name.trim();
	if (trimmed.length === 0) {
		return l10n.t('The server needs a name.');
	}
	if (!NAME_PATTERN.test(trimmed)) {
		return l10n.t('A name holds letters, digits, dashes and underscores, and starts with a letter or a digit.');
	}
	return undefined;
}

/** Every problem with a draft the flow is about to write, in the order the owner can fix them. */
export function validateDraft(draft: AddServerDraft): string[] {
	const problems: string[] = [];
	const nameProblem = validateServerName(draft.name);
	if (nameProblem !== undefined) {
		problems.push(nameProblem);
	}
	if (draft.transport === 'stdio') {
		if ((draft.command ?? '').trim().length === 0) {
			problems.push(l10n.t('A local server needs the command that starts it.'));
		}
	} else {
		const url = (draft.url ?? '').trim();
		if (url.length === 0) {
			problems.push(l10n.t('A remote server needs its URL.'));
		} else if (!isHttpUrl(url)) {
			problems.push(l10n.t('"{0}" is not a http or https URL.', url));
		}
	}
	return problems;
}

function isHttpUrl(url: string): boolean {
	try {
		const parsed = new URL(url);
		return parsed.protocol === 'http:' || parsed.protocol === 'https:';
	} catch {
		return false;
	}
}

/**
 * `KEY=VALUE` lines as one record, and the lines that are not that.
 *
 * The key may hold dots (`a.b=1` is a common shape for nested settings), and everything from
 * the first `=` on is the value, so a value may hold `=` too. A line with no `=` or an empty
 * key is **reported**, not guessed at: the caller says so and asks again.
 */
export function parseKeyValueLines(lines: readonly string[]): { values: Record<string, string>; malformed: readonly string[] } {
	const values: Record<string, string> = {};
	const malformed: string[] = [];
	for (const line of lines) {
		const text = line.trim();
		if (text.length === 0) {
			continue;
		}
		const equals = text.indexOf('=');
		const key = equals === -1 ? '' : text.slice(0, equals).trim();
		if (key.length === 0) {
			malformed.push(text);
			continue;
		}
		values[key] = text.slice(equals + 1).trim();
	}
	return { values, malformed };
}

/**
 * One server, in the file's shape. An empty collection is left out: the file says what there is.
 *
 * A remote server with no headers is written with `oauth: {}` and not with `auth: "oauth"`: pi's own
 * MCP refuses the second spelling and a remote server with no authorization header is one it signs
 * in anyway, while the adapter reads that same object as its own `auth: "oauth"`. One entry, both
 * readers — the rule `mcpServers.ts` follows, kept here for the Add Server flow.
 */
export function serverFileEntry(draft: AddServerDraft): McpServerFileEntry {
	if (draft.transport === 'stdio') {
		// `npx -y foo` typed into the command alone gets its arguments apart: pi 1.8 runs the command as one program.
		const { command, args } = splitStdioCommand(draft.command ?? '', draft.args ?? []);
		return {
			command,
			args,
			...(hasEntries(draft.env) ? { env: { ...draft.env } } : {}),
		};
	}
	return hasEntries(draft.headers)
		? { type: 'http', url: (draft.url ?? '').trim(), headers: { ...draft.headers } }
		: { type: 'http', url: (draft.url ?? '').trim(), oauth: {} };
}

function hasEntries(record: Record<string, string> | undefined): boolean {
	return record !== undefined && Object.keys(record).length > 0;
}

/** A copy of the file's root object, or an empty one when the file is missing or broken. */
function rootObjectOf(existing: unknown): Record<string, unknown> {
	return withMcpSchema(typeof existing === 'object' && existing !== null && !Array.isArray(existing)
		? { ...(existing as Record<string, unknown>) }
		: {});
}

/** A copy of the root's `mcpServers` object, or an empty one when there is none. */
function serversObjectOf(root: Record<string, unknown>): Record<string, unknown> {
	return typeof root.mcpServers === 'object' && root.mcpServers !== null && !Array.isArray(root.mcpServers)
		? { ...(root.mcpServers as Record<string, unknown>) }
		: {};
}

/**
 * The file's content with one server added: everything already there stays exactly as it is,
 * and an entry of the same name is replaced.
 *
 * The normalization is `mcpServersFile`'s with no declarations — a missing or broken file is
 * an empty one, a `mcpServers` that is not an object becomes one — and **not** its full merge:
 * that merge rewrites every entry the settings row declares, and the row's shape cannot
 * express an env on a local server or headers beyond one bearer token, so round-tripping the
 * existing servers through it would silently strip them. Left undeclared, every entry already
 * in the file survives untouched — which is what adding one server means.
 */
export function mcpServersWithAdded(existing: unknown, draft: AddServerDraft): Record<string, unknown> {
	const root = rootObjectOf(existing);
	const servers = serversObjectOf(root);
	servers[draft.name.trim()] = serverFileEntry(draft);
	root.mcpServers = servers;
	return root;
}

/** What is written, as text: two-space indentation and a final newline, like the rest of the profile. */
export function mcpServersTextWithAdded(existing: unknown, draft: AddServerDraft): string {
	return `${JSON.stringify(mcpServersWithAdded(existing, draft), null, 2)}\n`;
}

/**
 * The entry one file holds for a server, as far as it reads as one of the two shapes pi's own MCP
 * documents, or `undefined` when the file holds none it can be prefilled from.
 *
 * An entry that is there but not recognizable — a string, a transport the editor has no shape for —
 * reads as `undefined` too: the edit flow still runs (the name's presence is `serverNames`' job), it
 * just starts from empty fields rather than from something guessed.
 */
export function serverEntry(existing: unknown, name: string): McpServerFileEntry | undefined {
	const servers = serversObjectOf(rootObjectOf(existing));
	const entry = servers[name.trim()];
	if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
		return undefined;
	}
	const record = entry as Record<string, unknown>;
	const command = record['command'];
	if (typeof command === 'string') {
		return {
			command,
			args: Array.isArray(record['args']) ? record['args'].filter((item): item is string => typeof item === 'string') : [],
			...(hasEntries(stringRecord(record['env'])) ? { env: stringRecord(record['env']) } : {}),
		};
	}
	const url = record['url'];
	if (typeof url === 'string') {
		return {
			type: 'http',
			url,
			...(hasEntries(stringRecord(record['headers'])) ? { headers: stringRecord(record['headers']) } : {}),
		};
	}
	return undefined;
}

/** A record of strings as far as the value is one, for prefilling an edit. */
function stringRecord(value: unknown): Record<string, string> {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) {
		return {};
	}
	const record: Record<string, string> = {};
	for (const [key, entry] of Object.entries(value)) {
		if (typeof entry === 'string') {
			record[key] = entry;
		}
	}
	return record;
}

/**
 * The file's content with one server's entry replaced: everything already there stays exactly as
 * it is, and the file must already hold the entry — editing is not adding, so a name the file does
 * not hold is **said** (`undefined`) rather than written.
 */
export function mcpServersWithEdited(existing: unknown, name: string, entry: McpServerFileEntry): Record<string, unknown> | undefined {
	const key = name.trim();
	if (!serverNames(existing).includes(key)) {
		return undefined;
	}
	const root = rootObjectOf(existing);
	const servers = serversObjectOf(root);
	servers[key] = entry;
	root.mcpServers = servers;
	return root;
}

/** What an edit writes, as text — same shape as `mcpServersTextWithAdded` — or `undefined` when the file holds no such entry. */
export function mcpServersTextWithEdited(existing: unknown, name: string, entry: McpServerFileEntry): string | undefined {
	const edited = mcpServersWithEdited(existing, name, entry);
	return edited === undefined ? undefined : `${JSON.stringify(edited, null, 2)}\n`;
}

/**
 * The file's content with one server removed: everything already there stays exactly as it is, and
 * a name the file does not hold is **said** (`undefined`) rather than written.
 */
export function mcpServersWithRemoved(existing: unknown, name: string): Record<string, unknown> | undefined {
	const key = name.trim();
	if (!serverNames(existing).includes(key)) {
		return undefined;
	}
	const root = rootObjectOf(existing);
	const servers = serversObjectOf(root);
	delete servers[key];
	root.mcpServers = servers;
	return root;
}

/** What a removal writes, as text — same shape as `mcpServersTextWithAdded` — or `undefined` when the file holds no such entry. */
export function mcpServersTextWithRemoved(existing: unknown, name: string): string | undefined {
	const removed = mcpServersWithRemoved(existing, name);
	return removed === undefined ? undefined : `${JSON.stringify(removed, null, 2)}\n`;
}

/**
 * The file with one server's switch flipped, and where the switch ended up.
 *
 * `enabled` is pi's own key: the entry stays exactly where it is and pi simply does not start it. A
 * server switched back **on** loses the key rather than gaining `true`, because pi's default is on and
 * a file that says only what it means is a file the owner can still read.
 *
 * `undefined` is "this file has nothing this module can switch": the name is not there, or its entry is
 * not an object (a hand-broken line is the owner's to fix, not this module's to overwrite).
 */
export function mcpServersTextWithToggled(existing: unknown, name: string): { readonly text: string; readonly on: boolean } | undefined {
	const key = name.trim();
	const entry = serversObjectOf(rootObjectOf(existing))[key];
	if (!serverNames(existing).includes(key) || typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
		return undefined;
	}
	const root = rootObjectOf(existing);
	const servers = serversObjectOf(root);
	const record: Record<string, unknown> = { ...(entry as Record<string, unknown>) };
	const wasOn = record['enabled'] !== false;
	if (wasOn) {
		record['enabled'] = false;
	} else {
		delete record['enabled'];
	}
	servers[key] = record;
	root.mcpServers = servers;
	return { text: `${JSON.stringify(root, null, 2)}\n`, on: !wasOn };
}

/**
 * The file's text with one server asking for MCP's newest revision from the start, or back to pi's
 * own choice; `undefined` when the file holds no such entry.
 *
 * pi tries the classic handshake first and moves to the stateless revision when a server refuses
 * it, so the key is only for a server that speaks both and should get the newer one. Only
 * `protocol` moves; the rest of the entry and of the file stays as it was.
 */
export function mcpServersTextWithProtocol(existing: unknown, name: string): { readonly text: string; readonly latest: boolean } | undefined {
	const key = name.trim();
	const root = rootObjectOf(existing);
	const servers = serversObjectOf(root);
	const entry = servers[key];
	if (!serverNames(existing).includes(key) || typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
		return undefined;
	}
	const record: Record<string, unknown> = { ...(entry as Record<string, unknown>) };
	const latest = record['protocol'] !== LATEST_MCP_PROTOCOL;
	if (latest) {
		record['protocol'] = LATEST_MCP_PROTOCOL;
	} else {
		delete record['protocol'];
	}
	servers[key] = record;
	root.mcpServers = servers;
	return { text: `${JSON.stringify(root, null, 2)}\n`, latest };
}

/** The names of the servers already in the file, for the duplicate check. */
export function serverNames(existing: unknown): readonly string[] {
	const root = typeof existing === 'object' && existing !== null && !Array.isArray(existing)
		? (existing as Record<string, unknown>)
		: {};
	const servers = typeof root.mcpServers === 'object' && root.mcpServers !== null && !Array.isArray(root.mcpServers)
		? (root.mcpServers as Record<string, unknown>)
		: {};
	return Object.keys(servers);
}
