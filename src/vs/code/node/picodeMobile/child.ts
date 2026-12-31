/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { join } from 'node:path';
import { AuthService, DeviceStore } from './auth.js';
import { type BridgeChildConfig, type ChildCall, type ChildMessage, type ChildResult, type ControllerMessage, parseControllerMessage, startConfigProblem } from './childProtocol.js';
import { emptyConnectors, type IssuesCall, type MobileConnectorsSnapshot, parseConnectorsSnapshot } from './connectors.js';
import { DeviceActivity } from './deviceActivity.js';
import { enhanceDraft } from './enhance.js';
import { piLaunchSpec, sessionsDirOf } from './launch.js';
import { buildPairingUri, buildTunnelPairingUri } from './pairingUri.js';
import { planModeFlagDir, writePlanModeExtension } from './planModeExtension.js';
import type { HostAction } from './protocol.js';
import { startBridgeServer, type BridgeServer } from './server.js';
import type { BridgeSession } from './session.js';
import { SessionManager } from './sessionManager.js';
import { DEFAULT_SHARED_SETTINGS, normalizeSharedSettings, type MobileSharedSettings } from './sharedSettings.js';
import { BridgeTaskTracker, mergeTaskBoards } from './bridgeTasks.js';
import { emptyTasks, taskDetailOfEntry, tasksForSession, type MobileTasksSnapshot } from './tasks.js';
import { loadOrCreateTlsIdentity, type TlsIdentity } from './tls.js';
import { createTranscriber } from './transcribe.js';
import { currentWorkspaceFolders, emptyWorkspaces, readMobileWorkspaces, type MobileWorkspacesSnapshot } from './workspaces.js';
import { startAwayTunnel, type AwayTunnel } from './tunnel.js';
import { unref } from './unref.js';

/** The two ends of the child's IPC channel, so tests do not need a real process. */
export interface ChildChannel {
	send(message: ChildMessage): void;
	onMessage(listener: (message: unknown) => void): void;
	/** The controller went away: stop everything. */
	onDisconnect(listener: () => void): void;
}

/** What the child can have replaced in tests (the away-from-home tunnel would reach the internet). */
export interface BridgeChildDeps {
	readonly startTunnel?: typeof startAwayTunnel;
}

/**
 * The bridge as a child process: wait for one `start`, serve until `stop` or until the controller
 * disappears, then close the phones politely and let pi finish, then calls `exit`.
 */
