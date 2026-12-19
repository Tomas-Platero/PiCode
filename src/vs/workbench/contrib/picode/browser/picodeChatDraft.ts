/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IViewsService } from '../../../services/views/common/viewsService.js';
import { ACTION_ID_NEW_CHAT } from '../../chat/browser/actions/chatActions.js';
import { ChatViewId, IChatWidgetService } from '../../chat/browser/chat.js';
import type { ChatViewPane } from '../../chat/browser/widgetHosts/viewPane/chatViewPane.js';

/**
 * Writes a request in a new chat without sending it, keeping the model the person had chosen.
 * A chat still blank is used before another one is added: the one in front, else the first blank tab.
 * Starting a chat and switching it to agent mode falls back to the default model, so the one in use
 * is read first and put back afterwards.
 */
export async function openPicodeChatDraft(commandService: ICommandService, chatWidgetService: IChatWidgetService, viewsService: IViewsService, query: string): Promise<void> {
	const current = () => chatWidgetService.lastFocusedWidget ?? chatWidgetService.getAllWidgets()[0];
	const widget = current();
	const before = widget?.input.selectedLanguageModel.get();
	const blank = widget?.viewModel && !widget.viewModel.model.getRequests().length && !widget.getInput().trim();
	if (!blank) {
		const view = await viewsService.openView<ChatViewPane>(ChatViewId);
		if (!await view?.showUnusedSession()) {
			await commandService.executeCommand(ACTION_ID_NEW_CHAT);
		}
	}
	await commandService.executeCommand('workbench.action.chat.open', { query, isPartialQuery: true, mode: 'agent' });
	const opened = current();
	if (before && opened && opened.input.selectedLanguageModel.get()?.identifier !== before.identifier) {
		opened.input.setCurrentLanguageModel(before, true);
	}
}
