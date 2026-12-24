/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Google sign-ins, encrypted on disk (docs/GOOGLE-VERIFICATION.md). The agent keeps every sign-in in
 * `mcp-auth.json` as plain text and other parts of it read that file, so Google's go to their own
 * encrypted file, `plugin-auth.json`. The key lives in the editor's secret storage.
 */

import * as crypto from 'node:crypto';

export const VAULT_FILE = 'plugin-auth.json';

/** What the agent's credential store asks of the file behind it. */
export interface VaultBackend {
	withLock<T>(fn: (current: string | undefined) => { result: T; next?: string }): T;
}

interface ServerStore {
	load(): unknown;
	save(state: unknown): void;
	withRefreshLock<T>(fn: () => Promise<T>): Promise<T>;
}

export interface CredentialStore {
	forServer(name: string, url: string): ServerStore;
	tokens(name: string, url: string): unknown;
	remove(name: string, url: string): boolean;
}

/**
 * The store the agent is given. `encrypted` and `routed` take everything they use as arguments, because
 * the sign-in child process runs their source (`toString`).
 *
 * A file that cannot be opened with this key reads as empty, and the person signs in again. What it
 * held is kept beside the new content, never overwritten.
 */
export function encrypted(nodeCrypto: typeof crypto, key: Buffer, file: VaultBackend): VaultBackend {
	const open = (text: string | undefined): string | undefined => {
		try {
			const data = Buffer.from((JSON.parse(text ?? '') as { vault: string }).vault, 'base64');
			const cipher = nodeCrypto.createDecipheriv('aes-256-gcm', key, data.subarray(0, 12), { authTagLength: 16 });
			cipher.setAuthTag(data.subarray(12, 28));
			return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString('utf8');
		} catch {
			return undefined;
		}
	};
	const seal = (text: string): string => {
		const iv = nodeCrypto.randomBytes(12);
		const cipher = nodeCrypto.createCipheriv('aes-256-gcm', key, iv);
		const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
		return JSON.stringify({ vault: Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64') });
	};
	return {
		withLock: fn => file.withLock(current => {
			const text = open(current);
			const { result, next } = fn(text);
			if (next === undefined) {
				return { result };
			}
			let old: { vault?: string; stale?: string } = {};
			try { old = JSON.parse(current ?? '{}'); } catch { /* not a vault */ }
			const stale = text === undefined ? old.vault ?? old.stale : old.stale;
			return { result, next: stale === undefined ? seal(next) : JSON.stringify({ ...JSON.parse(seal(next)), stale }) };
		}),
	};
}

/** Private servers use `vault`; every other one stays where it always was. */
export function routed(vault: CredentialStore, plain: CredentialStore, isPrivate: (url: string) => boolean): CredentialStore {
	return {
		forServer(name, url) {
			if (!isPrivate(url)) {
				return plain.forServer(name, url);
			}
			const safe = vault.forServer(name, url);
			return {
				load() {
					let state = safe.load();
					if (state === undefined) {
						// A sign-in made before this file existed moves here.
						state = plain.forServer(name, url).load();
						if (state === undefined) {
							return undefined;
						}
						try {
							safe.save(state);
						} catch {
							return state;
						}
					}
					// No plain copy stays, also after a move that was cut short.
					plain.remove(name, url);
					return state;
				},
				save: state => safe.save(state),
				withRefreshLock: fn => safe.withRefreshLock(fn),
			};
		},
		tokens(name, url) {
			return isPrivate(url) ? vault.tokens(name, url) ?? plain.tokens(name, url) : plain.tokens(name, url);
		},
		remove(name, url) {
			const safe = isPrivate(url) && vault.remove(name, url);
			return plain.remove(name, url) || safe;
		},
	};
}

/** Without a key nothing private is written: signing in fails instead of leaving plain text. */
export function noVault(): CredentialStore {
	const refuse = (): never => { throw new Error('This computer could not protect the sign-in, so it was not saved.'); };
	return {
		forServer: () => ({ load: () => undefined, save: refuse, withRefreshLock: fn => fn() }),
		tokens: () => undefined,
		remove: () => false,
	};
}

/** A store made on first use, as the agent makes its own: by then the profile is pinned. */
export function lazy(make: () => CredentialStore): CredentialStore {
	let store: CredentialStore | undefined;
	const get = () => store ??= make();
	return {
		forServer: (name, url) => get().forServer(name, url),
		tokens: (name, url) => get().tokens(name, url),
		remove: (name, url) => get().remove(name, url),
	};
}

/** The key as the editor keeps it, made the first time. */
export async function vaultKey(secrets: { get(key: string): PromiseLike<string | undefined>; store(key: string, value: string): PromiseLike<void> }): Promise<string> {
	const name = 'picode.tokenVaultKey';
	if (!await secrets.get(name)) {
		await secrets.store(name, crypto.randomBytes(32).toString('base64'));
	}
	// Read back: of two windows starting at once, both use the one that stayed.
	return (await secrets.get(name))!;
}

let shared: Promise<string | undefined> = Promise.resolve(undefined);
let profile: (() => string) | undefined;

/** Set once at start-up; the chat's session asks for both when it is built. */
export function useVaultKey(key: Promise<string | undefined>, internalProfile: () => string): void {
	shared = key;
	profile = internalProfile;
}

/** PiCode's own profile: the only one whose sign-ins are touched. */
export function vaultProfile(): string | undefined {
	return profile?.();
}

export function sharedVaultKey(): Promise<string | undefined> {
	return shared;
}
