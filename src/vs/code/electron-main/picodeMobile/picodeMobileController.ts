/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { fork } from 'child_process';
import { statSync } from 'fs';
import { homedir, networkInterfaces } from 'os';
import { join } from 'path';
import { validatedIpcMain } from '../../../base/parts/ipc/electron-main/ipcMain.js';
import { Disposable, toDisposable } from '../../../base/common/lifecycle.js';
import { FileAccess } from '../../../base/common/network.js';
import { IConfigurationService } from '../../../platform/configuration/common/configuration.js';
import { IEnvironmentMainService } from '../../../platform/environment/electron-main/environmentMainService.js';
import { ILogService } from '../../../platform/log/common/log.js';
import { FocusMode } from '../../../platform/native/common/native.js';
import { IWindowsMainService } from '../../../platform/windows/electron-main/windows.js';
import { emptyConnectors, parseConnectorsSnapshot, sameConnectors, type IssuesCall, type MobileConnectorsSnapshot } from '../../node/picodeMobile/connectors.js';
import type { EditorChatCall } from '../../node/picodeMobile/editorChat.js';
import type { ChildMessage, ChildResult, ControllerMessage } from '../../node/picodeMobile/childProtocol.js';
import type { HostAction } from '../../node/picodeMobile/protocol.js';
import { offeredAddresses } from '../../node/picodeMobile/network.js';
import {
	childConfigFor, DEFAULT_MOBILE_HOST, DEFAULT_MOBILE_PORT, MOBILE_SETTING_DEFAULT_MODEL, MOBILE_SETTING_DEFAULT_PLAN, MOBILE_SETTING_DEFAULT_THINKING,
	MOBILE_SETTING_ENABLED, MOBILE_SETTING_FOLDERS, MOBILE_SETTING_HOST, MOBILE_SETTING_PORT, MOBILE_SETTING_VOICE_ENABLED, MOBILE_SETTING_VOICE_INTERIM,
	MOBILE_SETTING_VOICE_LANGUAGE, MOBILE_SHARED_SETTING_KEYS, MobileSettings, mobileStateDir, sharedSettingsOf,
} from '../../node/picodeMobile/settings.js';
import { describeTranscription } from '../../node/picodeMobile/transcribe.js';
import { emptyTasks, parseTasksSnapshot, sameTasks, type MobileTasksSnapshot } from '../../node/picodeMobile/tasks.js';
import { emptyWorkspaces, parseWorkspacesSnapshot, readMobileWorkspaces, sameWorkspaces, writeMobileWorkspaces, type MobileWorkspacesSnapshot } from '../../node/picodeMobile/workspaces.js';
import { BridgeSupervisor, BridgeState } from '../../node/picodeMobile/supervisor.js';
import { unref } from '../../node/picodeMobile/unref.js';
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
/** The phone asked for the Connectors page. */
const OPEN_CONNECTORS_CHANNEL = 'vscode:picodeMobileOpenConnectors';
/** Each window reports PiCode's connectors, for the phone's Connectors page. */
const SET_CONNECTORS_CHANNEL = 'vscode:picodeMobileSetConnectors';
/** One window reads GitHub or Jira issues for the phone, and answers with the same id. */
const ISSUES_CHANNEL = 'vscode:picodeMobileIssues';
const ISSUES_RESULT_CHANNEL = 'vscode:picodeMobileIssuesResult';
/** A message written on the phone for a conversation a PiCode chat owns: windows put it in the open chat. */
const EDITOR_PROMPT_CHANNEL = 'vscode:picodeMobileEditorPrompt';
const EDITOR_PLAN_CHANNEL = 'vscode:picodeMobileEditorPlan';
const EDITOR_PROMPT_RESULT_CHANNEL = 'vscode:picodeMobileEditorPromptResult';
const EDITOR_CHAT_CHANNEL = 'vscode:picodeMobileEditorChat';
const EDITOR_CHAT_RESULT_CHANNEL = 'vscode:picodeMobileEditorChatResult';
const SET_WORKSPACES_CHANNEL = 'vscode:picodeMobileSetWorkspaces';
/** Each window reports the tasks and agents PiCode is running, for the phone's Tasks screen. */
const SET_TASKS_CHANNEL = 'vscode:picodeMobileSetTasks';
/** Transcripts the phone's own sessions are writing right now, so the editor shows them in step without writing them. */
const PHONE_FILES_CHANNEL = 'vscode:picodeMobilePhoneFiles';
/** Read-only view of which transcription backend the mobile bridge will use (never any API key). */
const TRANSCRIPTION_STATUS_CHANNEL = 'vscode:picodeMobileTranscriptionStatus';
/** A message typed in the PiCode editor for a conversation the phone owns. */
const PHONE_PROMPT_CHANNEL = 'vscode:picodeMobilePhonePrompt';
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
		this.supervisor.onHostAction(async action => this.openPage(action));
		this.supervisor.onIssuesRequest(call => this.askWindowIssues(call));
		this.supervisor.onEditorPrompt((file, message) => this.forwardEditorPrompt(file, message));
		this.supervisor.onEditorPlan((file, on) => this.forwardEditorPlan(file, on));
		this.supervisor.onEditorChat((file, call) => this.askEditorChat(file, call));
		validatedIpcMain.handle(PHONE_FILES_CHANNEL, async () => {
			try {
				if (this.supervisor.state.kind !== 'running') return [];
				const result = await this.supervisor.request({ kind: 'phone_files' }, 5_000);
				return result.kind === 'phone_files' ? [...result.files] : [];
			} catch {
				return [];
			}
		});
		this._register(toDisposable(() => validatedIpcMain.removeHandler(PHONE_FILES_CHANNEL)));
		validatedIpcMain.handle(PHONE_PROMPT_CHANNEL, async (_event, file: unknown, message: unknown) => {
			if (typeof file !== 'string' || file.length === 0 || file.length > 1000 || typeof message !== 'string' || message.length === 0 || message.length > 1_000_000) {
				return { accepted: false, error: 'The message is not valid.' };
			}
			try {
				const result = await this.supervisor.request({ kind: 'phone_prompt', file, message }, 130_000);
				if (result.kind !== 'phone_prompt') return { accepted: false, error: 'The conversation on the phone did not answer.' };
				return result;
			} catch (error) {
				return { accepted: false, error: error instanceof Error ? error.message : String(error) };
			}
		});
		this._register(toDisposable(() => validatedIpcMain.removeHandler(PHONE_PROMPT_CHANNEL)));
		validatedIpcMain.handle(EDITOR_PROMPT_RESULT_CHANNEL, async (_event, id: unknown, ok: unknown) => {
			if (typeof id !== 'string') return false;
			const pending = this.editorPrompts.get(id);
			if (pending !== undefined) {
				if (ok === true) {
					clearTimeout(pending.timer);
					this.editorPrompts.delete(id);
					pending.resolve(true);
				} else if (--pending.waiting <= 0) {
					clearTimeout(pending.timer);
					this.editorPrompts.delete(id);
					pending.resolve(false);
				}
			}
			return true;
		});
		this._register(toDisposable(() => validatedIpcMain.removeHandler(EDITOR_PROMPT_RESULT_CHANNEL)));
		validatedIpcMain.handle(EDITOR_CHAT_RESULT_CHANNEL, async (_event, id: unknown, result: unknown) => {
			const pending = typeof id === 'string' ? this.editorChats.get(id) : undefined;
			// A window without that chat answers nothing; the last one to say so settles it.
			if (pending !== undefined && ((result !== undefined && result !== null) || --pending.waiting <= 0)) {
				clearTimeout(pending.timer);
				this.editorChats.delete(id as string);
				pending.resolve(result ?? undefined);
			}
		});
		this._register(toDisposable(() => validatedIpcMain.removeHandler(EDITOR_CHAT_RESULT_CHANNEL)));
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
		validatedIpcMain.handle(TRANSCRIPTION_STATUS_CHANNEL, async () => describeTranscription({
			stateDir: mobileStateDir(this.environmentMainService.userDataPath),
			env: process.env,
		}));
		this._register(toDisposable(() => validatedIpcMain.removeHandler(TRANSCRIPTION_STATUS_CHANNEL)));
		this._register(toDisposable(this.supervisor.onSessionsChanged(() => this.windowsMainService.getWindows().forEach(window => window.send(SESSIONS_CHANGED_CHANNEL)))));
		this._register(toDisposable(this.supervisor.onDevicesChanged(() => this.windowsMainService.getWindows().forEach(window => window.send(DEVICES_CHANGED_CHANNEL)))));
		// A VPN going down or a new network can take the chosen address away: stop and say so, never switch to another one.
		const watcher = setInterval(() => { if (this.supervisor.state.kind === 'running') { this.apply(); } }, ADDRESS_WATCH_MS);
		this._register(toDisposable(() => clearInterval(watcher)));
		this._register(configurationService.onDidChangeConfiguration(e => {
			if ([MOBILE_SETTING_ENABLED, MOBILE_SETTING_HOST, MOBILE_SETTING_PORT, MOBILE_SETTING_FOLDERS].some(key => e.affectsConfiguration(key))) {
				this.apply();
			} else if (MOBILE_SHARED_SETTING_KEYS.some(key => e.affectsConfiguration(key))) {
				// Defaults and voice switches reach the running child and its phones without restarting it.
				this.supervisor.updateSharedSettings(sharedSettingsOf(this.readSettings()));
			}
		}));
		this._register(toDisposable(() => this.supervisor.stop()));
		this.workspaces = readMobileWorkspaces(mobileStateDir(this.environmentMainService.userDataPath), this.folderRules());
		validatedIpcMain.handle(SET_WORKSPACES_CHANNEL, async (_event, snapshot: unknown) => {
			const next = parseWorkspacesSnapshot(snapshot, this.folderRules());
			if (!sameWorkspaces(next, this.workspaces)) {
				this.workspaces = next;
				try {
					writeMobileWorkspaces(mobileStateDir(this.environmentMainService.userDataPath), next);
				} catch (error) {
					this.logService.error(`picode: could not save the phone workspaces: ${error instanceof Error ? error.message : String(error)}`);
				}
				// Switch the running bridge to the new workspace live; restarting it would drop open phone chats.
				const folders = this.readSettings().folders;
				this.supervisor.updateWorkspaces(next, folders);
				this.logService.info('picode: the phone workspaces changed; phones were told');
			}
			return next;
		});
		this._register(toDisposable(() => validatedIpcMain.removeHandler(SET_WORKSPACES_CHANNEL)));
		validatedIpcMain.handle(SET_TASKS_CHANNEL, async (_event, snapshot: unknown) => {
			const next = parseTasksSnapshot(snapshot);
			if (!sameTasks(next, this.tasks)) {
				this.tasks = next;
				// The tasks are live state, not saved on disk: a restarted bridge starts empty and the next report fills it.
				this.supervisor.updateTasks(next);
			}
			return next;
		});
		this._register(toDisposable(() => validatedIpcMain.removeHandler(SET_TASKS_CHANNEL)));
		validatedIpcMain.handle(SET_CONNECTORS_CHANNEL, async (_event, snapshot: unknown) => {
			const next = parseConnectorsSnapshot(snapshot);
			if (next.available && !sameConnectors(next, this.connectors)) {
				this.connectors = next;
				this.supervisor.updateConnectors(next);
			}
		});
		this._register(toDisposable(() => validatedIpcMain.removeHandler(SET_CONNECTORS_CHANNEL)));
		validatedIpcMain.handle(ISSUES_RESULT_CHANNEL, async (_event, id: unknown, result: unknown) => {
			if (typeof id === 'string') {
				this.issueRequests.get(id)?.(result);
			}
		});
		this._register(toDisposable(() => validatedIpcMain.removeHandler(ISSUES_RESULT_CHANNEL)));
		this.apply();
	}

	private workspaces: MobileWorkspacesSnapshot = emptyWorkspaces();
	private tasks: MobileTasksSnapshot = emptyTasks();
	private connectors: MobileConnectorsSnapshot = emptyConnectors();
	private readonly issueRequests = new Map<string, (result: unknown) => void>();
	private nextIssueRequest = 1;

	private readonly heldByWindow = new Map<number, string[]>();
	private readonly editorPrompts = new Map<string, { readonly resolve: (ok: boolean) => void; readonly timer: ReturnType<typeof setTimeout>; waiting: number }>();
	private nextEditorPrompt = 1;
	private readonly editorChats = new Map<string, { readonly resolve: (result: unknown) => void; readonly timer: ReturnType<typeof setTimeout>; waiting: number }>();
	private nextEditorChat = 1;

	/** The conversations any window holds open, as one list for the bridge. */
	private publishHeld(): void {
		this.supervisor.setHeld([...new Set([...this.heldByWindow.values()].flat())]);
	}

	/** Ask every window to put this message in the chat that holds the transcript; the one that has it answers yes. */
	private forwardEditorPrompt(file: string, message: string): Promise<boolean> {
		const windows = this.windowsMainService.getWindows();
		if (windows.length === 0) {
			return Promise.resolve(false);
		}
		const id = `p${this.nextEditorPrompt++}`;
		return new Promise<boolean>(resolve => {
			const timer = setTimeout(() => { this.editorPrompts.delete(id); resolve(false); }, 10_000);
			unref(timer);
			this.editorPrompts.set(id, { resolve, timer, waiting: windows.length });
			for (const window of windows) {
				window.send(EDITOR_PROMPT_CHANNEL, { id, file, message });
			}
		});
	}

	/** Ask every window to toggle plan mode in the chat that holds the transcript; one that has it answers yes. */
	private forwardEditorPlan(file: string, on: boolean): Promise<boolean> {
		const windows = this.windowsMainService.getWindows();
		if (windows.length === 0) {
			return Promise.resolve(false);
		}
		const id = `p${this.nextEditorPrompt++}`;
		return new Promise<boolean>(resolve => {
			const timer = setTimeout(() => { this.editorPrompts.delete(id); resolve(false); }, 8_000);
			unref(timer);
			this.editorPrompts.set(id, { resolve, timer, waiting: windows.length });
			for (const window of windows) {
				window.send(EDITOR_PLAN_CHANNEL, { id, file, on });
			}
		});
	}

	/** Ask every window about the chat that holds the transcript; the one that has it answers. */
	private askEditorChat(file: string, call: EditorChatCall): Promise<unknown> {
		const windows = this.windowsMainService.getWindows();
		if (windows.length === 0) {
			return Promise.resolve(undefined);
		}
		const id = `c${this.nextEditorChat++}`;
		return new Promise<unknown>(resolve => {
			const timer = setTimeout(() => { this.editorChats.delete(id); resolve(undefined); }, 7_000);
			unref(timer);
			this.editorChats.set(id, { resolve, timer, waiting: windows.length });
			for (const window of windows) {
				window.send(EDITOR_CHAT_CHANNEL, { id, file, call });
			}
		});
	}

	/** The connections belong to the account, not to a window, so the last active one answers. */
	private askWindowIssues(call: IssuesCall): Promise<unknown> {
		const window = this.windowsMainService.getLastActiveWindow() ?? this.windowsMainService.getWindows()[0];
		if (window === undefined) {
			return Promise.resolve({ state: 'noWindow' });
		}
		const id = `i${this.nextIssueRequest++}`;
		return new Promise(resolve => {
			const settle = (result: unknown) => {
				clearTimeout(timer);
				this.issueRequests.delete(id);
				resolve(result);
			};
			const timer = setTimeout(() => settle({ state: 'offline' }), 45_000);
			unref(timer);
			this.issueRequests.set(id, settle);
			window.send(ISSUES_CHANNEL, { id, call });
		});
	}

	private ask(call: Parameters<BridgeSupervisor['request']>[0]): Promise<ChildResult> {
		return this.supervisor.request(call);
	}

	/** A new one-time code for a phone. For the setup page, which is not a workbench window; never logged. */
	async pairPhone(): Promise<ChildResult & { kind: 'pair' }> {
		const result = await this.ask({ kind: 'pair' });
		if (result.kind !== 'pair') { throw new Error('The phone connection did not answer.'); }
		return result;
	}

	/** Starts the connection again after a problem; nothing happens while it works or is off. */
	retry(): void {
		if (this.currentState().kind === 'error') { this.apply(); }
	}

	/** The paired phones, or none while the connection is off. */
	async pairedPhones(): Promise<readonly { readonly id: string; readonly name: string }[]> {
		if (this.supervisor.state.kind !== 'running') { return []; }
		const result = await this.ask({ kind: 'devices' });
		return result.kind === 'devices' ? result.devices.map(({ id, name }) => ({ id, name })) : [];
	}

	currentState(): BridgeState {
		return this.setupProblem !== undefined ? { kind: 'error', reason: this.setupProblem } : this.supervisor.state;
	}

	private readSettings(): MobileSettings {
		const get = <T>(key: string, fallback: T): T => this.configurationService.getValue<T>(key) ?? fallback;
		const manual = get<string[]>(MOBILE_SETTING_FOLDERS, []);
		const automatic = this.workspaces.workspaces.flatMap(workspace => [...workspace.folders]);
		// The same folder can arrive from both lists with a different drive-letter case; keep one.
		const seen = new Set<string>();
		const folders = [...manual, ...automatic].filter(folder => {
			const key = folder.replace(/[\\/]+$/, '').toLowerCase();
			if (seen.has(key)) return false;
			seen.add(key);
			return true;
		});
		return {
			enabled: get<boolean>(MOBILE_SETTING_ENABLED, false) === true,
			host: get<string>(MOBILE_SETTING_HOST, DEFAULT_MOBILE_HOST),
			port: get<number>(MOBILE_SETTING_PORT, DEFAULT_MOBILE_PORT),
			folders,
			defaultModel: get<string>(MOBILE_SETTING_DEFAULT_MODEL, ''),
			defaultThinking: get<string>(MOBILE_SETTING_DEFAULT_THINKING, 'default'),
			defaultPlan: get<boolean>(MOBILE_SETTING_DEFAULT_PLAN, false) === true,
			voiceEnabled: get<boolean>(MOBILE_SETTING_VOICE_ENABLED, true) !== false,
			voiceLanguage: get<string>(MOBILE_SETTING_VOICE_LANGUAGE, ''),
			voiceInterim: get<boolean>(MOBILE_SETTING_VOICE_INTERIM, true) !== false,
		};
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
		});
		this.setupProblem = undefined;
		if (config === undefined) {
			this.supervisor.stop();
		} else if ('problem' in config) {
			this.supervisor.stop();
			this.setupProblem = config.problem;
			this.publish(this.currentState());
		} else {
			this.supervisor.start({ ...config, workspaces: this.workspaces, tasks: this.tasks, connectors: this.connectors });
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

	/** Bring a PiCode window forward and have it open the page the phone asked for. `false` when there is no window. */
	private async openPage(action: HostAction): Promise<boolean> {
		const window = this.windowsMainService.getLastActiveWindow() ?? this.windowsMainService.getWindows()[0];
		if (window === undefined) {
			return false;
		}
		window.focus({ mode: FocusMode.Force });
		window.send(action === 'open_connectors' ? OPEN_CONNECTORS_CHANNEL : OPEN_PROVIDERS_CHANNEL);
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
