/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * A server's question before it changes something (MCP elicitation). Google asks one before it
 * creates a calendar event. The agent's client does not offer it, so this editor adds it.
 *
 * Nothing is ever accepted on the person's behalf: without their click the answer is "no".
 */

import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Shows the server's message and resolves the person's answer: with `choices`, the index of the one
 * clicked; without, 0 for Allow. `undefined` when they close or cancel.
 */
export type AskToConfirm = (message: string, choices?: string[], app?: string) => Promise<number | undefined>;

/** The chat whose message is running: its question shows there, as a card, instead of a dialog. */
export const chatConfirm = new AsyncLocalStorage<AskToConfirm>();

/** The name to show for a server: Google's say `calendarmcp`, others their product name. */
export function appNameOf(server: { name?: unknown; title?: unknown } | undefined): string | undefined {
	const name = typeof server?.title === 'string' ? server.title : typeof server?.name === 'string' ? server.name : undefined;
	const google = /^([a-z]+)mcp$/.exec(name ?? '');
	return google ? `Google ${google[1][0].toUpperCase()}${google[1].slice(1)}` : name;
}

interface Field {
	type?: unknown;
	default?: unknown;
	enum?: unknown[];
	enumNames?: unknown[];
	oneOf?: { const?: unknown; title?: unknown }[];
}

interface Elicitation {
	mode?: unknown;
	message?: unknown;
	requestedSchema?: { properties?: Record<string, Field>; required?: unknown };
}

export type ElicitationResult = { action: 'accept'; content: Record<string, unknown> } | { action: 'decline' };

/** The options of a field the person picks from, each with the words to show. */
function choicesOf(field: Field): { value: unknown; label: string }[] | undefined {
	const list = Array.isArray(field.oneOf)
		? field.oneOf.map(option => ({ value: option.const, label: String(option.title ?? option.const) }))
		: Array.isArray(field.enum)
			? field.enum.map((value, at) => ({ value, label: String(field.enumNames?.[at] ?? value) }))
			: undefined;
	return list?.length ? list : undefined;
}

export async function answerElicitation(params: Elicitation | undefined, ask: AskToConfirm, log: (line: string) => void, app?: string): Promise<ElicitationResult> {
	const properties = params?.requestedSchema?.properties ?? {};
	const required = Array.isArray(params?.requestedSchema?.required) ? params.requestedSchema.required as string[] : [];
	// Switches are set to yes and what the server proposes is kept; one choice is the person's to make.
	const content: Record<string, unknown> = {};
	const choices: { name: string; options: { value: unknown; label: string }[] }[] = [];
	for (const [name, field] of Object.entries(properties)) {
		const options = choicesOf(field);
		if (options) {
			choices.push({ name, options });
		} else if (field.type === 'boolean') {
			content[name] = true;
		} else if (field.default !== undefined) {
			content[name] = field.default;
		}
	}
	const missing = required.filter(name => content[name] === undefined && !choices.some(choice => choice.name === name));
	if ((params?.mode ?? 'form') !== 'form' || typeof params?.message !== 'string' || choices.length > 1 || missing.length > 0) {
		log(`an MCP server asked for something this editor cannot answer (${JSON.stringify(params?.requestedSchema ?? params?.mode)})`);
		return { action: 'decline' };
	}
	const [choice] = choices;
	const picked = await ask(params.message.slice(0, 1000), choice?.options.map(option => option.label), app);
	if (picked === undefined) {
		return { action: 'decline' };
	}
	if (choice) {
		content[choice.name] = choice.options[picked].value;
	}
	return { action: 'accept', content };
}

interface ClientClass {
	prototype: { connect(transport: unknown): Promise<unknown> };
}

interface Client {
	/** What the client tells servers it can do; read on every connect and request. */
	meta: { clientCapabilities: Record<string, unknown> };
	readonly serverInfo?: { name?: unknown; title?: unknown };
	setRequestHandler(method: string, handler: (params: Elicitation) => Promise<ElicitationResult>): void;
}

let asker: AskToConfirm | undefined;
const taught = new WeakSet<ClientClass>();

/** Set once at start-up, before any chat connects a server. */
export function useConfirm(ask: AskToConfirm): void {
	asker = ask;
}

/** Every client of this class declares the question and answers it from then on. */
export function offerConfirmations(client: ClientClass, log: (line: string) => void): void {
	if (taught.has(client)) {
		return;
	}
	taught.add(client);
	const connect = client.prototype.connect;
	client.prototype.connect = function (this: Client, transport: unknown) {
		if (asker && this.meta?.clientCapabilities) {
			this.meta.clientCapabilities.elicitation = { form: {} };
			this.setRequestHandler('elicitation/create', params => answerElicitation(params, chatConfirm.getStore() ?? asker!, log, appNameOf(this.serverInfo)));
		}
		return connect.call(this, transport);
	};
}
