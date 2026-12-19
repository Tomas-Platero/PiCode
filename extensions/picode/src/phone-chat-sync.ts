/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { sessionReplay, type PiReplayTurn } from './sessions-provider';

/**
 * Keeps a conversation open in a PiCode chat and a phone's pi session in step.
 *
 * Only one process writes a transcript. When the phone owns the conversation, its pi process
 * appends to the `.jsonl` and this module tails it: every new user or assistant turn is added to
 * the open chat through the workbench (`picode.chat.phoneUser` / `phoneAssistant`), and a message
 * the person types in the chat is handed to the phone's session through the bridge. When the
 * editor owns it, the bridge's mirror tails the transcript and the phone's messages are injected
 * into the open chat through `picode.chat.sendMessage` (see `phoneRequestHandler`).
 */

/** Stable comparison key for a transcript path. */
export function transcriptKeyOf(file: string): string {
	return path.resolve(file).replace(/\\/g, '/').toLowerCase();
}

function sameText(left: string, right: string): boolean {
	const clean = (value: string) => value.replace(/\s+/g, ' ').trim();
	return clean(left) === clean(right);
}

/** Whether the phone bridge's own pi process is writing this transcript right now. */
export async function isPhoneOwned(file: string): Promise<boolean> {
	try {
		const files = await vscode.commands.executeCommand<unknown>('picode.mobile.phoneFiles');
		if (!Array.isArray(files)) {
			return false;
		}
		const wanted = transcriptKeyOf(file);
		return files.some(candidate => typeof candidate === 'string' && transcriptKeyOf(candidate) === wanted);
	} catch {
		return false;
	}
}

/** The transcript's last message, to tell whether the assistant's turn is finished (not a tool call still going). */
function lastMessage(text: string): { role?: unknown; stopReason?: unknown } | undefined {
	let last: { role?: unknown; stopReason?: unknown } | undefined;
	for (const line of text.split(/\r?\n/)) {
		if (line.trim().length === 0) continue;
		try {
			const record = JSON.parse(line) as { type?: unknown; message?: unknown };
			if (record.type === 'message' && typeof record.message === 'object' && record.message !== null) {
				last = record.message as { role?: unknown; stopReason?: unknown };
			}
		} catch {
			// a line half-written while pi appends: the next look reads it whole
		}
	}
	return last;
}

function turnFinished(text: string): boolean {
	const last = lastMessage(text);
	return last?.role === 'assistant' && last.stopReason !== 'toolUse';
}

interface Forwarding {
	readonly text: string;
	matchedUser: boolean;
	readonly answers: string[];
	readonly resolve: (answer: string) => void;
	readonly reject: (error: Error) => void;
}

class PhoneChatSync {
	private baseline: number;
	private forwarding: Forwarding | undefined;
	private stopped = false;
	private timer: ReturnType<typeof setTimeout> | undefined;
	private scanning = false;
	private signature: string | undefined;

	constructor(
		readonly file: string,
		readonly resource: string,
		private readonly log: (line: string) => void,
		initialTurns: number,
	) {
		this.baseline = initialTurns;
		this.schedule();
	}

	dispose(): void {
		if (this.stopped) return;
		this.stopped = true;
		if (this.timer !== undefined) {
			clearTimeout(this.timer);
			this.timer = undefined;
		}
		const forwarding = this.forwarding;
		this.forwarding = undefined;
		forwarding?.reject(new Error('The conversation was closed.'));
	}

	private schedule(): void {
		if (this.stopped) return;
		this.timer = setTimeout(() => { void this.scan().finally(() => this.schedule()); }, 350);
	}

	private readTurns(): { text: string; turns: PiReplayTurn[] } | undefined {
		try {
			const text = fs.readFileSync(this.file, 'utf8');
			return { text, turns: sessionReplay(text) };
		} catch {
			return undefined;
		}
	}

	private async scan(): Promise<void> {
		if (this.stopped || this.scanning) return;
		this.scanning = true;
		try {
			let stat: fs.Stats;
			try {
				stat = fs.statSync(this.file);
			} catch {
				return;
			}
			const signature = `${stat.size}:${stat.mtimeMs}`;
			if (signature === this.signature) return;
			this.signature = signature;
			const read = this.readTurns();
			if (read === undefined) return;
			const { text, turns } = read;
			if (turns.length < this.baseline) {
				this.baseline = turns.length;
			}
			if (turns.length === this.baseline) {
				return;
			}
			if (!await isPhoneOwned(this.file)) {
				// The editor owns it (or the phone let go): its own chat already shows these turns.
				this.baseline = turns.length;
				return;
			}
			const added = turns.slice(this.baseline);
			this.baseline = turns.length;
			const finished = turnFinished(text);
			const forwarding = this.forwarding;
			if (forwarding !== undefined) {
				for (const turn of added) {
					if (turn.role === 'user') {
						if (!forwarding.matchedUser && sameText(turn.text, forwarding.text)) {
							forwarding.matchedUser = true;
						}
						continue;
					}
					if (forwarding.matchedUser && typeof turn.text === 'string' && turn.text.trim().length > 0) {
						forwarding.answers.push(turn.text);
					}
				}
				if (forwarding.matchedUser && finished) {
					this.forwarding = undefined;
					forwarding.resolve(forwarding.answers.join('\n\n'));
				}
				return;
			}
			for (let index = 0; index < added.length; index++) {
				const turn = added[index];
				if (turn.role === 'user') {
					await vscode.commands.executeCommand('picode.chat.phoneUser', this.resource, turn.text).then(undefined, () => undefined);
				} else {
					const last = index === added.length - 1;
					const done = last && finished;
					await vscode.commands.executeCommand('picode.chat.phoneAssistant', this.resource, turn.text ?? '', turn.thinking ?? '', done).then(undefined, () => undefined);
				}
			}
		} catch (error) {
			this.log(`phone sync: ${error instanceof Error ? error.message : String(error)}`);
		} finally {
			this.scanning = false;
		}
	}

