/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * "Checked": when a task is done the agent lists, point by point, what was asked and how it knows.
 * The agent's word is not enough for a green tick: the command it names as proof must have run in
 * this answer, passed, and not be followed by a file change.
 *
 * No `vscode` import, so `node --test` runs this file directly.
 */

export const REPORT_CHECKS_TOOL = 'report_checks';
/** On by default: it only adds a short list under the answer. */
export const REPORT_CHECKS_SETTING = 'picode.chat.showChecks';

const MAX_ITEMS = 12;
const MAX_TEXT = 200;

export interface CheckItem {
	/** One thing the user asked for. */
	readonly asked: string;
	/** How the agent knows it is done. */
	readonly proof: string;
	/** The command that shows it, when there is one. */
	readonly command: string | undefined;
}

export type Verdict = 'proven' | 'claimed' | 'failed';

export interface JudgedCheck extends CheckItem {
	readonly verdict: Verdict;
}

function line(value: unknown): string {
	const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
	return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT - 1).trimEnd()}…` : text;
}

export function checkItems(params: unknown): CheckItem[] {
	const items = (params as { items?: unknown } | null | undefined)?.items;
	return (Array.isArray(items) ? items : [])
		.map(item => {
			const raw = (typeof item === 'object' && item !== null ? item : {}) as Record<string, unknown>;
			return { asked: line(raw['asked']), proof: line(raw['proof']), command: typeof raw['command'] === 'string' && raw['command'].trim() !== '' ? squeeze(raw['command']) : undefined };
		})
		.filter(item => item.asked.length > 0)
		.slice(0, MAX_ITEMS);
}

function squeeze(command: string): string {
	return command.replace(/\s+/g, ' ').trim();
}

/** Whether `ran` runs `claimed`: the same command, or one step of a chain of them. */
function runs(ran: string, claimed: string): boolean {
	return ran === claimed || ran.split(/\s*(?:&&|\|\||;|\|)\s*/).some(step => step === claimed || step.startsWith(`${claimed} `));
}

/** The commands one answer ran, in order. */
export class CommandProof {
	private commands: { readonly command: string; readonly passed: boolean }[] = [];

	ran(command: unknown, passed: boolean): void {
		if (typeof command === 'string' && command.trim().length > 0) {
			this.commands.push({ command: squeeze(command), passed });
		}
	}

	/** What ran before this proves nothing about the files as they are now. */
	fileChanged(): void {
		this.commands = [];
	}

	judge(items: readonly CheckItem[]): JudgedCheck[] {
		return items.map(item => {
			const claimed = item.command === undefined ? undefined : squeeze(item.command);
			const last = claimed === undefined ? undefined : [...this.commands].reverse().find(entry => runs(entry.command, claimed));
			return { ...item, verdict: last === undefined ? 'claimed' : last.passed ? 'proven' : 'failed' };
		});
	}
}

export const REPORT_CHECKS_DESCRIPTION = `Show the user, point by point, what they asked for and how you know each point is done. PiCode draws it as a short checklist under your answer.
Call it once, at the very end of a task in which you changed files, after running your checks. One item per thing the user asked for, in the language of their message, in plain words.
"proof" says what you saw that shows it works. "command" is the exact command you ran that shows it, copied as you ran it; leave it out when no command shows it. PiCode compares it with what really ran: only a command that passed after your last file change gets a green tick, so run the checks before calling this, and never name a command you did not run.
Do not call it for questions, explanations or tasks that changed nothing.`;

/** The part of pi's extension API this needs. */
export interface ReportChecksPi {
	registerTool(tool: {
		name: string;
		label: string;
		description: string;
		promptSnippet?: string;
		parameters: unknown;
		execute(toolCallId: string, params: unknown): Promise<{ content: { type: 'text'; text: string }[]; details: { items: CheckItem[] } }>;
	}): void;
}

export function reportChecksExtension(hooks: { enabled(): boolean }): { name: string; hidden: true; factory: (pi: ReportChecksPi) => void } {
	return {
		name: 'picode-report-checks',
		hidden: true,
		factory: pi => {
			pi.registerTool({
				name: REPORT_CHECKS_TOOL,
				label: 'Show what was checked',
				description: REPORT_CHECKS_DESCRIPTION,
				promptSnippet: `${REPORT_CHECKS_TOOL}: after finishing a task that changed files, list what was asked and the proof of each point.`,
				parameters: {
					type: 'object',
					properties: {
						items: {
							type: 'array',
							items: {
								type: 'object',
								properties: {
									asked: { type: 'string', description: 'One thing the user asked for, in their language.' },
									proof: { type: 'string', description: 'What you saw that shows it is done.' },
									command: { type: 'string', description: 'The exact command you ran that shows it, if any.' },
								},
								required: ['asked', 'proof'],
							},
						},
					},
					required: ['items'],
				},
				execute: async (_id, params) => {
					const items = hooks.enabled() ? checkItems(params) : [];
					return {
						content: [{ type: 'text', text: items.length === 0 ? 'No checklist is shown here. Finish your answer.' : 'The checklist is on screen. Do not repeat it in your answer.' }],
						details: { items },
					};
				},
			});
		},
	};
}
