/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/**
 * A turn pi runs on its own, after the chat's own turn ended: a background job finished and pi
 * reacts to it. The chat's answer is already closed by then, so nothing it did would reach the
 * screen; this collects it into one entry the conversation can show.
 *
 * Nothing is invented: the entry says what set the turn off, the steps pi took, and what it wrote.
 *
 * No `vscode` import, so `node --test` runs this file directly.
 */

import { agentsBlock, isSubagentTool, stepLabel, stepsBlock } from './agent-cards.ts';
import { gentleJobNoticeOf, type GentleJob } from './background-jobs.ts';
import { l10n } from './l10n.ts';
import { toolProgress } from './progress.ts';

/** The parts of pi's events this reads. */
export interface LateTurnEvent {
	readonly type: string;
	readonly message?: unknown;
	readonly assistantMessageEvent?: { readonly type?: unknown; readonly delta?: unknown };
	readonly toolName?: string;
	readonly args?: unknown;
}

/** One finished turn, ready for the conversation. */
export interface LateTurn {
	/** What set it off, in the words the person reads: a line across the chat, not a message of theirs. */
	readonly request: string;
	/** The steps it took folded into one line, its agents and what it wrote, as Markdown. */
	readonly answer: string;
}

/** The line that says pi carried on by itself, and what set it off. */
export function lateTurnRequest(job: GentleJob | undefined): string {
	if (job === undefined) {
		return l10n.t('Continued on its own');
	}
	const name = job.label ?? l10n.t('Background job');
	switch (job.outcome) {
		case 'finished': return l10n.t('Continued on its own after "{0}" finished', name);
		case 'failed': return l10n.t('Continued on its own after "{0}" failed', name);
		case 'stopped': return l10n.t('Continued on its own after "{0}" was stopped', name);
		case 'running': return l10n.t('Continued on its own after an update from "{0}"', name);
	}
}

/** gentle-pi's entry for a message another session sent (`orchestrator_send_message`). */
const SESSION_MESSAGE_TYPE = 'gentle-agents.orchestrator-message';

/** What another chat said, without the ids gentle-pi puts in front of it. */
export function sessionMessageOf(message: unknown): string | undefined {
	const record = message as { customType?: unknown; content?: unknown } | undefined;
	if (record?.customType !== SESSION_MESSAGE_TYPE || typeof record.content !== 'string') {
		return undefined;
	}
	return record.content.replace(/^Session message from \S+ \(correlation \S+\):\s*/, '').trim() || undefined;
}

/** What another chat said, as a quote. */
export function quoteOf(text: string): string {
	return text.split('\n').map(line => `> ${line}`).join('\n');
}

/** Follows one session's events and hands back each turn that ran with no chat turn around it. */
export class LateTurnCollector {
	private collecting = false;
	private job: GentleJob | undefined;
	/** What another chat sent, when that is what set this turn off. */
	private received: string | undefined;
	/** The steps it took, in order. */
	private steps: string[] = [];
	/** What it wrote, paragraph by paragraph. */
	private texts: string[] = [];
	private text = '';
	/** When it first worked with an agent: its agents card covers from then. */
	private agentsSince: number | undefined;

	/** What the agent is doing in a late turn right now. */
	activity: string | undefined;

	/**
	 * `chat` names the conversation for the agents card; `onAgents` hears when that card starts, so
	 * its rows can be told apart from a later card's. `now` is the clock, for tests.
	 */
	private readonly chat: string | undefined;
	private readonly onAgents: ((since: number) => void) | undefined;
	private readonly now: () => number;

	constructor(chat?: string, onAgents?: (since: number) => void, now: () => number = Date.now) {
		this.chat = chat;
		this.onAgents = onAgents;
		this.now = now;
	}

	/** Whether a late turn is running. */
	get running(): boolean {
		return this.collecting;
	}

	/** `chatTurnOpen`: the chat has an answer open for this session, so that answer shows everything. */
	accept(event: LateTurnEvent, chatTurnOpen: boolean): LateTurn | undefined {
		switch (event.type) {
			case 'message_end': {
				// The notice comes before the turn it starts.
				const job = chatTurnOpen ? undefined : gentleJobNoticeOf(event.message);
				if (job !== undefined) {
					this.job = job;
				}
				if (!chatTurnOpen) {
					this.received = sessionMessageOf(event.message) ?? this.received;
				}
				this.endText();
				return undefined;
			}
			case 'agent_start':
				if (!chatTurnOpen && !this.collecting) {
					this.collecting = true;
				}
				return undefined;
			case 'message_update': {
				const delta = event.assistantMessageEvent;
				if (this.collecting && !chatTurnOpen && delta?.type === 'text_delta' && typeof delta.delta === 'string') {
					this.text += delta.delta;
				}
				return undefined;
			}
			case 'tool_execution_start':
				if (this.collecting && !chatTurnOpen && typeof event.toolName === 'string') {
					this.endText();
					this.activity = toolProgress(event.toolName, event.args);
					if (isSubagentTool(event.toolName)) {
						// Agents get their card, not a step: the card says who they are and how they are doing.
						if (this.agentsSince === undefined && this.chat !== undefined) {
							this.agentsSince = this.now();
							this.onAgents?.(this.agentsSince);
						}
					} else {
						this.steps.push(stepLabel(event.toolName, event.args));
					}
				}
				return undefined;
			case 'agent_settled':
				return this.finish();
			default:
				return undefined;
		}
	}

	private endText(): void {
		const text = this.text.trim();
		this.text = '';
		if (text.length > 0) {
			this.texts.push(text);
		}
	}

	private finish(): LateTurn | undefined {
		this.endText();
		const parts: string[] = [];
		if (this.collecting && (this.steps.length > 0 || this.texts.length > 0 || this.agentsSince !== undefined)) {
			if (this.steps.length > 0) {
				parts.push(stepsBlock(this.steps));
			}
			if (this.agentsSince !== undefined && this.chat !== undefined) {
				parts.push(agentsBlock({ chat: this.chat, since: this.agentsSince }));
			}
			parts.push(...this.texts.map(text => `\n\n${text}\n\n`));
		}
		const quoted = this.received === undefined ? '' : `${quoteOf(this.received)}\n\n`;
		const turn = parts.length > 0
			? { request: this.received === undefined ? lateTurnRequest(this.job) : l10n.t('A message from another chat'), answer: quoted + parts.join('').trim() }
			: undefined;
		this.received = undefined;
		this.collecting = false;
		this.job = undefined;
		this.steps = [];
		this.texts = [];
		this.agentsSince = undefined;
		this.activity = undefined;
		return turn;
	}
}
