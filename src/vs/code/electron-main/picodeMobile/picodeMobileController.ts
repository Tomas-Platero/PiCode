/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { fork } from 'child_process';
import { safeStorage } from 'electron';
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'fs';
import { homedir, networkInterfaces } from 'os';
import { dirname, join } from 'path';
import { validatedIpcMain } from '../../../base/parts/ipc/electron-main/ipcMain.js';
import { Disposable, toDisposable } from '../../../base/common/lifecycle.js';
import { FileAccess } from '../../../base/common/network.js';
import { IConfigurationService } from '../../../platform/configuration/common/configuration.js';
import { IEnvironmentMainService } from '../../../platform/environment/electron-main/environmentMainService.js';
import { ILogService } from '../../../platform/log/common/log.js';
import { FocusMode } from '../../../platform/native/common/native.js';
import { IWindowsMainService } from '../../../platform/windows/electron-main/windows.js';
import type { ChildMessage, ChildResult, ControllerMessage } from '../../node/picodeMobile/childProtocol.js';
import { offeredAddresses } from '../../node/picodeMobile/network.js';
import { isRelayIdentity, newRelayIdentity, type RelayIdentity } from '../../node/picodeMobile/relayIdentity.js';
import { childConfigFor, DEFAULT_MOBILE_HOST, DEFAULT_MOBILE_PORT, MOBILE_SETTING_ENABLED, MOBILE_SETTING_FOLDERS, MOBILE_SETTING_HOST, MOBILE_SETTING_PORT, MobileSettings, MOBILE_SETTING_RELAY_ENABLED, MOBILE_SETTING_RELAY_HOST, MOBILE_SETTING_RELAY_REQUIRE_FRESH, mobileStateDir } from '../../node/picodeMobile/settings.js';
import { BridgeSupervisor, BridgeState } from '../../node/picodeMobile/supervisor.js';
import { distributionRootOf } from '../picodeOnboarding.js';

/**
 * Phone remote control, main-process side. Off by default (`picode.mobile.enabled`, machine scope).
 * While on, one bridge process serves the phone app; this class only starts, watches and stops it
 * and tells the windows how it is doing. The bridge itself is in `code/node/picodeMobile/`.
 *
 * Nothing secret passes through here: pairing codes and device tokens stay in the bridge process,
 * and the log gets states and port numbers, never certificates, codes or links.
 */

/** Windows ask for the state here; a change is also pushed to them on `vscode:picodeMobileState`. */
const GET_STATE_CHANNEL = 'vscode:picodeMobileGetState';
const STATE_CHANNEL = 'vscode:picodeMobileState';
/** The addresses of this computer a phone may be pointed at (see `network.ts`). */
const GET_ADDRESSES_CHANNEL = 'vscode:picodeMobileGetAddresses';
/**
 * A new one-time code and pairing link, answered only to the window that asked (an `invoke` reply
 * goes to its caller alone). They are never logged and never pushed to the other windows.
 */
const PAIR_CHANNEL = 'vscode:picodeMobilePair';
const GET_DEVICES_CHANNEL = 'vscode:picodeMobileGetDevices';
const REVOKE_CHANNEL = 'vscode:picodeMobileRevoke';
/** A phone paired, connected, disconnected or was revoked: windows refresh their list. */
const DEVICES_CHANGED_CHANNEL = 'vscode:picodeMobileDevicesChanged';
/** Each window says which conversations its chats hold open; a phone session starting or ending is pushed back. */
const HELD_CHANNEL = 'vscode:picodeMobileHeld';
const SESSIONS_CHANGED_CHANNEL = 'vscode:picodeMobileSessionsChanged';
/** The phone asked for PiCode's provider setup: the window it is sent to shows it. */
const OPEN_PROVIDERS_CHANNEL = 'vscode:picodeMobileOpenProviders';
/** How often a running bridge is checked against the addresses this computer has now. */
const ADDRESS_WATCH_MS = 30_000;

export class PicodeMobileController extends Disposable {

	private readonly supervisor: BridgeSupervisor;
	/** The last problem found before any process was started (nothing to start it with). */
	private setupProblem: string | undefined;

