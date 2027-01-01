/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The apps installed from Connectors, as rows of the one list Status, the status card and Settings
 * count. An app works through servers of its own, which a live chat reports as loose servers: here
 * they become the app they belong to, so nothing is listed or counted twice.
 */

import type { McpHealth } from './mcp-health.ts';
import { mcpNameKey } from './mcp-provider.ts';

/** One app, as the lists show it. `needed` is an app that waits for its sign-in. */
export interface AppConnectorRow {
	readonly name: string;
	readonly on: boolean;
	readonly signIn?: 'ok' | 'needed' | 'unknown';
	/** `true` when a server it works through did not answer the chat. */
	readonly failing?: boolean;
	readonly origin: 'app';
}

interface InstalledApp {
	readonly name: string;
	readonly enabled: boolean;
	readonly servers: readonly string[];
}

function installedApps(raw: unknown): InstalledApp[] {
	return (Array.isArray(raw) ? raw : []).flatMap((item: { name?: unknown; enabled?: unknown; mcpServers?: unknown } | null) => {
		if (typeof item?.name !== 'string') {
			return [];
		}
		const servers = (Array.isArray(item.mcpServers) ? item.mcpServers : [])
			.flatMap((server: { name?: unknown } | null) => typeof server?.name === 'string' ? [server.name] : []);
		return [{ name: item.name, enabled: item.enabled !== false, servers }];
	});
}

/** `states` is the last known sign-in of each app; one not read yet counts as unknown, never as signed out. */
export function appConnectorRows(raw: unknown, states: Readonly<Record<string, string>>, health?: McpHealth): AppConnectorRow[] {
	return installedApps(raw)
		// An app this copy of PiCode cannot sign in to does nothing: it is not one more connection.
		.filter(app => states[app.name] !== 'unavailable')
		.map((app): AppConnectorRow => {
			if (!app.enabled) {
				return { name: app.name, on: false, origin: 'app' };
			}
			const state = states[app.name];
			const signIn = state === 'signedOut' ? 'needed' : state === undefined ? 'unknown' : 'ok';
			const row: AppConnectorRow = { name: app.name, on: true, signIn, origin: 'app' };
			return health?.mark(row, app.servers) ?? row;
		});
}

/** The servers of the lists without the ones an app brought, followed by the apps themselves. */
export function withAppConnectors<T extends { readonly name: string; readonly origin?: string; readonly failing?: boolean }>(servers: readonly T[], raw: unknown, states: Readonly<Record<string, string>>, health?: McpHealth): (T | AppConnectorRow)[] {
	const own = new Set(installedApps(raw).flatMap(app => app.servers).map(mcpNameKey));
	return [...servers.filter(server => server.origin !== 'discovered' || !own.has(mcpNameKey(server.name))), ...appConnectorRows(raw, states, health)];
}
