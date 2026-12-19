/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BridgeSession } from './session.js';
import { PiProcess } from './piProcess.js';
import type { JsonObject } from './protocol.js';
import { unref } from './unref.js';

/** Same rules as the editor's Enhance (`extensions/picode/src/prompt-enhance.ts`). */
export const ENHANCE_SYSTEM_PROMPT = [
	'Rewrite the draft below into a clear, complete message that the user will send to their coding agent.',
	'- Keep the user\'s intent and voice. Do not add requirements, features or decisions the user did not ask for.',
	'- Ask only for what the draft asks. Never add steps such as committing, bumping a version, writing a changelog, pushing, testing or deploying, even when the project instructions, memories or earlier conversation say those are usual.',
	'- Ground it in the context: name the files, errors, commands and earlier decisions it is about, when the context shows them.',
	'- Say what done looks like when the draft implies it. Keep it as short as it can be while still clear.',
	'- Write in the same language as the draft.',
	'- Do not answer or carry out the request, and do not use tools.',
	'- Reply with the rewritten message only: no preface, no quotes, no code fence around it.',
].join(' ');

export interface EnhancePaths {
	readonly execPath: string;
	readonly cliPath: string;
	readonly profileDir: string;
}

function contentText(content: unknown): string {
	if (typeof content === 'string') return content;
	if (!Array.isArray(content)) return '';
	const parts: string[] = [];
	for (const block of content) {
		if (typeof block === 'object' && block !== null && (block as { type?: unknown }).type === 'text' && typeof (block as { text?: unknown }).text === 'string') {
			parts.push((block as { text: string }).text);
		}
	}
	return parts.join('\n');
}

function clip(text: string, max: number): string {
	return text.length <= max ? text : text.slice(0, Math.max(0, max - 1)) + '…';
}

function instructionsFrom(cwd: string): string {
	const parts: string[] = [];
	for (const name of ['AGENTS.md', 'CLAUDE.md']) {
		try {
			const text = readFileSync(join(cwd, name), 'utf8').trim();
			if (text.length > 0) parts.push(`### ${name}\n${clip(text, 4000)}`);
		} catch {
			// missing instruction file
		}
	}
	return parts.join('\n\n');
}

/** The context the model gets: project instructions, the latest turns and the draft last. */
async function enhanceRequest(session: BridgeSession, draft: string): Promise<string> {
	let recent = '';
	try {
		const response = await session.proc.request({ type: 'get_messages' }, 5_000);
		const data = response['data'];
		const messages = typeof data === 'object' && data !== null && Array.isArray((data as { messages?: unknown }).messages)
			? (data as { messages: unknown[] }).messages
			: [];
		const lines: string[] = [];
		for (const message of messages) {
			if (typeof message !== 'object' || message === null) continue;
			const role = (message as { role?: unknown }).role;
			if (role !== 'user' && role !== 'assistant') continue;
			const text = contentText((message as { content?: unknown }).content).trim();
			if (text.length === 0) continue;
			lines.push(`${role === 'user' ? 'User' : 'Assistant'}: ${clip(text, 500)}`);
		}
		recent = lines.slice(-8).join('\n');
	} catch {
		// a session that cannot list its messages still enhances the draft
	}
	const sections: string[] = [];
	const instructions = instructionsFrom(session.cwd);
	if (instructions.length > 0) sections.push(`## Project instructions\n${instructions}`);
	if (recent.length > 0) sections.push(`## Recent conversation\n${recent}`);
	sections.push(`## Draft\n${draft.trim()}`);
	return sections.join('\n\n') + '\n';
}

/** Same cleanup as the editor's Enhance: no code fence or quotes around the answer. */
export function cleanEnhanced(answer: string, draft: string): string {
	let text = answer.trim();
	const fence = /^```[\w-]*\n([\s\S]*?)\n```$/.exec(text);
	if (fence !== null) text = fence[1].trim();
	const quoted = /^["“”]([\s\S]*)["“”]$/.exec(text);
	if (quoted !== null && !quoted[1].includes('"')) text = quoted[1].trim();
	return text.length === 0 || text === draft.trim() ? '' : text;
}

/**
 * Rewrites a draft with a throwaway, tool-free pi process on the chat's current model. It never
 * touches the conversation; the phone just gets the clearer text back.
 */
export async function enhanceDraft(paths: EnhancePaths, session: BridgeSession, draft: string): Promise<string> {
	let model: string | undefined;
	try {
		const state = await session.proc.request({ type: 'get_state' }, 3_000);
		const info = state['data'];
		const current = typeof info === 'object' && info !== null ? (info as { model?: unknown }).model : undefined;
		if (typeof current === 'object' && current !== null) {
			const provider = (current as { provider?: unknown }).provider;
			const id = (current as { id?: unknown }).id;
			if (typeof provider === 'string' && provider.length > 0 && typeof id === 'string' && id.length > 0) {
				model = `${provider}/${id}`;
			}
		}
	} catch {
		// the profile's default model is the fallback
	}
	const request = await enhanceRequest(session, draft);
	const args = [
		paths.cliPath,
		'--mode', 'rpc',
		'--no-session',
		'--no-tools',
		'--no-extensions',
		'--no-mcp',
		'--no-skills',
		'--no-context-files',
		'--no-prompt-templates',
		'--no-themes',
		'--system-prompt', ENHANCE_SYSTEM_PROMPT,
		...(model === undefined ? [] : ['--model', model]),
	];
	const env = { ELECTRON_RUN_AS_NODE: '1', PI_CODING_AGENT_DIR: paths.profileDir };
	return await new Promise<string>((resolve, reject) => {
		let answer = '';
		let settled = false;
		const finish = (error?: Error, text?: string) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			try { proc.stop(300); } catch { /* already gone */ }
			if (error !== undefined) reject(error); else resolve(text ?? '');
		};
		const proc: PiProcess = new PiProcess({ command: paths.execPath, args, env, cwd: session.cwd }, {
			onRecord: (record: JsonObject) => {
				if (record['type'] === 'message_end') {
					const message = record['message'];
					if (typeof message === 'object' && message !== null && (message as { role?: unknown }).role === 'assistant') {
						const text = contentText((message as { content?: unknown }).content).trim();
						if (text.length > 0) answer = text;
					}
				} else if (record['type'] === 'agent_settled') {
					finish(undefined, cleanEnhanced(answer, draft));
				}
			},
			onExit: (code) => {
				if (!settled) finish(new Error(`enhance process exited (${code ?? 'unknown'})`));
			},
		});
		const timer = setTimeout(() => finish(new Error('enhance timed out')), 60_000);
		unref(timer);
		try {
			proc.start();
			void proc.request({ type: 'prompt', message: request }, 20_000).then(response => {
				if (response['success'] !== true) {
					const error = typeof response['error'] === 'string' ? response['error'] : 'enhance was refused';
					finish(new Error(error));
				}
			}, error => finish(error instanceof Error ? error : new Error(String(error))));
		} catch (error) {
			finish(error instanceof Error ? error : new Error(String(error)));
		}
	});
}
