/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { canTryAnotherModel } from './subagent-failure.ts';

/**
 * Keeps a chat going when its model cannot answer.
 *
 * pi repeats a failed request three times in about 14 seconds and then ends the turn. This runs at
 * that point, just before the turn settles:
 *
 *  - the provider refused or is down: the next model of `picode.chat.backupModels` takes over;
 *  - the connection dropped: it waits until the provider can be reached again and carries on.
 *
 * An error about the request itself (a bad image, a chat too long) is left alone: another model
 * would hit it too. The profile is never written: the chosen model stays chosen, and comes back
 * after `STAND_IN_MS`.
 *
 * No `vscode` import, so `node --test` runs this file directly.
 */

export const BACKUP_MODELS_SETTING = 'picode.chat.backupModels';

/** How long the next messages stay on the backup: going back at once would fail, and pay to reread the chat, on every message. */
const STAND_IN_MS = 10 * 60_000;
/** How long a chat waits for the connection. */
const WAIT_LIMIT_MS = 6 * 3_600_000;
const FIRST_WAIT_MS = 5_000;
const LONGEST_WAIT_MS = 30_000;
/** Times one message goes on with the same model after a drop while its provider answers. */
const SAME_MODEL_LIMIT = 3;
const PROBE_TIMEOUT_MS = 8_000;

interface RecoveryModel {
	readonly provider: string;
	readonly id: string;
	readonly name?: string;
	readonly baseUrl?: string;
	readonly contextWindow?: number;
	readonly cost?: { readonly input?: number; readonly output?: number };
}

interface RecoveryContext {
	readonly model?: RecoveryModel;
	readonly modelRegistry: {
		find(provider: string, id: string): RecoveryModel | undefined;
		isUsingOAuth?(model: RecoveryModel): boolean;
	};
	getContextUsage?(): { readonly tokens: number | null } | undefined;
}

interface SettleEvent {
	readonly outcome: string;
	readonly context: { readonly contextMessages: readonly unknown[] };
}

interface RecoveryPi {
	on(event: 'before_agent_start', handler: () => void): unknown;
	on(event: 'agent_before_settle', handler: (event: SettleEvent, ctx: RecoveryContext) => Promise<unknown>): unknown;
	setModel(model: RecoveryModel): Promise<boolean>;
}

export type RecoveryNotice =
	| { readonly kind: 'switched'; readonly from: string; readonly to: string; readonly provider: string; readonly model: string; readonly message: string; readonly unreachable: boolean; readonly pricier: boolean }
	| { readonly kind: 'waiting' }
	| { readonly kind: 'back' };

export interface ChatRecoveryOptions {
	/** The backups in order, as `provider/model`; read on every failure. */
	backups(): readonly string[];
	notify(notice: RecoveryNotice): void;
	reachable?(url: string): Promise<boolean>;
	sleep?(ms: number): Promise<void>;
}

/** The setting as a clean list: `provider/model`, no repeats. */
export function backupModelRefs(value: unknown): string[] {
	const refs = Array.isArray(value) ? value.filter((ref): ref is string => typeof ref === 'string' && /^[^/]+\/.+$/.test(ref)) : [];
	return [...new Set(refs)];
}

/** What kept the model from answering: its provider, the connection, or (undefined) the request itself. */
export function troubleOf(message: string): 'refused' | 'connection' | undefined {
	if (/too long|context.{0,20}(?:length|window)|maximum context/i.test(message)) {
		return undefined;
	}
	if (canTryAnotherModel(message) || /overloaded|at capacity|high demand|temporarily unavailable|service.?unavailable|internal.?server.?error|(?<![\w.])(?:500|502|503|504|520|524|525|529)(?![\w.])/i.test(message)) {
		return 'refused';
	}
	return /fetch failed|connection|network|socket|ECONN|ENOTFOUND|EAI_AGAIN|ENETUNREACH|EHOSTUNREACH|ETIMEDOUT|UND_ERR|timed? ?out|terminated/i.test(message) ? 'connection' : undefined;
}

