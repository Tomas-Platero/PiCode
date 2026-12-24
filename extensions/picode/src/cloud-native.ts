/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Cloud services with no MCP server PiCode can use, so PiCode talks to them itself:
 *
 * - **Google Photos.** Since 31 March 2025 Google lets an app list only the photos it uploaded; the
 *   rest of a library is reached through Google's own picker page, where the person chooses.
 * - **OneDrive** (personal accounts). Microsoft's OneDrive server is for work accounts with a Copilot
 *   licence, so PiCode reads the files through Microsoft Graph.
 *
 * Sign-in is OAuth with PKCE and a loopback address on this computer. The tokens are kept in the
 * editor's encrypted secret storage, never in a file. A picked photo or a OneDrive file is saved to
 * PiCode's profile and added to the message as a local file, so the agent needs no tool for it.
 */

import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as path from 'node:path';
import type { CloudEntry, CloudPreview, CloudRequest } from './cloud-files.ts';
import { imageTypeOf, PREVIEW_IMAGE_BYTES } from './cloud-files.ts';

export type NativeCloud = 'google-photos' | 'onedrive';
export const NATIVE_CLOUDS: readonly NativeCloud[] = ['google-photos', 'onedrive'];

export interface NativeClient {
	readonly clientId: string;
	/** Google gives desktop apps a secret too; Microsoft's public clients have none. */
	readonly clientSecret?: string;
}

interface Provider {
	readonly authorize: string;
	readonly token: string;
	readonly scope: string;
	/** The loopback host the provider accepts in its redirect address. */
	readonly host: string;
}

const PROVIDERS: Record<NativeCloud, Provider> = {
	'google-photos': {
		authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
		token: 'https://oauth2.googleapis.com/token',
		scope: 'https://www.googleapis.com/auth/photospicker.mediaitems.readonly',
		host: '127.0.0.1',
	},
	onedrive: {
		authorize: 'https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize',
		token: 'https://login.microsoftonline.com/consumers/oauth2/v2.0/token',
		scope: 'Files.Read offline_access',
		host: 'localhost',
	},
};

/** Where tokens live: the editor's secret storage in the product, a map in tests. */
export interface SecretStore {
	get(key: string): Thenable<string | undefined> | Promise<string | undefined>;
	store(key: string, value: string): Thenable<void> | Promise<void>;
	delete(key: string): Thenable<void> | Promise<void>;
}

interface Tokens {
	readonly access: string;
	readonly refresh?: string;
	/** Epoch milliseconds. */
	readonly expires: number;
}

const secretKey = (cloud: NativeCloud) => `picode.cloud.${cloud}`;

/** The Microsoft app's key, from `microsoft-client.json` in PiCode's profile: `{ "clientId": "…" }`. */
export function readMicrosoftClient(profileDir: string): NativeClient | undefined {
	try {
		const app = JSON.parse(fs.readFileSync(path.join(profileDir, 'microsoft-client.json'), 'utf8')) as { clientId?: unknown };
		return typeof app.clientId === 'string' && app.clientId.length > 0 ? { clientId: app.clientId } : undefined;
	} catch {
		return undefined;
	}
}

/** The address the browser opens to sign in. */
export function authorizationUrl(cloud: NativeCloud, client: NativeClient, redirect: string, state: string, challenge: string): string {
	const provider = PROVIDERS[cloud];
	const address = new URL(provider.authorize);
	address.searchParams.set('client_id', client.clientId);
	address.searchParams.set('response_type', 'code');
	address.searchParams.set('redirect_uri', redirect);
	address.searchParams.set('scope', provider.scope);
	address.searchParams.set('state', state);
	address.searchParams.set('code_challenge', challenge);
	address.searchParams.set('code_challenge_method', 'S256');
	if (cloud === 'google-photos') {
		address.searchParams.set('access_type', 'offline');
		address.searchParams.set('prompt', 'consent');
	}
	return address.href;
}

