/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { ResourceSource } from './customizations';
import { worksWithoutSignIn } from './product-mcp.ts';

/**
 * pi's MCP servers, as the editor's own MCP screen needs to see them.
 *
 * pi has MCP of its own since 0.99 and reads the servers the owner declares from
 * `<profile>/mcp.json` and each folder's `.pi/mcp.json`, which is the same file this connector
 * writes and reads. So the editor's MCP list has to show what pi will actually start, which is the
 * same file.
 *
 * ## The shape, quoted from the code that owns it
 *
 * `mcpServers.ts` writes `<profile>/mcp.json` as a `mcpServers` object, and the two places that
 * read it back agree on the key — `status-data.ts` (`file?.['mcpServers']`, and the same entry
 * counts a server for the Status view) and `profile-import.ts` (`mcpFile['mcpServers']`). A local
 * server carries `command` (with optional `args` and `env`); a remote one carries `type: 'http'`
 * and a `url` (with optional `headers`), exactly as `mcpServerEntry` in `mcpServers.ts` builds it.
 * The project-level file the same shape appears in is `<workspace>/.pi/mcp.json`, next to the
 * other `.pi` resources pi reads (`CONFIG_DIR_NAME = '.pi'` in pi's own `dist/config.js:403`).
 *
 * ## Nothing is invented
 *
 * An entry this module cannot map to a server the editor could start is **left out and named**,
 * never guessed at: a `command` that is not a string, a `url` that is empty, a transport the
 * editor has no definition for (SSE), or a file that is not JSON at all. A server the owner never
 * declared must not appear in his list.
 *
 * ## No `vscode` import
 *
 * The mapping is pure and returns plain descriptors, so `node --test` can exercise it; turning a
 * descriptor into `vscode.McpStdioServerDefinition` / `McpHttpServerDefinition` is `extension.ts`'s
 * job — that is the part that needs the editor.
 */

/** One `mcp.json` to read, already loaded: where it is, what it says, and whose it is. */
export interface McpConfigFile {
	/** The file, for the report and for the row's detail. */
	readonly path: string;
	readonly text: string;
	/** The profile's own file is `user`; a workspace folder's `.pi/mcp.json` is `local`. */
	readonly source: ResourceSource;
}

/** A server started as a local process, as an entry declares it. */
export interface PiStdioEntry {
	readonly kind: 'stdio';
	readonly label: string;
	readonly command: string;
	readonly args: readonly string[];
	readonly env: Readonly<Record<string, string | number>>;
}

/** A server reached over the network, as an entry declares it. */
export interface PiHttpEntry {
	readonly kind: 'http';
	readonly label: string;
	readonly url: string;
	readonly headers: Readonly<Record<string, string>>;
}

/** One server, as the file declares it. */
export type PiMcpEntry = PiStdioEntry | PiHttpEntry;

/** A server that was read, with the file it came from — what the editor's MCP list needs. */
export type PiMcpServer =
	| (PiStdioEntry & { readonly source: ResourceSource; readonly file: string })
	| (PiHttpEntry & { readonly source: ResourceSource; readonly file: string });