export function runBridgeChild(channel: ChildChannel, exit: () => void, deps: BridgeChildDeps = {}): void {
	let server: BridgeServer | undefined;
	let plainServer: BridgeServer | undefined;
	let tunnel: AwayTunnel | undefined;
	let tunnelOn = false;
	let tunnelHost: string | undefined;
	let manager: SessionManager | undefined;
	let auth: AuthService | undefined;
	let activity: DeviceActivity | undefined;
	let identity: TlsIdentity | undefined;
	let host = '';
	let flusher: ReturnType<typeof setInterval> | undefined;
	let heldFiles: readonly string[] = [];
	let sharedSettings: MobileSharedSettings = DEFAULT_SHARED_SETTINGS;
	let workspaces: MobileWorkspacesSnapshot = emptyWorkspaces();
	let tasks: MobileTasksSnapshot = emptyTasks();
	let connectors: MobileConnectorsSnapshot = emptyConnectors();
	const issueRequests = new Map<string, (result: unknown) => void>();
	let nextIssueRequest = 1;
	const hostActions = new Map<string, (handled: boolean) => void>();
	let nextHostAction = 1;
	const editorPrompts = new Map<string, (ok: boolean) => void>();
	let nextEditorPrompt = 1;
	const editorPlans = new Map<string, (ok: boolean) => void>();
	let nextEditorPlan = 1;
	const editorChats = new Map<string, (result: unknown) => void>();
	let nextEditorChat = 1;
	let stopWatchingSessions: (() => void) | undefined;
	let starting = false;
	let stopping = false;

	const shutdown = async () => {
		if (stopping) {
			return;
		}
		stopping = true;
		try {
			if (flusher !== undefined) {
				clearInterval(flusher);
			}
			activity?.flush();
			stopWatchingSessions?.();
			await tunnel?.close().catch(() => undefined);
			tunnel = undefined;
			await plainServer?.close().catch(() => undefined);
			plainServer = undefined;
			await server?.close(); // tells the phones first
			manager?.closeAll();
		} finally {
			exit();
		}
	};

	const start = async (config: BridgeChildConfig) => {
		starting = true;
		try {
			const problem = startConfigProblem(config);
			if (problem !== undefined) {
				throw new Error(problem);
			}
			const store = new DeviceStore(join(config.stateDir, 'devices.json'));
			sharedSettings = normalizeSharedSettings(config.shared ?? DEFAULT_SHARED_SETTINGS);
			identity = await loadOrCreateTlsIdentity(config.stateDir);
			host = config.host;
			activity = new DeviceActivity(join(config.stateDir, 'lastseen.json'));
			const watched = activity;
			flusher = setInterval(() => watched.flush(), 30_000);
			unref(flusher);
			const planExtensionPath = writePlanModeExtension(config.stateDir);
			const flagDir = planModeFlagDir(config.stateDir);
			workspaces = config.workspaces ?? readMobileWorkspaces(config.stateDir);
			tasks = config.tasks ?? emptyTasks();
			connectors = parseConnectorsSnapshot(config.connectors);
			const bridgeTasks = new BridgeTaskTracker();
			manager = new SessionManager({
				allowedRoots: [...config.roots],
				sessionsDir: sessionsDirOf(config.profileDir),
				launch: context => piLaunchSpec({ execPath: config.execPath, cliPath: config.cliPath, profileDir: config.profileDir, planExtensionPath, planFlagDir: flagDir }, context),
				planFlagDir: flagDir,
				onSessionEvent: (sessionId, event) => bridgeTasks.handle(sessionId, event),
				forwardPrompt: (file, text) => new Promise<boolean>(resolve => {
					const id = `e${nextEditorPrompt++}`;
					const timer = setTimeout(() => { editorPrompts.delete(id); resolve(false); }, 15_000);
					unref(timer);
					editorPrompts.set(id, ok => { clearTimeout(timer); resolve(ok); });
					channel.send({ type: 'editor_prompt', id, file, message: text });
				}),
				forwardPlanMode: (file, on) => new Promise<boolean>(resolve => {
					const id = `p${nextEditorPlan++}`;
					const timer = setTimeout(() => { editorPlans.delete(id); resolve(false); }, 8_000);
					unref(timer);
					editorPlans.set(id, ok => { clearTimeout(timer); resolve(ok); });
					channel.send({ type: 'editor_plan', id, file, on });
				}),
				askEditorChat: (file, call) => new Promise<unknown>(resolve => {
					const id = `c${nextEditorChat++}`;
					const timer = setTimeout(() => { editorChats.delete(id); resolve(undefined); }, 8_000);
					unref(timer);
					editorChats.set(id, result => { clearTimeout(timer); resolve(result); });
					channel.send({ type: 'editor_chat', id, file, call });
				}),
			});
			manager.setHeld(heldFiles);
			manager.setWorkspaceScope(currentWorkspaceFolders(workspaces));
			let changeTimer: ReturnType<typeof setTimeout> | undefined;
			stopWatchingSessions = manager.watch(() => {
				if (changeTimer === undefined) {
					changeTimer = setTimeout(() => {
						changeTimer = undefined;
						channel.send({ type: 'sessions_changed' });
					}, 1000);
					unref(changeTimer);
				}
			});
			auth = new AuthService({ store });
			const runningManager = manager;
			const runningAuth = auth;
			const boardOfSession = (sessionId: string) =>
				mergeTaskBoards(tasksForSession(tasks, runningManager.transcriptFile(sessionId)), bridgeTasks.board(sessionId));
			const detailOfTask = async (sessionId: string, taskId: string) => {
				const board = boardOfSession(sessionId);
				const item = [...board.running, ...board.finished].find(candidate => candidate.id === taskId);
				return item === undefined ? { available: false, content: '' } : taskDetailOfEntry(item);
			};
			const onHostAction = (action: HostAction): Promise<boolean> => new Promise<boolean>(resolve => {
				const id = `h${nextHostAction++}`;
				const timer = setTimeout(() => { hostActions.delete(id); resolve(false); }, 8_000);
				unref(timer);
				hostActions.set(id, handled => { clearTimeout(timer); resolve(handled); });
				channel.send({ type: 'host_action', id, action });
			});
			const askIssues = (call: IssuesCall): Promise<unknown> => new Promise(resolve => {
				const id = `i${nextIssueRequest++}`;
				// GitHub is read one repository after another, so this can take a while.
				const timer = setTimeout(() => { issueRequests.delete(id); resolve(undefined); }, 50_000);
				unref(timer);
				issueRequests.set(id, result => { clearTimeout(timer); resolve(result); });
				channel.send({ type: 'issues_request', id, call });
			});
			const listConnectors = () => connectors;
			const onDeviceEvent = (event: { type: 'connected' | 'disconnected' | 'paired'; deviceId: string }): void => {
				if (event.type === 'connected') {
					watched.connected(event.deviceId);
				} else if (event.type === 'disconnected') {
					watched.disconnected(event.deviceId);
				}
				channel.send({ type: 'devices_changed' });
			};
			const uploadsDir = join(config.stateDir, 'uploads');
			const onEnhance = (session: BridgeSession, draft: string) =>
				enhanceDraft({ execPath: config.execPath, cliPath: config.cliPath, profileDir: config.profileDir }, session, draft);
			const transcribe = createTranscriber({ stateDir: config.stateDir });
			const listWorkspaces = () => workspaces;
			server = await startBridgeServer({
				host: config.host,
				port: config.port,
				manager: runningManager,
				auth: runningAuth,
				tls: { key: identity.key, cert: identity.cert },
				onHostAction,
				onDeviceEvent,
				onEnhance,
				transcribe,
				listWorkspaces,
				listConnectors,
				askIssues,
				listTasks: sessionId => boardOfSession(sessionId),
				taskDetail: (sessionId, taskId) => detailOfTask(sessionId, taskId),
				sharedSettings: () => sharedSettings,
				uploadsDir,
			});
			tunnelOn = config.tunnel === true;
			if (tunnelOn) {
				// The tunnel ends TLS itself and forwards plain WebSocket bytes to this loopback listener.
				plainServer = await startBridgeServer({
					host: '127.0.0.1',
					port: 0,
					manager: runningManager,
					auth: runningAuth,
					onHostAction,
					onDeviceEvent,
					onEnhance,
					transcribe,
					listWorkspaces,
					listConnectors,
					askIssues,
					listTasks: sessionId => boardOfSession(sessionId),
					taskDetail: (sessionId, taskId) => detailOfTask(sessionId, taskId),
					sharedSettings: () => sharedSettings,
					uploadsDir,
				});
				const tunnelPort = plainServer.port;
				tunnel = (deps.startTunnel ?? startAwayTunnel)({
					stateDir: config.stateDir,
					port: tunnelPort,
					onStatus: status => {
						if (status.state === 'ready') {
							tunnelHost = status.host;
						}
						channel.send({ type: 'tunnel_state', status });
					},
				});
			}
			channel.send({ type: 'listening', port: server.port, fingerprint: identity.fingerprint });
		} catch (error) {
			channel.send({ type: 'failed', reason: error instanceof Error ? error.message : String(error) });
			await shutdown();
		}
	};

	const answer = async (call: ChildCall): Promise<ChildResult> => {
		if (server === undefined || auth === undefined || activity === undefined || identity === undefined || manager === undefined) {
			throw new Error('The bridge is not running.');
		}
		switch (call.kind) {
			case 'pair': {
				const { code, expiresAt } = auth.codes.issue();
				if (tunnelOn && tunnelHost !== undefined) {
					const uri = buildTunnelPairingUri({ host: tunnelHost, code });
					return { kind: 'pair', uri, code, expiresAt, fingerprint: '', viaTunnel: true };
				}
				// While the tunnel is still getting ready (or without it), the local address works straight away.
				const uri = buildPairingUri({ host, port: server.port, code, fingerprint: identity.fingerprint });
				return { kind: 'pair', uri, code, expiresAt, fingerprint: identity.fingerprint, viaTunnel: false };
			}
			case 'devices':
				return {
					kind: 'devices',
					devices: auth.store.list().map(device => ({ id: device.id, name: device.name, createdAt: device.createdAt, ...activity!.view(device.id) })),
				};
			case 'revoke': {
				const revoked = auth.store.revoke(call.deviceId);
				activity.forget(call.deviceId);
				server.revalidate(); // phones that are connected right now drop at once, not at the next sweep
				channel.send({ type: 'devices_changed' });
				return { kind: 'revoke', revoked };
			}
			case 'phone_files':
				return { kind: 'phone_files', files: manager.ownedTranscripts() };
			case 'phone_prompt': {
				const session = manager.findByTranscript(call.file);
				if (session === undefined) {
					return { kind: 'phone_prompt', accepted: false, error: 'That conversation is not open on the phone any more.' };
				}
				try {
					const response = await session.proc.request({ type: 'prompt', message: call.message }, 120_000);
					if (response.success === true) {
						return { kind: 'phone_prompt', accepted: true };
					}
					const error = typeof response.error === 'string' && response.error.length > 0 ? response.error : 'The conversation on the phone did not accept the message.';
					return { kind: 'phone_prompt', accepted: false, error };
				} catch (error) {
					return { kind: 'phone_prompt', accepted: false, error: error instanceof Error ? error.message : String(error) };
				}
			}
		}
	};

	channel.onMessage(raw => {
		const message: ControllerMessage | undefined = parseControllerMessage(raw);
		if (message?.type === 'start' && !starting) {
			void start(message.config);
		} else if (message?.type === 'held') {
			heldFiles = message.files;
			manager?.setHeld(heldFiles);
		} else if (message?.type === 'host_action_result') {
			const settle = hostActions.get(message.id);
			hostActions.delete(message.id);
			settle?.(message.handled);
		} else if (message?.type === 'editor_prompt_result') {
			const settle = editorPrompts.get(message.id);
			editorPrompts.delete(message.id);
			settle?.(message.ok);
		} else if (message?.type === 'editor_plan_result') {
			const settle = editorPlans.get(message.id);
			editorPlans.delete(message.id);
			settle?.(message.ok);
		} else if (message?.type === 'editor_chat_result') {
			const settle = editorChats.get(message.id);
			editorChats.delete(message.id);
			settle?.(message.result);
		} else if (message?.type === 'shared_settings') {
			sharedSettings = normalizeSharedSettings(message.settings);
			server?.pushSharedSettings();
			plainServer?.pushSharedSettings();
		} else if (message?.type === 'workspaces') {
			workspaces = message.workspaces;
			manager?.setRoots(message.roots);
			manager?.setWorkspaceScope(currentWorkspaceFolders(workspaces));
			server?.pushWorkspaces();
			plainServer?.pushWorkspaces();
		} else if (message?.type === 'issues_result') {
			const settle = issueRequests.get(message.id);
			issueRequests.delete(message.id);
			settle?.(message.result);
		} else if (message?.type === 'connectors') {
			connectors = message.connectors;
			server?.pushConnectors();
			plainServer?.pushConnectors();
		} else if (message?.type === 'tasks') {
			tasks = message.tasks;
		} else if (message?.type === 'stop') {
			void shutdown();
		} else if (message?.type === 'request') {
			answer(message.call).then(result => {
				channel.send({ type: 'reply', id: message.id, ok: true, result });
			}, error => {
				channel.send({ type: 'reply', id: message.id, ok: false, error: error instanceof Error ? error.message : String(error) });
			});
		}
	});
	channel.onDisconnect(() => void shutdown());
}
