/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved. Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

import type { OnboardingSync, OnboardingSyncDriver } from './picodeOnboardingSync.js';

type Conflict = { id: string; resource: string; profile: string; item: string | undefined };
export interface OnboardingSyncSession {
	readonly signal?: AbortSignal;
	/** Set only after the factory verifies the live account with the service. */
	readonly plan: string;
	readonly driver: OnboardingSyncDriver & { describe(): readonly Conflict[] };
	dispose(): Promise<void>;
}
type Result = { ok: true; conflicts?: readonly Conflict[] } | { ok: false; error: string; terminal: boolean };

/** A window-scoped transaction. The renderer cannot supply its own entitlement or driver. */
export class OnboardingSyncBridge {
	private session: OnboardingSyncSession | undefined;
	private sync: OnboardingSync | undefined;
	private ready = false;
	private closed = false;
	private applyFailed = false;
	private operation: Promise<Result> | undefined;
	private disposing: Promise<void> | undefined;
	private readonly abort = new AbortController();
	private readonly createSession: ((signal: AbortSignal) => Promise<OnboardingSyncSession>) | undefined;
	private readonly createSync: (driver: OnboardingSyncDriver) => OnboardingSync;
	private readonly report: ((error: unknown) => void) | undefined;
	constructor(createSession: ((signal: AbortSignal) => Promise<OnboardingSyncSession>) | undefined, createSync: (driver: OnboardingSyncDriver) => OnboardingSync, report?: (error: unknown) => void) {
		this.createSession = createSession;
		this.createSync = createSync;
		this.report = report;
	}

	private run(fn: () => Promise<Result>): Promise<Result> {
		if (this.closed || this.operation) { return Promise.resolve({ ok: false, error: 'Sync is unavailable or busy.', terminal: this.closed }); }
		const operation = fn().catch(async (error: unknown): Promise<Result> => {
			this.report?.(error);
			if (this.applyFailed) {
				this.closed = true;
				this.ready = false;
				await this.session?.dispose().catch(() => undefined);
				this.session = undefined;
				this.sync = undefined;
				return { ok: false, error: 'Sync could not be completed. Some settings may have changed.', terminal: true };
			}
			return this.closed
				? { ok: false, error: 'Sync could not be completed.', terminal: true }
				: { ok: false, error: 'Could not synchronize. Please try again.', terminal: false };
		});
		this.operation = operation;
		void operation.finally(() => { if (this.operation === operation) { this.operation = undefined; } });
		return operation;
	}

	start(): Promise<Result> {
		return this.run(async () => {
			if (!this.createSession || this.session) { return { ok: false, error: 'Sync is unavailable.', terminal: !this.createSession }; }
			const session = await this.createSession(this.abort.signal);
			this.session = session;
			const failed = (): void => { this.closed = true; this.abort.abort(); };
			if (session.signal?.aborted) { failed(); }
			else { session.signal?.addEventListener('abort', failed, { once: true, signal: this.abort.signal }); }
			if (this.closed || session.plan !== 'pro') {
				await session.dispose(); this.session = undefined;
				return { ok: false, error: 'A verified Pro account is required.', terminal: true };
			}
			const driver = session.driver;
			this.applyFailed = false;
			this.sync = this.createSync({
				create: () => driver.create(), merge: task => driver.merge(task), conflicts: () => driver.conflicts(),
				accept: (id, side) => driver.accept(id, side), stop: task => driver.stop(task), turnOn: () => driver.turnOn(),
				apply: async task => { this.applyFailed = true; await driver.apply(task); this.applyFailed = false; },
			});
			try {
				await this.sync.start();
				this.ready = true;
				return this.closed ? { ok: false, error: 'Sync was cancelled.', terminal: true } : { ok: true, conflicts: session.driver.describe() };
			} catch (error) {
				// A failed merge may also have failed to stop its task. Never start a second
				// transaction from this bridge when the previous task's state is unknown.
				this.closed = true;
				await session.dispose(); this.session = undefined; this.sync = undefined;
				throw error;
			}
		});
	}

	resolve(id: unknown, side: unknown): Promise<Result> {
		return this.run(async () => {
			if (!this.sync || !this.session || typeof id !== 'string' || (side !== 'local' && side !== 'remote')) { return { ok: false, error: 'Invalid conflict.', terminal: false }; }
			await this.sync.resolve(id, side);
			return { ok: true, conflicts: this.session.driver.describe() };
		});
	}

	finish(): Promise<Result> {
		return this.run(async () => {
			if (!this.sync || !this.session) { return { ok: false, error: 'Sync is unavailable.', terminal: true }; }
			await this.sync.finish();
			this.ready = false;
			this.closed = true;
			await this.session.dispose(); this.session = undefined; this.sync = undefined;
			return { ok: true };
		});
	}

	cancel(): Promise<Result> {
		return this.run(async () => {
			if (!this.sync || !this.session) { return { ok: false, error: 'Sync is unavailable.', terminal: true }; }
			try { await this.sync.cancel(); } catch (error) { this.closed = true; throw error; }
			this.ready = false;
			try { await this.session.dispose(); } catch (error) { this.closed = true; throw error; }
			this.session = undefined; this.sync = undefined;
			return { ok: true };
		});
	}

	dispose(): Promise<void> {
		if (this.disposing) { return this.disposing; }
		this.closed = true;
		this.abort.abort();
		this.disposing = (async () => {
			await this.operation;
			try { if (this.ready) { await this.sync?.cancel(); } }
			finally { await this.session?.dispose(); this.session = undefined; this.sync = undefined; this.ready = false; }
		})();
		return this.disposing;
	}
}
