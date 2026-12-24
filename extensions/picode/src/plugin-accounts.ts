/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Sign-in for the servers plugins bring (docs/PLUGINS.md). The agent's `mcp login` command only reads
 * `mcp.json`, so this calls the agent's own sign-in function in a child process whose profile is
 * PiCode's: the tokens land where the chat reads them.
 */

import { execFile } from 'node:child_process';
import { APP_CALLBACK, registeredAppOf, type AppClients } from './app-clients.ts';
import { googleScopesOf, type GoogleClient } from './google-plugins.ts';
import { encrypted, noVault, routed, VAULT_FILE } from './token-vault.ts';
import { readPlugins } from './plugins.ts';

export type PluginAccountState =
	/** Nothing to sign in to. */
	'none' | 'signedOut' | 'signedIn'
	/** Needs a registered app this copy of PiCode does not have. */
	| 'unavailable';

export interface AccountServer {
	readonly name: string;
	readonly url: string;
	/** What the agent's sign-in function takes, with values ready to send. */
	readonly settings: { readonly clientId?: string; readonly clientSecret?: string; readonly scope?: string; readonly callbackUrl?: string };
}

export interface PluginAccount {
	readonly plugin: string;
	readonly servers: readonly AccountServer[];
	readonly unavailable: boolean;
}

/** The servers of each plugin that are signed in to with OAuth. */
export function pluginAccounts(raw: unknown, google: GoogleClient | undefined, apps?: AppClients): PluginAccount[] {
	const found = readPlugins(raw, google, apps);
	const names = Array.isArray(raw) ? raw.map(item => (item as { name?: unknown } | null)?.name).filter((name): name is string => typeof name === 'string') : [];
	return names.map(plugin => ({
		plugin,
		unavailable: found.unavailable.has(plugin),
		servers: found.servers.filter(server => server.plugin === plugin).flatMap(server => {
			const url = server.config.url;
			const headers = server.config.headers as Record<string, string> | undefined;
			if (typeof url !== 'string' || Object.keys(headers ?? {}).some(header => header.toLowerCase() === 'authorization')) {
				return [];
			}
			const scope = googleScopesOf(url);
			const declared = (server.config.oauth as { clientId?: string } | undefined)?.clientId;
			const app = apps?.[registeredAppOf(url) ?? ''];
			const settings = scope !== undefined && google !== undefined ? { ...google, scope }
				: app !== undefined ? { ...app, callbackUrl: APP_CALLBACK }
					: declared !== undefined ? { clientId: declared } : {};
			return [{ name: server.name, url, settings }];
		}),
	}));
}

export interface AccountLook {
	readonly signedIn: ReadonlySet<string>;
	/** Servers that answer without an account. */
	readonly open: ReadonlySet<string>;
}

export function accountState(account: PluginAccount, signedIn: ReadonlySet<string>, open: ReadonlySet<string> = new Set()): PluginAccountState {
	if (account.unavailable) {
		return 'unavailable';
	}
	const locked = account.servers.filter(server => !open.has(server.name));
	if (locked.length === 0) {
		return 'none';
	}
	return locked.every(server => signedIn.has(server.name)) ? 'signedIn' : 'signedOut';
}

/**
 * The child's program. Its input is an environment variable, so no key shows in the process list.
 * It answers with one line: the servers that have tokens and, when asked for the status, the ones that
 * answer without an account.
 */
export const ACCOUNTS_SCRIPT = `
import { execFile } from 'node:child_process';
import * as nodeCrypto from 'node:crypto';
import { join } from 'node:path';
const { module, mode, servers, key, private: privateUrls } = JSON.parse(process.env.PICODE_PLUGIN_ACCOUNTS);
// The browser this opens must not inherit the key.
delete process.env.PICODE_PLUGIN_ACCOUNTS;
delete process.env.ELECTRON_RUN_AS_NODE;
const { McpOAuthCredentialStore, signInMcpServer } = await import(module);
const dist = new URL('../../', module);
const { FileAuthStorageBackend } = await import(new URL('core/auth-storage.js', dist).href);
const { getAgentDir } = await import(new URL('config.js', dist).href);
${encrypted.toString()}
${routed.toString()}
${noVault.toString()}
const plain = new McpOAuthCredentialStore();
const credentials = routed(
	key === undefined ? noVault() : new McpOAuthCredentialStore(encrypted(nodeCrypto, Buffer.from(key, 'base64'), new FileAuthStorageBackend(join(getAgentDir(), '${VAULT_FILE}'))), getAgentDir()),
	plain, url => privateUrls.includes(url));
const withConsent = address => {
	if (address.hostname === 'accounts.google.com') {
		address.searchParams.set('prompt', 'consent');
		address.searchParams.set('access_type', 'offline');
	}
	return address;
};
const openPage = url => process.platform === 'win32'
	? execFile('rundll32', ['url.dll,FileProtocolHandler', url])
	: execFile(process.platform === 'darwin' ? 'open' : 'xdg-open', [url]);
for (const { name, url, settings } of servers) {
	if (mode === 'signOut') { credentials.remove(name, url); }
	if (mode === 'signIn') {
		await signInMcpServer({
			serverUrl: url, store: credentials.forServer(name, url), settings, signal: AbortSignal.timeout(300000),
			prompt: {
				// Google gives a lasting sign-in only on its consent screen, so ask for that screen every time.
				showAuthorizationUrl: address => openPage(withConsent(address).href),
				promptForRedirectUrl: signal => new Promise(done => signal.addEventListener('abort', () => done(undefined))),
			},
		});
	}
}
const signedIn = servers.filter(({ name, url }) => credentials.tokens(name, url) !== undefined).map(({ name }) => name);
const answers = async ({ url, settings }) => {
	// A server with a registered app needs sign-in even when it greets strangers, as Google's do.
	if (mode !== 'status' || settings.clientId !== undefined) { return false; }
	try {
		const response = await fetch(url, {
			method: 'POST', signal: AbortSignal.timeout(5000),
			headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
			body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'PiCode', version: '1' } } }),
		});
		await response.body?.cancel();
		return response.status === 200;
	} catch { return false; }
};
const open = (await Promise.all(servers.map(async server => !signedIn.includes(server.name) && await answers(server) ? server.name : undefined))).filter(Boolean);
process.stdout.write(JSON.stringify({ signedIn, open }));
process.exit(0);
`;

export function runAccounts(mode: 'status' | 'signIn' | 'signOut', servers: readonly AccountServer[], moduleUrl: string, env: Record<string, string | undefined>, signal?: AbortSignal, key?: string): Promise<AccountLook> {
	return new Promise((resolve, reject) => {
		execFile(process.execPath, ['--input-type=module', '-e', ACCOUNTS_SCRIPT], {
			env: { ...env, PICODE_PLUGIN_ACCOUNTS: JSON.stringify({ module: moduleUrl, mode, servers, key, private: servers.map(server => server.url).filter(url => googleScopesOf(url) !== undefined) }) },
			windowsHide: true,
			timeout: 310000,
			signal,
		}, (error, stdout, stderr) => {
			if (error !== null) {
				const line = stderr.split('\n').find(text => /^\w*Error:/.test(text.trim()));
				reject(new Error(line?.trim() ?? error.message.split('\n')[0]));
				return;
			}
			const look = JSON.parse(stdout) as { signedIn: string[]; open: string[] };
			resolve({ signedIn: new Set(look.signedIn), open: new Set(look.open) });
		});
	});
}
