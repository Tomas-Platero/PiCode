/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Permission requests: when pi needs the user's go-ahead before an action (stopping a process,
 * deleting files, a step the user did not ask for), it asks with a card in the chat instead of
 * ending its turn on a question written in prose. The card shows the action and why, with
 * "Allow" and "Don't allow", and the user may write an answer instead of picking one.
 *
 * The answer comes back to pi in the same turn, so the work carries on without a new message.
 *
 * No `vscode` import, so `node --test` runs this file directly.
 */

export const ASK_PERMISSION_TOOL = 'ask_permission';
export const ALLOW_CHOICE = 'Allow';
export const DENY_CHOICE = 'Don\'t allow';

/** What the user answered, as the chat card shows it. */
export type PermissionOutcome = 'allowed' | 'denied' | 'answered' | 'skipped';

export interface PermissionResultDetails {
	readonly action: string;
	readonly outcome: PermissionOutcome;
	/** What the user wrote, when they answered in their own words. */
	readonly answer?: string;
}

export interface PermissionLabels {
	question(action: string): string;
	readonly allow: string;
	readonly deny: string;
}

export const DEFAULT_PERMISSION_LABELS: PermissionLabels = {
	question: action => `${action}?`,
	allow: ALLOW_CHOICE,
	deny: DENY_CHOICE,
};

const MAX_ACTION = 120;

/** The action shown on the card: one line, short. */
export function permissionAction(raw: unknown): string {
	const text = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().replace(/\?+$/, '') : '';
	return text.length > MAX_ACTION ? `${text.slice(0, MAX_ACTION - 1).trimEnd()}…` : text;
}

/** The card's heading: the question, then the reason when there is one. */
export function permissionHeading(question: string, reason: string | undefined): string {
	return reason === undefined || reason.length === 0 ? question : `${question} ${reason}`;
}

export const ASK_PERMISSION_DESCRIPTION = `Ask the user for permission before an action, with a card in the chat that shows "Allow" and "Don't allow" and lets the user write an answer instead. The answer comes back in this same turn.
Use it whenever you would otherwise stop and write that you need permission or confirmation: stopping or killing a process, deleting or overwriting files, discarding changes, touching anything outside the task, or any step the user did not ask for. Never end your reply asking for permission in prose: call this tool instead and continue with the answer.
Do not use it for open questions with several possible answers, or for things the user already approved.
Pass the action as a short imperative line ("Stop the Next dev server on port 3000") and the reason in one or two sentences.`;

/** The part of pi's extension API this needs. */
export interface AskPermissionPi {
	registerTool(tool: {
		name: string;
		label: string;
		description: string;
		promptSnippet?: string;
		parameters: unknown;
		execute(toolCallId: string, params: unknown): Promise<{ content: { type: 'text'; text: string }[]; details: PermissionResultDetails }>;
	}): void;
}

export interface AskPermissionHooks {
	/**
	 * Shows the card and waits: returns the picked option or what the user wrote, or `undefined`
	 * when there was no answer (no chat turn, the card was dismissed).
	 */
	ask(title: string, message: string | undefined, options: readonly string[]): Promise<string | undefined>;
	/** The card's labels, in the editor's language. */
	readonly labels?: PermissionLabels;
}

function result(text: string, details: PermissionResultDetails): { content: { type: 'text'; text: string }[]; details: PermissionResultDetails } {
	return { content: [{ type: 'text', text }], details };
}

export function askPermissionExtension(hooks: AskPermissionHooks): { name: string; hidden: true; factory: (pi: AskPermissionPi) => void } {
	return {
		name: 'picode-ask-permission',
		hidden: true,
		factory: pi => {
			pi.registerTool({
				name: ASK_PERMISSION_TOOL,
				label: 'Ask for permission',
				description: ASK_PERMISSION_DESCRIPTION,
				promptSnippet: `${ASK_PERMISSION_TOOL}: before stopping processes, deleting, or any step the user did not ask for, ask with a card (Allow / Don't allow) instead of ending your reply on a question.`,
				parameters: {
					type: 'object',
					properties: {
						action: { type: 'string', description: 'What you want to do, as a short imperative line.' },
						reason: { type: 'string', description: 'Why it is needed, in one or two sentences.' },
					},
					required: ['action'],
				},
				execute: async (_id, params) => {
					const { action: rawAction, reason: rawReason } = (params ?? {}) as { action?: unknown; reason?: unknown };
					const action = permissionAction(rawAction);
					if (action.length === 0) {
						return result(`The action is empty. Call ${ASK_PERMISSION_TOOL} again with a short description of what you want to do.`, { action, outcome: 'skipped' });
					}
					const reason = typeof rawReason === 'string' && rawReason.trim().length > 0 ? rawReason.trim() : undefined;
					const labels = hooks.labels ?? DEFAULT_PERMISSION_LABELS;
					let answer: string | undefined;
					try {
						// The chat's card shows one heading line, so the question leads and the reason follows it.
						answer = (await hooks.ask(permissionHeading(labels.question(action), reason), undefined, [labels.allow, labels.deny]))?.trim();
					} catch {
						answer = undefined;
					}
					if (answer === labels.allow || answer === ALLOW_CHOICE) {
						return result(`The user allowed it: ${action}. Go ahead and continue the work.`, { action, outcome: 'allowed' });
					}
					if (answer !== undefined && answer.length > 0 && answer !== labels.deny && answer !== DENY_CHOICE) {
						return result(`The user answered in their own words instead of allowing or denying: "${answer}". Follow that answer.`, { action, outcome: 'answered', answer });
					}
					return result(`The user did not allow it: ${action}. Do not do it. Continue without it if you can, or say in one short line what is left undone.`, { action, outcome: 'denied' });
				},
			});
		},
	};
}
