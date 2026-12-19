/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Plan mode: the chat explores without changing anything and ends with a plan, which is saved
 * beside the conversation and opened as its own file next to the chat instead of in the middle of
 * it. Approving the plan turns the mode off, and the agent carries it out in the same turn.
 *
 * Every chat session carries the small extension below. The mode itself is the editor's, per chat
 * (the toggle in the chat input and `/plan`), so it is set before the chat's session exists.
 * The read-only command list follows pi's own plan-mode example
 * (`@earendil-works/pi-coding-agent/examples/extensions/plan-mode`, MIT).
 *
 * No `vscode` import, so `node --test` runs this file directly.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';

export const PRESENT_PLAN_TOOL = 'present_plan';
/** Ends plan mode after the user approved the plan in their own words. */
export const EXIT_PLAN_TOOL = 'exit_plan_mode';
/** The hidden message that tells the model it is planning; dropped once the mode is off. */
export const PLAN_CONTEXT_TYPE = 'picode-plan-mode';

/** The tools that write files. Blocked while planning. */
const WRITE_TOOLS = new Set(['edit', 'write', 'multi_edit', 'apply_patch', 'computer_action']);
/** The tools that run a shell command. Only read-only commands pass while planning. */
const SHELL_TOOLS = new Set(['bash', 'bash_background']);

const DESTRUCTIVE_PATTERNS: readonly RegExp[] = [
	/\brm\b/i, /\brmdir\b/i, /\bmv\b/i, /\bcp\b/i, /\bmkdir\b/i, /\btouch\b/i, /\bchmod\b/i, /\bchown\b/i,
	/\bchgrp\b/i, /\bln\b/i, /\btee\b/i, /\btruncate\b/i, /\bdd\b/i, /\bshred\b/i,
	/(^|[^<])>(?!>)/, />>/,
	/\bnpm\s+(install|uninstall|update|ci|link|publish|run|exec)\b/i,
	/\byarn\s+(add|remove|install|publish)\b/i,
	/\bpnpm\s+(add|remove|install|publish)\b/i,
	/\bpip\s+(install|uninstall)\b/i,
	/\bgit\s+(add|commit|push|pull|merge|rebase|reset|checkout|switch|restore|branch\s+-[dDmM]|stash|cherry-pick|revert|tag|init|clone|clean|worktree)\b/i,
	/\bsudo\b/i, /\bkill\b/i, /\bpkill\b/i, /\bkillall\b/i,
	/\b(vim?|nano|emacs|code|subl)\b/i,
	/[;&|]\s*(?!grep\b|head\b|tail\b|wc\b|sort\b|uniq\b|cat\b|jq\b|awk\b|sed\s+-n\b|rg\b)\S/,
];

const SAFE_PATTERNS: readonly RegExp[] = [
	/^\s*cat\b/, /^\s*head\b/, /^\s*tail\b/, /^\s*less\b/, /^\s*grep\b/, /^\s*find\b/, /^\s*ls\b/,
	/^\s*pwd\b/, /^\s*echo\b/, /^\s*printf\b/, /^\s*wc\b/, /^\s*sort\b/, /^\s*uniq\b/, /^\s*diff\b/,
	/^\s*file\b/, /^\s*stat\b/, /^\s*du\b/, /^\s*df\b/, /^\s*tree\b/, /^\s*which\b/, /^\s*type\b/,
	/^\s*uname\b/, /^\s*whoami\b/, /^\s*date\b/,
	/^\s*git\s+(status|log|diff|show|branch|remote|blame|config\s+--get)\b/i, /^\s*git\s+ls-/i,
	/^\s*npm\s+(list|ls|view|info|outdated|audit)\b/i,
	/^\s*node\s+--version\b/i, /^\s*jq\b/, /^\s*sed\s+-n\b/i, /^\s*awk\b/, /^\s*rg\b/, /^\s*fd\b/,
];

/** Whether a shell command only reads. */
export function isReadOnlyCommand(command: string): boolean {
	return SAFE_PATTERNS.some(pattern => pattern.test(command)) && !DESTRUCTIVE_PATTERNS.some(pattern => pattern.test(command));
}

