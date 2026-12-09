/*---------------------------------------------------------------------------------------------
 * Copyright (c) PiCode. All rights reserved. Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

import { OnboardingSyncChannelDriver } from './picodeOnboardingSyncDriver.js';
import type { OnboardingSyncSession } from './picodeOnboardingSyncBridge.js';

interface Channel { call<T = unknown>(command: string, args?: unknown): Promise<T>; }
export interface SyncSessionDependencies {
	verifyAccount(signal: AbortSignal): Promise<{ uid: string; token: string; authenticationProviderId: string }>;
	openWindow(signal: AbortSignal): Promise<{ dispose(): Promise<void>; signal?: AbortSignal }>;
	channels(signal: AbortSignal): Promise<{ sync: Channel; auto: Channel; account: Channel }>;
	bindAccount?(uid: string): Promise<void>;
	readonly syncHomePath: string;
}

/** Prepare only the authenticated engine. Merge and apply remain explicit user operations. */
export async function createOnboardingSyncSession(deps: SyncSessionDependencies, signal: AbortSignal): Promise<OnboardingSyncSession> {
	signal.throwIfAborted();
	const account = await deps.verifyAccount(signal);
	signal.throwIfAborted();
	const window = await deps.openWindow(signal);
	const lifetime = new AbortController();
	const stopLifetime = (): void => lifetime.abort();
	if (signal.aborted || window.signal?.aborted) { lifetime.abort(); }
	signal.addEventListener('abort', stopLifetime, { once: true });
	window.signal?.addEventListener('abort', stopLifetime, { once: true });
	const sessionSignal = lifetime.signal;
	let accountChannel: Channel | undefined;
	let accountSet = false;
	let activeTask: string | undefined;
	let stopTask: Promise<void> | undefined;
	let syncChannel: Channel | undefined;
	const stop = (): Promise<void> => {
		if (!stopTask && activeTask && syncChannel) {
			stopTask = syncChannel.call('manualSync/stop', [activeTask]).then(() => undefined);
		}
		return stopTask ?? Promise.resolve();
	};
	const abort = (): void => { void stop().catch(() => undefined); };
	sessionSignal.addEventListener('abort', abort, { once: true });
	let disposed = false;
	const dispose = async (): Promise<void> => {
		if (disposed) { return; }
		disposed = true;
		sessionSignal.removeEventListener('abort', abort);
		signal.removeEventListener('abort', stopLifetime);
		window.signal?.removeEventListener('abort', stopLifetime);
		try {
			await stop();
			if (accountSet && accountChannel) {
				const current = await accountChannel.call<{ accountId?: string; token?: string; authenticationProviderId?: string } | undefined>('_getInitialData');
				if (current?.accountId === account.uid && current.token === account.token && current.authenticationProviderId === account.authenticationProviderId) {
					await accountChannel.call('updateAccount', undefined);
				}
			}
		}
		finally { await window.dispose(); }
	};
	try {
		sessionSignal.throwIfAborted();
		const channels = await deps.channels(sessionSignal);
		syncChannel = channels.sync;
		accountChannel = channels.account;
		sessionSignal.throwIfAborted();
		if (await accountChannel.call('_getInitialData')) { throw new Error('Another sync account is active'); }
		sessionSignal.throwIfAborted();
		await accountChannel.call('updateAccount', { accountId: account.uid, token: account.token, authenticationProviderId: account.authenticationProviderId });
		accountSet = true;
		sessionSignal.throwIfAborted();
		const driver = new OnboardingSyncChannelDriver(channels.sync, channels.auto, deps.syncHomePath);
		return { plan: 'pro', dispose, signal: sessionSignal, driver: {
			async create() {
				sessionSignal.throwIfAborted();
				activeTask = await driver.create();
				if (sessionSignal.aborted) { await stop(); sessionSignal.throwIfAborted(); }
				return activeTask;
			},
			async merge(task) { sessionSignal.throwIfAborted(); await driver.merge(task); sessionSignal.throwIfAborted(); },
			async apply(task) { sessionSignal.throwIfAborted(); await driver.apply(task); activeTask = undefined; },
			async stop() { await stop(); activeTask = undefined; },
			async turnOn() { sessionSignal.throwIfAborted(); await deps.bindAccount?.(account.uid); sessionSignal.throwIfAborted(); await driver.turnOn(); },
			conflicts: () => driver.conflicts(), describe: () => driver.describe(),
			async accept(id, side) { sessionSignal.throwIfAborted(); await driver.accept(id, side); },
		} };
	} catch (error) {
		await dispose().catch(() => undefined);
		throw error;
	}
}