/** Whether anything answers there. Any status counts; it goes through the same `fetch` (and proxy) as the models. */
async function answers(url: string): Promise<boolean> {
	try {
		await fetch(new URL(url).origin, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
		return true;
	} catch {
		return false;
	}
}

function onThisComputer(url: string): boolean {
	try {
		return /^(?:localhost|127\.\d+\.\d+\.\d+|\[::1\]|0\.0\.0\.0)$/.test(new URL(url).hostname);
	} catch {
		return false;
	}
}

function refOf(model: RecoveryModel): string {
	return `${model.provider}/${model.id}`;
}

/** The error that ended the run, when its last answer was one. */
function lastError(messages: readonly unknown[]): string | undefined {
	for (let index = messages.length - 1; index >= 0; index--) {
		const message = messages[index] as { role?: unknown; stopReason?: unknown; errorMessage?: unknown } | null;
		if (message?.role === 'assistant') {
			return message.stopReason === 'error' && typeof message.errorMessage === 'string' ? message.errorMessage : undefined;
		}
	}
	return undefined;
}

/** What one chat remembers between messages: the backup standing in, and a wait Stop can end. */
export class ChatRecovery {
	private stand: { readonly from: string; readonly to: string; readonly until: number } | undefined;
	private readonly waits = new Set<() => void>();
	private readonly now: () => number;

	constructor(now: () => number = Date.now) {
		this.now = now;
	}

	/** Whether the backup the chat is on should also answer this message. */
	standIn(chosen: string, current: string): boolean {
		return this.stand !== undefined && this.stand.from === chosen && this.stand.to === current && this.now() < this.stand.until;
	}

	/** Whether moving to this model only undoes a switch PiCode made, so there is nothing to ask. */
	returningTo(chosen: string): boolean {
		return this.stand?.from === chosen;
	}

	/** Ends a wait for the connection. */
	stop(): void {
		for (const end of [...this.waits]) {
			end();
		}
	}

	noteSwitch(from: string, to: string): void {
		const chosen = this.stand !== undefined && this.stand.to === from ? this.stand.from : from;
		this.stand = { from: chosen, to, until: this.now() + STAND_IN_MS };
	}

	/** Runs `ready` until it says yes. `false` when Stop or the limit came first. */
	async waitFor(ready: () => Promise<boolean>, sleep: (ms: number) => Promise<void>): Promise<boolean> {
		let stopped = false;
		let wake!: () => void;
		const stop = new Promise<void>(resolve => { wake = () => { stopped = true; resolve(); }; });
		this.waits.add(wake);
		const end = this.now() + WAIT_LIMIT_MS;
		try {
			for (let delay = FIRST_WAIT_MS; !stopped && this.now() < end; delay = Math.min(delay * 2, LONGEST_WAIT_MS)) {
				await Promise.race([sleep(delay), stop]);
				if (!stopped && await Promise.race([ready(), stop.then(() => false)])) {
					return !stopped;
				}
			}
			return false;
		} finally {
			this.waits.delete(wake);
		}
	}
}

export function chatRecoveryExtension(recovery: ChatRecovery, options: ChatRecoveryOptions): { name: string; hidden: boolean; factory: (pi: RecoveryPi) => void } {
	const reachable = options.reachable ?? answers;
	const sleep = options.sleep ?? (ms => new Promise<void>(resolve => { setTimeout(resolve, ms); }));
	return {
		name: 'picode-chat-recovery',
		hidden: true,
		factory: pi => {
			let tried = new Set<string>();
			let repeated = 0;
			pi.on('before_agent_start', () => {
				tried = new Set();
				repeated = 0;
			});

			const goOn = (content: string) => ({
				entries: [{ type: 'custom_message', customType: 'picode-chat-recovery', display: false, content }],
				continue: true,
			});

			const candidates = (ctx: RecoveryContext): RecoveryModel[] => {
				const tokens = ctx.getContextUsage?.()?.tokens ?? 0;
				return options.backups().flatMap(ref => {
					const slash = ref.indexOf('/');
					const model = tried.has(ref) ? undefined : ctx.modelRegistry.find(ref.slice(0, slash), ref.slice(slash + 1));
					return model === undefined || (model.contextWindow !== undefined && model.contextWindow <= tokens) ? [] : [model];
				});
			};

			const switchFrom = async (current: RecoveryModel, message: string, ctx: RecoveryContext, usable: (model: RecoveryModel) => Promise<boolean>) => {
				for (const model of candidates(ctx)) {
					if (!await usable(model)) {
						continue;
					}
					tried.add(refOf(model));
					if (!await pi.setModel(model).catch(() => false)) {
						continue;
					}
					recovery.noteSwitch(refOf(current), refOf(model));
					// A subscription is not paid per message, so its list price says nothing.
					const pricier = ctx.modelRegistry.isUsingOAuth?.(model) !== true && (model.cost?.input ?? 0) > (current.cost?.input ?? 0);
					options.notify({ kind: 'switched', from: current.name ?? current.id, to: model.name ?? model.id, provider: current.provider, model: current.id, message, unreachable: troubleOf(message) === 'connection', pricier });
					return goOn('The previous model could not finish its answer and you are taking over. Carry on with the task from where it stopped, without repeating what is already done.');
				}
				return undefined;
			};

			pi.on('agent_before_settle', async (event, ctx) => {
				const current = ctx.model;
				const message = event.outcome === 'error' ? lastError(event.context.contextMessages) : undefined;
				const trouble = message === undefined ? undefined : troubleOf(message);
				if (current === undefined || message === undefined || trouble === undefined) {
					return undefined;
				}
				tried.add(refOf(current));
				if (trouble === 'refused') {
					return switchFrom(current, message, ctx, async () => true);
				}

				const resume = () => goOn('The connection dropped while you were answering and it is back. Carry on from where you stopped, without repeating what is already done.');
				const url = current.baseUrl;
				if (url === undefined || url.length === 0) {
					return switchFrom(current, message, ctx, async () => true);
				}
				if (await reachable(url)) {
					if (repeated < SAME_MODEL_LIMIT) {
						repeated++;
						return resume();
					}
					return switchFrom(current, message, ctx, async () => true);
				}
				// Its provider does not answer: a backup that does means the connection is fine.
				const switched = await switchFrom(current, message, ctx, model => model.baseUrl === undefined ? Promise.resolve(false) : reachable(model.baseUrl));
				if (switched !== undefined || onThisComputer(url)) {
					return switched;
				}
				options.notify({ kind: 'waiting' });
				if (!await recovery.waitFor(() => reachable(url), sleep)) {
					return undefined;
				}
				options.notify({ kind: 'back' });
				return resume();
			});
		},
	};
}