/** Why a tool call is refused while planning, or `undefined` when it may run. */
export function planModeBlock(toolName: string, input: unknown): string | undefined {
	if (WRITE_TOOLS.has(toolName)) {
		return `Plan mode is on: files cannot be changed yet. Finish exploring and call ${PRESENT_PLAN_TOOL} with your plan.`;
	}
	if (SHELL_TOOLS.has(toolName)) {
		const command = (input as { command?: unknown } | undefined)?.command;
		if (typeof command !== 'string' || !isReadOnlyCommand(command)) {
			return `Plan mode is on: only read-only commands can run (for example ls, cat, grep, git status, git diff). Command refused: ${typeof command === 'string' ? command : '(none)'}`;
		}
	}
	return undefined;
}

export const PLAN_MODE_INSTRUCTIONS = `[PLAN MODE]
The user turned on plan mode. Explore and think, but do not change anything:
- Files cannot be written or edited, and only read-only shell commands run.
- Read the code you need, and ask the user when a decision is theirs.
- When the plan is ready, call ${PRESENT_PLAN_TOOL} with a short title and the whole plan in Markdown: context, the steps, the files involved and how to verify it. Do not write the plan in the chat as well.
- After ${PRESENT_PLAN_TOOL} answers, follow what it says: carry the plan out if it was approved, otherwise keep refining it.`;

/* ------------------------------------------------------------------ *
 * The mode, per chat
 * ------------------------------------------------------------------ */

const planning = new Set<string>();
/** Chats whose plan got a written reply the model has to read: only then may it leave plan mode itself. */
const awaitingReply = new Set<string>();
const listeners = new Set<(chatKey: string) => void>();

export function isPlanning(chatKey: string): boolean {
	return planning.has(chatKey);
}

export function setPlanning(chatKey: string, on: boolean): void {
	if (on === planning.has(chatKey)) {
		return;
	}
	if (on) {
		planning.add(chatKey);
	} else {
		planning.delete(chatKey);
		awaitingReply.delete(chatKey);
	}
	for (const listener of listeners) {
		listener(chatKey);
	}
}

export function onDidChangePlanning(listener: (chatKey: string) => void): { dispose(): void } {
	listeners.add(listener);
	return { dispose: () => { listeners.delete(listener); } };
}

/* ------------------------------------------------------------------ *
 * Where a plan is kept
 * ------------------------------------------------------------------ */

/** A session id as a folder name: the id pi writes is already safe, but nothing outside `plansDir` is reachable. */
function folderNameOf(sessionId: string): string | undefined {
	const name = sessionId.replace(/[^A-Za-z0-9._-]/g, '');
	return name.length === 0 || /^\.+$/.test(name) ? undefined : name;
}

/** The folder that holds a conversation's plan, inside `plansDir`. */
export function planFolderOf(plansDir: string, sessionId: string): string | undefined {
	const name = folderNameOf(sessionId);
	return name === undefined ? undefined : path.join(plansDir, name);
}

/** The plan's title as a file name, so its tab reads as the plan: `Dependency review.md`. */
export function planFileName(title: string): string {
	const name = title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 80).trim();
	return `${name.length === 0 ? 'Plan' : name}.md`;
}

/** The plan as it is saved: its title as the heading, unless the plan already starts with one. */
export function planDocument(title: string, markdown: string): string {
	const body = markdown.trim();
	const heading = title.trim();
	return `${/^#\s/.test(body) || heading.length === 0 ? body : `# ${heading}

${body}`}
`;
}

/** Saves a conversation's plan, replacing the one it had. Returns the file, or `undefined` when it cannot be named. */
export function savePlan(plansDir: string, sessionId: string, title: string, markdown: string): string | undefined {
	const folder = planFolderOf(plansDir, sessionId);
	if (folder === undefined) {
		return undefined;
	}
	fs.mkdirSync(folder, { recursive: true });
	const file = path.join(folder, planFileName(title));
	// One plan per conversation: a plan with another title replaces the old file.
	// The old file can be open in its viewer, which on Windows locks it; a plan that
	// cannot be removed must not stop the new one from being written.
	for (const old of fs.readdirSync(folder)) {
		if (old.endsWith('.md') && path.join(folder, old) !== file) {
			try {
				fs.rmSync(path.join(folder, old), { force: true });
			} catch {
				// Leave the locked old plan; the new one is still saved below.
			}
		}
	}
	fs.writeFileSync(file, planDocument(title, markdown), 'utf8');
	return file;
}

