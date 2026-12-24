/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Apps whose MCP servers do not let PiCode register itself (docs/PLUGINS.md): sign-in needs an app
 * registered with that service. Its keys are read from `app-clients.json` in PiCode's profile and are
 * only ever added to the addresses listed here: a plugin cannot point them anywhere else.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';

export interface AppClient {
	readonly clientId: string;
	readonly clientSecret: string;
}

/** Keyed by app name, as `app-clients.json` writes it. */
export type AppClients = Readonly<Record<string, AppClient>>;

/** The return address each registered app was given: a fixed one, because these services check it. */
export const APP_CALLBACK = 'http://localhost:47123/callback';

const REGISTERED: ReadonlyMap<string, string> = new Map([
	['https://mcp.asana.com/v2/mcp', 'asana'],
	['https://mcp.box.com', 'box'],
	['https://mcp.box.com/mcp', 'box'],
]);

/** The app an address belongs to, if it is one that needs a registered app. */
export function registeredAppOf(url: string): string | undefined {
	return REGISTERED.get(url);
}

/** Empty keys for every registered app: enough to find a server again, as signing out does. */
export const EVERY_APP: AppClients = Object.fromEntries([...new Set(REGISTERED.values())].map(name => [name, { clientId: '', clientSecret: '' }]));

const filled = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0 && value !== 'PASTE_HERE';

export function appClientsFrom(text: string): AppClients {
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		return {};
	}
	const apps: Record<string, AppClient> = {};
	for (const [name, value] of Object.entries(typeof parsed === 'object' && parsed !== null ? parsed : {})) {
		const app = value as { clientId?: unknown; clientSecret?: unknown } | null;
		if (filled(app?.clientId) && filled(app.clientSecret)) {
			apps[name] = { clientId: app.clientId, clientSecret: app.clientSecret };
		}
	}
	return apps;
}

export function readAppClients(profileDir: string): AppClients {
	try {
		return appClientsFrom(fs.readFileSync(path.join(profileDir, 'app-clients.json'), 'utf8'));
	} catch {
		return {};
	}
}
