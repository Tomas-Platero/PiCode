/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { unref } from './unref.js';
import type { BridgeChildConfig, ChildCall, ChildMessage, ChildResult, ControllerMessage } from './childProtocol.js';
import type { IssuesCall, MobileConnectorsSnapshot } from './connectors.js';
import type { HostAction } from './protocol.js';
import type { MobileSharedSettings } from './sharedSettings.js';
import type { MobileTasksSnapshot } from './tasks.js';
import type { TunnelStatus } from './tunnel.js';
import type { MobileWorkspacesSnapshot } from './workspaces.js';
import type { EditorChatCall } from './editorChat.js';

export type BridgeState =
	| { readonly kind: 'off' }
	| { readonly kind: 'starting' }
	| { readonly kind: 'running'; readonly port: number; readonly fingerprint: string; readonly tunnel?: TunnelStatus }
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
	/** The last thing the child said about the away-from-home tunnel; forgotten when the process changes. */
	private tunnelStatus: TunnelStatus | undefined;
	private current: { readonly handle: BridgeChildHandle; readonly timer: ReturnType<typeof setTimeout> } | undefined;
	private config: BridgeChildConfig | undefined;
	private crashes: number[] = [];
	private readonly listeners = new Set<(state: BridgeState) => void>();
	private readonly deviceListeners = new Set<() => void>();
	private readonly sessionListeners = new Set<() => void>();
	private hostActionHandler: ((action: HostAction) => Promise<boolean>) | undefined;
	private editorPromptHandler: ((file: string, message: string) => Promise<boolean>) | undefined;
	private editorPlanHandler: ((file: string, on: boolean) => Promise<boolean>) | undefined;
	private editorChatHandler: ((file: string, call: EditorChatCall) => Promise<unknown>) | undefined;
	private issuesHandler: ((call: IssuesCall) => Promise<unknown>) | undefined;
	private held: readonly string[] = [];
	private readonly pending = new Map<string, { readonly resolve: (result: ChildResult) => void; readonly reject: (error: Error) => void; readonly timer: ReturnType<typeof setTimeout> }>();
	private nextRequest = 1;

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

	/** A phone paired, connected, disconnected or was revoked. */
	/** Be told when a phone session starts, changes or ends. */
	onSessionsChanged(listener: () => void): () => void {
		this.sessionListeners.add(listener);
		return () => this.sessionListeners.delete(listener);
	}

	/** Who does what the phone asks PiCode to do. One handler: without it, or if it fails, the answer is no. */
	onHostAction(handler: (action: HostAction) => Promise<boolean>): void {
		this.hostActionHandler = handler;
	}

	/** Who puts a message written on the phone into the PiCode chat that owns its conversation. */
	onEditorPrompt(handler: (file: string, message: string) => Promise<boolean>): void {
		this.editorPromptHandler = handler;
	}

	/** Who toggles plan mode in the PiCode chat that owns a conversation. */
	onEditorPlan(handler: (file: string, on: boolean) => Promise<boolean>): void {
		this.editorPlanHandler = handler;
	}

	/** Asks the PiCode chat that owns a conversation to rename itself or for its usage; `undefined` when none has it. */
	onEditorChat(handler: (file: string, call: EditorChatCall) => Promise<unknown>): void {
		this.editorChatHandler = handler;
	}

	/** Who reads GitHub and Jira issues for the phone: a PiCode window. */
	onIssuesRequest(handler: (call: IssuesCall) => Promise<unknown>): void {
		this.issuesHandler = handler;
	}

	/** The conversations a chat in PiCode has open. Kept, and sent again to every bridge process that starts. */
	setHeld(files: readonly string[]): void {
		this.held = [...files];
		this.current?.handle.send({ type: 'held', files: this.held });
	}

	/** Shared Remote Mobile settings changed: keep them for the next start and update the running child without a restart. */
	updateSharedSettings(settings: MobileSharedSettings): void {
		if (this.config !== undefined) {
			this.config = { ...this.config, shared: settings };
		}
		this.current?.handle.send({ type: 'shared_settings', settings });
	}

	/** PiCode switched workspace/project: keep the new roots for the next start and tell the running child without a restart. */
	updateWorkspaces(workspaces: MobileWorkspacesSnapshot, roots: readonly string[]): void {
		if (this.config !== undefined) {
			this.config = { ...this.config, roots: [...roots], workspaces };
		}
		this.current?.handle.send({ type: 'workspaces', workspaces, roots: [...roots] });
	}

	/** The tasks list changed: keep it for the next start and tell the running child without a restart. */
	updateTasks(tasks: MobileTasksSnapshot): void {
		if (this.config !== undefined) {
			this.config = { ...this.config, tasks };
		}
		this.current?.handle.send({ type: 'tasks', tasks });
	}

	/** The connectors changed: keep them for the next start and tell the running child without a restart. */
	updateConnectors(connectors: MobileConnectorsSnapshot): void {
		if (this.config !== undefined) {
			this.config = { ...this.config, connectors };
		}
		this.current?.handle.send({ type: 'connectors', connectors });
	}

	onDevicesChanged(listener: () => void): () => void {
		this.deviceListeners.add(listener);
		return () => this.deviceListeners.delete(listener);
	}

	/** Ask the running bridge something. Rejects if it is not running, fails, or does not answer in time. */
	request(call: ChildCall, timeoutMs = 10_000): Promise<ChildResult> {
		const running = this.current;
		if (running === undefined || this._state.kind !== 'running') {
			return Promise.reject(new Error('The bridge is not running.'));
		}
		return new Promise((resolve, reject) => {
			const id = `r${this.nextRequest++}`;
			const timer = setTimeout(() => {
				this.pending.delete(id);
				reject(new Error('The bridge did not answer in time.'));
			}, timeoutMs);
			unref(timer);
			this.pending.set(id, { resolve, reject, timer });
			running.handle.send({ type: 'request', id, call });
		});
	}

	private settleAll(reason: string): void {
		for (const [id, entry] of this.pending) {
			clearTimeout(entry.timer);
			entry.reject(new Error(reason));
			this.pending.delete(id);
		}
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
		this.tunnelStatus = undefined;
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
					if (message.type === 'reply') {
						const entry = this.pending.get(message.id);
						if (entry !== undefined) {
							this.pending.delete(message.id);
							clearTimeout(entry.timer);
							if (message.ok) {
								entry.resolve(message.result);
							} else {
								entry.reject(new Error(message.error));
							}
						}
					} else if (message.type === 'devices_changed') {
						for (const listener of this.deviceListeners) {
							listener();
						}
					} else if (message.type === 'host_action') {
						const answering = handle;
						const answer = (handled: boolean) => { if (mine()) { answering?.send({ type: 'host_action_result', id: message.id, handled }); } };
						const handler = this.hostActionHandler;
						if (handler === undefined) {
							answer(false);
						} else {
							handler(message.action).then(answer, () => answer(false));
						}
					} else if (message.type === 'issues_request') {
						const answering = handle;
						const reply = (result: unknown) => { if (mine()) { answering?.send({ type: 'issues_result', id: message.id, result }); } };
						const handler = this.issuesHandler;
						if (handler === undefined) {
							reply({ state: 'noWindow' });
						} else {
							handler(message.call).then(reply, () => reply({ state: 'offline' }));
						}
					} else if (message.type === 'editor_prompt') {
						const answering = handle;
						const reply = (ok: boolean) => { if (mine()) { answering?.send({ type: 'editor_prompt_result', id: message.id, ok }); } };
						const handler = this.editorPromptHandler;
						if (handler === undefined) {
							reply(false);
						} else {
							handler(message.file, message.message).then(reply, () => reply(false));
						}
					} else if (message.type === 'editor_plan') {
						const answering = handle;
						const reply = (ok: boolean) => { if (mine()) { answering?.send({ type: 'editor_plan_result', id: message.id, ok }); } };
						const handler = this.editorPlanHandler;
						if (handler === undefined) {
							reply(false);
						} else {
							handler(message.file, message.on).then(reply, () => reply(false));
						}
					} else if (message.type === 'editor_chat') {
						const answering = handle;
						const reply = (result: unknown) => { if (mine()) { answering?.send({ type: 'editor_chat_result', id: message.id, result }); } };
						const handler = this.editorChatHandler;
						if (handler === undefined) {
							reply(undefined);
						} else {
							handler(message.file, message.call).then(reply, () => reply(undefined));
						}
					} else if (message.type === 'sessions_changed') {
						for (const listener of this.sessionListeners) {
							listener();
						}
					} else if (message.type === 'listening') {
						clearTimeout(this.current!.timer);
						this.set({ kind: 'running', port: message.port, fingerprint: message.fingerprint, ...(this.tunnelStatus !== undefined ? { tunnel: this.tunnelStatus } : {}) });
					} else if (message.type === 'tunnel_state') {
						this.tunnelStatus = message.status;
						if (this._state.kind === 'running') {
							this.set({ ...this._state, tunnel: message.status });
						}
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
		this.tunnelStatus = undefined;
		this.current = { handle: started, timer };
		started.send({ type: 'start', config });
		if (this.held.length > 0) {
			started.send({ type: 'held', files: this.held });
		}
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
		if (state.kind !== 'running') {
			this.settleAll('The bridge is not running.');
		}
		for (const listener of this.listeners) {
			listener(state);
		}
	}
}
