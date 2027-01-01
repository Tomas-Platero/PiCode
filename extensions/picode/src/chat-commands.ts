/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * What a `/name` typed in the chat turns into.
 *
 * vscode-free, so `node --test` runs it. pi's session only understands three slash forms by
 * itself: an extension command (`/gentle:status`), a skill as `/skill:name`, and a prompt
 * template (`/name`). Everything else — pi's own terminal commands (`/compact`, `/model`, `/new`…)
 * and the skills the chat's slash list offers as plain `/name` — would reach the model as a
 * sentence. This module decides, per request, which of four things happens:
 *
 * - **editor**: the chat answers it with its own surface (`EDITOR_COMMANDS`);
 * - **unavailable**: it only exists in pi's terminal; the chat says so, with the way there is;
 * - **pi**: the text goes to pi, rewritten to `/skill:name` when it names a skill;
 * - nothing: not a slash command at all.
 */

import { withoutTerminalCodes } from './background-cards.ts';
import { l10n } from './l10n.ts';
import { MOMENTUM_COMMAND, MOMENTUM_MESSAGE_TYPE } from './unfinished-work.ts';

/** One command as the chat's slash list shows it. */
export interface ChatSlashCommand {
	readonly name: string;
	readonly description: string;
	readonly argumentHint?: string;
}

/**
 * pi's terminal commands the editor answers itself, plus `/gentle:models`, whose terminal panel
 * the editor replaces with its own pickers.
 */
export const EDITOR_COMMANDS: readonly ChatSlashCommand[] = [
	{ name: 'compact', description: l10n.t('Summarize the conversation so far to free up context'), argumentHint: l10n.t('[what to keep]') },
	{ name: 'new', description: l10n.t('Start a new chat') },
	{ name: 'plan', description: l10n.t('Plan before changing anything'), argumentHint: l10n.t('[what to plan]') },
	{ name: 'goal', description: l10n.t('Keep working until it’s done'), argumentHint: l10n.t('[what to achieve]') },
	{ name: 'model', description: l10n.t('Choose the model'), argumentHint: '<provider/model>' },
	{ name: 'thinking', description: l10n.t('Set how hard the model thinks'), argumentHint: '[off | minimal | low | medium | high | xhigh | max]' },
	{ name: 'name', description: l10n.t('Rename this conversation'), argumentHint: '<name>' },
	{ name: 'session', description: l10n.t('Show this conversation’s messages, tokens and cost') },
	{ name: 'export', description: l10n.t('Export this conversation'), argumentHint: '[file.html | file.jsonl]' },
	{ name: 'copy', description: l10n.t('Copy the last answer') },
	{ name: 'reload', description: l10n.t('Reload extensions, skills and prompts') },
	{ name: 'resume', description: l10n.t('Open an earlier conversation') },
	{ name: 'login', description: l10n.t('Connect a provider'), argumentHint: '[provider]' },
	{ name: 'logout', description: l10n.t('Disconnect a provider') },
	{ name: 'settings', description: l10n.t('Open PiCode’s settings') },
	{ name: 'learn', description: l10n.t('Turn what you did in this chat into a skill'), argumentHint: l10n.t('[what to learn]') },
	{ name: 'instructions', description: l10n.t('Edit what PiCode keeps in mind in every chat') },
	{ name: 'trust', description: l10n.t('Manage workspace trust') },
	{ name: 'hotkeys', description: l10n.t('Open keyboard shortcuts') },
	{ name: 'mcp', description: l10n.t('Manage MCP servers') },
	{ name: 'gentle:agents', description: l10n.t('Manage agents and profiles') },
	{ name: 'gentle:jobs', description: l10n.t('Show tasks') },
	{ name: 'gentle:models', description: l10n.t('Choose the model of each Gentle agent') },
];

