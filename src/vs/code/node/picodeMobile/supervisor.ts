/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { unref } from './unref.js';
import type { BridgeChildConfig, ChildMessage, ControllerMessage } from './childProtocol.js';

export type BridgeState =
	| { readonly kind: 'off' }
	| { readonly kind: 'starting' }
	| { readonly kind: 'running'; readonly port: number; readonly fingerprint: string }
	| { readonly kind: 'error'; readonly reason: string };

/** One running bridge process, as far as the supervisor is concerned. */
export interface BridgeChildHandle {
	send(message: ControllerMessage): void;
	kill(): void;
}

export interface BridgeChildEvents {
	onMessage(message: ChildMessage): void;
	/** The process ended, however it ended. */
	onExit(code: number | null): void;
}

export type SpawnBridgeChild = (events: BridgeChildEvents) => BridgeChildHandle;

export interface SupervisorOptions {
	/** Unexpected exits tolerated inside `restartWindowMs` before giving up. */
	readonly maxRestarts?: number;
	readonly restartWindowMs?: number;
	/** How long a new process may take to report that it is listening. */
	readonly startTimeoutMs?: number;
	/** After asking it to stop, how long before it is killed. */
	readonly stopGraceMs?: number;
}

/**
 * Keeps at most one bridge process alive and says in what state it is. A configuration problem
 * (port busy, address gone) is reported as an error and not retried: retrying would not change it.
 * A crash is retried a few times, then reported. Never touches the network itself.
 */
export class BridgeSupervisor {

	private _state: BridgeState = { kind: 'off' };
	private current: { readonly handle: BridgeChildHandle; readonly timer: ReturnType<typeof setTimeout> } | undefined;
	private config: BridgeChildConfig | undefined;
	private crashes: number[] = [];
	private readonly listeners = new Set<(state: BridgeState) => void>();

	private readonly spawn: SpawnBridgeChild;
	private readonly options: SupervisorOptions;

	constructor(spawn: SpawnBridgeChild, options: SupervisorOptions = {}) {
		this.spawn = spawn;
		this.options = options;
	}

	get state(): BridgeState {
		return this._state;
	}

	onDidChange(listener: (state: BridgeState) => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	/** Start with this configuration; a running bridge with another one is restarted, with the same one left alone. */
	start(config: BridgeChildConfig): void {
		if (this.current !== undefined && this.config !== undefined && JSON.stringify(this.config) === JSON.stringify(config)) {
			return;
		}
		if (this.current !== undefined) {
			this.stop();
		}
		this.config = config;
		this.crashes = [];
		this.launch();
	}

	stop(): void {
		this.config = undefined;
		const running = this.current;
		this.current = undefined;
		if (running !== undefined) {
			clearTimeout(running.timer);
			running.handle.send({ type: 'stop' });
			const killer = setTimeout(() => running.handle.kill(), this.options.stopGraceMs ?? 5_000);
			unref(killer);
		}
		this.set({ kind: 'off' });
	}

	private launch(): void {
		const config = this.config;
		if (config === undefined) {
			return;
		}
		this.set({ kind: 'starting' });
		let handle: BridgeChildHandle | undefined;
		const mine = () => this.current !== undefined && this.current.handle === handle;
		try {
			handle = this.spawn({
				onMessage: message => {
					if (!mine()) {
						return;
					}
					if (message.type === 'listening') {
						clearTimeout(this.current!.timer);
						this.set({ kind: 'running', port: message.port, fingerprint: message.fingerprint });
					} else if (message.type === 'failed') {
						this.fail(message.reason);
					}
				},
				onExit: () => {
					if (mine()) {
						this.crashed();
					}
				},
			});
		} catch (error) {
			this.fail(error instanceof Error ? error.message : String(error));
			return;
		}
		const started = handle;
		const timer = setTimeout(() => {
			if (this.current?.handle === started) {
				this.fail('The bridge did not start in time.');
			}
		}, this.options.startTimeoutMs ?? 15_000);
		unref(timer);
		this.current = { handle: started, timer };
		started.send({ type: 'start', config });
	}

	/** Give up on this process: report the reason and make sure it is gone. */
	private fail(reason: string): void {
		const running = this.current;
		this.current = undefined;
		this.config = undefined;
		if (running !== undefined) {
			clearTimeout(running.timer);
			running.handle.kill();
		}
		this.set({ kind: 'error', reason });
	}

	private crashed(): void {
		const running = this.current;
		this.current = undefined;
		if (running !== undefined) {
			clearTimeout(running.timer);
		}
		const now = Date.now();
		const windowMs = this.options.restartWindowMs ?? 60_000;
		this.crashes = this.crashes.filter(at => now - at < windowMs);
		this.crashes.push(now);
		if (this.crashes.length > (this.options.maxRestarts ?? 3)) {
			this.config = undefined;
			this.set({ kind: 'error', reason: 'The bridge stopped several times in a row.' });
			return;
		}
		this.launch();
	}

	private set(state: BridgeState): void {
		this._state = state;
		for (const listener of this.listeners) {
			listener(state);
		}
	}
}
