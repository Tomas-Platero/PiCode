/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * PiCode proposes, the owner decides (docs/INSTRUCCIONES.md, F3).
 *
 * When the owner states a lasting preference ("from now on…", "always…", "never…"), pi offers to
 * save it to their instructions with a card that shows the exact line, "Save" and "Not now", and
 * room to write another version. Asked to forget one, the same card shows the line that goes.
 * Nothing is written without the card: instructions change every chat.
 *
 * No `vscode` import, so `node --test` runs this file directly.
 */

import { instructionsState, writeInstructions } from './instructions';

export const PROPOSE_INSTRUCTION_TOOL = 'propose_instruction';
/** Read by the connector on every proposal; on by default, the card only asks. */
export const SUGGEST_INSTRUCTIONS_SETTING = 'picode.chat.suggestInstructions';
export const SAVE_CHOICE = 'Save';
export const REMOVE_CHOICE = 'Remove';
export const NOT_NOW_CHOICE = 'Not now';

export type InstructionOutcome = 'saved' | 'removed' | 'declined' | 'skipped';

export interface InstructionResultDetails {
	readonly line: string;
	readonly remove: boolean;
	readonly outcome: InstructionOutcome;
}

export interface InstructionLabels {
	saveQuestion(line: string): string;
	removeQuestion(line: string): string;
	readonly save: string;
	readonly remove: string;
	readonly notNow: string;
}

export const DEFAULT_INSTRUCTION_LABELS: InstructionLabels = {
	saveQuestion: line => `Save to your instructions? “${line}”`,
	removeQuestion: line => `Remove from your instructions? “${line}”`,
	save: SAVE_CHOICE,
	remove: REMOVE_CHOICE,
	notNow: NOT_NOW_CHOICE,
};

const MAX_LINE = 300;

/** The line as it is saved: one line, trimmed, not too long. */
export function instructionLine(raw: unknown): string {
	const text = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
	return text.length > MAX_LINE ? `${text.slice(0, MAX_LINE - 1).trimEnd()}…` : text;
}

