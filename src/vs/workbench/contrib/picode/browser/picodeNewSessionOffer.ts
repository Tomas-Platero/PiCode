/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { URI } from '../../../../base/common/uri.js';
import { CommandsRegistry } from '../../../../platform/commands/common/commands.js';
import { ILogService } from '../../../../platform/log/common/log.js';
import { ChatViewPaneTarget, IChatWidgetService } from '../../chat/browser/chat.js';
import { IChatService } from '../../chat/common/chatService/chatService.js';
import { ChatAgentLocation, ChatModeKind } from '../../chat/common/constants.js';

/**
 * The editor's half of new session offers (`extensions/picode/src/new-session-offer.ts`): when the
 * user picks "New session", a new chat opens in front, in agent mode, and receives pi's brief. It is
 * its own session, so it gets its own row in Sessions, in both layouts. The chat the offer came from
 * keeps answering in the background and links here.
 *
 * Returns the new chat's resource once the brief is on its way; it does not wait for the answer.
 */
CommandsRegistry.registerCommand('picode.chat.startSessionWithBrief', async (accessor, brief: unknown): Promise<string | undefined> => {
	if (typeof brief !== 'string' || brief.trim().length === 0) {
		return undefined;
	}
	const chatService = accessor.get(IChatService);
	const chatWidgetService = accessor.get(IChatWidgetService);
	const logService = accessor.get(ILogService);
	const ref = chatService.startNewLocalSession(ChatAgentLocation.Chat);
	try {
		const resource = ref.object.sessionResource;
		const widget = await chatWidgetService.openSession(resource, ChatViewPaneTarget);
		if (!widget || widget.viewModel?.sessionResource.toString() !== resource.toString()) {
			ref.dispose();
			return undefined;
		}
		const agentMode = widget.input.currentChatModesObs.get().findModeByName(ChatModeKind.Agent);
		if (agentMode) {
			widget.input.setChatMode(agentMode.id, true, true);
		}
		// Not awaited: the chat that asked is still in its own turn and only needs to know where the
		// work went. The session is held until its brief is sent.
		void widget.acceptInput(brief, { noCommandDetection: true, storeToHistory: false })
			.catch(error => logService.error('picode: the new session could not send its brief', error))
			.finally(() => ref.dispose());
		return resource.toString();
	} catch (error) {
		ref.dispose();
		logService.error('picode: a new session could not be started', error);
		return undefined;
	}
});

/** Brings a chat to the front by its resource: the "Open the new session" link of an offer's card. */
CommandsRegistry.registerCommand('picode.chat.openSession', async (accessor, resource: unknown) => {
	if (typeof resource !== 'string' || !resource.includes(':')) {
		return;
	}
	await accessor.get(IChatWidgetService).openSession(URI.parse(resource), ChatViewPaneTarget);
});
