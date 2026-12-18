/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { join } from 'node:path';
import { AuthService, DeviceStore } from './auth.js';
import { type BridgeChildConfig, type ChildMessage, type ControllerMessage, parseControllerMessage, startConfigProblem } from './childProtocol.js';
import { piLaunchSpec, sessionsDirOf } from './launch.js';
import { startBridgeServer, type BridgeServer } from './server.js';
import { SessionManager } from './sessionManager.js';
import { loadOrCreateTlsIdentity } from './tls.js';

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
	let manager: SessionManager | undefined;
	let starting = false;
	let stopping = false;

	const shutdown = async () => {
		if (stopping) {
			return;
		}
		stopping = true;
		try {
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
			const identity = await loadOrCreateTlsIdentity(config.stateDir);
			manager = new SessionManager({
				allowedRoots: [...config.roots],
				sessionsDir: sessionsDirOf(config.profileDir),
				launch: context => piLaunchSpec({ execPath: config.execPath, cliPath: config.cliPath, profileDir: config.profileDir }, context),
			});
			server = await startBridgeServer({
				host: config.host,
				port: config.port,
				manager,
				auth: new AuthService({ store }),
				tls: { key: identity.key, cert: identity.cert },
			});
			channel.send({ type: 'listening', port: server.port, fingerprint: identity.fingerprint });
		} catch (error) {
			channel.send({ type: 'failed', reason: error instanceof Error ? error.message : String(error) });
			await shutdown();
		}
	};

	channel.onMessage(raw => {
		const message: ControllerMessage | undefined = parseControllerMessage(raw);
		if (message?.type === 'start' && !starting) {
			void start(message.config);
		} else if (message?.type === 'stop') {
			void shutdown();
		}
	});
	channel.onDisconnect(() => void shutdown());
}