/** Native destinations for commands that open PiCode settings. */
export function editorCommandDestination(name: string, args = ''): { readonly command: string; readonly args: readonly string[] } | undefined {
	if (name === 'login' || name === 'logout') {
		return { command: 'picode.providersModels.open', args: args ? ['providers', args] : ['providers'] };
	}
	if (name === 'model') {
		return { command: 'picode.providersModels.open', args: ['models'] };
	}
	if (name === 'instructions') {
		return { command: 'picode.instructions.open', args: [] };
	}
	if (name === 'settings') {
		return { command: 'aiCustomization.openManagementEditor', args: ['general'] };
	}
	if (args.length === 0) {
		if (name === 'mcp') {
			return { command: 'picode.connectors.show', args: ['servers'] };
		}
		if (name === 'gentle:agents') {
			return { command: 'picode.providersModels.open', args: ['agents'] };
		}
		if (name === 'gentle:jobs') {
			return { command: 'picode.status.show', args: [] };
		}
		if (name === 'trust') {
			return { command: 'workbench.trust.manage', args: [] };
		}
		if (name === 'hotkeys') {
			return { command: 'aiCustomization.openManagementEditor', args: ['keyboard'] };
		}
	}
	return undefined;
}

export function conversationExportFormat(target: string): 'html' | 'jsonl' {
	return target.toLowerCase().endsWith('.jsonl') ? 'jsonl' : 'html';
}

/** Where the chat sends someone for a command that has no answer in the editor. */
export type UnavailableAction = 'tasks' | 'agentModels' | 'sessions';

/** A command that only works in pi's terminal: what the chat says instead, and where it points. */
export interface UnavailableCommand {
	readonly message: string;
	readonly action?: UnavailableAction;
}

/**
 * Commands that only exist in pi's terminal, measured one by one against the editor's chat (they
 * draw a terminal panel, need a keyboard session, or need an enabled Gentle AI runtime).
 * They are left out of the slash list and answered with a sentence instead of
 * silence — or, for pi's own terminal commands, instead of reaching the model as a question.
 */
const GENTLE_REVIEW_COMMANDS = new Set(['gentle:review-mode', 'gentle:rdd']);
const REVIEW_UNAVAILABLE: UnavailableCommand = { message: l10n.t('Review is unavailable in this session. Check that this PiCode build includes a compatible review runtime.') };

export const TERMINAL_ONLY_COMMANDS: ReadonlyMap<string, UnavailableCommand> = new Map<string, UnavailableCommand>([
	// pi's own terminal commands.
	['tree', { message: l10n.t('Moving between branches of a conversation is only available in the terminal.') }],
	['fork', { message: l10n.t('Branching a conversation is only available in the terminal.') }],
	['clone', { message: l10n.t('Duplicating a conversation is only available in the terminal.') }],
	['import', { message: l10n.t('Importing a conversation file is only available in the terminal.'), action: 'sessions' }],
	['scoped-models', { message: l10n.t('Model cycling is a terminal shortcut; choose the model from the chat’s model picker.') }],
	['share', { message: l10n.t('Sharing a conversation is only available in the terminal. Use /export to save it as a web page.') }],
	['bug', { message: l10n.t('Reporting a bug to the agent’s developers is only available in the terminal.') }],
	['changelog', { message: l10n.t('The agent’s changelog is only shown in the terminal. Updates are listed under Updates.') }],
	['quit', { message: l10n.t('Close the chat or the window to quit.') }],
	// Extension commands that draw a terminal panel.
	['gentle:intercom', { message: l10n.t('Linking sessions between computers needs Gentle Shell, which PiCode does not include.') }],
	['gentle:review-session-permission', { message: l10n.t('Review permissions are only available in the terminal.') }],
	// Only a session with the verified runtime can open Gentle's review controls.
	...Array.from(GENTLE_REVIEW_COMMANDS, name => [name, REVIEW_UNAVAILABLE] as const),
	[MOMENTUM_COMMAND, { message: l10n.t('You can turn this on or off in Settings › Chat › Go over unfinished tasks.') }],
	['gentle:telemetry', { message: l10n.t('Gentle AI telemetry is off in PiCode.') }],
	['gentle:dev-binary', { message: l10n.t('This command needs the Gentle AI program, which PiCode does not include.') }],
]);

/** The names a request is resolved against: what the live session holds right now. */
export interface SlashContext {
	readonly gentleReviewAvailable?: boolean;
	/** pi extension commands the session registered. */
	readonly extensionCommands: ReadonlySet<string>;
	/** Skills the session loaded. */
	readonly skills: ReadonlySet<string>;
	/** Other names a skill is offered by, to the one pi knows. */
	readonly skillAliases?: ReadonlyMap<string, string>;
	/** What the chat learned by itself about a command that only works in pi's terminal (`learned-commands.ts`). */
	readonly learnedTerminalOnly?: (name: string) => UnavailableCommand | undefined;
}

