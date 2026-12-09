/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved. Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

interface ResponseLike { readonly ok: boolean; json(): Promise<unknown> }
export interface OnboardingSyncAccountOptions {
	readonly readUid: () => string | undefined;
	readonly readEncryptedRefreshToken: () => string | undefined;
	readonly decrypt: (encrypted: string) => Promise<string>;
	/** Atomically replace only if uid and encrypted token still match, respecting cancellation. */
	readonly saveRotatedRefreshToken: (uid: string, previousEncrypted: string, newToken: string, signal: AbortSignal) => Promise<boolean>;
	readonly firebaseApiKey: string | undefined;
	readonly syncStoreUrl: string | undefined;
	readonly clientVersion: string;
	readonly fetch: (url: string, init: RequestInit) => Promise<ResponseLike>;
	readonly signal?: AbortSignal;
	readonly timeoutMs?: number;
}

/** Authorizes the current account in the main process; no credential is returned to the page. */
export async function authorizeSyncAccount(options: OnboardingSyncAccountOptions): Promise<{ uid: string; token: string; authenticationProviderId: 'picode' } | undefined> {
	const controller = new AbortController();
	const onAbort = () => controller.abort();
	options.signal?.addEventListener('abort', onAbort, { once: true });
	if (options.signal?.aborted) { controller.abort(); }
	const timeout = setTimeout(onAbort, Math.max(1, options.timeoutMs ?? 15_000));
	const cancelled = new Promise<undefined>(resolve => {
		if (controller.signal.aborted) { resolve(undefined); }
		else { controller.signal.addEventListener('abort', () => resolve(undefined), { once: true }); }
	});
	try {
		return await Promise.race([cancelled, (async () => {
			const uid = options.readUid();
			const encrypted = options.readEncryptedRefreshToken();
			if (controller.signal.aborted || !uid || !encrypted || !options.firebaseApiKey || !options.syncStoreUrl) { return undefined; }
			const store = new URL(options.syncStoreUrl);
			if (store.protocol !== 'https:' || store.username || store.password || store.search || store.hash) { return undefined; }
			const refresh = await options.decrypt(encrypted);
			if (!refresh || controller.signal.aborted || options.readUid() !== uid || options.readEncryptedRefreshToken() !== encrypted) { return undefined; }
			const response = await options.fetch(`https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(options.firebaseApiKey)}`, {
				method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
				body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh }), signal: controller.signal,
			});
			if (!response.ok || controller.signal.aborted) { return undefined; }
			const body = await response.json() as { id_token?: unknown; refresh_token?: unknown; user_id?: unknown };
			if (controller.signal.aborted || typeof body.id_token !== 'string' || !body.id_token || typeof body.refresh_token !== 'string' || !body.refresh_token || body.user_id !== uid || options.readUid() !== uid || options.readEncryptedRefreshToken() !== encrypted) { return undefined; }
			const rotated = body.refresh_token !== refresh;
			if (rotated && !await options.saveRotatedRefreshToken(uid, encrypted, body.refresh_token, controller.signal)) { return undefined; }
			const expectedEncrypted = options.readEncryptedRefreshToken();
			if (controller.signal.aborted || options.readUid() !== uid || !expectedEncrypted || (rotated ? expectedEncrypted === encrypted : expectedEncrypted !== encrypted)) { return undefined; }
			const account = await options.fetch(`${store.toString().replace(/\/$/, '')}/v1/account`, {
				method: 'GET', signal: controller.signal,
				headers: { Authorization: `Bearer ${body.id_token}`, 'X-Account-Type': 'picode', 'X-Client-Name': 'picode', 'X-Client-Version': options.clientVersion },
			});
			if (!account.ok || controller.signal.aborted) { return undefined; }
			const accountBody = await account.json() as { plan?: unknown };
			if (controller.signal.aborted || options.readUid() !== uid || options.readEncryptedRefreshToken() !== expectedEncrypted || accountBody.plan !== 'pro') { return undefined; }
			return { uid, token: body.id_token, authenticationProviderId: 'picode' as const };
		})().catch(() => undefined)]);
	} finally {
		clearTimeout(timeout);
		options.signal?.removeEventListener('abort', onAbort);
	}
}
