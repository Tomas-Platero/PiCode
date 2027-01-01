/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Goal mode: the chat keeps working, step after step, until what the person asked for is done
 * (docs/GOAL-MODE.md).
 *
 * A step is one answer of the model with the actions it takes. The whole goal runs inside one chat
 * request: when pi would end its turn (`agent_before_settle`) and the goal is not met, it goes on.
 * It ends when the model says so with proof, when it needs the person, at the step limit, or when
 * the person pauses or stops it. What publishes or deletes always asks first (`goal-guard.ts`), and
 * is refused when nobody can be asked.
 *
 * No `vscode` import, so `node --test` runs this file directly.
 */

import { riskOf, type Risk } from './goal-guard.ts';

export const GOAL_TOOL = 'goal_update';
/** The step limit of a goal, and how many more each Continue gives. */
export const GOAL_STEPS_SETTING = 'picode.chat.goalSteps';
export const DEFAULT_GOAL_STEPS = 50;
/** Read by the agents a goal starts, which run in their own process (`subagent-model-fallback.ts`). */
export const GOAL_ENV = 'PICODE_GOAL_RUNNING';

const CONTEXT_TYPE = 'picode-goal-context';
const ENTRY_TYPE = 'picode-goal';
/** Rounds in a row with no action at all before the goal waits for the person. */
const IDLE_LIMIT = 3;
/** How long a round waits for a command left running before the model looks at it again. */
const JOB_WAIT_MS = 60_000;
const POLL_MS = 500;

/**
 * - `running`: working; `pausing`: finishing the step under way;
 * - `paused`: by the person, or by an error; `limit`: at the step limit;
 * - `needsYou`: only the person can unblock it; `stuck`: it stopped taking actions;
 * - `done`: met.
 */
export type GoalState = 'running' | 'pausing' | 'paused' | 'limit' | 'needsYou' | 'stuck' | 'done';

export interface Goal {
	readonly text: string;
	readonly step: number;
	readonly limit: number;
	readonly state: GoalState;
}

const STATES: ReadonlySet<string> = new Set<GoalState>(['running', 'pausing', 'paused', 'limit', 'needsYou', 'stuck', 'done']);

export function goalSteps(value: unknown): number {
	return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : DEFAULT_GOAL_STEPS;
}

/** What `/goal …` asks for. */
export function parseGoalArgs(args: string): { readonly kind: 'show' | 'continue' | 'pause' | 'stop' } | { readonly kind: 'start'; readonly text: string } {
	const text = args.trim();
	const word = text.toLowerCase();
	if (text.length === 0) {
		return { kind: 'show' };
	}
	return word === 'continue' || word === 'pause' || word === 'stop' ? { kind: word } : { kind: 'start', text };
}

/** A goal kept in the conversation. One that was running when PiCode closed comes back paused. */
export function savedGoal(data: unknown): Goal | undefined {
	const { text, step, limit, state } = (data ?? {}) as Record<string, unknown>;
	if (typeof text !== 'string' || text.length === 0 || typeof step !== 'number' || typeof limit !== 'number' || typeof state !== 'string' || !STATES.has(state)) {
		return undefined;
	}
	return { text, step, limit, state: state === 'running' || state === 'pausing' ? 'paused' : state as GoalState };
}

/** The goal of a conversation file, for a chat nobody has written in since PiCode opened. */
export function goalOfTranscript(text: string): Goal | undefined {
	const line = text.split('\n').findLast(entry => entry.includes(`"${ENTRY_TYPE}"`) && /"customType"\s*:\s*"picode-goal"/.test(entry));
	try {
		return line === undefined ? undefined : savedGoal((JSON.parse(line) as { data?: unknown }).data);
	} catch {
		return undefined;
	}
}

/** How many ended goals are remembered. */
const ENDED_KEPT = 50;

/** The goals of this window, one per chat. */
export class Goals {
	private readonly goals = new Map<string, Goal>();
	/** Goals ended while their conversation was not open, where the end could not be written. */
	private ended: readonly string[];
	private readonly listeners = new Set<(chatKey: string, goal: Goal | undefined, previous: Goal | undefined) => void>();

	private readonly keepEnded: (ended: readonly string[]) => void;

	constructor(ended: readonly string[] = [], keepEnded: (ended: readonly string[]) => void = () => undefined) {
		this.ended = ended;
		this.keepEnded = keepEnded;
	}

	get(chatKey: string): Goal | undefined {
		return this.goals.get(chatKey);
	}

	isRunning(chatKey: string): boolean {
		return this.goals.get(chatKey)?.state === 'running';
	}

	anyRunning(): boolean {
		return [...this.goals.values()].some(goal => goal.state === 'running' || goal.state === 'pausing');
	}