async function tokenRequest(cloud: NativeCloud, client: NativeClient, fields: Record<string, string>): Promise<Tokens> {
	const body = new URLSearchParams({ client_id: client.clientId, ...(client.clientSecret ? { client_secret: client.clientSecret } : {}), ...fields });
	const response = await fetch(PROVIDERS[cloud].token, { method: 'POST', body, signal: AbortSignal.timeout(20000) });
	const answer = await response.json().catch(() => ({})) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string };
	if (!response.ok || typeof answer.access_token !== 'string') {
		throw new Error(`sign-in was refused (${answer.error ?? response.status})`);
	}
	return {
		access: answer.access_token,
		...(answer.refresh_token ? { refresh: answer.refresh_token } : fields.refresh_token ? { refresh: fields.refresh_token } : {}),
		expires: Date.now() + (answer.expires_in ?? 3600) * 1000,
	};
}

/** Opens the provider's page and waits for it to come back to this computer, up to five minutes. */
export async function signIn(cloud: NativeCloud, client: NativeClient, secrets: SecretStore, openPage: (url: string) => void, signal?: AbortSignal): Promise<void> {
	const verifier = crypto.randomBytes(32).toString('base64url');
	const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
	const state = crypto.randomBytes(16).toString('base64url');
	const host = PROVIDERS[cloud].host;
	const server = http.createServer();
	await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
	const port = (server.address() as { port: number }).port;
	const redirect = `http://${host}:${port}/`;
	try {
		const code = await new Promise<string>((resolve, reject) => {
			const timer = setTimeout(() => reject(new Error('sign-in took too long')), 300000);
			signal?.addEventListener('abort', () => reject(new Error('sign-in was cancelled')));
			server.on('request', (request, response) => {
				const url = new URL(request.url ?? '/', redirect);
				const got = url.searchParams.get('code');
				const ok = got !== null && url.searchParams.get('state') === state;
				response.writeHead(ok ? 200 : 400, { 'content-type': 'text/html; charset=utf-8' });
				response.end(`<!doctype html><meta charset="utf-8"><title>PiCode</title><body style="font-family:system-ui;background:#0b1020;color:#e6e9f2;display:grid;place-items:center;height:100vh;margin:0"><p>${ok ? 'You are signed in. You can close this page and go back to PiCode.' : 'Sign-in did not finish. Go back to PiCode and try again.'}</p>`);
				if (url.searchParams.has('error') || (got !== null && !ok)) {
					clearTimeout(timer);
					reject(new Error(`sign-in was refused (${url.searchParams.get('error') ?? 'state'})`));
				} else if (ok) {
					clearTimeout(timer);
					resolve(got);
				}
			});
			openPage(authorizationUrl(cloud, client, redirect, state, challenge));
		});
		const tokens = await tokenRequest(cloud, client, { grant_type: 'authorization_code', code, redirect_uri: redirect, code_verifier: verifier });
		await secrets.store(secretKey(cloud), JSON.stringify(tokens));
	} finally {
		server.close();
	}
}

export async function signOut(cloud: NativeCloud, secrets: SecretStore): Promise<void> {
	await secrets.delete(secretKey(cloud));
}

export async function isSignedIn(cloud: NativeCloud, secrets: SecretStore): Promise<boolean> {
	return (await secrets.get(secretKey(cloud))) !== undefined;
}

/** A token that works now, renewed when it is about to run out. */
export async function accessToken(cloud: NativeCloud, client: NativeClient, secrets: SecretStore): Promise<string> {
	const saved = await secrets.get(secretKey(cloud));
	if (saved === undefined) {
		throw new Error('sign in first');
	}
	const tokens = JSON.parse(saved) as Tokens;
	if (tokens.expires - Date.now() > 60000) {
		return tokens.access;
	}
	if (!tokens.refresh) {
		throw new Error('sign in again');
	}
	const renewed = await tokenRequest(cloud, client, { grant_type: 'refresh_token', refresh_token: tokens.refresh });
	await secrets.store(secretKey(cloud), JSON.stringify(renewed));
	return renewed.access;
}

async function call<T>(token: string, url: string, init: RequestInit = {}): Promise<T> {
	const response = await fetch(url, { ...init, headers: { authorization: `Bearer ${token}`, ...(init.body ? { 'content-type': 'application/json' } : {}), ...init.headers }, signal: AbortSignal.timeout(30000) });
	if (!response.ok) {
		throw new Error(response.status === 401 ? 'sign in again' : `the service answered ${response.status}`);
	}
	return (response.status === 204 ? undefined : await response.json()) as T;
}