/** The same preference, however it is spaced or capitalised. */
function sameLine(a: string, b: string): boolean {
	return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function linesOf(text: string): string[] {
	return text.split(/\r?\n/).map(line => line.trim()).filter(line => line !== '');
}

export const PROPOSE_INSTRUCTION_DESCRIPTION = `Offer to save one of the user's lasting preferences to their instructions, which PiCode keeps in mind in every chat. The chat shows the exact line with "Save" and "Not now", and the user may write another version instead. Nothing is saved unless the user picks Save or writes a version.
Call it when the user states a preference meant to last beyond this task: "from now on…", "always…", "never…", "I prefer…", a correction they clearly want every time. Pass the preference as one short instruction, written in the same language as the user's message that states it ("Reply in Spanish.", "Ask before deleting files.").
Call it with remove: true when the user asks to forget or stop one of their saved preferences; pass the line as it is saved.
Do not call it for a one-off request about the current task, on a guess, or twice for the same preference. Keep doing the task: follow the preference in this chat whatever the answer.`;

/** The part of pi's extension API this needs. */
export interface InstructionProposalPi {
	registerTool(tool: {
		name: string;
		label: string;
		description: string;
		promptSnippet?: string;
		parameters: unknown;
		execute(toolCallId: string, params: unknown): Promise<{ content: { type: 'text'; text: string }[]; details: InstructionResultDetails }>;
	}): void;
}

export interface InstructionProposalHooks {
	/** Whether proposals are on (`picode.chat.suggestInstructions`), read on every call. */
	enabled(): boolean;
	/** PiCode's profile, or `undefined` when the agent installed on the computer answers. */
	profileDir(): string | undefined;
	/** Shows the card and waits: the picked option or what the user wrote, `undefined` with no answer. */
	ask(title: string, options: readonly string[]): Promise<string | undefined>;
	/** The card's labels, in the editor's language. */
	readonly labels?: InstructionLabels;
}

function result(text: string, details: InstructionResultDetails): { content: { type: 'text'; text: string }[]; details: InstructionResultDetails } {
	return { content: [{ type: 'text', text }], details };
}

export function instructionProposalExtension(hooks: InstructionProposalHooks): { name: string; hidden: true; factory: (pi: InstructionProposalPi) => void } {
	return {
		name: 'picode-instruction-proposal',
		hidden: true,
		factory: pi => {
			// One question per preference in a conversation, whatever the answer was.
			const asked: string[] = [];
			pi.registerTool({
				name: PROPOSE_INSTRUCTION_TOOL,
				label: 'Offer to save a preference',
				description: PROPOSE_INSTRUCTION_DESCRIPTION,
				promptSnippet: `${PROPOSE_INSTRUCTION_TOOL}: when the user states a lasting preference ("from now on…", "always…", "never…"), offer to save it to their instructions; never for one-off requests.`,
				parameters: {
					type: 'object',
					properties: {
						line: { type: 'string', description: 'The preference as one short instruction, in the user\'s language.' },
						remove: { type: 'boolean', description: 'True to take a saved preference out instead of adding one.' },
					},
					required: ['line'],
				},
				execute: async (_id, params) => {
					const { line: rawLine, remove: rawRemove } = (params ?? {}) as { line?: unknown; remove?: unknown };
					const remove = rawRemove === true;
					const line = instructionLine(rawLine);
					const skipped = (text: string) => result(text, { line, remove, outcome: 'skipped' });
					if (line.length === 0) {
						return skipped(`The line is empty. Call ${PROPOSE_INSTRUCTION_TOOL} again with the preference as one short instruction, or carry on.`);
					}
					const profile = hooks.profileDir();
					if (!hooks.enabled() || profile === undefined) {
						return skipped('Saving preferences is not available here. Do not offer it again; just follow the preference in this chat.');
					}
					if (asked.some(previous => sameLine(previous, line))) {
						return skipped('You already asked about this preference in this conversation. Do not ask again; follow the answer the user gave.');
					}
					const current = instructionsState(profile, undefined).text;
					const saved = linesOf(current).find(existing => sameLine(existing, line));
					if (!remove && saved !== undefined) {
						return skipped('This preference is already in the user\'s instructions. Just follow it.');
					}
					if (remove && saved === undefined) {
						return skipped('This line is not in the user\'s instructions, so there is nothing to remove. Say so in one short line if it matters, and carry on.');
					}
					asked.push(line);
					const labels = hooks.labels ?? DEFAULT_INSTRUCTION_LABELS;
					const shown = remove ? saved! : line;
					let answer: string | undefined;
					try {
						answer = (await hooks.ask(remove ? labels.removeQuestion(shown) : labels.saveQuestion(shown), [remove ? labels.remove : labels.save, labels.notNow]))?.trim();
					} catch {
						answer = undefined;
					}
					const declined = () => result(remove
						? 'The user kept this preference. Leave it as it is and carry on.'
						: 'The user chose not to save this preference. Follow it in this chat only, and do not offer it again.', { line: shown, remove, outcome: 'declined' });
					if (answer === undefined || answer.length === 0 || answer === labels.notNow || answer === NOT_NOW_CHOICE) {
						return declined();
					}
					if (remove) {
						if (answer !== labels.remove && answer !== REMOVE_CHOICE) {
							return result(`The user answered in their own words instead: "${answer}". Follow that answer.`, { line: shown, remove, outcome: 'declined' });
						}
						const rest = linesOf(current).filter(existing => !sameLine(existing, shown));
						writeInstructions(profile, rest.length === 0 ? '' : `${rest.join('\n')}\n`);
						return result(`Removed from the user's instructions: "${shown}". Stop following it.`, { line: shown, remove, outcome: 'removed' });
					}
					// Save, or the user's own version of the line.
					const chosen = answer === labels.save || answer === SAVE_CHOICE ? line : instructionLine(answer);
					const base = current.replace(/\s+$/, '');
					writeInstructions(profile, `${base === '' ? '' : `${base}\n`}${chosen}\n`);
					return result(`Saved to the user's instructions: "${chosen}". It applies to every chat from now on; follow it here too.`, { line: chosen, remove, outcome: 'saved' });
				},
			});
		},
	};
}
