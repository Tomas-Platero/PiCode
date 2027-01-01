/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { createServer as createHttpServer, type Server as HttpServer } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket } from 'ws';
import { preparePromptCommand } from './attachments.js';
import type { AuthService } from './auth.js';
import { emptyConnectors, issueRefsOf, type IssuesCall, type MobileConnectorsSnapshot, parseIssuesList, parseIssueTexts } from './connectors.js';
import {
	ALLOWED_PI_COMMANDS,
	PRE_AUTH_MESSAGE_TYPES,
	PROTOCOL_VERSION,
	parseClientMessage,
	promptGuardProblem,
	reportsNoProvider,
	type ClientMessage,
	type HostAction,
	type JsonObject,
	type ServerMessage,
} from './protocol.js';
import type { SessionManager } from './sessionManager.js';
import { DEFAULT_SHARED_SETTINGS, newSessionDefaults, sharedSettingsWire, type MobileSharedSettings } from './sharedSettings.js';
import { emptyBoard, publicTaskItem, TASK_DETAIL_LIMIT, type MobileTaskBoard, type MobileTaskDetail } from './tasks.js';
import type { Transcribe } from './transcribe.js';
import { unref } from './unref.js';
import { emptyWorkspaces, type MobileWorkspacesSnapshot } from './workspaces.js';
import type { BridgeSession } from './session.js';
import { httpGetJson, listMemories, memoryOverview, readMemory, type GetJson } from './memory.js';
import { PerformanceMonitor } from './performance.js';
import { ProcessMonitor } from './processes.js';
import { homeView, listArtifacts, listProjects, readArtifact } from './workspace.js';

/** What the bridge needs from a phone's connection: a real WebSocket, or one that arrives through the away-from-home tunnel. */
export interface BridgeSocket {
	readonly readyState: number;
	readonly OPEN: number;
	send(data: string): void;
	close(code?: number, reason?: string): void;
	on(event: 'message', listener: (data: { toString(): string }, isBinary: boolean) => void): unknown;
	on(event: 'close' | 'error', listener: () => void): unknown;
}

export interface BridgeServerOptions {
	host: string;
	port: number;
	manager: SessionManager;
	/** Where processor and memory readings come from; tests pass a fake one. */
	performance?: PerformanceMonitor;
	/** Where the list of running programs comes from; tests pass a fake one. */
	processes?: ProcessMonitor;
	/** Where the memory engine answers from; tests pass a fake one. */
	memory?: GetJson;
	/** Required: there is no unauthenticated mode. */
	auth: AuthService;
	/** When set the server speaks WSS; the app pins this certificate's fingerprint. */
	tls?: { key: string; cert: string };
	/** A connection that has not paired/authenticated within this time is closed. */
	authDeadlineMs?: number;
	/** How often live connections are re-checked against the device store (revocation). */
	revalidateMs?: number;
	/** Ping interval; a device that misses a whole round without answering is dropped. */
	heartbeatMs?: number;
	/** A device signed in or its last connection ended, or a new one paired. Carries no secrets. */
	/** The phone asked for one of the allowed actions. Answer `true` once it was done, `false` if nothing could do it. */
	onHostAction?(action: HostAction): boolean | Promise<boolean>;
	/** Rewrites a draft into a clearer message on the session's model. */
	onEnhance?(session: BridgeSession, draft: string): Promise<string>;
	/** Turns recorded audio from the phone into text (the model runs on this computer). */
	transcribe?: Transcribe;
	/** Current and recent PiCode workspaces/projects the phone may start sessions in. */
	listWorkspaces?: () => MobileWorkspacesSnapshot;
	/** Shared settings owned by PiCode's Remote Mobile panel (defaults and voice). */
	sharedSettings?: () => MobileSharedSettings;
	/** Tasks and agents of one conversation, as last reported by the window. */
	listTasks?: (sessionId: string) => MobileTaskBoard;
	/** One task's live output or transcript, read when the phone opens it. */
	taskDetail?: (sessionId: string, taskId: string) => Promise<MobileTaskDetail>;
	/** PiCode's connectors, as last reported by the window. */
	listConnectors?: () => MobileConnectorsSnapshot;
	/** Asks a PiCode window about issues. The answer is not trusted: it is parsed here. */
	askIssues?: (call: IssuesCall) => Promise<unknown>;
	/** Where files the phone attaches are saved on this computer. */
	uploadsDir?: string;
	onDeviceEvent?(event: { type: 'connected' | 'disconnected' | 'paired'; deviceId: string }): void;
}

