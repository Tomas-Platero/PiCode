/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/**
 * "Enhance": the ✨ button of the chat input turns a rough draft into a clear, grounded message for
 * the agent. This file gathers what the rewrite reads (the chat so far, what the agent touched, the
 * branch, the project's instructions, the files named with `@`, the memories that match) and writes
 * the request. The model call runs where the chat's pi lives (`agent.ts`): one plain request with
 * its own short system prompt, not a pi session, so it runs no tools and does not pay for pi's
 * whole system prompt on every tap.
 *
 * No `vscode` import, so `node --test` runs this file directly.
 */

import { engramServerUrl } from './engram.ts';

/** The command the editor's ✨ button runs: `(chatKey, draft, modelId?)` → the rewritten draft, or `undefined`. */
export const ENHANCE_COMMAND = 'picode.chat.enhance';
/** Stops the rewrite in flight for a chat: `(chatKey)`. */
export const ENHANCE_CANCEL_COMMAND = 'picode.chat.enhanceCancel';

/** How much of each source the request carries, so a long chat cannot crowd out the draft. */
export const ENHANCE_BUDGETS = {
	conversationChars: 12_000,
	messageChars: 2_000,
	workingSetItems: 24,
	referencedFiles: 4,
	referencedFileChars: 6_000,
	memories: 8,
	memoryChars: 600,
	instructionsChars: 8_000,
} as const;

/** A memory that matched the draft. */
export interface EnhanceMemory {
	readonly title: string;
	readonly content?: string;
}

/** A file the draft names with `@`. */
export interface EnhanceFile {
	readonly path: string;
	readonly text: string;
}

/** What the rewrite reads. */
export interface EnhanceSources {
	readonly draft: string;
	/** The chat's pi messages, oldest first. */
	readonly messages?: readonly unknown[];
	readonly branch?: string;
	/** The project's AGENTS.md / CLAUDE.md, as found in its folder. */
	readonly instructions?: string;
	readonly changedFiles?: readonly string[];
	readonly files?: readonly EnhanceFile[];
	readonly memories?: readonly EnhanceMemory[];
}

/** What the agent did in the chat: the files it read and changed, the commands it ran, the errors it hit. */
export interface WorkingSet {
	readonly read: readonly string[];
	readonly changed: readonly string[];
	readonly commands: readonly string[];
	readonly errors: readonly string[];
}

interface MessageLike {
	readonly role?: unknown;
	readonly content?: unknown;
	readonly toolName?: unknown;
	readonly isError?: unknown;
}

function asMessage(value: unknown): MessageLike | undefined {
	return typeof value === 'object' && value !== null ? value as MessageLike : undefined;
}

/** The plain text of a message: its text blocks, without thinking, tool calls or images. */
export function messageText(content: unknown): string {
	if (typeof content === 'string') {
		return content;
	}
	if (!Array.isArray(content)) {
		return '';
	}
	return content
		.map(block => (typeof block === 'object' && block !== null && (block as { type?: unknown }).type === 'text' && typeof (block as { text?: unknown }).text === 'string') ? (block as { text: string }).text : '')
		.filter(text => text.length > 0)
		.join('\n');
}

function clip(text: string, max: number): string {
	const trimmed = text.trim();
	return trimmed.length <= max ? trimmed : `${trimmed.slice(0, max).trimEnd()}…`;
}

/**
 * The recent conversation as `User:` / `Agent:` lines, oldest first. The newest messages are kept
 * first, so a long chat loses its beginning, never its end.
 */
export function conversationExcerpt(messages: readonly unknown[], budget: number = ENHANCE_BUDGETS.conversationChars, perMessage: number = ENHANCE_BUDGETS.messageChars): string {
	const kept: string[] = [];
	let used = 0;
	for (let index = messages.length - 1; index >= 0; index--) {
		const message = asMessage(messages[index]);
		const who = message?.role === 'user' ? 'User' : message?.role === 'assistant' ? 'Agent' : undefined;
		if (who === undefined) {
			continue;
		}
		const text = clip(messageText(message?.content), perMessage);
		if (text.length === 0) {
			continue;
		}
		const line = `${who}: ${text}`;
		if (used + line.length > budget) {
			break;
		}
		kept.push(line);
		used += line.length;
	}
	return kept.reverse().join('\n\n');
}

const READ_TOOLS = new Set(['read', 'grep', 'find', 'ls']);
const CHANGE_TOOLS = new Set(['edit', 'write', 'multiedit', 'multi_edit']);