	/** Hands one message typed in PiCode to the phone's pi process and resolves with its answer. */
	async forward(text: string, token?: vscode.CancellationToken): Promise<string> {
		while (this.forwarding !== undefined) {
			if (token?.isCancellationRequested) throw new Error('Cancelled');
			await new Promise(resolve => setTimeout(resolve, 50));
		}
		return new Promise<string>((resolve, reject) => {
			let settled = false;
			const done = (action: () => void) => {
				if (settled) return;
				settled = true;
				cancellation?.dispose();
				action();
			};
			const forwarding: Forwarding = {
				text,
				matchedUser: false,
				answers: [],
				resolve: answer => done(() => resolve(answer)),
				reject: error => done(() => reject(error)),
			};
			const cancellation = token?.onCancellationRequested(() => {
				if (this.forwarding === forwarding) this.forwarding = undefined;
				forwarding.reject(new Error('Cancelled'));
			});
			this.forwarding = forwarding;
			void vscode.commands.executeCommand<{ readonly accepted?: boolean; readonly error?: string }>('picode.mobile.promptPhoneSession', this.file, text).then(result => {
				if (result?.accepted !== true) {
					if (this.forwarding === forwarding) this.forwarding = undefined;
					forwarding.reject(new Error(result?.error ?? 'The message could not be sent to the conversation on your phone.'));
				}
			}, error => {
				if (this.forwarding === forwarding) this.forwarding = undefined;
				forwarding.reject(error instanceof Error ? error : new Error(String(error)));
			});
		});
	}
}

const syncs = new Map<string, PhoneChatSync>();

function currentTurns(file: string): number {
	try {
		return sessionReplay(fs.readFileSync(file, 'utf8')).length;
	} catch {
		return 0;
	}
}

/** Starts (or keeps) the live link for one open conversation; stops when the token is cancelled. */
export function startPhoneChatSync(file: string, resource: string, log: (line: string) => void, token?: vscode.CancellationToken, initialTurns?: number): void {
	const existing = syncs.get(resource);
	if (existing !== undefined && transcriptKeyOf(existing.file) === transcriptKeyOf(file)) {
		if (token !== undefined && !token.isCancellationRequested) {
			token.onCancellationRequested(() => {
				if (syncs.get(resource) === existing) {
					syncs.delete(resource);
					existing.dispose();
				}
			});
		}
		return;
	}
	existing?.dispose();
	const sync = new PhoneChatSync(file, resource, log, initialTurns ?? currentTurns(file));
	syncs.set(resource, sync);
	if (token !== undefined && !token.isCancellationRequested) {
		token.onCancellationRequested(() => {
			if (syncs.get(resource) === sync) {
				syncs.delete(resource);
				sync.dispose();
			}
		});
	}
}

/** Sends a message typed in the open PiCode chat to the phone's session that owns the conversation. */
export async function forwardPromptToPhone(file: string, resource: string, text: string, log: (line: string) => void, token?: vscode.CancellationToken): Promise<string> {
	startPhoneChatSync(file, resource, log, undefined, undefined);
	const sync = syncs.get(resource);
	if (sync === undefined) {
		throw new Error('The conversation is not open.');
	}
	return sync.forward(text, token);
}

/**
 * The handler of a conversation the phone owns, when the editor's chat session API asks one
 * directly: the message goes to the phone and its answer is shown when it arrives.
 */
export function phoneRequestHandler(file: string, resource: string, log: (line: string) => void): vscode.ChatRequestHandler {
	return async (request, _context, response, token) => {
		const text = typeof request.prompt === 'string' ? request.prompt : '';
		if (text.trim().length === 0) {
			return {};
		}
		startPhoneChatSync(file, resource, log, undefined, undefined);
		try {
			const answer = await forwardPromptToPhone(file, resource, text, log, token);
			if (answer.trim().length > 0) {
				response.markdown(answer);
			}
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			response.markdown(`\n\n> ${vscode.l10n.t('PiCode: the conversation could not continue — {0}', message)}\n`);
		}
		return {};
	};
}

export function disposePhoneChatSyncs(): void {
	for (const sync of syncs.values()) {
		sync.dispose();
	}
	syncs.clear();
}