/** A conversation's saved plan, when it has one. */
export function existingPlan(plansDir: string, sessionId: string): string | undefined {
	const folder = planFolderOf(plansDir, sessionId);
	if (folder === undefined || !fs.existsSync(folder)) {
		return undefined;
	}
	const name = fs.readdirSync(folder).find(entry => entry.endsWith('.md'));
	return name === undefined ? undefined : path.join(folder, name);
}

/* ------------------------------------------------------------------ *
 * The extension every chat session carries
 * ------------------------------------------------------------------ */

const APPROVED_TEXT = 'The user approved the plan. Plan mode is off and every tool is available again. Carry the plan out now, step by step, without asking for approval again.';
export const APPROVE_CHOICE = 'Approve and start';
export const KEEP_PLANNING_CHOICE = 'Keep planning';

interface PlanToolContext {
	readonly sessionManager?: { getSessionId(): string };
	readonly ui?: { select(title: string, options: string[]): Promise<string | undefined> };
	readonly hasUI?: boolean;
}

/** The part of pi's extension API this needs. */
export interface PlanModePi {
	on(event: 'tool_call', handler: (event: { toolName: string; input: unknown }) => { block: true; reason: string } | undefined): unknown;
	on(event: 'before_agent_start', handler: (event: { messageType?: string }) => { message: { customType: string; content: string; display: false } } | undefined): unknown;
	on(event: 'context', handler: (event: { messages: unknown[] }) => { messages: unknown[] } | undefined): unknown;
	registerTool(tool: {
		name: string;
		label: string;
		description: string;
		promptSnippet?: string;
		parameters: unknown;
		execute(toolCallId: string, params: unknown, signal?: unknown, onUpdate?: unknown, ctx?: PlanToolContext): Promise<{ content: { type: 'text'; text: string }[]; details: unknown }>;
	}): void;
}

export interface PlanModeHooks {
	/** Where this chat's plans are kept: inside PiCode's own profile. */
	readonly plansDir: string;
	/** Shows the saved plan as its own file, next to the chat. */
	open(file: string): void | Promise<void>;
	/** Labels of the approval question, in the editor's language. */
	readonly labels?: { readonly question: string; readonly approve: string; readonly keep: string };
}

export interface PlanResultDetails {
	readonly file?: string;
	readonly title: string;
	readonly approved: boolean;
	/** Why the plan could not be saved, so the chat's log names the real cause. */
	readonly saveError?: string;
}

function textResult(text: string, details: PlanResultDetails): { content: { type: 'text'; text: string }[]; details: PlanResultDetails } {
	return { content: [{ type: 'text', text }], details };
}

/** Whether a message is the hidden plan-mode instruction. */
function isPlanContext(message: unknown): boolean {
	return (message as { customType?: unknown } | undefined)?.customType === PLAN_CONTEXT_TYPE;
}