/** What the chat says for a command it learned only works in pi's terminal. */
export const LEARNED_TERMINAL_ONLY: UnavailableCommand = { message: l10n.t('This command only works in the terminal.') };

export type SlashRoute =
	| { readonly kind: 'editor'; readonly name: string; readonly args: string }
	| { readonly kind: 'unavailable'; readonly name: string; readonly command: UnavailableCommand }
	| { readonly kind: 'pi'; readonly text: string };

const EDITOR_COMMAND_NAMES = new Set(EDITOR_COMMANDS.map(command => command.name));

/** The command name and its arguments, or `undefined` when the text is not a slash command. */
export function parseSlash(prompt: string): { readonly name: string; readonly args: string } | undefined {
	const match = /^\/([A-Za-z0-9][\w:.-]*)(?:\s+([\s\S]*))?$/.exec(prompt.trim());
	return match === null ? undefined : { name: match[1], args: (match[2] ?? '').trim() };
}

/**
 * The command as pi knows it. The editor's slash list shows a `group:name` command as `/group name`
 * and inserts it that way, which pi does not understand: when `group:name` is a known command,
 * the space form is turned back into the colon form. Anything else is left as typed.
 */
export function withColonForm(prompt: string, isKnown: (name: string) => boolean): string {
	const match = /^(\s*)\/([A-Za-z0-9][\w.-]*)[ \t]+([A-Za-z0-9][\w.-]*)(?=\s|$)([\s\S]*)$/.exec(prompt);
	if (match === null) {
		return prompt;
	}
	const [, lead, group, name, rest] = match;
	const joined = `${group}:${name}`;
	return isKnown(group) || !isKnown(joined) ? prompt : `${lead}/${joined}${rest}`;
}

/** Whether a command name is one the chat knows: the editor's own, pi's or a skill. */
export function isKnownCommand(name: string, context: SlashContext): boolean {
	return EDITOR_COMMAND_NAMES.has(name) || TERMINAL_ONLY_COMMANDS.has(name) || GENTLE_REVIEW_COMMANDS.has(name) || context.extensionCommands.has(name) || context.skills.has(name) || context.skillAliases?.has(name) === true;
}

/**
 * Where a request goes.
 *
 * An extension command wins over the editor's own answer of the same name — it is what pi itself
 * would run — except for the terminal-only ones, which would draw nothing. A skill named alone is
 * rewritten to pi's own `/skill:name` form, which is what loads it.
 */
export function routeSlash(prompt: string, context: SlashContext): SlashRoute | undefined {
	const parsed = parseSlash(prompt);
	if (parsed === undefined) {
		return undefined;
	}
	const { name, args } = parsed;
	if (editorCommandDestination(name, args)) {
		return { kind: 'editor', name, args };
	}
	if (args.length > 0 && (name === 'gentle:agents' || name === 'gentle:jobs' || name === 'trust' || name === 'hotkeys')) {
		return { kind: 'unavailable', name, command: { message: l10n.t('This command does not accept arguments here.') } };
	}
	if (GENTLE_REVIEW_COMMANDS.has(name) && context.gentleReviewAvailable && context.extensionCommands.has(name)) {
		return { kind: 'pi', text: prompt.trim() };
	}
	const unavailable = TERMINAL_ONLY_COMMANDS.get(name);
	if (unavailable !== undefined) {
		return { kind: 'unavailable', name, command: unavailable };
	}
	const learned = context.extensionCommands.has(name) ? context.learnedTerminalOnly?.(name) : undefined;
	if (learned !== undefined) {
		return { kind: 'unavailable', name, command: learned };
	}
	if (context.extensionCommands.has(name)) {
		return { kind: 'pi', text: prompt.trim() };
	}
	if (EDITOR_COMMAND_NAMES.has(name) && name !== 'mcp') {
		return { kind: 'editor', name, args };
	}
	// A plugin's skill is offered as `plugin:skill`; pi knows it by its own name.
	const skill = context.skillAliases?.get(name) ?? name;
	if (context.skills.has(skill)) {
		return { kind: 'pi', text: args.length === 0 ? `/skill:${skill}` : `/skill:${skill} ${args}` };
	}
	return { kind: 'pi', text: prompt.trim() };
}

