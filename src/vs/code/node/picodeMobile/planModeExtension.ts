/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The plan-mode extension loaded into every phone-owned pi session (`--extension`). The phone toggles
 * plan mode with the `plan_mode` bridge command; the bridge writes `on` or `off` to a small flag file
 * whose path arrives in `PICODE_MOBILE_PLAN_FILE`, and this extension reads it before every agent
 * start and tool call, so the switch works without restarting pi.
 *
 * It mirrors the editor's plan mode (`extensions/picode/src/plan-mode.ts`): write tools are blocked,
 * bash is limited to read-only commands, and a hidden instruction tells the model to explore and
 * answer with a plan instead of changing anything.
 */
export const PLAN_MODE_EXTENSION_FILE = 'picode-plan-mode-extension.mjs';
export const PLAN_MODE_FLAG_DIR = 'plan-flags';

export const PLAN_MODE_EXTENSION_SOURCE = String.raw`import { readFileSync } from 'node:fs';

const flagFile = process.env.PICODE_MOBILE_PLAN_FILE || '';
const WRITE_TOOLS = new Set(['edit', 'write', 'multi_edit', 'apply_patch', 'computer_action']);
const SHELL_TOOLS = new Set(['bash', 'bash_background']);
const DESTRUCTIVE_PATTERNS = [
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
const SAFE_PATTERNS = [
	/^\s*cat\b/, /^\s*head\b/, /^\s*tail\b/, /^\s*less\b/, /^\s*grep\b/, /^\s*find\b/, /^\s*ls\b/,
	/^\s*pwd\b/, /^\s*echo\b/, /^\s*printf\b/, /^\s*wc\b/, /^\s*sort\b/, /^\s*uniq\b/, /^\s*diff\b/,
	/^\s*file\b/, /^\s*stat\b/, /^\s*du\b/, /^\s*df\b/, /^\s*tree\b/, /^\s*which\b/, /^\s*type\b/,
	/^\s*uname\b/, /^\s*whoami\b/, /^\s*date\b/,
	/^\s*git\s+(status|log|diff|show|branch|remote|blame|config\s+--get)\b/i, /^\s*git\s+ls-/i,
	/^\s*npm\s+(list|ls|view|info|outdated|audit)\b/i,
	/^\s*node\s+--version\b/i, /^\s*jq\b/, /^\s*sed\s+-n\b/i, /^\s*awk\b/, /^\s*rg\b/, /^\s*fd\b/,
];
const INSTRUCTIONS = [
	'[PLAN MODE]',
	'The user turned on plan mode for this conversation from their phone.',
	'Explore and think, but do not change anything:',
	'- Files cannot be written or edited, and only read-only shell commands run.',
	'- Read the code you need, and ask the user when a decision is theirs.',
	'- When the plan is ready, present it directly in your reply as Markdown: context, steps, files involved and how to verify it.',
	'- Do not start carrying the plan out yet; the user will turn plan mode off when they want it done.',
].join('\n');

function isPlanning() {
	if (!flagFile) return false;
	try {
		return readFileSync(flagFile, 'utf8').trim() === 'on';
	} catch {
		return false;
	}
}

function isReadOnlyCommand(command) {
	return SAFE_PATTERNS.some(pattern => pattern.test(command)) && !DESTRUCTIVE_PATTERNS.some(pattern => pattern.test(command));
}

function block(toolName, input) {
	if (WRITE_TOOLS.has(toolName)) {
		return 'Plan mode is on: files cannot be changed yet. Present the plan in your reply and stop.';
	}
	if (SHELL_TOOLS.has(toolName)) {
		const command = input && typeof input === 'object' ? input.command : undefined;
		if (typeof command !== 'string' || !isReadOnlyCommand(command)) {
			return 'Plan mode is on: only read-only commands can run (for example ls, cat, grep, git status, git diff). Command refused: ' + (typeof command === 'string' ? command : '(none)');
		}
	}
	return undefined;
}

export default function planMode(pi) {
	pi.on('tool_call', event => {
		if (!isPlanning() || !event) return undefined;
		const reason = block(event.toolName, event.input);
		return reason === undefined ? undefined : { block: true, reason };
	});
	pi.on('before_agent_start', event => {
		if (!isPlanning() || (event && event.messageType !== undefined && event.messageType !== 'user')) return undefined;
		return { message: { customType: 'picode-plan-mode', content: INSTRUCTIONS, display: false } };
	});
	pi.on('context', event => {
		if (isPlanning()) return undefined;
		const messages = Array.isArray(event && event.messages) ? event.messages : [];
		return { messages: messages.filter(message => !(message && message.customType === 'picode-plan-mode')) };
	});
}
`;

/** Writes the plan-mode extension for the bridge's pi children and returns its path. */
export function writePlanModeExtension(stateDir: string): string {
	mkdirSync(stateDir, { recursive: true });
	const file = join(stateDir, PLAN_MODE_EXTENSION_FILE);
	writeFileSync(file, PLAN_MODE_EXTENSION_SOURCE, 'utf8');
	return file;
}

/** The directory holding each session's plan-mode flag file (`on` or `off`). */
export function planModeFlagDir(stateDir: string): string {
	const dir = join(stateDir, PLAN_MODE_FLAG_DIR);
	mkdirSync(dir, { recursive: true });
	return dir;
}