export function planModeExtension(chatKey: string, hooks: PlanModeHooks): { name: string; hidden: true; factory: (pi: PlanModePi) => void } {
	return {
		name: 'picode-plan-mode',
		hidden: true,
		factory: pi => {
			pi.on('tool_call', event => {
				if (!isPlanning(chatKey)) {
					return undefined;
				}
				const reason = planModeBlock(event.toolName, event.input);
				return reason === undefined ? undefined : { block: true, reason };
			});
			pi.on('before_agent_start', event => {
				if (!isPlanning(chatKey) || (event.messageType !== undefined && event.messageType !== 'user')) {
					return undefined;
				}
				return { message: { customType: PLAN_CONTEXT_TYPE, content: PLAN_MODE_INSTRUCTIONS, display: false } };
			});
			// Once the mode is off, the earlier instruction would still tell the model it cannot write.
			pi.on('context', event => isPlanning(chatKey) ? undefined : { messages: event.messages.filter(message => !isPlanContext(message)) });
			pi.registerTool({
				name: EXIT_PLAN_TOOL,
				label: 'Start the plan',
				description: `Leave plan mode, only right after ${PRESENT_PLAN_TOOL} told you the user answered in their own words and that answer approves the plan.`,
				parameters: { type: 'object', properties: {} },
				execute: async () => {
					if (!awaitingReply.has(chatKey)) {
						return textResult(`Plan mode can only end when the user approves the plan. Present it with ${PRESENT_PLAN_TOOL}.`, { title: '', approved: false });
					}
					setPlanning(chatKey, false);
					return textResult(APPROVED_TEXT, { title: '', approved: true });
				},
			});
			pi.registerTool({
				name: PRESENT_PLAN_TOOL,
				label: 'Present plan',
				description: 'Present your finished plan to the user in plan mode. The plan is saved with this conversation and opened as its own document next to the chat, and the user approves it or asks for changes. Pass the whole plan in Markdown.',
				promptSnippet: `${PRESENT_PLAN_TOOL}: present the finished plan in plan mode (saved and opened as its own document).`,
				parameters: {
					type: 'object',
					properties: {
						title: { type: 'string', description: 'A short title for the plan.' },
						plan: { type: 'string', description: 'The whole plan, in Markdown.' },
					},
					required: ['title', 'plan'],
				},
				execute: async (_id, params, _signal, _onUpdate, ctx) => {
					const { title, plan } = (params ?? {}) as { title?: unknown; plan?: unknown };
					const name = typeof title === 'string' && title.trim().length > 0 ? title.trim() : 'Plan';
					if (typeof plan !== 'string' || plan.trim().length === 0) {
						return textResult('The plan is empty. Call present_plan again with the whole plan in Markdown.', { title: name, approved: false });
					}
					awaitingReply.delete(chatKey);
					const sessionId = ctx?.sessionManager?.getSessionId();
					let file: string | undefined;
					let saveError: string | undefined;
					if (sessionId === undefined || sessionId.length === 0) {
						saveError = 'no session id to file the plan under';
					} else {
						try {
							file = savePlan(hooks.plansDir, sessionId, name, plan);
						} catch (error) {
							saveError = error instanceof Error ? error.message : String(error);
						}
					}
					if (file !== undefined) {
						try {
							await hooks.open(file);
						} catch {
							// The plan is saved either way; the user can open it from the chat or the session.
						}
					}
					const labels = hooks.labels ?? { question: 'The plan is ready. What next?', approve: APPROVE_CHOICE, keep: KEEP_PLANNING_CHOICE };
					const choice = ctx?.hasUI === false || ctx?.ui === undefined ? undefined : await ctx.ui.select(labels.question, [labels.approve, labels.keep]);
					if (choice === labels.approve || choice === APPROVE_CHOICE) {
						setPlanning(chatKey, false);
						return textResult(APPROVED_TEXT, { file, title: name, approved: true, ...(saveError === undefined ? {} : { saveError }) });
					}
					const reply = choice?.trim();
					if (reply !== undefined && reply.length > 0 && reply !== labels.keep && reply !== KEEP_PLANNING_CHOICE) {
						// The user wrote an answer instead of picking a button ("yes", "claro", "change step 2").
						awaitingReply.add(chatKey);
						return textResult(`The user answered in their own words: "${reply}". If that approves the plan, call ${EXIT_PLAN_TOOL} now and then carry the plan out. If it asks for changes, revise the plan and call ${PRESENT_PLAN_TOOL} again.`, { file, title: name, approved: false, ...(saveError === undefined ? {} : { saveError }) });
					}
					return textResult('The user did not approve the plan yet. Stay in plan mode: ask what they want changed, then call present_plan again with the revised plan.', { file, title: name, approved: false, ...(saveError === undefined ? {} : { saveError }) });
				},
			});
		},
	};
}
