/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * pi's "MCP servers need attention" notice, redrawn for the chat.
 *
 * pi writes it for a terminal: a header, one `server: raw status` line each (`failed: MCP request
 * timed out after 60000ms`) and "Run /mcp to fix." — an instruction to type something. The chat
 * says it in one sentence, because most of the time it has nothing to do with what was asked:
 * which connector, or how many, and a link to where they are fixed. Each one's state is there.
 *
 * No `vscode` import, so `node --test` runs this file directly: the one local import carries its
 * extension (`./l10n.ts`), which is what Node resolves and what the emit turns back into
 * `./l10n.js`.
 */

import { l10n } from './l10n.ts';

/** One server line of the notice. */
export interface McpNoticeRow {
	readonly server: string;
	readonly needsSignIn: boolean;
}

/** What the notice says, whatever order pi wrote it in. */
export interface McpNotice {
	readonly rows: readonly McpNoticeRow[];
	/** The same servers in the same state give the same key, so the chat can say it once. */
	readonly key: string;
}

/** What one server line means: it waits for a sign-in, or it isn't working. */
export function mcpNoticeRow(server: string, raw: string): McpNoticeRow {
	return { server, needsSignIn: /sign[\s-]?in|log[\s-]?in|auth|unauthori[sz]ed|\b401\b/i.test(raw) };
}

/**
 * The notice, read (with no rows when nothing in it needs the person); or `undefined` when the message is not pi's MCP notice (any other notice
 * keeps the generic styling).
 */
export function mcpNotice(message: string): McpNotice | undefined {
	const [header, ...rest] = message.split('\n').map(line => line.trim()).filter(line => line !== '');
	if (header === undefined || !/\bmcp\b/i.test(header)) {
		return undefined;
	}
	const rows: McpNoticeRow[] = [];
	let working = false;
	for (const line of rest) {
		// A note about how some tools are called: that server works, and nobody has to do anything.
		if (/only reachable from codemode/i.test(line)) {
			working = true;
			continue;
		}
		const match = /^[-*•]?\s*([^:]+):\s+(.+)$/.exec(line);
		if (match !== null) {
			rows.push(mcpNoticeRow(match[1].trim(), match[2]));
		}
		// Anything else is the terminal's "Run /mcp to fix." — the link replaces it.
	}
	if (rows.length === 0 && !working) {
		return undefined;
	}
	return { rows, key: rows.map(row => `${row.server}=${row.needsSignIn}`).sort().join('|') };
}

/** A `command:` link with its arguments, the way trusted chat markdown runs a command. */
function commandLink(label: string, command: string, args: readonly unknown[]): string {
	return `[${label}](command:${command}?${encodeURIComponent(JSON.stringify(args))})`;
}

/** A server's name, which is the person's own text, without the characters markdown reads. */
function plainName(server: string): string {
	return server.replace(/[\\`*_[\]<>|$~]/g, '\\$&');
}

/**
 * The notice as one sentence of the chat. The link to Connectors always closes it: the chat's
 * style sheet knows the line by that link (`picodeChatParts.css`) and draws it small and quiet.
 */
export function mcpNoticeLine(notice: McpNotice, signInCommand: string, manageCommand: string): string {
	const broken = notice.rows.filter(row => !row.needsSignIn);
	const waiting = notice.rows.filter(row => row.needsSignIn);
	const parts: string[] = [];
	if (broken.length > 0) {
		parts.push(broken.length === 1 ? l10n.t("{0} isn't working.", plainName(broken[0].server)) : l10n.t("{0} connectors aren't working.", broken.length));
	}
	if (waiting.length === 1) {
		parts.push(l10n.t('{0} needs you to sign in.', plainName(waiting[0].server)), commandLink(l10n.t('Sign in'), signInCommand, [waiting[0].server]));
	} else if (waiting.length > 1) {
		parts.push(l10n.t('{0} connectors need you to sign in.', waiting.length));
	}
	parts.push(commandLink(l10n.t('View connectors'), manageCommand, ['servers']));
	return parts.join(' ');
}