async function bytes(token: string | undefined, url: string, limit: number): Promise<Uint8Array | undefined> {
	const response = await fetch(url, { headers: token ? { authorization: `Bearer ${token}` } : {}, signal: AbortSignal.timeout(60000) });
	if (!response.ok || Number(response.headers.get('content-length') ?? '0') > limit) {
		await response.body?.cancel();
		return undefined;
	}
	const data = new Uint8Array(await response.arrayBuffer());
	return data.byteLength > limit ? undefined : data;
}

/** A name safe to save on this computer. */
export function safeName(name: string): string {
	const clean = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, '').slice(0, 120);
	return clean.length > 0 ? clean : 'file';
}

function saveTo(folder: string, name: string, data: Uint8Array): string {
	fs.mkdirSync(folder, { recursive: true });
	const file = path.join(folder, safeName(name));
	fs.writeFileSync(file, data);
	return file;
}

/* ------------------------------ OneDrive ------------------------------ */

const GRAPH = 'https://graph.microsoft.com/v1.0/me/drive';
/** Files bigger than this are not downloaded into the message. */
export const DOWNLOAD_BYTES = 50 * 1024 * 1024;

interface DriveItem {
	id: string;
	name: string;
	size?: number;
	lastModifiedDateTime?: string;
	folder?: unknown;
	file?: { mimeType?: string };
}

export function oneDriveEntries(items: readonly DriveItem[]): CloudEntry[] {
	return items
		.filter(item => typeof item.id === 'string' && typeof item.name === 'string')
		.map(item => ({
			id: item.id,
			name: item.name,
			folder: item.folder !== undefined,
			path: item.id,
			...(item.lastModifiedDateTime ? { modified: item.lastModifiedDateTime } : {}),
			...(typeof item.size === 'number' && item.folder === undefined ? { size: item.size } : {}),
		}))
		.sort((a, b) => Number(b.folder) - Number(a.folder) || a.name.localeCompare(b.name));
}

export async function oneDriveList(token: string, request: CloudRequest): Promise<CloudEntry[]> {
	const query = request.query?.trim();
	const select = '$select=id,name,size,lastModifiedDateTime,folder,file&$top=200';
	const url = query
		? `${GRAPH}/root/search(q='${encodeURIComponent(query.replace(/'/g, `''`))}')?${select}`
		: request.folder
			? `${GRAPH}/items/${encodeURIComponent(request.folder)}/children?${select}`
			: `${GRAPH}/root/children?${select}`;
	return oneDriveEntries((await call<{ value: DriveItem[] }>(token, url)).value ?? []);
}

const TEXT_TYPES = /\.(txt|md|csv|json|ya?ml|xml|html?|css|js|ts|py|log|ini|toml|sh)$/i;

export async function oneDrivePreview(token: string, entry: CloudEntry): Promise<CloudPreview> {
	const type = imageTypeOf(entry.name);
	if (type !== undefined) {
		const thumbnail = await bytes(token, `${GRAPH}/items/${encodeURIComponent(entry.id)}/thumbnails/0/large/content`, PREVIEW_IMAGE_BYTES).catch(() => undefined);
		return thumbnail ? { kind: 'image', dataUrl: `data:image/jpeg;base64,${Buffer.from(thumbnail).toString('base64')}` } : { kind: 'none' };
	}
	if (TEXT_TYPES.test(entry.name) && (entry.size ?? 0) <= 256 * 1024) {
		const data = await bytes(token, `${GRAPH}/items/${encodeURIComponent(entry.id)}/content`, 256 * 1024);
		if (data) {
			const text = Buffer.from(data).toString('utf8');
			return { kind: 'text', text: text.slice(0, 4000), more: text.length > 4000 };
		}
	}
	return { kind: 'none' };
}