/** Whether a command belongs in the chat's slash list. */
export function isListedCommand(name: string, gentleReviewAvailable = false): boolean {
	if (GENTLE_REVIEW_COMMANDS.has(name)) {
		return gentleReviewAvailable;
	}
	return !TERMINAL_ONLY_COMMANDS.has(name);
}

/** A terminal panel's lines as plain text: colour codes and trailing spaces gone, empty edges dropped. */
export function panelText(lines: readonly string[]): string | undefined {
	const plain = lines.map(line => line.replace(/\u001b\[[0-9;?]*[A-Za-z]|\u001b\][^\u0007]*\u0007/g, '').trimEnd());
	while (plain.length > 0 && plain[0].trim() === '') {
		plain.shift();
	}
	while (plain.length > 0 && plain[plain.length - 1].trim() === '') {
		plain.pop();
	}
	return plain.length === 0 ? undefined : plain.join('\n');
}

/**
 * Messages an extension marks as visible although they speak to the model: gentle-pi's reminder of
 * how much the agent has read, and its second look at unfinished tasks. pi still hands them to the model; the chat does not draw them.
 */
const MODEL_ONLY_MESSAGE_TYPES: ReadonlySet<unknown> = new Set(['gentle-pi.exploration-budget', MOMENTUM_MESSAGE_TYPE]);

/**
 * The text of a message an extension posted for the person to read (`pi.sendMessage` with
 * `display: true`), or `undefined` for any other message. pi's terminal draws these; without this
 * the chat showed nothing for a command that answers that way.
 */
export function displayedCustomText(message: unknown): string | undefined {
	if (typeof message !== 'object' || message === null) {
		return undefined;
	}
	const record = message as { role?: unknown; customType?: unknown; display?: unknown; content?: unknown };
	if (record.role !== 'custom' || record.display !== true || MODEL_ONLY_MESSAGE_TYPES.has(record.customType)) {
		return undefined;
	}
	const parts = typeof record.content === 'string'
		? [record.content]
		: Array.isArray(record.content)
			? record.content.flatMap(part => {
				const item = part as { type?: unknown; text?: unknown } | null;
				return item !== null && typeof item === 'object' && item.type === 'text' && typeof item.text === 'string' ? [item.text] : [];
			})
			: [];
	// A notice that quotes a command's output keeps its colour codes, which the chat would show as boxes.
	const text = withoutTerminalCodes(parts.join('\n')).trim();
	return text.length === 0 ? undefined : text;
}

/** pi's session totals, as the chat shows them for `/session`. */
export interface SessionStatsView {
	readonly name?: string;
	readonly userMessages?: number;
	readonly assistantMessages?: number;
	readonly toolCalls?: number;
	readonly input?: number;
	readonly output?: number;
	readonly cacheRead?: number;
	readonly cost?: number;
	readonly contextPercent?: number;
	readonly model?: string;
}

/** `/session` as markdown: one row per figure that is known. */
export function sessionStatsMarkdown(stats: SessionStatsView): string {
	const count = (value: number | undefined): string | undefined => value === undefined ? undefined : value.toLocaleString('en-US');
	const rows: [string, string | undefined][] = [
		[l10n.t('💬 Conversation'), stats.name],
		[l10n.t('🧠 Model'), stats.model],
		[l10n.t('🙋 Your messages'), count(stats.userMessages)],
		[l10n.t('🤖 Answers'), count(stats.assistantMessages)],
		[l10n.t('🛠️ Tool calls'), count(stats.toolCalls)],
		[l10n.t('📥 Tokens in'), count(stats.input)],
		[l10n.t('📤 Tokens out'), count(stats.output)],
		[l10n.t('♻️ Tokens from cache'), count(stats.cacheRead)],
		[l10n.t('📊 Context used'), stats.contextPercent === undefined ? undefined : `${Math.round(stats.contextPercent)}%`],
		[l10n.t('💲 Cost'), stats.cost === undefined ? undefined : `$${stats.cost.toFixed(4)}`],
	];
	const known = rows.filter((row): row is [string, string] => row[1] !== undefined && row[1] !== '');
	if (known.length === 0) {
		return l10n.t('Nothing to show yet: this conversation has no messages.');
	}
	return ['| | |', '|---|---|', ...known.map(([label, value]) => `| ${label} | ${value.replace(/\|/g, '\\|')} |`)].join('\n');
}
