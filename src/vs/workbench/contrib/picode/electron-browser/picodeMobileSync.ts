/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { onUnexpectedError } from '../../../../base/common/errors.js';
import { Disposable } from '../../../../base/common/lifecycle.js';
import { ipcRenderer } from '../../../../base/parts/sandbox/electron-browser/globals.js';
import { CommandsRegistry, ICommandService } from '../../../../platform/commands/common/commands.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { MobileBridgeState, sameFiles } from '../common/picodeMobileState.js';
import { mobileEditorChatResult, mobileEditorPromptResult, mobilePhoneFiles, mobilePromptPhoneSession, mobileState, onMobileEditorChat, onMobileEditorPlan, onMobileEditorPrompt, onMobileState } from './picodeMobileIpc.js';

/**
 * Keeps the phone bridge and the chats of this window from writing to the same conversation.
 *
 * While the bridge runs, this window tells it every few seconds which conversations its chats
 * hold open (only when the list changes), so the phone is refused one that is open here. And when
 * a chat starts or ends on a phone, the list of conversations in the editor looks again, because
 * nothing watches that folder.
 */
const HELD_COMMAND = 'picode.agent.heldTranscripts';
const REFRESH_COMMAND = 'picode.mobile.refreshSessions';
const HELD_EVERY_MS = 5_000;
const PROVIDERS_COMMAND = 'picode.providersModels.open';
const CONNECTORS_COMMAND = 'picode.connectors.show';

class PicodeMobileSync extends Disposable implements IWorkbenchContribution {
	static readonly ID = 'workbench.contrib.picodeMobileSync';

	private state: MobileBridgeState = { kind: 'off' };

	private sent: readonly string[] | undefined;
	private timer: ReturnType<typeof setInterval> | undefined;

	constructor(@ICommandService private readonly commandService: ICommandService) {
		super();
		this._register(onMobileState(state => this.follow(state)));
		// The startup card asks where Remote Mobile stands: nothing while it is off, so it only shows up for people who turned it on.
		this._register(CommandsRegistry.registerCommand('picode.mobile.startupState', () => this.state.kind === 'running' ? 'ready' : this.state.kind === 'starting' ? 'starting' : this.state.kind === 'error' ? 'failed' : 'off'));
		const changed = () => { this.commandService.executeCommand(REFRESH_COMMAND).then(undefined, () => { /* the connector is not ready yet */ }); };
		ipcRenderer.on('vscode:picodeMobileSessionsChanged', changed);
		this._register({ dispose: () => ipcRenderer.removeListener('vscode:picodeMobileSessionsChanged', changed) });
		// The phone asked for the provider setup (it has none connected): open the same page the chat's setup card opens.
		const openProviders = () => { this.commandService.executeCommand(PROVIDERS_COMMAND, 'providers').then(undefined, onUnexpectedError); };
		ipcRenderer.on('vscode:picodeMobileOpenProviders', openProviders);
		this._register({ dispose: () => ipcRenderer.removeListener('vscode:picodeMobileOpenProviders', openProviders) });
		const openConnectors = () => { this.commandService.executeCommand(CONNECTORS_COMMAND).then(undefined, onUnexpectedError); };
		ipcRenderer.on('vscode:picodeMobileOpenConnectors', openConnectors);
		this._register({ dispose: () => ipcRenderer.removeListener('vscode:picodeMobileOpenConnectors', openConnectors) });
		this._register({ dispose: () => this.stop() });
		mobileState().then(state => this.follow(state), onUnexpectedError);
		// The connector asks these to keep the editor and the phone's pi sessions in step.
		this._register(CommandsRegistry.registerCommand('picode.mobile.phoneFiles', () => mobilePhoneFiles()));
		this._register(CommandsRegistry.registerCommand('picode.mobile.promptPhoneSession', (_accessor, file: unknown, message: unknown) => {
			if (typeof file !== 'string' || file.length === 0 || typeof message !== 'string' || message.trim().length === 0) {
				return Promise.resolve({ accepted: false, error: 'The message is empty.' });
			}
			return mobilePromptPhoneSession(file, message);
		}));
		// A message typed on the phone for a conversation a PiCode chat owns goes into that chat.
		this._register(onMobileEditorPrompt(request => {
			this.commandService.executeCommand<boolean>('picode.agent.sendToChatByTranscript', request.file, request.message).then(sent => {
				return mobileEditorPromptResult(request.id, sent === true);
			}, () => mobileEditorPromptResult(request.id, false));
		}));
		// A rename from the phone, or the usage it shows, for a conversation a PiCode chat owns.
		this._register(onMobileEditorChat(request => {
			const asked = request.name === undefined
				? this.commandService.executeCommand<unknown>('picode.agent.statsByTranscript', request.file)
				: this.commandService.executeCommand<unknown>('picode.agent.renameByTranscript', request.file, request.name);
			asked.then(result => mobileEditorChatResult(request.id, result), () => mobileEditorChatResult(request.id, undefined));
		}));
		// Plan mode toggled from the phone on a conversation a PiCode chat owns.
		this._register(onMobileEditorPlan(request => {
			this.commandService.executeCommand<boolean>('picode.agent.setPlanModeByTranscript', request.file, request.on).then(done => {
				return mobileEditorPromptResult(request.id, done === true);
			}, () => mobileEditorPromptResult(request.id, false));
		}));
	}

	private follow(state: MobileBridgeState): void {
		this.state = state;
		if (state.kind === 'running') {
			this.sent = undefined; // a bridge that just started knows nothing yet
			this.timer ??= setInterval(() => this.report(), HELD_EVERY_MS);
			this.report();
		} else {
			this.stop();
		}
	}

	private stop(): void {
		if (this.timer !== undefined) {
			clearInterval(this.timer);
			this.timer = undefined;
		}
	}

	private report(): void {
		if (this.state.kind !== 'running') {
			return;
		}
		this.commandService.executeCommand<string[]>(HELD_COMMAND).then(files => {
			const held = Array.isArray(files) ? files.filter(file => typeof file === 'string') : [];
			if (this.sent === undefined || !sameFiles(this.sent, held)) {
				this.sent = held;
				return ipcRenderer.invoke('vscode:picodeMobileHeld', held);
			}
			return undefined;
		}).then(undefined, () => { /* the connector is not ready yet: the next round tries again */ });
	}
}

registerWorkbenchContribution2(PicodeMobileSync.ID, PicodeMobileSync, WorkbenchPhase.AfterRestored);