/** Saves a OneDrive file to `folder` and returns where; nothing for folders or files too big to bring. */
export async function oneDriveDownload(token: string, entry: CloudEntry, folder: string): Promise<string | undefined> {
	if (entry.folder || (entry.size ?? 0) > DOWNLOAD_BYTES) {
		return undefined;
	}
	const data = await bytes(token, `${GRAPH}/items/${encodeURIComponent(entry.id)}/content`, DOWNLOAD_BYTES);
	return data ? saveTo(folder, entry.name, data) : undefined;
}

/* ---------------------------- Google Photos ---------------------------- */

const PICKER = 'https://photospicker.googleapis.com/v1';

interface PickedItem {
	id: string;
	mediaFile?: { baseUrl?: string; mimeType?: string; filename?: string };
}

/** Seconds as Google writes them ("5s", "1.5s") to milliseconds, within sensible bounds. */
export function durationMs(value: unknown, fallback: number): number {
	const seconds = typeof value === 'string' ? Number.parseFloat(value) : Number.NaN;
	return Number.isFinite(seconds) ? Math.min(Math.max(seconds * 1000, 1000), 10000) : fallback;
}

/**
 * Opens Google's picker, waits until the person is done (up to the session's own time limit, at
 * most fifteen minutes), and saves the picked photos to `folder`. Videos come as their still frame.
 */
/**
 * The name a picked photo is saved under. Google sends sized photos as JPEG, so a HEIC from a
 * phone, or a video's still frame, gets `.jpg` so the chat reads it as the image it is.
 */
export function pickedName(name: string, data: Uint8Array): string {
	const jpeg = data[0] === 0xff && data[1] === 0xd8;
	if (!jpeg || /\.jpe?g$/i.test(name)) {
		return name;
	}
	return `${name.replace(/\.[^.]+$/, '')}.jpg`;
}

export async function pickPhotos(getToken: () => Promise<string>, folder: string, openPage: (url: string) => void, signal?: AbortSignal): Promise<string[]> {
	const token = await getToken();
	const session = await call<{ id: string; pickerUri: string; pollingConfig?: { pollInterval?: string; timeoutIn?: string } }>(token, `${PICKER}/sessions`, { method: 'POST', body: '{}' });
	try {
		openPage(`${session.pickerUri.replace(/\/$/, '')}/autoclose`);
		const interval = durationMs(session.pollingConfig?.pollInterval, 3000);
		const seconds = Number.parseFloat(session.pollingConfig?.timeoutIn ?? '');
		const deadline = Date.now() + Math.min(Number.isFinite(seconds) ? seconds * 1000 : 900000, 900000);
		for (; ;) {
			if (signal?.aborted) {
				return [];
			}
			await new Promise(resolve => setTimeout(resolve, interval));
			if (Date.now() > deadline) {
				return [];
			}
			// Picking can take minutes: a fresh token each time, and a dropped connection just waits for the next try.
			const state = await getToken()
				.then(fresh => call<{ mediaItemsSet?: boolean }>(fresh, `${PICKER}/sessions/${encodeURIComponent(session.id)}`))
				.catch((error: Error) => {
					if (error.message === 'sign in again') {
						throw error;
					}
					return undefined;
				});
			if (state?.mediaItemsSet) {
				break;
			}
		}
		const files: string[] = [];
		const current = await getToken();
		let page: string | undefined;
		do {
			const list = await call<{ mediaItems?: PickedItem[]; nextPageToken?: string }>(current, `${PICKER}/mediaItems?sessionId=${encodeURIComponent(session.id)}&pageSize=100${page ? `&pageToken=${encodeURIComponent(page)}` : ''}`);
			for (const item of list.mediaItems ?? []) {
				const file = item.mediaFile;
				if (!file?.baseUrl) {
					continue;
				}
				const data = await bytes(current, `${file.baseUrl}=w2048-h2048`, DOWNLOAD_BYTES);
				if (data) {
					files.push(saveTo(folder, pickedName(file.filename ?? `${item.id}.jpg`, data), data));
				}
			}
			page = list.nextPageToken;
		} while (page);
		return files;
	} finally {
		await getToken().then(fresh => call(fresh, `${PICKER}/sessions/${encodeURIComponent(session.id)}`, { method: 'DELETE' })).catch(() => undefined);
	}
}
