/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Browsing the cloud storage connectors (Google Drive, Dropbox) from the chat's **+** menu. The
 * editor's file window asks for a folder or a search; this calls the connector's own MCP tool in a
 * child process with PiCode's sign-ins, the way `plugin-accounts.ts` signs in, and answers with a
 * plain list of files and folders.
 */

import { execFile } from 'node:child_process';
import { encrypted, noVault, routed, VAULT_FILE } from './token-vault.ts';
import type { AccountServer } from './plugin-accounts.ts';

export interface CloudEntry {
	readonly id: string;
	readonly name: string;
	readonly folder: boolean;
	/** What opens the folder, or names the file to the agent. */
	readonly path: string;
	readonly modified?: string;
	readonly size?: number;
}

export interface CloudRequest {
	/** A folder to list, from an earlier `CloudEntry.path`; empty is the top. */
	readonly folder?: string;
	/** Words to search for; wins over `folder`. */
	readonly query?: string;
}

/** The tool call that answers a request, for each connector. */
export function cloudCall(plugin: string, request: CloudRequest): { tool: string; args: Record<string, unknown> } | undefined {
	const query = request.query?.trim();
	if (plugin === 'dropbox') {
		return query
			? { tool: 'search', args: { query, max_results: 50 } }
			: { tool: 'list_folder', args: { path: request.folder ?? '' } };
	}
	if (plugin === 'google-drive') {
		if (query) {
			return { tool: 'search_files', args: { query: `title contains '${query.replace(/\\/g, '\\\\').replace(/'/g, `\\'`)}'`, pageSize: 50, excludeContentSnippets: true } };
		}
		return request.folder
			? { tool: 'search_files', args: { query: `parentId = '${request.folder.replace(/'/g, `\\'`)}'`, pageSize: 50, excludeContentSnippets: true } }
			: { tool: 'list_recent_files', args: { pageSize: 50, excludeContentSnippets: true } };
	}
	return undefined;
}

/** The first array of objects in an answer: `entries`, `matches`, `files`… whatever the service calls it. */
function listIn(value: unknown, depth = 0): Record<string, unknown>[] | undefined {
	if (Array.isArray(value)) {
		return value.every(item => item !== null && typeof item === 'object' && !Array.isArray(item)) ? value as Record<string, unknown>[] : undefined;
	}
	if (value === null || typeof value !== 'object' || depth > 3) {
		return undefined;
	}
	for (const key of ['entries', 'matches', 'files', 'items', 'results']) {
		const found = listIn((value as Record<string, unknown>)[key], depth + 1);
		if (found) {
			return found;
		}
	}
	return undefined;
}

const text = (value: unknown): string | undefined => typeof value === 'string' && value.length > 0 ? value : undefined;

/** Reads a tool's answer into entries, folders first, then by name. */
export function cloudEntries(result: unknown): CloudEntry[] {
	const answer = result as { structuredContent?: unknown; content?: { type?: string; text?: string }[] } | null;
	let rows = listIn(answer?.structuredContent);
	for (const part of answer?.content ?? []) {
		if (rows === undefined && part.type === 'text' && part.text) {
			try {
				rows = listIn(JSON.parse(part.text));
			} catch {
				// Not JSON: nothing to list from this part.
			}
		}
	}
	const entries = (rows ?? []).flatMap(row => {
		const id = text(row.file_id) ?? text(row.fileId) ?? text(row.id);
		const name = text(row.name) ?? text(row.title);
		if (id === undefined || name === undefined) {
			return [];
		}
		const kind = text(row.object_type) ?? text(row.mimeType) ?? '';
		const folder = kind === 'folder' || kind === 'mount' || kind === 'application/vnd.google-apps.folder' || (row.folder !== undefined && row.file === undefined);
		const size = typeof row.size === 'number' ? row.size : typeof (row.file as { size?: unknown } | undefined)?.size === 'number' ? (row.file as { size: number }).size : typeof row.fileSize === 'string' ? Number(row.fileSize) : undefined;
		const modified = text(row.modified_time) ?? text(row.last_modified) ?? text(row.modifiedTime) ?? text(row.client_modified);
		const entry: CloudEntry = {
			id,
			name,
			folder,
			path: text(row.path_display) ?? text(row.path) ?? id,
			...(modified ? { modified } : {}),
			...(size !== undefined && Number.isFinite(size) ? { size } : {}),
		};
		return [entry];
	});
	return entries.sort((a, b) => Number(b.folder) - Number(a.folder) || a.name.localeCompare(b.name));
}

export type CloudPreview =
	| { readonly kind: 'text'; readonly text: string; readonly more: boolean }
	| { readonly kind: 'image'; readonly dataUrl: string }
	| { readonly kind: 'none' };

const IMAGE_TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' };
/** Images up to this size are shown; bigger ones would take too long to fetch for a glance. */
export const PREVIEW_IMAGE_BYTES = 5 * 1024 * 1024;
const PREVIEW_TEXT = 4000;
const MEDIA = /\.(mp3|ogg|wav|flac|m4a|mp4|mov|avi|mkv|webm|zip|rar|7z|gz|tar|exe|dmg|iso)$/i;

export function imageTypeOf(name: string): string | undefined {
	return IMAGE_TYPES[name.slice(name.lastIndexOf('.') + 1).toLowerCase()];
}

/** The tool call that previews a file, or nothing for files with nothing to show (audio, archives, big images). */
export function previewCall(plugin: string, entry: CloudEntry): { tool: string; args: Record<string, unknown>; image: boolean } | undefined {
	if (entry.folder || MEDIA.test(entry.name)) {
		return undefined;
	}
	const image = imageTypeOf(entry.name) !== undefined;
	if (image && (entry.size ?? 0) > PREVIEW_IMAGE_BYTES) {
		return undefined;
	}
	if (plugin === 'dropbox') {
		return image ? { tool: 'download_link', args: { entries: [entry.id] }, image } : { tool: 'get_file_content', args: { path_or_file_id: entry.id }, image };
	}
	if (plugin === 'google-drive') {
		return image ? { tool: 'download_file_content', args: { fileId: entry.id }, image } : { tool: 'read_file_content', args: { fileId: entry.id }, image };
	}
	return undefined;
}

/** Every string in an answer, structured content first, then the text parts (parsed when they hold JSON). */
function stringsIn(result: unknown): { key: string; value: string }[] {
	const found: { key: string; value: string }[] = [];
	const walk = (value: unknown, key: string, depth: number) => {
		if (typeof value === 'string') {
			found.push({ key, value });
		} else if (value !== null && typeof value === 'object' && depth < 5) {
			for (const [name, inner] of Object.entries(value)) {
				walk(inner, Array.isArray(value) ? key : name, depth + 1);
			}
		}
	};
	const answer = result as { structuredContent?: unknown; content?: { type?: string; text?: string }[] } | null;
	walk(answer?.structuredContent, '', 0);
	for (const part of answer?.content ?? []) {
		if (part.type === 'text' && part.text) {
			try {
				walk(JSON.parse(part.text), '', 0);
			} catch {
				found.push({ key: 'text', value: part.text });
			}
		}
	}
	return found;
}

/** A download address in an answer (Dropbox gives one for images). */
export function downloadUrlIn(result: unknown): string | undefined {
	return stringsIn(result).find(item => /^(download_url|downloadUrl|url)$/.test(item.key) && /^https:\/\//.test(item.value))?.value;
}

/** Reads a preview call's answer. `image` is the file's bytes when they were fetched apart. */
export function previewOf(entry: CloudEntry, result: unknown, image?: Uint8Array): CloudPreview {
	const type = imageTypeOf(entry.name);
	if (type !== undefined) {
		if (image !== undefined) {
			return { kind: 'image', dataUrl: `data:${type};base64,${Buffer.from(image).toString('base64')}` };
		}
		const encoded = stringsIn(result).map(item => item.value.replace(/\s/g, '')).find(value => value.length > 64 && /^[A-Za-z0-9+/]+={0,2}$/.test(value));
		return encoded ? { kind: 'image', dataUrl: `data:${type};base64,${encoded}` } : { kind: 'none' };
	}
	const strings = stringsIn(result);
	const text = strings.find(item => /^(content|text|body|markdown|fileContent)$/.test(item.key) && item.value.trim().length > 0)?.value
		?? strings.filter(item => !/link|url|status|id$/i.test(item.key)).sort((a, b) => b.value.length - a.value.length)[0]?.value;
	if (text === undefined || text.trim().length === 0) {
		return { kind: 'none' };
	}
	return { kind: 'text', text: text.slice(0, PREVIEW_TEXT), more: text.length > PREVIEW_TEXT };
}

/**
 * Dropbox lists a folder's direct children together with some deeper mounts. Its paths read
 * `ns:<space>//<folder>/<name>`; only entries one level under the folder stay.
 */
export function directChildren(entries: readonly CloudEntry[], folder = ''): CloudEntry[] {
	const relative = (value: string) => value.includes('//') ? value.slice(value.indexOf('//') + 2) : value.replace(/^\//, '');
	const parent = relative(folder);
	return entries.filter(entry => {
		const own = relative(entry.path);
		const rest = parent === '' ? own : own.startsWith(`${parent}/`) ? own.slice(parent.length + 1) : undefined;
		return rest !== undefined && rest.length > 0 && !rest.includes('/');
	});
}

/** The child's program: one tool call on one server, signed in with PiCode's store. */
export const CLOUD_SCRIPT = `
import * as nodeCrypto from 'node:crypto';
import { join } from 'node:path';
const { module, client: clientModule, server, key, private: privateUrls, tool, args } = JSON.parse(process.env.PICODE_CLOUD_FILES);
delete process.env.PICODE_CLOUD_FILES;
const { McpOAuthCredentialStore, createMcpAuthProvider } = await import(module);
const { McpClient, StreamableHttpTransport } = await import(clientModule);
const dist = new URL('../../', module);
const { FileAuthStorageBackend } = await import(new URL('core/auth-storage.js', dist).href);
const { getAgentDir } = await import(new URL('config.js', dist).href);
${encrypted.toString()}
${routed.toString()}
${noVault.toString()}
const credentials = routed(
	key === undefined ? noVault() : new McpOAuthCredentialStore(encrypted(nodeCrypto, Buffer.from(key, 'base64'), new FileAuthStorageBackend(join(getAgentDir(), '${VAULT_FILE}'))), getAgentDir()),
	new McpOAuthCredentialStore(), url => privateUrls.includes(url));
const authProvider = createMcpAuthProvider({ serverUrl: server.url, store: credentials.forServer(server.name, server.url), settings: () => server.settings, onChallenge() {} });
const client = new McpClient({ name: 'PiCode', version: '1' });
await client.connect(new StreamableHttpTransport({ url: server.url, authProvider }));
const result = await client.callTool(tool, args, { signal: AbortSignal.timeout(30000) });
process.stdout.write(JSON.stringify(result));
process.exit(0);
`;

export function runCloudCall(server: AccountServer, call: { tool: string; args: Record<string, unknown> }, modules: { oauth: string; client: string }, env: Record<string, string | undefined>, privateUrls: readonly string[], key?: string): Promise<unknown> {
	return new Promise((resolve, reject) => {
		execFile(process.execPath, ['--input-type=module', '-e', CLOUD_SCRIPT], {
			env: { ...env, PICODE_CLOUD_FILES: JSON.stringify({ module: modules.oauth, client: modules.client, server, key, private: privateUrls, tool: call.tool, args: call.args }) },
			windowsHide: true,
			timeout: 45000,
			maxBuffer: 16 * 1024 * 1024,
		}, (error, stdout, stderr) => {
			if (error !== null) {
				const line = stderr.split('\n').find(line => /^\w*Error:/.test(line.trim()));
				reject(new Error(line?.trim() ?? error.message.split('\n')[0]));
				return;
			}
			try {
				resolve(JSON.parse(stdout));
			} catch {
				reject(new Error('the cloud service gave an answer PiCode could not read'));
			}
		});
	});
}
