/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * What the main-process controller and the bridge child say to each other. Plain data over the
 * child's IPC channel. Secrets (pairing codes, device tokens) never travel here: the child keeps
 * them and the window gets them only through a later, explicit message.
 */

import { type IssuesCall, type MobileConnectorsSnapshot, parseConnectorsSnapshot } from './connectors.js';
import type { EditorChatCall } from './editorChat.js';
import type { HostAction } from './protocol.js';
import { normalizeSharedSettings, type MobileSharedSettings } from './sharedSettings.js';
import { parseTasksSnapshot, type MobileTasksSnapshot } from './tasks.js';
import type { TunnelStatus } from './tunnel.js';
import type { MobileWorkspacesSnapshot } from './workspaces.js';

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
	/** Also reach phones through an OpenTunnel address, away from home. Off when absent. */
	readonly tunnel?: boolean;
	/** Shared settings owned by the Remote Mobile panel: new-session defaults and voice switches. */
	readonly shared?: MobileSharedSettings;
	/** Workspace/project open in PiCode right now; the phone's sessions list mirrors it. */
	readonly workspaces?: MobileWorkspacesSnapshot;
	/** Tasks and agents PiCode is running right now, as last reported by the window. */
	readonly tasks?: MobileTasksSnapshot;
	/** PiCode's connectors, as last reported by the window. */
	readonly connectors?: MobileConnectorsSnapshot;
}

/** A paired phone, as the windows show it. No token, no hash. */
export interface DeviceView {
	readonly id: string;
	readonly name: string;
	readonly createdAt: number;
	readonly lastSeen: number | null;
	readonly connected: boolean;
}

export type ChildCall =
	| { readonly kind: 'pair' }
	| { readonly kind: 'devices' }
	| { readonly kind: 'revoke'; readonly deviceId: string }
	/** Transcript files a phone session is writing to right now (the editor shows them in step and never writes them itself). */
	| { readonly kind: 'phone_files' }
	/** A message typed in the PiCode editor for a conversation the phone owns: it goes into the phone's pi process. */
	| { readonly kind: 'phone_prompt'; readonly file: string; readonly message: string };

export type ChildResult =
	/** The one-time code lives only in this reply and in the child's memory. */
	| { readonly kind: 'pair'; readonly uri: string; readonly code: string; readonly expiresAt: number; readonly fingerprint: string; readonly viaTunnel: boolean }
	| { readonly kind: 'devices'; readonly devices: readonly DeviceView[] }
	| { readonly kind: 'revoke'; readonly revoked: boolean }
	| { readonly kind: 'phone_files'; readonly files: readonly string[] }
	| { readonly kind: 'phone_prompt'; readonly accepted: boolean; readonly error?: string };

export type ControllerMessage =
	| { readonly type: 'start'; readonly config: BridgeChildConfig }
	| { readonly type: 'stop' }
	/** Settings changed that do not need a restart: the child updates what it reports and enforces. */
	| { readonly type: 'shared_settings'; readonly settings: MobileSharedSettings }
	/** PiCode switched workspace/project: allowed roots and the sessions/history scope change without restarting the bridge. */
	| { readonly type: 'workspaces'; readonly workspaces: MobileWorkspacesSnapshot; readonly roots: readonly string[] }
	/** The tasks PiCode is running changed: the bridge keeps the latest list and tells connected phones. */
	| { readonly type: 'tasks'; readonly tasks: MobileTasksSnapshot }
	/** PiCode's connectors changed. */
	| { readonly type: 'connectors'; readonly connectors: MobileConnectorsSnapshot }
	/** The answer to an `issues_request`, as the window gave it: whoever asked parses it. */
	| { readonly type: 'issues_result'; readonly id: string; readonly result: unknown }
	| { readonly type: 'request'; readonly id: string; readonly call: ChildCall }
	/** Transcript files that a chat open in PiCode holds right now: the phone may not write to them. */
	| { readonly type: 'held'; readonly files: readonly string[] }
	/** The answer to a `host_action` the phone asked for. */
	| { readonly type: 'host_action_result'; readonly id: string; readonly handled: boolean }
	/** The answer to an `editor_prompt`: whether the open PiCode chat took the phone's message. */
	| { readonly type: 'editor_prompt_result'; readonly id: string; readonly ok: boolean }
	/** The answer to an `editor_plan`: whether an open PiCode chat toggled plan mode. */
	| { readonly type: 'editor_plan_result'; readonly id: string; readonly ok: boolean }
	/** The answer to an `editor_chat`, as the chat gave it: whoever asked checks it. */
	| { readonly type: 'editor_chat_result'; readonly id: string; readonly result: unknown };

