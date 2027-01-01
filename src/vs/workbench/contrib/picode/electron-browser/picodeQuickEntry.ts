/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { mainWindow } from '../../../../base/browser/window.js';
import { timeout } from '../../../../base/common/async.js';
import { Disposable } from '../../../../base/common/lifecycle.js';
import { ipcRenderer } from '../../../../base/parts/sandbox/electron-browser/globals.js';
import { localize } from '../../../../nls.js';
import { CommandsRegistry } from '../../../../platform/commands/common/commands.js';
import { ILogService } from '../../../../platform/log/common/log.js';
import { INotificationService } from '../../../../platform/notification/common/notification.js';
import { GlobalShortcutName, GlobalShortcutStatus, IQuickEntryMessage } from '../../../../platform/window/common/picodeQuickEntry.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { IHostService } from '../../../services/host/browser/host.js';
import { ChatViewPaneTarget, IChatWidget, IChatWidgetService } from '../../chat/browser/chat.js';
import { IChatService } from '../../chat/common/chatService/chatService.js';
import { ChatAgentLocation, ChatModeKind } from '../../chat/common/constants.js';
import { GLOBAL_SHORTCUT_STATUS_COMMAND } from '../common/picodeQuickEntryCommands.js';

/** Registered by the connector: before that, a message would have nobody to answer it. */
const CONNECTOR_COMMAND = 'picode.agent.sessionFor';
const CONNECTOR_READY_TIMEOUT_MS = 60_000;

/**
 * The window half of the quick entry box (the main half is `code/electron-main/picodeQuickEntryWindow.ts`):
 * starts a new chat with what was written there. If it cannot be sent, the text is left in the chat box.
 */
class PicodeQuickEntry extends Disposable implements IWorkbenchContribution {

	static readonly ID = 'workbench.contrib.picodeQuickEntry';

	/** One at a time: two quick messages must not land in the same chat. */
	private queue: Promise<void> = Promise.resolve();

	constructor(
		@IChatService private readonly chatService: IChatService,
		@IChatWidgetService private readonly chatWidgetService: IChatWidgetService,
		@IHostService private readonly hostService: IHostService,
		@INotificationService private readonly notificationService: INotificationService,
		@ILogService private readonly logService: ILogService,
	) {
		super();
		const onMessage = (_: unknown, message: unknown) => {
			const { text } = message as IQuickEntryMessage;
			this.queue = this.queue.then(() => this.start(text));
		};
		ipcRenderer.on('vscode:picodeQuickEntry', onMessage);
		this._register({ dispose: () => ipcRenderer.removeListener('vscode:picodeQuickEntry', onMessage) });
	}

	private async start(text: string): Promise<void> {
		let widget: IChatWidget | undefined;
		try {
			const ref = this.chatService.startNewLocalSession(ChatAgentLocation.Chat);
			try {
				widget = await this.chatWidgetService.openSession(ref.object.sessionResource, ChatViewPaneTarget);
				if (!widget) {
					throw new Error('the chat could not be shown');
				}
				await this.connectorReady();
				const agentMode = widget.input.currentChatModesObs.get().findModeByName(ChatModeKind.Agent);
				if (agentMode) {
					widget.input.setChatMode(agentMode.id, true, true);
				}
				if (!await widget.acceptInput(text, { storeToHistory: true })) {
					throw new Error('the chat did not take the message');
				}
			} finally {
				ref.dispose();
			}
		} catch (error) {
			this.logService.error('picode: the quick entry message could not be sent', error);
			widget?.input.setValue(text, false);
			this.notificationService.error(widget
				? localize('picodeQuickEntryNotSent', "The message from the quick entry box was not sent. It is in the chat box, ready to send.")
				: localize('picodeQuickEntryLost', "The message from the quick entry box could not be sent: {0}", text));
			await this.hostService.focus(mainWindow);
		}
	}

	private async connectorReady(): Promise<void> {
		const deadline = Date.now() + CONNECTOR_READY_TIMEOUT_MS;
		while (!CommandsRegistry.getCommand(CONNECTOR_COMMAND)) {
			if (Date.now() > deadline) {
				throw new Error('the agent was not ready in time');
			}
			await timeout(250);
		}
	}
}

registerWorkbenchContribution2(PicodeQuickEntry.ID, PicodeQuickEntry, WorkbenchPhase.BlockRestore);

CommandsRegistry.registerCommand(GLOBAL_SHORTCUT_STATUS_COMMAND, (_accessor, name: GlobalShortcutName): Promise<GlobalShortcutStatus> => ipcRenderer.invoke('vscode:picodeGlobalShortcutStatus', name) as Promise<GlobalShortcutStatus>);
