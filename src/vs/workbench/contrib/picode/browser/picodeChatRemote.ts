/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

import { MarkdownString } from '../../../../base/common/htmlContent.js';
import { URI } from '../../../../base/common/uri.js';
import { generateUuid } from '../../../../base/common/uuid.js';
import { CommandsRegistry } from '../../../../platform/commands/common/commands.js';
import { IInstantiationService } from '../../../../platform/instantiation/common/instantiation.js';
import { ILogService } from '../../../../platform/log/common/log.js';
import { ChatViewPaneTarget, IChatWidgetService } from '../../chat/browser/chat.js';
import { IChatService } from '../../chat/common/chatService/chatService.js';
import { ChatModel, ChatRequestModel } from '../../chat/common/model/chatModel.js';
import { IChatAgentService } from '../../chat/common/participants/chatAgents.js';
import { ChatRequestParser } from '../../chat/common/requestParser/chatRequestParser.js';

/** The chat participant the connector declares. */
const PICODE_AGENT_ID = 'picode.pi';
/** The id prefix of a turn added because the phone wrote it. */
const PHONE_REQUEST_PREFIX = 'picode-phone-';

/**
 * What the editor's open chat shows for a phone-written turn, keyed by the chat session resource.
 * The phone's conversation is written by the bridge's pi process; its transcript reaches the open
 * chat as user and assistant turns, added here so both screens show the same conversation live.
 */
const openPhoneResponses = new Map<string, { readonly request: ChatRequestModel; hasText: boolean; hasThinking: boolean }>();

function parseResource(value: unknown): URI | undefined {
	if (typeof value !== 'string' || !value.includes(':')) {
		return undefined;
	}
	try {
		return URI.parse(value);
	} catch {
		return undefined;
	}
}

/**
 * Sends a message into a chat that is already open in the window (or opens it), as if the person
 * had typed it: it becomes a normal user turn and the chat's own handler answers. Used when the
 * phone writes to a conversation a PiCode chat owns.
 */
CommandsRegistry.registerCommand('picode.chat.sendMessage', async (accessor, resourceArg: unknown, text: unknown) => {
	if (typeof text !== 'string' || text.trim().length === 0) {
		return false;
	}
	const uri = parseResource(resourceArg);
	if (uri === undefined) {
		return false;
	}
	const widgetService = accessor.get(IChatWidgetService);
	const logService = accessor.get(ILogService);
	try {
		const widget = widgetService.getWidgetBySessionResource(uri) ?? await widgetService.openSession(uri, ChatViewPaneTarget);
		if (!widget) {
			return false;
		}
		// The chat's answer arrives in its own time; the phone sees it through the transcript mirror.
		const response = await widget.acceptInput(text, { noCommandDetection: true, storeToHistory: false });
		return response !== undefined;
	} catch (error) {
		logService.error('picode: a message from the phone could not be sent to the chat', error);
		return false;
	}
});

/** One user turn written on the phone: added to the open chat as a normal request with its answer still to come. */
CommandsRegistry.registerCommand('picode.chat.phoneUser', (accessor, resourceArg: unknown, text: unknown) => {
	if (typeof text !== 'string' || text.trim().length === 0) {
		return false;
	}
	const uri = parseResource(resourceArg);
	if (uri === undefined) {
		return false;
	}
	const model = accessor.get(IChatService).getSession(uri);
	if (!(model instanceof ChatModel)) {
		return false;
	}
	const key = uri.toString();
	const existing = openPhoneResponses.get(key);
	if (existing?.request.response && !existing.request.response.isComplete) {
		model.setResponse(existing.request, {});
		existing.request.response.complete();
	}
	const parser = accessor.get(IInstantiationService).createInstance(ChatRequestParser);
	const agent = accessor.get(IChatAgentService).getAgent(PICODE_AGENT_ID);
	const request = model.addRequest(
		parser.parseChatRequest(uri, text),
		{ variables: [] },
		0,
		undefined,
		agent,
		undefined,
		undefined,
		undefined,
		undefined,
		undefined,
		undefined,
		undefined,
		`${PHONE_REQUEST_PREFIX}${generateUuid()}`,
	);
	if (agent) {
		request.response?.setAgent(agent);
	}
	openPhoneResponses.set(key, { request, hasText: false, hasThinking: false });
	return true;
});

/**
 * The phone's answer for the open turn: thinking and markdown are added as they arrive in the
 * transcript; `done` closes the answer. A phone turn that has no open user request (a job it
 * finished late) becomes a quiet system-initiated turn, like a background job's answer.
 */
CommandsRegistry.registerCommand('picode.chat.phoneAssistant', (accessor, resourceArg: unknown, text: unknown, thinking: unknown, done: unknown) => {
	const uri = parseResource(resourceArg);
	if (uri === undefined) {
		return false;
	}
	const model = accessor.get(IChatService).getSession(uri);
	if (!(model instanceof ChatModel)) {
		return false;
	}
	const key = uri.toString();
	let open = openPhoneResponses.get(key);
	if (open?.request.response?.isComplete) {
		openPhoneResponses.delete(key);
		open = undefined;
	}
	const answer = typeof text === 'string' ? text : '';
	const reason = typeof thinking === 'string' ? thinking : '';
	if (open === undefined) {
		// A chat opened while the phone was still answering has the turn's request with its answer
		// pending: the answer goes there. Anything else becomes a quiet system-initiated turn.
		const last = model.getRequests().at(-1);
		if (last?.response && !last.response.isComplete) {
			open = { request: last, hasText: false, hasThinking: false };
			openPhoneResponses.set(key, open);
		} else {
			const parser = accessor.get(IInstantiationService).createInstance(ChatRequestParser);
			const agent = accessor.get(IChatAgentService).getAgent(PICODE_AGENT_ID);
			const firstLine = (answer.trim() || reason.trim()).split(/\r?\n/, 1)[0]?.trim() ?? '';
			const label = firstLine.length > 80 ? `${firstLine.slice(0, 77)}…` : firstLine.length > 0 ? firstLine : '…';
			const request = model.addRequest(
				parser.parseChatRequest(uri, ''),
				{ variables: [] },
				0,
				undefined,
				agent,
				undefined,
				undefined,
				undefined,
				undefined,
				true,
				undefined,
				undefined,
				`${PHONE_REQUEST_PREFIX}${generateUuid()}`,
				true,
				label,
			);
			if (agent) {
				request.response?.setAgent(agent);
			}
			open = { request, hasText: false, hasThinking: false };
			openPhoneResponses.set(key, open);
		}
	}
	if (reason.trim().length > 0 && !open.hasThinking) {
		model.acceptResponseProgress(open.request, { kind: 'thinking', value: reason }, true);
		open.hasThinking = true;
	}
	if (answer.length > 0) {
		model.acceptResponseProgress(open.request, { kind: 'markdownContent', content: new MarkdownString(open.hasText ? `\n\n${answer}` : answer) }, true);
		open.hasText = true;
	}
	if (done === true) {
		model.setResponse(open.request, {});
		open.request.response?.complete();
		openPhoneResponses.delete(key);
	}
	return true;
});