function pathArgument(args: unknown): string | undefined {
	if (typeof args !== 'object' || args === null) {
		return undefined;
	}
	const record = args as Record<string, unknown>;
	for (const key of ['path', 'file_path', 'filePath', 'file']) {
		const value = record[key];
		if (typeof value === 'string' && value.trim().length > 0) {
			return value.trim();
		}
	}
	return undefined;
}

function pushUnique(list: string[], value: string, max: number): void {
	if (!list.includes(value) && list.length < max) {
		list.push(value);
	}
}

/** The files the agent read and changed, the commands it ran and the errors it hit, newest first. */
export function workingSetOf(messages: readonly unknown[], max: number = ENHANCE_BUDGETS.workingSetItems): WorkingSet {
	const read: string[] = [];
	const changed: string[] = [];
	const commands: string[] = [];
	const errors: string[] = [];
	for (let index = messages.length - 1; index >= 0; index--) {
		const message = asMessage(messages[index]);
		if (message?.role === 'assistant' && Array.isArray(message.content)) {
			for (const block of message.content as unknown[]) {
				const call = block as { type?: unknown; name?: unknown; arguments?: unknown };
				if (call?.type !== 'toolCall' || typeof call.name !== 'string') {
					continue;
				}
				const name = call.name.toLowerCase();
				const target = pathArgument(call.arguments);
				if (CHANGE_TOOLS.has(name) && target !== undefined) {
					pushUnique(changed, target, max);
				} else if (READ_TOOLS.has(name) && target !== undefined) {
					pushUnique(read, target, max);
				} else if (name === 'bash') {
					const command = (call.arguments as { command?: unknown } | undefined)?.command;
					if (typeof command === 'string' && command.trim().length > 0) {
						pushUnique(commands, clip(command, 200), max);
					}
				}
			}
		} else if (message?.role === 'toolResult' && message.isError === true) {
			const text = clip(messageText(message.content), 300);
			if (text.length > 0) {
				pushUnique(errors, `${typeof message.toolName === 'string' ? message.toolName : 'tool'}: ${text}`, max);
			}
		}
	}
	return { read, changed, commands, errors };
}

