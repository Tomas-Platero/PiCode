/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { join } from 'node:path';
import { AuthService, DeviceStore } from './auth.js';
import { type BridgeChildConfig, type ChildCall, type ChildMessage, type ChildResult, type ControllerMessage, parseControllerMessage, startConfigProblem } from './childProtocol.js';
import { DeviceActivity } from './deviceActivity.js';
import { piLaunchSpec, sessionsDirOf } from './launch.js';
import { buildPairingUri, buildRelayPairingUri } from './pairingUri.js';
import { startRelayClient, type RelayClient } from './relayClient.js';
import { decodeRelayKey } from './relayCrypto.js';
import { startBridgeServer, type BridgeServer } from './server.js';
import { SessionManager } from './sessionManager.js';
import { loadOrCreateTlsIdentity, type TlsIdentity } from './tls.js';
import { unref } from './unref.js';

/** The two ends of the child's IPC channel, so tests do not need a real process. */
export interface ChildChannel {
	send(message: ChildMessage): void;
	onMessage(listener: (message: unknown) => void): void;
	/** The controller went away: stop everything. */
	onDisconnect(listener: () => void): void;
}

/**
 * The bridge as a child process: wait for one `start`, serve until `stop` or until the controller
 * disappears, then close the phones politely and let pi finish, then calls `exit`.
 */
export function runBridgeChild(channel: ChildChannel, exit: () => void): void {
	let server: BridgeServer | undefined;
	let relay: RelayClient | undefined;
	let relayConfig: BridgeChildConfig['relay'];
	let manager: SessionManager | undefined;
	let auth: AuthService | undefined;
	let activity: DeviceActivity | undefined;
	let identity: TlsIdentity | undefined;
	let host = '';
	let flusher: ReturnType<typeof setInterval> | undefined;
	let heldFiles: readonly string[] = [];
	const hostActions = new Map<string, (handled: boolean) => void>();
	let nextHostAction = 1;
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
			relay?.close();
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
			identity = await loadOrCreateTlsIdentity(config.stateDir);
			host = config.host;
			activity = new DeviceActivity(join(config.stateDir, 'lastseen.json'));
			const watched = activity;
			flusher = setInterval(() => watched.flush(), 30_000);
			unref(flusher);
			manager = new SessionManager({
				allowedRoots: [...config.roots],
				sessionsDir: sessionsDirOf(config.profileDir),
				launch: context => piLaunchSpec({ execPath: config.execPath, cliPath: config.cliPath, profileDir: config.profileDir }, context),
			});
			manager.setHeld(heldFiles);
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
			server = await startBridgeServer({
				host: config.host,
				port: config.port,
				manager,
				auth: (auth = new AuthService({ store })),
				tls: { key: identity.key, cert: identity.cert },
				onHostAction: action => new Promise<boolean>(resolve => {
					const id = `h${nextHostAction++}`;
					const timer = setTimeout(() => { hostActions.delete(id); resolve(false); }, 8_000);
					unref(timer);
					hostActions.set(id, handled => { clearTimeout(timer); resolve(handled); });
					channel.send({ type: 'host_action', id, action });
				}),
				onDeviceEvent: event => {
					if (event.type === 'connected') {
						watched.connected(event.deviceId);
					} else if (event.type === 'disconnected') {
						watched.disconnected(event.deviceId);
					}
					channel.send({ type: 'devices_changed' });
				},
			});
			relayConfig = config.relay;
			if (relayConfig !== undefined) {
				const key = decodeRelayKey(relayConfig.key);
				if (key === null) {
					throw new Error('The relay key is not valid.');
				}
				relay = startRelayClient({
					host: relayConfig.host,
					room: relayConfig.room,
					hostSecret: relayConfig.hostSecret,
					key,
					allowV1: relayConfig.requireFreshKey !== true,
					accept: server.accept,
					onState: state => channel.send({ type: 'relay_state', state }),
				});
			}
			channel.send({ type: 'listening', port: server.port, fingerprint: identity.fingerprint });
		} catch (error) {
			channel.send({ type: 'failed', reason: error instanceof Error ? error.message : String(error) });
			await shutdown();
		}
	};

	const answer = (call: ChildCall): ChildResult => {
		if (server === undefined || auth === undefined || activity === undefined || identity === undefined) {
			throw new Error('The bridge is not running.');
		}
		switch (call.kind) {
			case 'pair': {
				const { code, expiresAt } = auth.codes.issue();
				if (relayConfig !== undefined) {
					const uri = buildRelayPairingUri({ relay: relayConfig.host, room: relayConfig.room, key: relayConfig.key, code });
					return { kind: 'pair', uri, code, expiresAt, fingerprint: '', viaRelay: true };
				}
				const uri = buildPairingUri({ host, port: server.port, code, fingerprint: identity.fingerprint });
				return { kind: 'pair', uri, code, expiresAt, fingerprint: identity.fingerprint, viaRelay: false };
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
		} else if (message?.type === 'stop') {
			void shutdown();
		} else if (message?.type === 'request') {
			try {
				channel.send({ type: 'reply', id: message.id, ok: true, result: answer(message.call) });
			} catch (error) {
				channel.send({ type: 'reply', id: message.id, ok: false, error: error instanceof Error ? error.message : String(error) });
			}
		}
	});
	channel.onDisconnect(() => void shutdown());
}
