/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * What the main-process controller and the bridge child say to each other. Plain data over the
 * child's IPC channel. Secrets (pairing codes, device tokens) never travel here: the child keeps
 * them and the window gets them only through a later, explicit message.
 */

export interface BridgeChildConfig {
	/** The exact IP to bind. Never a wildcard address. */
	readonly host: string;
	readonly port: number;
	/** Folders a phone may start sessions in. */
	readonly roots: readonly string[];
	/** Where this feature keeps its own state (devices, certificate). Not inside the synced pi profile. */
	readonly stateDir: string;
	/** The editor's own executable, run as Node. */
	readonly execPath: string;
	/** The pi CLI that ships with the editor. */
	readonly cliPath: string;
	/** PiCode's own pi profile. */
	readonly profileDir: string;
}

export type ControllerMessage =
	| { readonly type: 'start'; readonly config: BridgeChildConfig }
	| { readonly type: 'stop' };

export type ChildMessage =
	| { readonly type: 'listening'; readonly port: number; readonly fingerprint: string }
	| { readonly type: 'failed'; readonly reason: string };

const WILDCARD_HOSTS = new Set(['0.0.0.0', '::', '[::]', '0:0:0:0:0:0:0:0', '']);

/** Why a start request is not acceptable, or `undefined` when it is. The child checks again: the UI is not the only caller. */
export function startConfigProblem(value: unknown): string | undefined {
	if (typeof value !== 'object' || value === null) {
		return 'The start request is not an object.';
	}
	const c = value as Record<string, unknown>;
	if (typeof c['host'] !== 'string' || WILDCARD_HOSTS.has(c['host'].trim().toLowerCase())) {
		return 'The bridge must listen on one specific address, never on every interface.';
	}
	if (typeof c['port'] !== 'number' || !Number.isInteger(c['port']) || c['port'] < 1 || c['port'] > 65535) {
		return 'The port must be a whole number between 1 and 65535.';
	}
	if (!Array.isArray(c['roots']) || c['roots'].length === 0 || !c['roots'].every(r => typeof r === 'string' && r.length > 0)) {
		return 'At least one allowed folder is required.';
	}
	for (const key of ['stateDir', 'execPath', 'cliPath', 'profileDir']) {
		if (typeof c[key] !== 'string' || (c[key] as string).length === 0) {
			return `Missing ${key}.`;
		}
	}
	return undefined;
}

export function parseControllerMessage(value: unknown): ControllerMessage | undefined {
	if (typeof value !== 'object' || value === null) {
		return undefined;
	}
	const m = value as Record<string, unknown>;
	if (m['type'] === 'stop') {
		return { type: 'stop' };
	}
	if (m['type'] === 'start' && startConfigProblem(m['config']) === undefined) {
		return { type: 'start', config: m['config'] as BridgeChildConfig };
	}
	return undefined;
}