/** The files picked from the chat's list, then the paths the draft names with `@path`, each once. An e-mail address is not a path. */
export function referencedPaths(draft: string, picked: readonly unknown[] = [], max: number = ENHANCE_BUDGETS.referencedFiles): readonly string[] {
	const paths: string[] = [];
	for (const file of picked) {
		if (typeof file === 'string') {
			pushUnique(paths, file, max);
		}
	}
	for (const match of draft.matchAll(/(?:^|[\s(])@([\w./\\-]+[\w/\\-])/g)) {
		const candidate = match[1];
		if (/[./\\]/.test(candidate)) {
			pushUnique(paths, candidate, max);
		}
	}
	return paths;
}

/** What the model is told to do; the context and the draft come as the message. */
export const ENHANCE_SYSTEM_PROMPT = [
	'Rewrite the draft below into a clear, complete message that the user will send to their coding agent.',
	'- Keep the user\'s intent and voice. Do not add requirements, features or decisions the user did not ask for.',
	'- Ask only for what the draft asks. Never add steps such as committing, bumping a version, writing a changelog, pushing, testing or deploying, even when the project instructions, memories or earlier conversation say those are usual.',
	'- Ground it in the context: name the files, errors, commands and earlier decisions it is about, when the context shows them.',
	'- Say what done looks like when the draft implies it. Keep it as short as it can be while still clear.',
	'- Write in the same language as the draft.',
	'- Do not answer or carry out the request, and do not use tools.',
	'- Reply with the rewritten message only: no preface, no quotes, no code fence around it.',
].join('\n');

function section(title: string, body: string): string {
	return body.trim().length === 0 ? '' : `## ${title}\n${body.trim()}\n\n`;
}

function list(items: readonly string[]): string {
	return items.map(item => `- ${item}`).join('\n');
}

/** The message the model gets: the context, then the draft last. What to do is `ENHANCE_SYSTEM_PROMPT`. */
export function enhanceRequest(sources: EnhanceSources): string {
	const messages = sources.messages ?? [];
	const work = workingSetOf(messages);
	const workText = [
		work.changed.length > 0 ? `Changed: ${work.changed.join(', ')}` : '',
		work.read.length > 0 ? `Read: ${work.read.join(', ')}` : '',
		work.commands.length > 0 ? `Commands:\n${list(work.commands)}` : '',
		work.errors.length > 0 ? `Errors:\n${list(work.errors)}` : '',
	].filter(part => part.length > 0).join('\n');
	const gitText = [
		sources.branch === undefined ? '' : `Branch: ${sources.branch}`,
		(sources.changedFiles ?? []).length > 0 ? `Uncommitted changes: ${(sources.changedFiles ?? []).slice(0, ENHANCE_BUDGETS.workingSetItems).join(', ')}` : '',
	].filter(part => part.length > 0).join('\n');
	const memories = (sources.memories ?? []).slice(0, ENHANCE_BUDGETS.memories)
		.map(memory => memory.content === undefined || memory.content.trim().length === 0 ? `- ${memory.title}` : `- ${memory.title}: ${clip(memory.content, ENHANCE_BUDGETS.memoryChars)}`)
		.join('\n');
	const files = (sources.files ?? []).slice(0, ENHANCE_BUDGETS.referencedFiles)
		.map(file => `### ${file.path}\n${clip(file.text, ENHANCE_BUDGETS.referencedFileChars)}`)
		.join('\n\n');
	return section('Project instructions', clip(sources.instructions ?? '', ENHANCE_BUDGETS.instructionsChars))
		+ section('Recent conversation', conversationExcerpt(messages))
		+ section('What the agent did in this chat', workText)
		+ section('Git', gitText)
		+ section('Project memories that match the draft', memories)
		+ section('Files the draft mentions', files)
		+ `## Draft\n${sources.draft.trim()}\n`;
}

/**
 * The model's answer as the new draft: without a code fence or quotes around the whole of it.
 * `undefined` when it said nothing or only repeated the draft, so the box keeps what the person wrote.
 */
export function cleanEnhanced(answer: string, draft: string): string | undefined {
	let text = answer.trim();
	const fence = /^```[\w-]*\n([\s\S]*?)\n```$/.exec(text);
	if (fence !== null) {
		text = fence[1].trim();
	}
	const quoted = /^["“«]([\s\S]*)["”»]$/.exec(text);
	if (quoted !== null && !quoted[1].includes('"')) {
		text = quoted[1].trim();
	}
	return text.length === 0 || text === draft.trim() ? undefined : text;
}

/** How long the memory search may take before the rewrite goes on without it. */
const MEMORY_SEARCH_TIMEOUT_MS = 4_000;

/**
 * The project memories engram finds for the draft, best first, across the open projects. Engram not
 * running, slow or answering something else is no memories: the rewrite never waits on it.
 */
export async function matchingMemories(
	draft: string,
	projects: readonly string[],
	signal: AbortSignal,
	fetcher: typeof fetch = fetch,
	env: Readonly<Record<string, string | undefined>> = process.env,
): Promise<readonly EnhanceMemory[]> {
	const query = draft.trim().replace(/\s+/g, ' ').slice(0, 300);
	if (query.length === 0 || projects.length === 0) {
		return [];
	}
	const base = engramServerUrl(env);
	const wait = AbortSignal.any([signal, AbortSignal.timeout(MEMORY_SEARCH_TIMEOUT_MS)]);
	const answers = await Promise.all(projects.map(async project => {
		try {
			const response = await fetcher(`${base}/search?q=${encodeURIComponent(query)}&project=${encodeURIComponent(project)}&limit=${ENHANCE_BUDGETS.memories}`, { signal: wait });
			return response.ok ? await response.json() as unknown : undefined;
		} catch {
			return undefined;
		}
	}));
	const memories: EnhanceMemory[] = [];
	const seen = new Set<string>();
	for (const answer of answers) {
		for (const entry of Array.isArray(answer) ? answer : []) {
			const title = typeof entry?.title === 'string' ? entry.title.trim() : '';
			if (title.length === 0 || seen.has(title)) {
				continue;
			}
			seen.add(title);
			memories.push(typeof entry.content === 'string' ? { title, content: entry.content } : { title });
		}
	}
	return memories.slice(0, ENHANCE_BUDGETS.memories);
}

/** The instruction files a project keeps at its root, in the order they are read. */
const INSTRUCTION_FILES = ['AGENTS.md', 'CLAUDE.md'];

/** The project's instructions, from its root: `AGENTS.md`, then `CLAUDE.md`; empty when it has neither. */
export function projectInstructions(cwd: string, read: (file: string) => string | undefined): string {
	return INSTRUCTION_FILES
		.map(name => {
			const text = read(`${cwd.replace(/[\/]+$/, '')}/${name}`)?.trim();
			return text === undefined || text.length === 0 ? '' : `### ${name}\n${text}`;
		})
		.filter(part => part.length > 0)
		.join('\n\n');
}
