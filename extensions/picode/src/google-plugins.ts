/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Google's MCP servers (docs/PLUGINS.md). Google does not let an app register itself, so sign-in needs
 * a registered app. Its key is read from `google-client.json` in PiCode's profile (the file Google
 * lets you download) and is only ever added to the addresses listed here: a plugin cannot point it
 * anywhere else.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';

export interface GoogleClient {
	readonly clientId: string;
	readonly clientSecret: string;
}

const scopes = (...names: string[]) => names.map(name => `https://www.googleapis.com/auth/${name}`).join(' ');

/** Without these, sign-in asks for every permission the server lists. From Google's MCP setup guide. */
const GOOGLE_SCOPES: ReadonlyMap<string, string> = new Map([
	['https://gmailmcp.googleapis.com/mcp/v1', scopes('gmail.readonly', 'gmail.compose')],
	['https://calendarmcp.googleapis.com/mcp/v1', scopes('calendar.calendarlist.readonly', 'calendar.events.freebusy', 'calendar.events.readonly', 'calendar.events')],
	['https://drivemcp.googleapis.com/mcp/v1', scopes('drive.file')],
	['https://docsmcp.googleapis.com/mcp/v1', scopes('drive.file', 'documents.readonly', 'documents')],
	['https://sheetsmcp.googleapis.com/mcp/v1', scopes('drive.file', 'spreadsheets.readonly', 'spreadsheets')],
	['https://slidesmcp.googleapis.com/mcp/v1', scopes('drive.file', 'presentations.readonly', 'presentations')],
	['https://chatmcp.googleapis.com/mcp/v1', scopes('chat.spaces.readonly', 'chat.memberships.readonly', 'chat.messages.readonly', 'chat.messages.create')],
	['https://tasksmcp.googleapis.com/mcp/v1', scopes('tasks.readonly', 'tasks')],
	['https://people.googleapis.com/mcp/v1', scopes('directory.readonly', 'userinfo.profile', 'contacts.readonly')],
]);

export function googleScopesOf(url: string): string | undefined {
	return GOOGLE_SCOPES.get(url);
}

export function googleClientFrom(text: string): GoogleClient | undefined {
	try {
		const app = (JSON.parse(text) as { installed?: { client_id?: unknown; client_secret?: unknown } }).installed;
		return typeof app?.client_id === 'string' && typeof app.client_secret === 'string'
			? { clientId: app.client_id, clientSecret: app.client_secret }
			: undefined;
	} catch {
		return undefined;
	}
}

export function readGoogleClient(profileDir: string): GoogleClient | undefined {
	try {
		return googleClientFrom(fs.readFileSync(path.join(profileDir, 'google-client.json'), 'utf8'));
	} catch {
		return undefined;
	}
}