	constructor(
		private readonly configurationService: IConfigurationService,
		private readonly windowsMainService: IWindowsMainService,
		private readonly environmentMainService: IEnvironmentMainService,
		private readonly logService: ILogService,
	) {
		super();
		this.supervisor = new BridgeSupervisor(events => this.spawn(events));
		this.supervisor.onDidChange(state => this.publish(state));
		this.supervisor.onHostAction(async () => this.openProviders());
		validatedIpcMain.handle(GET_STATE_CHANNEL, async () => this.currentState());
		this._register(toDisposable(() => validatedIpcMain.removeHandler(GET_STATE_CHANNEL)));
		validatedIpcMain.handle(GET_ADDRESSES_CHANNEL, async () => offeredAddresses(networkInterfaces()));
		this._register(toDisposable(() => validatedIpcMain.removeHandler(GET_ADDRESSES_CHANNEL)));
		validatedIpcMain.handle(PAIR_CHANNEL, async () => this.ask({ kind: 'pair' }));
		validatedIpcMain.handle(GET_DEVICES_CHANNEL, async () => this.supervisor.state.kind === 'running' ? this.ask({ kind: 'devices' }) : { kind: 'devices', devices: [] });
		validatedIpcMain.handle(REVOKE_CHANNEL, async (_event, deviceId: unknown) => typeof deviceId === 'string' && deviceId.length > 0 ? this.ask({ kind: 'revoke', deviceId }) : { kind: 'revoke', revoked: false });
		this._register(toDisposable(() => { for (const channel of [PAIR_CHANNEL, GET_DEVICES_CHANNEL, REVOKE_CHANNEL]) { validatedIpcMain.removeHandler(channel); } }));
		validatedIpcMain.handle(HELD_CHANNEL, async (event, files: unknown) => {
			const id = event.sender.id;
			if (!this.heldByWindow.has(id)) {
				event.sender.once('destroyed', () => { this.heldByWindow.delete(id); this.publishHeld(); });
			}
			this.heldByWindow.set(id, Array.isArray(files) ? files.filter((file): file is string => typeof file === 'string' && file.length > 0 && file.length <= 1000).slice(0, 200) : []);
			this.publishHeld();
		});
		this._register(toDisposable(() => validatedIpcMain.removeHandler(HELD_CHANNEL)));
		this._register(toDisposable(this.supervisor.onSessionsChanged(() => this.windowsMainService.getWindows().forEach(window => window.send(SESSIONS_CHANGED_CHANNEL)))));
		this._register(toDisposable(this.supervisor.onDevicesChanged(() => this.windowsMainService.getWindows().forEach(window => window.send(DEVICES_CHANGED_CHANNEL)))));
		// A VPN going down or a new network can take the chosen address away: stop and say so, never switch to another one.
		const watcher = setInterval(() => { if (this.supervisor.state.kind === 'running') { this.apply(); } }, ADDRESS_WATCH_MS);
		this._register(toDisposable(() => clearInterval(watcher)));
		this._register(configurationService.onDidChangeConfiguration(e => {
			if ([MOBILE_SETTING_ENABLED, MOBILE_SETTING_HOST, MOBILE_SETTING_PORT, MOBILE_SETTING_FOLDERS, MOBILE_SETTING_RELAY_ENABLED, MOBILE_SETTING_RELAY_HOST, MOBILE_SETTING_RELAY_REQUIRE_FRESH].some(key => e.affectsConfiguration(key))) {
				this.apply();
			}
		}));
		this._register(toDisposable(() => this.supervisor.stop()));
		this.apply();
	}

	private readonly heldByWindow = new Map<number, string[]>();

	/** The conversations any window holds open, as one list for the bridge. */
	private publishHeld(): void {
		this.supervisor.setHeld([...new Set([...this.heldByWindow.values()].flat())]);
	}

	private ask(call: Parameters<BridgeSupervisor['request']>[0]): Promise<ChildResult> {
		return this.supervisor.request(call);
	}

	currentState(): BridgeState {
		return this.setupProblem !== undefined ? { kind: 'error', reason: this.setupProblem } : this.supervisor.state;
	}

	private readSettings(): MobileSettings {
		const get = <T>(key: string, fallback: T): T => this.configurationService.getValue<T>(key) ?? fallback;
		return {
			enabled: get<boolean>(MOBILE_SETTING_ENABLED, false) === true,
			host: get<string>(MOBILE_SETTING_HOST, DEFAULT_MOBILE_HOST),
			port: get<number>(MOBILE_SETTING_PORT, DEFAULT_MOBILE_PORT),
			folders: get<string[]>(MOBILE_SETTING_FOLDERS, []),
			relayEnabled: get<boolean>(MOBILE_SETTING_RELAY_ENABLED, false) === true,
			relayHost: get<string>(MOBILE_SETTING_RELAY_HOST, ''),
			relayRequireFreshKey: get<boolean>(MOBILE_SETTING_RELAY_REQUIRE_FRESH, false) === true,
		};
	}