	onDidChange(listener: (chatKey: string, goal: Goal | undefined, previous: Goal | undefined) => void): { dispose(): void } {
		this.listeners.add(listener);
		return { dispose: () => { this.listeners.delete(listener); } };
	}

	start(chatKey: string, text: string, limit: number): void {
		this.set(chatKey, { text, step: 0, limit, state: 'running' });
	}

	/** Goes on with a goal that stopped. A goal at its limit gets `more` steps. */
	resume(chatKey: string, more: number): boolean {
		const goal = this.goals.get(chatKey);
		if (goal === undefined || goal.state === 'done') {
			return false;
		}
		if (goal.state !== 'running') {
			this.set(chatKey, { ...goal, state: 'running', limit: goal.step >= goal.limit ? goal.step + more : goal.limit });
		}
		return true;
	}

	/** Asks a running goal to stop once its step ends. */
	pause(chatKey: string): void {
		if (this.isRunning(chatKey)) {
			this.move(chatKey, 'pausing');
		}
	}

	/** The chat's request ended: a goal still going has nothing to run on, so it is paused. */
	halt(chatKey: string): void {
		const state = this.goals.get(chatKey)?.state;
		if (state === 'running' || state === 'pausing') {
			this.move(chatKey, 'paused');
		}
	}

	clear(chatKey: string): void {
		const goal = this.goals.get(chatKey);
		if (goal !== undefined) {
			this.ended = [...this.ended, endedMark(chatKey, goal)].slice(-ENDED_KEPT);
			this.keepEnded(this.ended);
			this.set(chatKey, undefined);
		}
	}

	move(chatKey: string, state: GoalState): void {
		const goal = this.goals.get(chatKey);
		if (goal !== undefined && goal.state !== state) {
			this.set(chatKey, { ...goal, state });
		}
	}

	countStep(chatKey: string): Goal | undefined {
		const goal = this.goals.get(chatKey);
		if (goal === undefined) {
			return undefined;
		}
		this.set(chatKey, { ...goal, step: goal.step + 1 });
		return this.goals.get(chatKey);
	}

	restore(chatKey: string, goal: Goal): void {
		if (!this.goals.has(chatKey) && !this.ended.includes(endedMark(chatKey, goal))) {
			this.set(chatKey, goal);
		}
	}

	private set(chatKey: string, goal: Goal | undefined): void {
		const previous = this.goals.get(chatKey);
		if (goal === undefined) {
			this.goals.delete(chatKey);
		} else {
			this.goals.set(chatKey, goal);
		}
		for (const listener of [...this.listeners]) {
			listener(chatKey, goal, previous);
		}
	}
}

/** The step tells the same goal asked again apart from the one that ended. */
function endedMark(chatKey: string, goal: Goal): string {
	return JSON.stringify([chatKey, goal.step, goal.limit, goal.text]);
}

/* ------------------------------------------------------------------ *
 * What the model is told
 * ------------------------------------------------------------------ */

function goalContext(goal: Goal): string {
	return `[GOAL]
The user gave you a goal and leaves you working on it. Keep going, step by step, until it is met:
<goal>
${goal.text}
</goal>
- Work on your own: decide the ordinary details yourself and do not stop to ask what you can find out or try.
- Check the real result (run the tests, open the output) before you say it is met. Then call ${GOAL_TOOL} with status "done" and the proof.
- When only the user can unblock it (a decision that is theirs, access, a password), call ${GOAL_TOOL} with status "needs_user" and what you need.
- Do not publish, send or delete anything the goal does not need. When it does, just run it: the user is asked by the editor itself, so do not ask as well. If they say no, carry on without it.
- You have ${Math.max(0, goal.limit - goal.step)} steps left; each of your answers with its actions is one.`;
}

function goOnMessage(goal: Goal): string {
	return `The goal is not closed yet: "${goal.text}". Step ${goal.step} of ${goal.limit}. Carry on with what is left. If it is met, check it and call ${GOAL_TOOL} with status "done"; if only the user can unblock it, call it with status "needs_user".`;
}

const LIMIT_MESSAGE = 'The step limit of this goal was reached, so no more actions run now. In a few short lines, tell the user what is done and what is left. The user can continue it.';

/* ------------------------------------------------------------------ *
 * The extension every chat session carries
 * ------------------------------------------------------------------ */

interface ToolResult {
	readonly content: { type: 'text'; text: string }[];
	readonly details: undefined;
}

interface BoundaryEvent {
	readonly outcome: string;
	readonly continue: boolean;
}

interface GoalContext {
	abort(): void;
	hasPendingMessages?(): boolean;
	readonly sessionManager?: { getBranch(): readonly unknown[] };
}

