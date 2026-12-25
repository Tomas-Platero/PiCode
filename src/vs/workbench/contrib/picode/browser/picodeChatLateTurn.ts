/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { CancellationToken } from '../../../../base/common/cancellation.js';
import { MarkdownString } from '../../../../base/common/htmlContent.js';
import { URI } from '../../../../base/common/uri.js';
import { generateUuid } from '../../../../base/common/uuid.js';
import { CommandsRegistry } from '../../../../platform/commands/common/commands.js';
import { IInstantiationService } from '../../../../platform/instantiation/common/instantiation.js';
import { ILogService } from '../../../../platform/log/common/log.js';
import { ChatAgentLocation } from '../../chat/common/constants.js';
import { IChatModelReference, IChatService } from '../../chat/common/chatService/chatService.js';
import { ChatModel } from '../../chat/common/model/chatModel.js';
import { IChatAgentService } from '../../chat/common/participants/chatAgents.js';
import { ChatRequestParser } from '../../chat/common/requestParser/chatRequestParser.js';

/** The chat participant the connector declares. */
const PICODE_AGENT_ID = 'picode.pi';

/**
 * What a late turn's request id starts with: the chat draws its line with a "carried on" icon
 * rather than the generic notice's check (`chatListRenderer.ts`).
 */
export const PICODE_LATE_TURN_ID_PREFIX = 'picode-late-';

/**
 * A turn pi ran on its own after the chat's answer closed (a background job ended and pi reacted):
 * the extension API cannot write to a closed answer, so the connector hands it here and it becomes
 * a finished entry of that conversation.
 *
 * What set it off is not a message the person wrote, so it is not drawn as one: it is a
 * system-initiated request, which the chat draws as a quiet line across the conversation
 * ("Continued on its own after … finished"), followed by pi's answer.
 *
 * A conversation that is not on screen is loaded to take the entry and let go again, which saves it:
 * a message from another chat usually arrives while that one is behind another tab.
 */
CommandsRegistry.registerCommand('picode.chat.addLateTurn', async (accessor, sessionResource: unknown, request: unknown, answer: unknown) => {
	if (typeof sessionResource !== 'string' || !sessionResource.includes(':') || typeof request !== 'string' || typeof answer !== 'string') {
		return;
	}
	const chatService = accessor.get(IChatService);
	const agentService = accessor.get(IChatAgentService);
	const instantiationService = accessor.get(IInstantiationService);
	const logService = accessor.get(ILogService);
	let reference: IChatModelReference | undefined;
	try {
		const resource = URI.parse(sessionResource);
		reference = await chatService.acquireOrLoadSession(resource, ChatAgentLocation.Chat, CancellationToken.None, 'picodeLateTurn');
		const model = reference?.object;
		if (!(model instanceof ChatModel)) {
			logService.trace('[picode.chat] a late turn found no conversation');
			return;
		}
		const parsed = instantiationService.createInstance(ChatRequestParser).parseChatRequest(resource, request);
		const entry = model.addRequest(parsed, { variables: [] }, 0, undefined, undefined, undefined, undefined, undefined, undefined,
			/* isCompleteAddedRequest */ true, undefined, undefined, `${PICODE_LATE_TURN_ID_PREFIX}${generateUuid()}`,
			/* isSystemInitiated */ true, /* systemInitiatedLabel */ request);
		model.acceptResponseProgress(entry, { kind: 'markdownContent', content: new MarkdownString(answer) }, true);
		model.setResponse(entry, {});
		// An entry added like this names no agent, and would be drawn with a generic icon.
		const agent = agentService.getAgent(PICODE_AGENT_ID);
		if (agent) {
			entry.response?.setAgent(agent);
		}
		entry.response?.complete();
	} catch (error) {
		logService.warn('[picode.chat] a late turn could not be added', error);
	} finally {
		reference?.dispose();
	}
});