	/**
	 * This computer's room, secret and key at the relay, kept encrypted by the system's secure store
	 * (never in plain text). Turning the relay off forgets them, so the next time starts afresh.
	 * `undefined` when the relay is off or the secure store is not available: then it stays off.
	 */
	private relayIdentity(enabled: boolean): RelayIdentity | undefined {
		const file = join(mobileStateDir(this.environmentMainService.userDataPath), 'relay.bin');
		if (!enabled) {
			rmSync(file, { force: true });
			return undefined;
		}
		try {
			if (!safeStorage.isEncryptionAvailable()) {
				return undefined;
			}
			try {
				const stored: unknown = JSON.parse(safeStorage.decryptString(readFileSync(file)));
				if (isRelayIdentity(stored)) {
					return stored;
				}
			} catch {
				// no file yet, or one that cannot be read any more: start with a new room
			}
			const identity = newRelayIdentity();
			mkdirSync(dirname(file), { recursive: true });
			writeFileSync(file, safeStorage.encryptString(JSON.stringify(identity)), { mode: 0o600 });
			return identity;
		} catch (error) {
			this.logService.warn(`picode: the relay keys could not be kept safe (${error instanceof Error ? error.name : 'error'})`);
			return undefined;
		}
	}

	private apply(): void {
		const settings = this.readSettings();
		const config = childConfigFor(settings, {
			distributionRoot: distributionRootOf(this.environmentMainService),
			execPath: process.execPath,
			profileDir: this.profileDir(),
			userDataPath: this.environmentMainService.userDataPath,
		}, {
			addresses: offeredAddresses(networkInterfaces()),
			folderRules: this.folderRules(),
		}, settings.enabled ? this.relayIdentity(settings.relayEnabled) : undefined);
		this.setupProblem = undefined;
		if (config === undefined) {
			this.supervisor.stop();
		} else if ('problem' in config) {
			this.supervisor.stop();
			this.setupProblem = config.problem;
			this.publish(this.currentState());
		} else {
			this.supervisor.start(config);
		}
	}

	private folderRules() {
		const env = process.env;
		return {
			homeDir: homedir(),
			systemDirs: [env['WINDIR'], env['ProgramFiles'], env['ProgramFiles(x86)'], env['ProgramData']].filter((dir): dir is string => !!dir),
			// Never the phone's to work in: PiCode's own data, the pi profile, and the pi of the PATH.
			privateDirs: [this.environmentMainService.userDataPath, this.profileDir(), join(homedir(), '.pi')],
			isDirectory: (path: string) => { try { return statSync(path).isDirectory(); } catch { return false; } },
		};
	}

	/** Same rule as the connector's `internalProfileDir`: a portable pack moves the profile with its data folder. */
	private profileDir(): string {
		const portable = process.env['VSCODE_PORTABLE'];
		return join(portable !== undefined && portable.length > 0 ? portable : join(distributionRootOf(this.environmentMainService), 'data'), 'pi-agent');
	}

	private spawn(events: { onMessage(message: ChildMessage): void; onExit(code: number | null): void }) {
		// The editor's own executable, run as plain Node through the standard bootstrap, so the
		// bundled `ws` and `selfsigned` resolve exactly as they do for the editor's other helpers.
		const child = fork(FileAccess.asFileUri('bootstrap-fork').fsPath, ['--type=picodeMobile'], {
			silent: true,
			env: {
				...process.env,
				ELECTRON_RUN_AS_NODE: '1',
				VSCODE_ESM_ENTRYPOINT: 'vs/code/node/picodeMobile/childMain',
				VSCODE_PARENT_PID: String(process.pid),
			},
		});
		child.on('message', message => events.onMessage(message as ChildMessage));
		child.on('exit', code => {
			this.logService.info(`picode: the phone bridge process ended (${code})`);
			events.onExit(code);
		});
		child.on('error', error => this.logService.error(`picode: the phone bridge process failed: ${error.message}`));
		// What the child writes is for the log only, and never contains secrets: it prints none.
		child.stdout?.resume();
		child.stderr?.on('data', (chunk: Buffer) => this.logService.trace(`picode: phone bridge: ${chunk.toString().trim()}`));
		return {
			send: (message: ControllerMessage) => { if (child.connected) { child.send(message); } },
			kill: () => { child.kill(); },
		};
	}

	/** Bring a PiCode window forward and have it open the provider setup. `false` when there is no window. */
	private async openProviders(): Promise<boolean> {
		const window = this.windowsMainService.getLastActiveWindow() ?? this.windowsMainService.getWindows()[0];
		if (window === undefined) {
			return false;
		}
		window.focus({ mode: FocusMode.Force });
		window.send(OPEN_PROVIDERS_CHANNEL);
		return true;
	}

	private publish(state: BridgeState): void {
		const summary = state.kind === 'running' ? `listening on port ${state.port}` : state.kind === 'error' ? state.reason : state.kind;
		this.logService.info(`picode: the phone bridge is ${summary}`);
		for (const window of this.windowsMainService.getWindows()) {
			window.send(STATE_CHANNEL, state);
		}
	}
}