export type ChildMessage =
	| { readonly type: 'listening'; readonly port: number; readonly fingerprint: string }
	| { readonly type: 'failed'; readonly reason: string }
	/** How the away-from-home tunnel stands. */
	| { readonly type: 'tunnel_state'; readonly status: TunnelStatus }
	/** A phone paired, connected, disconnected or was revoked: windows may refresh their list. */
	| { readonly type: 'devices_changed' }
	/** A phone session started, changed or ended: the editor's list of conversations may need to look again. */
	| { readonly type: 'sessions_changed' }
	/** The phone asked PiCode to do one of the allowed things; the answer comes back as `host_action_result`. */
	| { readonly type: 'host_action'; readonly id: string; readonly action: HostAction }
	/** The phone needs issues, which only a PiCode window can read; the answer comes back as `issues_result`. */
	| { readonly type: 'issues_request'; readonly id: string; readonly call: IssuesCall }
	/** A message written from the phone to a conversation a PiCode chat owns: the window puts it in that chat. */
	| { readonly type: 'editor_prompt'; readonly id: string; readonly file: string; readonly message: string }
	/** The phone toggled plan mode on a conversation a PiCode chat owns: the window updates that chat. */
	| { readonly type: 'editor_plan'; readonly id: string; readonly file: string; readonly on: boolean }
	/** The phone renamed a conversation a PiCode chat owns, or wants its usage: the window asks that chat. */
	| { readonly type: 'editor_chat'; readonly id: string; readonly file: string; readonly call: EditorChatCall }
	| { readonly type: 'reply'; readonly id: string; readonly ok: true; readonly result: ChildResult }
	| { readonly type: 'reply'; readonly id: string; readonly ok: false; readonly error: string };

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
	if (!Array.isArray(c['roots']) || !c['roots'].every(r => typeof r === 'string' && r.length > 0)) {
		return 'The allowed folders are not valid.';
	}
	for (const key of ['stateDir', 'execPath', 'cliPath', 'profileDir']) {
		if (typeof c[key] !== 'string' || (c[key] as string).length === 0) {
			return `Missing ${key}.`;
		}
	}
	if (c['tunnel'] !== undefined && typeof c['tunnel'] !== 'boolean') {
		return 'The tunnel setting is not valid.';
	}
	if (c['shared'] !== undefined && (typeof c['shared'] !== 'object' || c['shared'] === null)) {
		return 'The shared mobile settings are not valid.';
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
	if (m['type'] === 'held' && Array.isArray(m['files']) && m['files'].length <= 500
		&& m['files'].every(file => typeof file === 'string' && file.length > 0 && file.length <= 1000)) {
		return { type: 'held', files: m['files'] as string[] };
	}
	if (m['type'] === 'host_action_result' && typeof m['id'] === 'string' && m['id'].length > 0 && m['id'].length <= 64 && typeof m['handled'] === 'boolean') {
		return { type: 'host_action_result', id: m['id'], handled: m['handled'] };
	}
	if (m['type'] === 'editor_prompt_result' && typeof m['id'] === 'string' && m['id'].length > 0 && m['id'].length <= 64 && typeof m['ok'] === 'boolean') {
		return { type: 'editor_prompt_result', id: m['id'], ok: m['ok'] };
	}
	if (m['type'] === 'editor_plan_result' && typeof m['id'] === 'string' && m['id'].length > 0 && m['id'].length <= 64 && typeof m['ok'] === 'boolean') {
		return { type: 'editor_plan_result', id: m['id'], ok: m['ok'] };
	}
	if (m['type'] === 'editor_chat_result' && typeof m['id'] === 'string' && m['id'].length > 0 && m['id'].length <= 64) {
		return { type: 'editor_chat_result', id: m['id'], result: m['result'] };
	}
	if (m['type'] === 'shared_settings' && typeof m['settings'] === 'object' && m['settings'] !== null) {
		return { type: 'shared_settings', settings: normalizeSharedSettings(m['settings']) };
	}
	if (m['type'] === 'workspaces' && Array.isArray(m['roots']) && m['roots'].length > 0
		&& m['roots'].every(root => typeof root === 'string' && root.length > 0)
		&& typeof m['workspaces'] === 'object' && m['workspaces'] !== null
		&& Array.isArray((m['workspaces'] as Record<string, unknown>)['workspaces'])) {
		return { type: 'workspaces', workspaces: m['workspaces'] as MobileWorkspacesSnapshot, roots: m['roots'] as string[] };
	}
	if (m['type'] === 'tasks' && typeof m['tasks'] === 'object' && m['tasks'] !== null) {
		return { type: 'tasks', tasks: parseTasksSnapshot(m['tasks']) };
	}
	if (m['type'] === 'connectors' && typeof m['connectors'] === 'object' && m['connectors'] !== null) {
		return { type: 'connectors', connectors: parseConnectorsSnapshot(m['connectors']) };
	}
	if (m['type'] === 'issues_result' && typeof m['id'] === 'string' && m['id'].length > 0 && m['id'].length <= 64) {
		return { type: 'issues_result', id: m['id'], result: m['result'] };
	}
	if (m['type'] === 'request' && typeof m['id'] === 'string' && m['id'].length > 0 && m['id'].length <= 64 && typeof m['call'] === 'object' && m['call'] !== null) {
		const call = m['call'] as Record<string, unknown>;
		if (call['kind'] === 'pair' || call['kind'] === 'devices' || call['kind'] === 'phone_files') {
			return { type: 'request', id: m['id'], call: { kind: call['kind'] } };
		}
		if (call['kind'] === 'revoke' && typeof call['deviceId'] === 'string' && call['deviceId'].length > 0 && call['deviceId'].length <= 100) {
			return { type: 'request', id: m['id'], call: { kind: 'revoke', deviceId: call['deviceId'] } };
		}
		if (call['kind'] === 'phone_prompt' && typeof call['file'] === 'string' && call['file'].length > 0 && call['file'].length <= 1000
			&& typeof call['message'] === 'string' && call['message'].length > 0 && call['message'].length <= 1_000_000) {
			return { type: 'request', id: m['id'], call: { kind: 'phone_prompt', file: call['file'], message: call['message'] } };
		}
	}
	return undefined;
}