export interface BridgeServer {
	port: number;
	/** Serve a phone that arrived by another road (the away-from-home tunnel). `throttleKey` groups its failed pairing attempts. */
	accept(socket: BridgeSocket, throttleKey: string): void;
	/** Check live connections against the device store now, closing those of revoked devices. */
	revalidate(): void;
	/** Send the current shared settings to every authenticated phone (PiCode settings changed). */
	pushSharedSettings(): void;
	/** PiCode switched workspace/project: send the new snapshot plus the sessions and history it scopes. */
	pushWorkspaces(): void;
	/** The connectors changed: tell every authenticated phone. */
	pushConnectors(): void;
	close(): Promise<void>;
}

/** pi commands that leave the process writing another transcript. */
const MOVES_TRANSCRIPT = new Set(['fork', 'clone', 'new_session']);

const MAX_PAYLOAD_BYTES = 32 * 1024 * 1024;

// WebSocket close codes in the application range.
const CLOSE_UNAUTHENTICATED = 4401;
const CLOSE_REVOKED = 4403;
const CLOSE_GOING_AWAY = 1001;

export function startBridgeServer(options: BridgeServerOptions): Promise<BridgeServer> {
	const { manager, auth } = options;
	const performance = options.performance ?? new PerformanceMonitor();
	const processes = options.processes ?? new ProcessMonitor();
	const memory = options.memory ?? httpGetJson();

	const onHttpRequest: Parameters<typeof createHttpServer>[1] = (_req, res) => {
		res.writeHead(426, { 'content-type': 'text/plain' }).end("WebSocket upgrade required\n");
	};
	const httpServer: HttpServer = options.tls
		? createHttpsServer({ key: options.tls.key, cert: options.tls.cert }, onHttpRequest)
		: createHttpServer(onHttpRequest);
	const wss = new WebSocketServer({ server: httpServer, maxPayload: MAX_PAYLOAD_BYTES });
	// `ws` re-emits the HTTP server's errors (port busy, address gone). The caller hears about those
	// through the rejected start below; without a listener here they would crash the process.
	wss.on('error', () => { });

	// Authenticated device per live socket, for revocation sweeps.
	const authenticated = new Map<BridgeSocket, string>();

	const broadcast = (message: ServerMessage) => {
		const frame = JSON.stringify(message);
		for (const ws of authenticated.keys()) if (ws.readyState === ws.OPEN) ws.send(frame);
	};
	const shared = (): MobileSharedSettings => options.sharedSettings?.() ?? DEFAULT_SHARED_SETTINGS;
	const sharedMessage = (): ServerMessage => ({ type: 'mobile_settings', settings: sharedSettingsWire(shared()) });
	const tasksMessage = (sessionId: string): ServerMessage => {
		const board = options.listTasks?.(sessionId) ?? emptyBoard();
		return { type: 'tasks', sessionId, running: board.running.map(publicTaskItem), finished: board.finished.map(publicTaskItem) };
	};
	const connectorsMessage = (id?: string): ServerMessage => {
		const { available, items } = options.listConnectors?.() ?? emptyConnectors();
		return { type: 'connectors', ...(id === undefined ? {} : { id }), available, items };
	};
	const askIssues = async (call: IssuesCall): Promise<unknown> => options.askIssues === undefined ? { state: 'noWindow' } : options.askIssues(call).catch(() => undefined);
	const workspacesMessage = (): ServerMessage => {
		const snapshot = options.listWorkspaces?.() ?? emptyWorkspaces();
		const allowed = snapshot.workspaces.filter(workspace => workspace.folders.every(folder => manager.isAllowedCwd(folder)));
		return {
			type: 'workspaces',
			current: allowed.some(workspace => workspace.current) ? snapshot.current : null,
			workspaces: allowed.map(workspace => ({
				id: workspace.id,
				name: workspace.name,
				kind: workspace.kind,
				folders: [...workspace.folders],
				cwd: workspace.cwd,
				current: workspace.current,
			})),
		};
	};
	// Every authenticated device hears about sessions of the current workspace changing, attached or not.
	const stopWatching = manager.watch((update) => {
		if (update.type === 'updated') {
			if (manager.isInCurrentScope(update.session.cwd)) broadcast({ type: 'session_updated', session: update.session });
		} else {
			broadcast({ type: 'session_closed', sessionId: update.sessionId });
		}
	});

	// Heartbeat: a phone that vanished (app killed, wifi lost) would otherwise stay 'connected' for minutes.
	const alive = new WeakSet<WebSocket>();
	wss.on('connection', (ws) => {
		alive.add(ws);
		ws.on('pong', () => alive.add(ws));
	});
	const heartbeat = setInterval(() => {
		for (const ws of wss.clients) {
			if (!alive.has(ws)) {
				ws.terminate();
				continue;
			}
			alive.delete(ws);
			ws.ping();
		}
	}, options.heartbeatMs ?? 20_000);
	unref(heartbeat);

	const onConnection = (ws: BridgeSocket, ip: string): void => {
		const unsubscribers = new Map<string, () => void>();
		const send = (message: ServerMessage) => {
			if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
		};

		const deadline = setTimeout(() => {
			if (!authenticated.has(ws)) ws.close(CLOSE_UNAUTHENTICATED, 'authentication timeout');
		}, options.authDeadlineMs ?? 10_000);

		const attach = (session: BridgeSession, since: number) => {
			unsubscribers.get(session.id)?.();
			const subscription = session.subscribe(
				(entry) => send({ type: 'event', sessionId: session.id, seq: entry.seq, event: entry.event }),
				since,
			);
			unsubscribers.set(session.id, subscription.unsubscribe);
			send({
				type: 'attached',
				sessionId: session.id,
				lastSeq: subscription.lastSeq,
				oldestSeq: subscription.oldestSeq,
				gap: subscription.gap,
				owner: session.owner,
			});
			for (const entry of subscription.replay) {
				send({ type: 'event', sessionId: session.id, seq: entry.seq, event: entry.event });
			}
		};

		const requireSession = (sessionId: string): BridgeSession => {
			const session = manager.get(sessionId);
			if (!session) throw new Error('unknown session');
			return session;
		};

		const rejectAuth = (reason: 'throttled' | 'invalid') => {
			send({
				type: 'error',
				message: reason === 'throttled' ? 'too many failed attempts; try again later' : 'invalid credentials',
			});
			ws.close(CLOSE_UNAUTHENTICATED, reason);
		};

		const handle = async (message: ClientMessage) => {
			switch (message.type) {
				case 'pair':
				case 'auth':
					send({ type: 'error', message: 'already authenticated' });
					break;
				case 'list_sessions':
					send({ type: 'sessions', sessions: manager.list() });
					break;
				case 'list_folders':
					send({ type: 'folders', ...manager.browse(message.path) });
					break;
				case 'list_history':
					send({ type: 'history', items: manager.history() });
					break;
				case 'get_mobile_settings':
					send(sharedMessage());
					break;
				case 'list_workspaces':
					send(workspacesMessage());
					break;
				case 'get_home': {
					const home = homeView(manager.workspace());
					send({ type: 'home', ...home, running: manager.list().length });
					break;
				}
				case 'list_projects':
					send({ type: 'projects', projects: listProjects(manager.workspace()) });
					break;
				case 'list_artifacts':
					send({ type: 'artifacts', project: message.project ?? null, items: listArtifacts(manager.workspace(), message.project) });
					break;
				case 'get_performance':
					send({ type: 'performance', ...(await performance.sample()) });
					break;
				case 'get_processes':
					send({ type: 'processes', ...(await processes.list()) });
					break;
				case 'get_tasks':
					send(tasksMessage(message.sessionId));
					break;
				case 'get_task_detail': {
					let detail: MobileTaskDetail = { available: false, content: '' };
					try {
						detail = await options.taskDetail?.(message.sessionId, message.taskId) ?? detail;
					} catch {
						// An unreadable output file or a board that moved on is an unavailable detail, not a failed link.
					}
					send({
						type: 'task_detail',
						sessionId: message.sessionId,
						taskId: message.taskId,
						available: detail.available,
						content: detail.available ? detail.content.slice(0, TASK_DETAIL_LIMIT) : '',
					});
					break;
				}
				case 'get_connectors':
					send(connectorsMessage(message.id));
					break;
				case 'list_issues': {
					// The folder of the chat narrows GitHub to its repository; Jira has no such link.
					const cwd = message.source === 'github' && message.sessionId !== undefined ? requireSession(message.sessionId).cwd : undefined;
					const list = parseIssuesList(await askIssues({ kind: 'list', source: message.source, ...(cwd === undefined ? {} : { cwd }) }));
					send({ type: 'issues', id: message.id, source: message.source, ...list });
					break;
				}
				case 'get_memory':
					send({ type: 'memory', ...(await memoryOverview(memory)) });
					break;
				case 'list_memories': {
					const items = await listMemories(memory, { project: message.project, query: message.query });
					send({ type: 'memories', project: message.project ?? null, query: message.query?.trim() || null, available: items !== undefined, items: items ?? [] });
					break;
				}
				case 'get_memory_item': {
					const detail = await readMemory(memory, message.id);
					if (detail === undefined) throw new Error('that memory is not available');
					send({ type: 'memory_item', ...detail });
					break;
				}
				case 'get_artifact':
					send({ type: 'artifact', ...readArtifact(manager.workspace(), message.id) });
					break;
				case 'create_session': {
					let cwd = message.cwd;
					if (message.workspaceId !== undefined) {
						const snapshot = options.listWorkspaces?.() ?? emptyWorkspaces();
						const workspace = snapshot.workspaces.find(candidate => candidate.id === message.workspaceId);
						if (workspace === undefined) throw new Error('unknown workspace');
						cwd = workspace.cwd;
					}
					const defaults = message.resumeId === undefined ? newSessionDefaults(shared()) : undefined;
					const session = await manager.create({
						cwd,
						name: message.name,
						resumeId: message.resumeId,
						...(defaults === undefined ? {} : { defaults }),
					});
					send({ type: 'session_created', session: session.info() });
					attach(session, 0);
					break;
				}
				case 'attach':
					attach(requireSession(message.sessionId), message.since ?? 0);
					break;
				case 'detach':
					unsubscribers.get(message.sessionId)?.();
					unsubscribers.delete(message.sessionId);
					break;
				case 'command': {
					const session = requireSession(message.sessionId);
					const type = String(message.command.type);
					const reply = (command: string, success: boolean, data?: JsonObject, error?: string) => {
						send({
							type: 'response',
							sessionId: session.id,
							id: message.id,
							response: {
								type: 'response',
								command,
								success,
								...(success && data !== undefined ? { data } : {}),
								...(success ? {} : { error: error ?? 'The command did not work.' }),
							},
						});
					};
					if (type === 'plan_mode') {
						const on = message.command.on;
						if (typeof on !== 'boolean') {
							reply(type, false, undefined, 'on must be true or false.');
							break;
						}
						const changed = await manager.setPlanMode(session.id, on);
						reply(type, changed, changed ? { on } : undefined, changed ? undefined : 'Plan mode is not available in this chat.');
						break;
					}
					if (type === 'enhance') {
						const draft = message.command.draft;
						if (typeof draft !== 'string' || draft.trim().length === 0 || draft.length > 50_000) {
							reply(type, false, undefined, 'Draft the message first.');
							break;
						}
						if (options.onEnhance === undefined) {
							reply(type, false, undefined, 'Improving messages is not available right now.');
							break;
						}
						try {
							const text = await options.onEnhance(session, draft);
							reply(type, true, { text });
						} catch (error) {
							reply(type, false, undefined, error instanceof Error ? error.message : String(error));
						}
						break;
					}
					if (type === 'schedule_message') {
						const prompt = message.command.message;
						const at = message.command.at;
						if (typeof prompt !== 'string' || typeof at !== 'number') {
							reply(type, false, undefined, 'message and at are required.');
							break;
						}
						const guard = promptGuardProblem({ type: 'prompt', message: prompt });
						if (guard !== undefined) {
							reply(type, false, undefined, guard);
							break;
						}
						const result = manager.scheduleMessage(session.id, prompt, at);
						if (typeof result === 'string') reply(type, false, undefined, result);
						else reply(type, true, { item: { id: result.id, message: result.prompt, at: result.at } });
						break;
					}
					if (type === 'list_scheduled') {
						reply(type, true, { items: manager.listScheduled(session.id).map(item => ({ id: item.id, message: item.prompt, at: item.at })) });
						break;
					}
					if (type === 'cancel_scheduled') {
						const id = message.command.id;
						if (typeof id !== 'string' || id.length === 0) {
							reply(type, false, undefined, 'id is required.');
							break;
						}
						reply(type, true, { cancelled: manager.cancelScheduled(session.id, id) });
						break;
					}
					if (!ALLOWED_PI_COMMANDS.has(type)) throw new Error(`command not allowed: ${type}`);
					const guard = promptGuardProblem(message.command);
					if (guard !== undefined) throw new Error(guard);
					const refs = issueRefsOf(message.command);
					if (typeof refs === 'string') throw new Error(refs);
					let issues: { key: string; text: string }[] = [];
					if (refs.length > 0) {
						const texts = parseIssueTexts(await askIssues({ kind: 'texts', issues: refs }), refs.length);
						if ('problem' in texts) throw new Error(texts.problem);
						// Reading them takes a moment. A phone that left meanwhile was told nothing, so nothing is sent.
						if (ws.readyState !== ws.OPEN) break;
						issues = refs.map((ref, index) => ({ key: ref.key, text: texts[index] }));
					}
					const prepared = preparePromptCommand(message.command, options.uploadsDir, session.owner === 'editor', issues);
					if (typeof prepared === 'string') throw new Error(prepared);
					if (type === 'prompt') await manager.nameFromFirstPrompt(session, prepared.originalMessage);
					let response = type === 'set_session_name' ? await manager.rename(session, prepared.command) : await session.proc.request(prepared.command);
					// A chat opened before a provider was connected keeps pi's placeholder model: start pi again so the phone sees the real one.
					if (type === 'get_state' && reportsNoProvider(response) && session.restartIfIdle()) {
						response = await session.proc.request(prepared.command);
					}
					manager.noteSessionFile(session, response);
				if (MOVES_TRANSCRIPT.has(type) && response.success === true) {
					// Before answering, so whoever acts on the answer already finds the new transcript protected.
					await manager.followTranscript(session);
				}
					if (type === 'prompt') {
						void manager.learnTranscript(session);
					}
					send({ type: 'response', sessionId: session.id, id: message.id, response });
					break;
				}
				case 'ui_response': {
					const session = requireSession(message.sessionId);
					const { id, value, confirmed, cancelled } = message.response;
					session.proc.write({
						type: 'extension_ui_response',
						id,
						...(value !== undefined ? { value } : {}),
						...(confirmed !== undefined ? { confirmed } : {}),
						...(cancelled !== undefined ? { cancelled } : {}),
					});
					session.announceApprovalResolved(id);
					break;
				}
				case 'host_action': {
					let handled = false;
					try {
						handled = (await options.onHostAction?.(message.action)) === true;
					} catch {
						handled = false;
					}
					send({ type: 'host_action_result', action: message.action, handled });
					break;
				}
				case 'transcribe': {
					if (!options.transcribe) throw new Error('transcription is not available on this computer');
					const voice = shared().voice;
					if (!voice.enabled) throw new Error('Voice input is turned off on your PC.');
					const audio = Buffer.from(message.audio, 'base64');
					const language = voice.language ?? message.language;
					const interim = message.interim === true && voice.interim;
					const result = await options.transcribe(audio, message.mime, language, interim);
					send({
						type: 'transcript',
						id: message.id,
						text: result.text,
						...(result.language ? { language: result.language } : {}),
					});
					break;
				}
				case 'close_session':
					requireSession(message.sessionId);
					manager.close(message.sessionId); // announces session_closed to every device
					break;
			}
		};

		send({ type: 'hello', protocol: PROTOCOL_VERSION });

		ws.on('message', (data, isBinary) => {
			if (isBinary) return send({ type: 'error', message: 'binary frames are not supported' });
			let raw: unknown;
			try {
				raw = JSON.parse(data.toString());
			} catch {
				return send({ type: 'error', message: 'invalid JSON' });
			}
			const parsed = parseClientMessage(raw);
			if (typeof parsed === 'string') {
				const id = typeof (raw as { id?: unknown })?.id === 'string' ? (raw as { id: string }).id : undefined;
				return send({ type: 'error', id, message: parsed });
			}

			if (!authenticated.has(ws)) {
				if (!PRE_AUTH_MESSAGE_TYPES.has(parsed.type)) {
					send({ type: 'error', message: 'authentication required' });
					return void ws.close(CLOSE_UNAUTHENTICATED, 'authentication required');
				}
				if (parsed.type === 'pair') {
					const result = auth.pair(parsed.code, parsed.deviceName, ip);
					if (!result.ok) return rejectAuth(result.reason);
					authenticated.set(ws, result.value.deviceId);
					clearTimeout(deadline);
					options.onDeviceEvent?.({ type: 'paired', deviceId: result.value.deviceId });
					options.onDeviceEvent?.({ type: 'connected', deviceId: result.value.deviceId });
					send({ type: 'paired', deviceId: result.value.deviceId, token: result.value.token });
					send(sharedMessage());
					return;
				}
				if (parsed.type === 'auth') {
					const result = auth.authenticate(parsed.deviceId, parsed.token, ip);
					if (!result.ok) return rejectAuth(result.reason);
					authenticated.set(ws, result.value.deviceId);
					clearTimeout(deadline);
					options.onDeviceEvent?.({ type: 'connected', deviceId: result.value.deviceId });
					send({ type: 'authed', deviceId: result.value.deviceId });
					send(sharedMessage());
					return;
				}
				return;
			}

			handle(parsed).catch((error: unknown) => {
				const id = parsed.type === 'command' || parsed.type === 'transcribe' || parsed.type === 'list_issues' ? parsed.id : undefined;
				send({ type: 'error', id, message: error instanceof Error ? error.message : String(error) });
			});
		});

		const cleanup = () => {
			clearTimeout(deadline);
			const deviceId = authenticated.get(ws);
			authenticated.delete(ws);
			if (deviceId !== undefined) {
				options.onDeviceEvent?.({ type: 'disconnected', deviceId });
			}
			for (const unsubscribe of unsubscribers.values()) unsubscribe();
			unsubscribers.clear();
		};
		ws.on('close', cleanup);
		ws.on('error', cleanup);
	};
	wss.on('connection', (ws, request) => onConnection(ws, request.socket.remoteAddress ?? 'unknown'));

	// Revocation: `devices revoke` edits the store; close live sockets of revoked devices.
	const revalidate = () => {
		for (const [ws, deviceId] of authenticated) {
			if (!auth.isActive(deviceId)) ws.close(CLOSE_REVOKED, 'device revoked');
		}
	};
	const sweep = setInterval(revalidate, options.revalidateMs ?? 15_000);
	unref(sweep);

	return new Promise((resolve, reject) => {
		httpServer.once('error', reject);
		httpServer.listen(options.port, options.host, () => {
			resolve({
				port: (httpServer.address() as AddressInfo).port,
				accept: onConnection,
				revalidate,
				pushSharedSettings: () => broadcast(sharedMessage()),
				pushWorkspaces: () => {
					broadcast(workspacesMessage());
					broadcast({ type: 'sessions', sessions: manager.list() });
					broadcast({ type: 'history', items: manager.history() });
				},
				pushConnectors: () => broadcast(connectorsMessage()),
				close: () =>
					new Promise<void>((done) => {
						clearInterval(sweep);
						clearInterval(heartbeat);
						stopWatching();
						// Tell the phones this is deliberate (not a network drop), then close with 1001.
						const goodbye = JSON.stringify({ type: 'server_closing' } satisfies ServerMessage);
						for (const client of wss.clients) {
							if (client.readyState === client.OPEN) {
								client.send(goodbye);
								client.close(CLOSE_GOING_AWAY, 'server shutting down');
							}
						}
						const force = setTimeout(() => {
							for (const client of wss.clients) client.terminate();
							httpServer.closeAllConnections();
						}, 500);
						wss.close(() => {
							clearTimeout(force);
							httpServer.close(() => done());
							httpServer.closeAllConnections();
						});
					}),
			});
		});
	});
}