/** What one read of every `mcp.json` produced: the servers, and why the rest is not one. */
export interface McpReadResult {
	readonly servers: readonly PiMcpServer[];
	/** One line per entry that could not be mapped, for the log — never for the list. */
	readonly skipped: readonly string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A non-empty, trimmed string, or `undefined` for anything else. */
function text(value: unknown): string | undefined {
	if (typeof value !== 'string') {
		return undefined;
	}
	const trimmed = value.trim();
	return trimmed.length === 0 ? undefined : trimmed;
}

/** The arguments of a local server: strings only, because that is what a process can be given. */
function argumentList(value: unknown): string[] {
	return Array.isArray(value) ? value.map(item => text(item)).filter((item): item is string => item !== undefined) : [];
}

/** The environment of a local server: names to literal values the editor can pass to a process. */
function environment(value: unknown): Record<string, string | number> {
	const env: Record<string, string | number> = {};
	if (!isRecord(value)) {
		return env;
	}
	for (const [key, entry] of Object.entries(value)) {
		if (typeof entry === 'string' || typeof entry === 'number') {
			env[key] = entry;
		}
		// A `null` is "remove this variable" for the editor and a `$NAME` is pi's interpolation,
		// which is not this extension's to resolve: both are left out rather than sent wrong.
	}
	return env;
}

/** The headers of a remote server: name to a literal value. */
function headerMap(value: unknown): Record<string, string> {
	const headers: Record<string, string> = {};
	if (!isRecord(value)) {
		return headers;
	}
	for (const [key, entry] of Object.entries(value)) {
		const header = text(entry);
		if (header !== undefined) {
			headers[key] = header;
		}
	}
	return headers;
}

/** Where a server entry could not be read, and why. */
interface RefusedEntry {
	readonly reason: string;
}

/**
 * The transports the editor's own MCP definition can start.
 *
 * A `url` without a `type` is read as HTTP — `mcpServers.ts` always writes `type: 'http'`, but an
 * entry written by hand often leaves it out, and a remote address is the only thing such an entry
 * can mean. A `type` that names anything else (`sse`, the transport the editor replaced) is a
 * server this connector cannot start, and pretending it is HTTP would put a row in the list that
 * fails the moment it is used.
 */
const HTTP_TRANSPORTS = ['http', 'streamable-http', 'streamable_http'];

/**
 * The keys of an entry that only tunes a user-level server, which pi 1.0.1 introduced.
 *
 * In pi 1.0.1 a project's `.pi/mcp.json` may carry an entry with no `command` and no `url` whose
 * only job is to turn the user-level server of the same name on or off for that project, or to
 * change how its tools are exposed to the model. Such an entry declares no server of its own.
 */
const OVERRIDE_KEYS = ['enabled', 'exposure', 'toolExposure'];

/** Whether an entry is a project's tune-up of a user-level server rather than a server of its own. */
function isOverrideEntry(entry: unknown): entry is Record<string, unknown> {
	if (!isRecord(entry)) {
		return false;
	}
	const keys = Object.keys(entry);
	return keys.length > 0 && keys.every(key => OVERRIDE_KEYS.includes(key));
}

/**
 * One entry of a `mcpServers` object, as a server or as a refusal.
 *
 * `command` wins over `url` when an entry carries both, because that is what pi does
 * (`mcpServerEntry` writes one or the other, so an entry with both was hand-written) and starting
 * the process the owner named is the reading that cannot silently reach somewhere else.
 *
 * `enabled: false` is pi's own switch: the entry stays in the file and pi does not start it. It is
 * refused here for the same reason — offering it to the editor would start it anyway, through the
 * editor's own client, whose tools then reach pi by the bridge, so "off" would turn nothing off.
 */
export function mcpServerFrom(label: string, entry: unknown): PiMcpEntry | RefusedEntry {
	if (!isRecord(entry)) {
		return { reason: 'the entry is not an object' };
	}
	if (entry['enabled'] === false) {
		return { reason: 'it is turned off (`"enabled": false`)' };
	}
	const command = text(entry['command']);
	if (command !== undefined) {
		return {
			kind: 'stdio',
			label,
			command,
			args: argumentList(entry['args']),
			env: environment(entry['env']),
		};
	}
	const type = text(entry['type']);
	const url = text(entry['url']);
	const httpType = type === undefined || HTTP_TRANSPORTS.includes(type.toLowerCase());
	if (url !== undefined && httpType) {
		return { kind: 'http', label, url, headers: headerMap(entry['headers']) };
	}
	if (type === undefined) {
		return { reason: 'no command and no url' };
	}
	return {
		reason: httpType
			? `a "${type}" server with no url`
			: `the transport "${type}" has no definition in the editor`,
	};
}

/** Whether an answer is a server rather than a refusal. */
function isServer(value: PiMcpEntry | RefusedEntry): value is PiMcpEntry {
	return !('reason' in value);
}

/** The servers of one file, in the order they are written, and the reasons for the rest. */
function readFile(file: McpConfigFile, into: Map<string, PiMcpServer>, skipped: string[]): void {
	let parsed: unknown;
	try {
		parsed = JSON.parse(file.text);
	} catch {
		skipped.push(`${file.path}: the file is not JSON`);
		return;
	}
	if (!isRecord(parsed)) {
		skipped.push(`${file.path}: the file is not an object`);
		return;
	}
	const servers = parsed['mcpServers'];
	if (servers === undefined) {
		// A file with no `mcpServers` key declares no server of ours. pi's own file always has
		// one — `mcpServers.ts` writes it on every change — so nothing is missing when it is not.
		return;
	}
	if (!isRecord(servers)) {
		skipped.push(`${file.path}: "mcpServers" is not an object`);
		return;
	}
	for (const [label, entry] of Object.entries(servers)) {
		const name = label.trim();
		if (name.length === 0) {
			skipped.push(`${file.path}: an entry has no name`);
			continue;
		}
		// pi 1.0.1: a project file may carry an entry that only tunes the user-level server of the
		// same name. `enabled: false` is the one that changes this list — pi would not start that
		// server in this project, and offering it to the editor would start it anyway, through the
		// editor's own client, so "off" would turn nothing off. The other two keys decide how pi
		// exposes the server's tools to the model, which is not something this list gives out.
		if (isOverrideEntry(entry)) {
			if (entry['enabled'] === false) {
				into.delete(name);
			}
			continue;
		}
		const mapped = mcpServerFrom(name, entry);
		if (!isServer(mapped)) {
			skipped.push(`${file.path}: "${name}" was left out — ${mapped.reason}`);
			continue;
		}
		into.set(name, { ...mapped, source: file.source, file: file.path });
	}
}

/**
 * Every server pi would start, one per **name**.
 *
 * Later files replace an earlier server of the same name, and the files are read profile-first, so
 * a project's server of the same name is the one that survives — the same way a project's package
 * replaces the personal one (`docs/packages.md`).
 */
export function mcpServersFrom(files: readonly McpConfigFile[]): McpReadResult {
	const servers = new Map<string, PiMcpServer>();
	const skipped: string[] = [];
	for (const file of files) {
		readFile(file, servers, skipped);
	}
	return { servers: [...servers.values()], skipped };
}

/* ------------------------------------------------------------------ *
 * Whether pi can actually use each server (the sign-in rule)
 * ------------------------------------------------------------------ */

/**
 * The state a row shows about a server's sign-in, in the words the owner sees:
 *
 * - `ok` — pi can use it: a local server, a remote one with a stored sign-in, or one that
 *   authenticates itself through its own `headers` (`github` does).
 * - `needed` — the entry is enabled but pi has no credential for it: a `url` server with
 *   neither a stored sign-in nor its own headers. `enabled` means "pi may start it", not
 *   "pi can use it", and this is the difference the rows have to tell.
 * - `unknown` — the answer cannot be had where this row is computed, and the row says so
 *   instead of defaulting to `On`.
 */
export type McpSignInState = 'ok' | 'needed' | 'unknown';

/** One server of the profile's `mcp.json`, with the switch pi reads and the sign-in fact. */
export interface McpServerStateRow {
	readonly name: string;
	/** Whether pi will start it: pi's own `enabled` key, absent meaning on. */
	readonly on: boolean;
	/** Left out for a switched-off server: its sign-in is not the fact on show. */
	readonly signIn?: McpSignInState;
}

/**
 * The profile's `mcp-auth.json`, where pi stores a server's OAuth tokens.
 *
 * `text` is the file's contents when it exists and could be read; a missing or malformed file
 * is the same fact as "no stored sign-in" (`ReadOnlyMcpAuthStore.load`), not an error.
 */
export interface McpAuthFile {
	readonly text?: string;
}

/**
 * The key pi stores one server's OAuth state under, by pi's own rule.
 *
 * Follows pi's own rule (`mcpNamespace` + `storeKeys`): `mcp__<name with - → _>|<normalized url>`. `legacyKey` is
 * the url-only key older pi versions wrote; it is read for compatibility, never written.
 * A `url` that cannot be parsed has no stored key to look up.
 */
function mcpAuthKeys(name: string, url: string): { key?: string; legacyKey?: string } {
	let urlKey: string;
	try {
		urlKey = String(new URL(url));
	} catch {
		return {};
	}
	return { key: `mcp__${name.replace(/-/g, '_')}|${urlKey}`, legacyKey: urlKey };
}

/** The OAuth state pi stored for one server, or `undefined` when there is none. */
function storedServerState(authFile: McpAuthFile | undefined, name: string, url: string): Record<string, unknown> | undefined {
	if (authFile?.text === undefined) {
		return undefined;
	}
	let states: unknown;
	try {
		states = JSON.parse(authFile.text);
	} catch {
		// Not JSON: the same fact as "no stored sign-in" (`ReadOnlyMcpAuthStore.load`).
		return undefined;
	}
	if (!isRecord(states)) {
		return undefined;
	}
	const { key, legacyKey } = mcpAuthKeys(name, url);
	const state = (key !== undefined ? states[key] : undefined) ?? (legacyKey !== undefined ? states[legacyKey] : undefined);
	return isRecord(state) ? state : undefined;
}

/**
 * The metadata pi cached beside one server's sign-in, or `undefined` when there is none.
 *
 * pi keeps the discovery it made — `resourceMetadata` and `authorizationServerMetadata` — in the
 * same state as the tokens, so a server that has ever been contacted carries what it takes to know
 * which scopes its authorization server can issue, without asking the network again. The shape is
 * the one a fresh `discoverOAuthServerInfo` returns, which is what lets `mcp-scopes.ts` read both.
 */
export function storedDiscoveryOf(authFile: McpAuthFile | undefined, name: string, url: string): Record<string, unknown> | undefined {
	const discovery = storedServerState(authFile, name, url)?.['discovery'];
	return isRecord(discovery) ? discovery : undefined;
}

/**
 * Whether pi can use one remote server.
 *
 * That bridge decides the same question before every request (`storedMcpAuth` + `ownHeaders`):
 * a stored sign-in whose token is still valid is used; an expired one is renewed when it carries
 * a refresh token and fails otherwise; without a
 * stored sign-in, an entry that carries its own non-empty `headers` authenticates itself
 * (`github` reaches the API with its configured `Authorization` header), and one with neither
 * needs a sign-in — whatever `enabled` says. The connector cannot import that module, so the
 * rule is mirrored here and the origin is named: a `url` server with a stored sign-in is
 * usable; one that carries its own non-empty headers is usable; one with neither needs a
 * sign-in.
 *
 * The header check reads the values as written. pi expands `${VAR}` at use time, so a header
 * holding an interpolation the environment cannot fill fails at use time — a different fact
 * from "no credential at all", which is the one this rule is here to tell.
 */
function httpSignInState(name: string, entry: PiHttpEntry, authFile: McpAuthFile | undefined, now: number): McpSignInState {
	const ownHeaders = Object.values(entry.headers).some(value => value.length > 0);
	const stored = storedServerState(authFile, name, entry.url);
	const token = stored?.['tokens'];
	if (isRecord(token) && typeof token['access_token'] === 'string' && token['access_token'].length > 0) {
		// pi renews an expired access token with the stored refresh token when it connects
		// (`pi-mcp/dist/oauth/auth-provider.js`), so only an expired token with nothing to renew it
		// with needs the sign-in again.
		const expiresAt = stored?.['tokensExpireAt'];
		const expired = typeof expiresAt === 'number' && expiresAt <= now;
		const renewable = typeof token['refresh_token'] === 'string' && token['refresh_token'].length > 0;
		return expired && !renewable ? 'needed' : 'ok';
	}
	if (ownHeaders) {
		// No stored sign-in, but the entry authenticates itself.
		return 'ok';
	}
	if (worksWithoutSignIn(name, entry.url)) {
		// A server the product brings that answers with no account (Context7): nothing to sign in to.
		return 'ok';
	}
	// `authFile` itself `undefined` means the profile's sign-ins were not looked at — the
	// external pi's directory, which this connector must not read — so the honest row is
	// "unknown", never a confident `On` or a guessed "needs sign-in".
	return authFile === undefined ? 'unknown' : 'needed';
}

/** The sign-in fact for one entry of the profile's `mcp.json`. */function signInState(name: string, entry: unknown, authFile: McpAuthFile | undefined, now: number): McpSignInState | undefined {
	if (!isRecord(entry) || entry['enabled'] === false) {
		return undefined;
	}
	const mapped = mcpServerFrom(name, entry);
	if (!isServer(mapped)) {
		// An entry that cannot be mapped (an SSE transport, say) has no answer here either.
		return 'unknown';
	}
	if (mapped.kind === 'stdio') {
		return 'ok';
	}
	return httpSignInState(name, mapped, authFile, now);
}

/**
 * One row per server of the profile's `mcp.json`, with the two facts the surfaces show: the
 * switch pi reads (`enabled`), and whether pi can actually use the server. The order is the
 * file's, so the list does not jump between readings.
 *
 * This is the one place the rule is computed; `status-data.ts` feeds its answer to the status
 * panel and the MCP page, and neither of them re-derives it.
 */
export function mcpServerStates(
	servers: Readonly<Record<string, unknown>> | undefined,
	authFile: McpAuthFile | undefined,
	now: number,
): readonly McpServerStateRow[] {
	if (servers === undefined) {
		return [];
	}
	return Object.entries(servers).map(([name, entry]) => ({
		name,
		on: !(isRecord(entry) && entry['enabled'] === false),
		signIn: signInState(name, entry, authFile, now),
	}));
}

/* ------------------------------------------------------------------ *
 * Starting pi's own `mcp login` from the editor
 * ------------------------------------------------------------------ */

/**
 * The editor does not sign in itself: it runs pi's own `mcp login <server>` as a child process.
 *
 * The reason is where the credential lands. pi's OAuth store writes
 * `join(getAgentDir(), 'mcp-auth.json')` (`extensions/mcp/oauth.js:85`), and `getAgentDir()`
 * is `process.env.PI_CODING_AGENT_DIR` when the environment carries it, `~/.pi/agent` when it
 * does not (`dist/config.js:491`). A sign-in run without that variable — the owner's terminal,
 * say — writes the **external** pi's file, which PiCode never reads: the credential exists, but
 * PiCode's profile still holds zero keys. Running pi's own CLI with the variable pointed at
 * PiCode's own profile makes pi itself write `<app>/data/pi-agent/mcp-auth.json` — the same
 * code path, the same key spelling, the same file the rows above read.
 *
 * These three functions are the pure part; `extension.ts` owns the spawn and the messages.
 */

/**
 * The CLI entry of the install an SDK entry came from.
 *
 * pi ships `dist/index.js` (the SDK) and `dist/cli.js` (the command line) side by side, so the
 * CLI is the loaded SDK entry with its file name swapped — the same derivation `onboarding.ts`
 * makes to version-check the machine's pi. A same-install CLI is the one that agrees with the
 * pi the editor talks to.
 */
export function mcpCliEntryOf(sdkEntry: string): string {
	return sdkEntry.replace(/index\.js$/, 'cli.js');
}

/**
 * The environment one `mcp login` child runs in: a copy of the caller's environment with the
 * two variables the sign-in needs. `PI_CODING_AGENT_DIR` is pi's own profile switch — the
 * reason the credential lands in PiCode's profile. `ELECTRON_RUN_AS_NODE: '1'` runs the
 * editor's own binary as plain Node, the way every other pi spawn in this connector does.
 */
export function mcpLoginEnv(
	profileDir: string,
	base: Readonly<Record<string, string | undefined>>,
): Record<string, string | undefined> {
	return { ...base, PI_CODING_AGENT_DIR: profileDir, ELECTRON_RUN_AS_NODE: '1' };
}

/** The arguments of pi's own login command for one server, name trimmed. */
export function mcpLoginArgs(serverName: string): string[] {
	return ['mcp', 'login', serverName.trim()];
}

/**
 * The server name inside one of pi's `mcp__<server>__<tool>` tool names.
 *
 * The server id ends at the **first** `__` after the prefix (a server id itself may carry
 * single underscores; the separator is the double one). Anything that does not fit the
 * shape is not an MCP tool of a server and is left out. Pure, so the discovery the status
 * answer merges can be tested without an editor or a live session.
 */
export function mcpServerNameOfTool(toolName: string): string | undefined {
	if (!toolName.startsWith('mcp__')) {
		return undefined;
	}
	const rest = toolName.slice('mcp__'.length);
	const separator = rest.indexOf('__');
	return separator > 0 ? rest.slice(0, separator) : undefined;
}

/** One MCP server row the discovery answers: its name, whether it is on, and where it comes from. */
export interface McpDiscoveryRow {
	readonly name: string;
	readonly on: boolean;
	/** Left out for the profile rows the reading has always answered. */
	readonly origin?: 'profile' | 'project' | 'discovered' | 'app';
}

/**
 * The MCP servers the **live session** connected that no file declares.
 *
 * pi extensions and plugins can register servers (`pi.registerMcpServer`), and those have
 * no entry in the profile or the project — they only exist as the `mcp__…` tools the
 * running session exposes. A server the files also declare is skipped: the row the files
 * answer is the row the settings form can edit, and a second, untouchable row for the same
 * server would read as two servers.
 */
/** One spelling of a server name, for telling whether two names are the same server. */
export function mcpNameKey(name: string): string {
	return name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
}

export function discoveredMcpServers(
	known: readonly string[],
	connected: readonly string[] | undefined,
): readonly McpDiscoveryRow[] {
	if (connected === undefined) {
		return [];
	}
	// A tool prefix spells the server name with underscores where the file has hyphens (`atlassian-rovo-mcp`
	// becomes `mcp__atlassian_rovo_mcp__…`), so names are compared in one spelling.
	const seen = new Set(known.map(mcpNameKey));
	const rows: McpDiscoveryRow[] = [];
	for (const name of connected) {
		if (name.length > 0 && !seen.has(mcpNameKey(name))) {
			rows.push({ name, on: true, origin: 'discovered' });
		}
	}
	return rows;
}

/**
 * The sources of MCP servers, merged into the one list the pages draw.
 *
 * First source wins on a name clash — profile over project over discovered — because the
 * earlier sources are the ones with an entry the settings form can edit, and one server
 * shown twice reads as two servers.
 */
export function mergeMcpServers(
	...sources: ReadonlyArray<readonly McpDiscoveryRow[]>
): readonly McpDiscoveryRow[] {
	const seen = new Set<string>();
	const rows: McpDiscoveryRow[] = [];
	for (const source of sources) {
		for (const row of source) {
			if (!seen.has(row.name)) {
				seen.add(row.name);
				rows.push(row);
			}
		}
	}
	return rows;
}

