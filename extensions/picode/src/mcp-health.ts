/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Which connectors a chat of this window could not reach. The files only say that a server is on
 * and signed in; whether it answers is known when a chat starts, and pi says it once, in its notice.
 *
 * No `vscode` import, so `node --test` runs this file directly.
 */

import type { McpNotice } from './mcp-notice.ts';
import { mcpNameKey } from './mcp-provider.ts';

/** What the lists read: on, but it did not answer, or it refused the sign-in PiCode has. */
export type McpProblem = 'failing' | 'signIn';

interface Row {
	readonly name: string;
	readonly on: boolean;
	readonly signIn?: 'ok' | 'needed' | 'unknown';
	readonly failing?: boolean;
}

export class McpHealth {

	private readonly problems = new Map<string, McpProblem>();

	/** What the notice of a chat that just started says. */
	note(notice: McpNotice): void {
		for (const row of notice.rows) {
			this.problems.set(mcpNameKey(row.server), row.needsSignIn ? 'signIn' : 'failing');
		}
	}

	/** The server was changed or signed in to: what was known about it no longer holds. */
	forget(server: string): void {
		this.problems.delete(mcpNameKey(server));
	}

	/** The chats start over, and each says again what fails. */
	clear(): void {
		this.problems.clear();
	}

	/** A server whose tools the chat has is answering, whatever an earlier notice said. */
	seen(connected: readonly string[] | undefined): void {
		for (const server of connected ?? []) {
			this.forget(server);
		}
	}

	problemOf(server: string): McpProblem | undefined {
		return this.problems.get(mcpNameKey(server));
	}

	/** The row with what is known of `servers` (its own name, or the ones an app works through). */
	mark<T extends Row>(row: T, servers: readonly string[] = [row.name]): T {
		if (!row.on) {
			return row;
		}
		const found = servers.map(server => this.problemOf(server));
		return found.includes('signIn') ? { ...row, signIn: 'needed' } : found.includes('failing') ? { ...row, failing: true } : row;
	}
}

/** The one of this window. */
export const mcpHealth = new McpHealth();