/** The part of pi's extension API this needs. */
export interface GoalPi {
	on(event: 'session_start', handler: (event: unknown, ctx: GoalContext) => void): unknown;
	on(event: 'before_agent_start', handler: (event: { messageType?: string }) => unknown): unknown;
	on(event: 'context', handler: (event: { messages: unknown[] }) => unknown): unknown;
	on(event: 'tool_call', handler: (event: { toolName: string; input: unknown }) => Promise<unknown>): unknown;
	on(event: 'tool_result', handler: (event: { toolName: string; isError: boolean }) => void): unknown;
	on(event: 'turn_end', handler: (event: BoundaryEvent & { toolResults: readonly unknown[] }, ctx: GoalContext) => unknown): unknown;
	on(event: 'agent_before_settle', handler: (event: BoundaryEvent, ctx: GoalContext) => Promise<unknown>): unknown;
	appendEntry(customType: string, data: unknown): void;
	registerTool(tool: {
		name: string;
		label: string;
		description: string;
		parameters: unknown;
		execute(toolCallId: string, params: unknown): Promise<ToolResult>;
	}): void;
}

/** What the person answered about a risky action. `undefined`: nobody could be asked. */
export type RiskAnswer = { readonly allowed: true } | { readonly allowed: false; readonly said?: string } | undefined;

export interface GoalHooks {
	readonly goals: Goals;
	/** Asks the person about one risky action, in the chat. */
	ask(risk: Risk): Promise<RiskAnswer>;
	/** Whether the person already said yes to this very action a moment ago (gentle-pi's own question). */
	alreadyAllowed?(risk: Risk): boolean;
	/** A message of the person waits: the goal lets it in and goes on with it. */
	yields(): boolean;
	/** Agents still working, and commands left running, for this chat. */
	busy(): { readonly agents: boolean; readonly jobs: boolean };
	sleep?(ms: number): Promise<void>;
	now?(): number;
}

/** Whether a question another guard asked showed the risky part of this action: its title, then the command. */
export function previewShows(question: string, risk: Risk): boolean {
	const flat = (text: string) => text.replace(/\s+/g, ' ').trim();
	const command = flat(question.split('\n').slice(1).join(' '));
	const what = flat(risk.what).replace(/…$/, '');
	return what.length > 0 && command.includes(what);
}

const FILE_TOOLS: ReadonlySet<string> = new Set(['edit', 'write', 'multi_edit', 'apply_patch']);

/** Whether a message is the hidden goal instruction. */
function isGoalContext(message: unknown): boolean {
	return (message as { customType?: unknown } | undefined)?.customType === CONTEXT_TYPE;
}

function hidden(content: string): { type: 'custom_message'; customType: string; display: false; content: string } {
	return { type: 'custom_message', customType: CONTEXT_TYPE, display: false, content };
}

/** One listener per chat writes its goal into the conversation: a rebuilt session replaces the old one. */
const keepers = new Map<string, { dispose(): void }>();

