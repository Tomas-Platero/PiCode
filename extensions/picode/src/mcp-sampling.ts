/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * A connected server that asks for a model's help with its own work (MCP sampling).
 *
 * Off until the person picks a model for it, and with limits, because the server writes the
 * question and the person pays for the answer. The model gets only what the server sends: no
 * chat, no files and no tools.
 */

export interface SamplingMessage {
	readonly role: 'user' | 'assistant';
	readonly text: string;
}

export interface SamplingAnswer {
	readonly text: string;
	readonly model: string;
}

export interface SamplingHost {
	enabled(): boolean;
	answer(system: string | undefined, messages: readonly SamplingMessage[], maxTokens: number): Promise<SamplingAnswer>;
}

const MAX_TOKENS = 4_096;
const MAX_CHARS = 60_000;
/** Requests one server can make in a minute. */
const PER_MINUTE = 10;

/** The messages of a request; `undefined` when it carries something other than text. */
export function samplingMessages(params: unknown): readonly SamplingMessage[] | undefined {
	const list = (params as { messages?: unknown } | null)?.messages;
	if (!Array.isArray(list) || list.length === 0) {
		return undefined;
	}
	const messages: SamplingMessage[] = [];
	for (const entry of list) {
		const { role, content } = (entry ?? {}) as { role?: unknown; content?: unknown };
		const blocks = (Array.isArray(content) ? content : [content]) as ({ type?: unknown; text?: unknown } | null)[];
		if ((role !== 'user' && role !== 'assistant') || blocks.length === 0 || !blocks.every(block => block?.type === 'text' && typeof block.text === 'string')) {
			return undefined;
		}
		messages.push({ role, text: blocks.map(block => block!.text as string).join('\n') });
	}
	return messages.reduce((total, message) => total + message.text.length, 0) > MAX_CHARS ? undefined : messages;
}

interface ClientClass {
	prototype: { connect(transport: unknown): Promise<unknown> };
}

interface Client {
	meta?: { clientCapabilities?: Record<string, unknown> };
	setRequestHandler(method: string, handler: (params: unknown) => Promise<unknown>): void;
}

let host: SamplingHost | undefined;
const taught = new WeakSet<ClientClass>();

export function useSampling(next: SamplingHost): void {
	host = next;
}

/** Every client of this class says it can help from then on, while a model is picked. */
export function offerSampling(client: ClientClass, log: (line: string) => void, now: () => number = Date.now): void {
	if (taught.has(client)) {
		return;
	}
	taught.add(client);
	const connect = client.prototype.connect;
	client.prototype.connect = function (this: Client, transport: unknown) {
		if (host?.enabled() === true && this.meta?.clientCapabilities) {
			this.meta.clientCapabilities.sampling = {};
			let recent: number[] = [];
			this.setRequestHandler('sampling/createMessage', async params => {
				// The person may have turned it off since the server connected.
				if (host?.enabled() !== true) {
					throw new Error('Sampling is turned off.');
				}
				recent = recent.filter(at => now() - at < 60_000);
				if (recent.length >= PER_MINUTE) {
					log('an MCP server asked for the model too many times in a minute');
					throw new Error('Too many requests. Try again in a minute.');
				}
				const messages = samplingMessages(params);
				if (messages === undefined) {
					throw new Error('Only text messages of a reasonable size are supported.');
				}
				recent.push(now());
				const { systemPrompt, maxTokens } = params as { systemPrompt?: unknown; maxTokens?: unknown };
				const wanted = typeof maxTokens === 'number' && maxTokens > 0 ? Math.min(Math.floor(maxTokens), MAX_TOKENS) : MAX_TOKENS;
				const { text, model } = await host.answer(typeof systemPrompt === 'string' ? systemPrompt.slice(0, 8_000) : undefined, messages, wanted);
				return { role: 'assistant', content: { type: 'text', text }, model, stopReason: 'endTurn' };
			});
		}
		return connect.call(this, transport);
	};
}