export function goalExtension(chatKey: string, hooks: GoalHooks): { name: string; hidden: true; factory: (pi: GoalPi) => void } {
	const { goals } = hooks;
	const sleep = hooks.sleep ?? (ms => new Promise<void>(resolve => { setTimeout(resolve, ms); }));
	const now = hooks.now ?? Date.now;
	return {
		name: 'picode-goal',
		hidden: true,
		factory: pi => {
			let acted = false;
			let idle = 0;
			/** Files changed since the last action that could have checked them. */
			let unchecked = false;
			let warned = false;

			pi.on('session_start', (_event, ctx) => {
				const entries = ctx.sessionManager?.getBranch() ?? [];
				const last = entries.filter(entry => (entry as { customType?: unknown } | null)?.customType === ENTRY_TYPE).at(-1);
				const goal = savedGoal((last as { data?: unknown } | undefined)?.data);
				if (goal !== undefined) {
					goals.restore(chatKey, goal);
				}
				keepers.get(chatKey)?.dispose();
				keepers.set(chatKey, goals.onDidChange((key, current, previous) => {
					// Steps alone are not written: a long goal would fill the conversation with them.
					if (key === chatKey && (current?.state !== previous?.state || current?.text !== previous?.text)) {
						try {
							pi.appendEntry(ENTRY_TYPE, current ?? {});
						} catch {
							// The session is gone: the goal still lives in the window.
						}
					}
				}));
			});

			pi.on('before_agent_start', event => {
				const goal = goals.get(chatKey);
				if (goal?.state !== 'running' || (event.messageType !== undefined && event.messageType !== 'user')) {
					return undefined;
				}
				acted = false;
				idle = 0;
				unchecked = false;
				warned = false;
				return { message: { customType: CONTEXT_TYPE, content: goalContext(goal), display: false } };
			});

			// Once the goal is over, "keep going" would still be what the model reads.
			pi.on('context', event => {
				const state = goals.get(chatKey)?.state;
				return state === 'running' || state === 'pausing' || state === 'limit' ? undefined : { messages: event.messages.filter(message => !isGoalContext(message)) };
			});

			pi.on('tool_call', async event => {
				const state = goals.get(chatKey)?.state;
				if (state === 'limit') {
					return { block: true, terminate: true, reason: 'Not run: the step limit of the goal was reached.' };
				}
				if (state !== 'running' && state !== 'pausing') {
					return undefined;
				}
				const risk = riskOf(event.toolName, event.input);
				if (risk === undefined || hooks.alreadyAllowed?.(risk) === true) {
					return undefined;
				}
				let answer: RiskAnswer;
				try {
					answer = await hooks.ask(risk);
				} catch {
					answer = undefined;
				}
				if (answer?.allowed === true) {
					return undefined;
				}
				return {
					block: true,
					reason: answer === undefined ? 'Not run: it publishes, sends or deletes, and the user could not be asked. Carry on with what does not need it, and leave it for the user.'
						: answer.said !== undefined ? `Not run. The user answered: "${answer.said}". Follow that answer.`
							: 'The user did not allow it. Do not try it another way. Carry on without it, or call goal_update with status "needs_user" if the goal cannot be met without it.',
				};
			});

			pi.on('tool_result', event => {
				if (event.toolName === GOAL_TOOL) {
					return;
				}
				acted = true;
				if (FILE_TOOLS.has(event.toolName)) {
					unchecked ||= !event.isError;
				} else {
					unchecked = false;
				}
			});

			pi.on('turn_end', (event, ctx) => {
				const before = goals.get(chatKey)?.state;
				if (before !== 'running' && before !== 'pausing') {
					return undefined;
				}
				const goal = goals.countStep(chatKey)!;
				const more = event.toolResults.length > 0;
				if (before === 'pausing') {
					goals.move(chatKey, 'paused');
					if (more) {
						ctx.abort();
					}
					return undefined;
				}
				if (goal.step >= goal.limit) {
					goals.move(chatKey, 'limit');
					// With results still to read, the model gets one last answer: a summary, no actions.
					return more ? { entries: [hidden(LIMIT_MESSAGE)] } : undefined;
				}
				if (more && hooks.yields()) {
					ctx.abort();
				}
				return undefined;
			});

			pi.on('agent_before_settle', async (event, ctx) => {
				if (!goals.isRunning(chatKey) || event.outcome !== 'completed' || event.continue) {
					return undefined;
				}
				const since = now();
				while (goals.isRunning(chatKey) && !hooks.yields() && ctx.hasPendingMessages?.() !== true) {
					const { agents, jobs } = hooks.busy();
					if (!agents && (!jobs || now() - since >= JOB_WAIT_MS)) {
						break;
					}
					await sleep(POLL_MS);
				}
				const goal = goals.get(chatKey);
				// What an agent or a command left as a message starts the next round by itself.
				if (goal?.state !== 'running' || hooks.yields() || ctx.hasPendingMessages?.() === true) {
					return undefined;
				}
				idle = acted ? 0 : idle + 1;
				acted = false;
				if (idle >= IDLE_LIMIT) {
					goals.move(chatKey, 'stuck');
					return undefined;
				}
				return { entries: [hidden(goOnMessage(goal))], continue: true };
			});

			pi.registerTool({
				name: GOAL_TOOL,
				label: 'Goal',
				description: 'Close the goal the user gave you with /goal: status "done" once it is met and checked, or "needs_user" when only the user can unblock it. Only while a goal is running.',
				parameters: {
					type: 'object',
					properties: {
						status: { type: 'string', enum: ['done', 'needs_user'] },
						proof: { type: 'string', description: 'For "done": what you ran or looked at, and what it showed. For "needs_user": what you need from the user.' },
					},
					required: ['status', 'proof'],
				},
				execute: async (_id, params) => {
					const { status, proof } = (params ?? {}) as { status?: unknown; proof?: unknown };
					const say = (text: string): ToolResult => ({ content: [{ type: 'text', text }], details: undefined });
					const state = goals.get(chatKey)?.state;
					if (state !== 'running' && state !== 'pausing') {
						return say('No goal is running in this chat.');
					}
					if (typeof proof !== 'string' || proof.trim().length === 0) {
						return say('Not closed: say in "proof" what you checked, or what you need from the user.');
					}
					if (status === 'needs_user') {
						goals.move(chatKey, 'needsYou');
						return say('The goal waits for the user. Tell them in one or two short lines what you need.');
					}
					if (status !== 'done') {
						return say('Not closed: status must be "done" or "needs_user".');
					}
					if (unchecked && !warned) {
						warned = true;
						return say('Not closed yet: you changed files after your last check. Run or open the result now. If it is right, call this again.');
					}
					goals.move(chatKey, 'done');
					return say('The goal is closed. Tell the user in a few short lines what you did and how you checked it.');
				},
			});
		},
	};
}
