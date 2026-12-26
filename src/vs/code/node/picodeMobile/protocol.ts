/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { MobileConnector, MobileIssueItem, MobileIssuesState, MobileIssueSource } from './connectors.js';
import type { MemoryDetail, MemoryItem, MemoryOverview } from './memory.js';
import type { PerformanceSnapshot } from './performance.js';
import type { ProcessList } from './processes.js';
import type { MobileSharedSettingsWire } from './sharedSettings.js';
import type { MobileTaskItem } from './tasks.js';
import type { ArtifactItem, ProjectItem } from './workspace.js';

/**
* Wire protocol between the Android app and the bridge (protocol v1).
*
* The bridge is a thin proxy over pi's RPC protocol: pi records are carried
* unmodified inside `event` / `response` envelopes, tagged with a session id
* and a monotonically increasing `seq` so a reconnecting client can resume.
*/
export const PROTOCOL_VERSION = 1;

export type JsonObject = Record<string, unknown>;

/**
* pi RPC commands a phone may send. Anything else is rejected.
*
* Deliberately excluded: `bash` (arbitrary shell outside the agent loop),
* `switch_session` (takes an arbitrary file path), `export_html` (writes a file).
*/
export const ALLOWED_PI_COMMANDS: ReadonlySet<string> = new Set([
	'prompt',
	'steer',
	'follow_up',
	'abort',
	'clear_queue',
	'set_steering_mode',
	'set_follow_up_mode',
	'get_state',
	'get_messages',
	'get_entries',
	'get_tree',
	'get_session_stats',
	'get_last_assistant_text',
	'get_commands',
	'set_model',
	'cycle_model',
	'get_available_models',
	'set_thinking_level',
	'cycle_thinking_level',
	'get_available_thinking_levels',
	'set_session_name',
	'new_session',
	'fork',
	'clone',
	'get_fork_messages',
	'compact',
	'set_auto_compaction',
	'set_auto_retry',
	'abort_retry',
]);

/** Who writes the conversation: the phone's own pi process, or a PiCode chat the mirror follows. */
export type SessionOwner = 'editor' | 'phone';

export interface SessionInfo {
	sessionId: string;
	cwd: string;
	name: string | null;
	createdAt: number;
	lastSeq: number;
	exited: boolean;
	/** True between `agent_start` and `agent_settled`. */
	running: boolean;
	/** Epoch ms of the last event from pi. */
	lastActivity: number;
	owner: SessionOwner;
	/** Plan mode: the agent explores read-only and answers with a plan. */
	planMode: boolean;
}

/** True when pi's `get_state` answer carries its placeholder model, which it reports while no provider is connected. */
export function reportsNoProvider(response: JsonObject): boolean {
	const data = response['data'];
	const model = isObject(data) ? data['model'] : undefined;
	return response['success'] === true && isObject(model) && model['provider'] === 'unknown';
}

/** Messages accepted before the connection is authenticated. Everything else is refused. */
export const PRE_AUTH_MESSAGE_TYPES: ReadonlySet<string> = new Set(['pair', 'auth']);

/** Things the phone may ask PiCode on the computer to do for it. A closed list: the phone never sends a command. */
export const HOST_ACTIONS = ['open_providers', 'open_connectors'] as const;
export type HostAction = (typeof HOST_ACTIONS)[number];

export type ClientMessage =
	| { type: 'pair'; code: string; deviceName: string }
	| { type: 'auth'; deviceId: string; token: string }
	| { type: 'list_sessions' }
	| { type: 'list_folders'; path?: string }
	| { type: 'list_history' }
	| { type: 'list_workspaces' }
	| { type: 'get_mobile_settings' }
	| { type: 'get_home' }
	| { type: 'list_projects' }
	| { type: 'list_artifacts'; project?: string }
	| { type: 'get_artifact'; id: string }
	| { type: 'get_performance' }
	| { type: 'get_processes' }
	| { type: 'get_tasks'; sessionId: string }
	| { type: 'get_task_detail'; sessionId: string; taskId: string }
	| { type: 'get_memory' }
	| { type: 'list_memories'; project?: string; query?: string }
	| { type: 'get_memory_item'; id: number }
	| { type: 'host_action'; action: HostAction }
	| { type: 'get_connectors'; id: string }
	| { type: 'list_issues'; id: string; source: MobileIssueSource; sessionId?: string }
	| { type: 'transcribe'; id: string; mime: string; audio: string; language?: string; interim?: boolean }
	| { type: 'create_session'; cwd?: string; name?: string; resumeId?: string; workspaceId?: string }
	| { type: 'attach'; sessionId: string; since?: number }
	| { type: 'detach'; sessionId: string }
	| { type: 'command'; sessionId: string; id?: string; command: JsonObject }
	| {
			type: 'ui_response';
			sessionId: string;
			response: { id: string; value?: unknown; confirmed?: boolean; cancelled?: boolean };
		}
	| { type: 'close_session'; sessionId: string };

export type ServerMessage =
	| { type: 'hello'; protocol: number }
	| { type: 'paired'; deviceId: string; token: string }
	| { type: 'authed'; deviceId: string }
	| { type: 'sessions'; sessions: SessionInfo[] }
	| { type: 'session_created'; session: SessionInfo }
	/** `path` null = the allowed roots; `parent` null = go back to the roots. */
	| { type: 'folders'; path: string | null; parent: string | null; folders: { path: string; name: string }[] }
	| { type: 'history'; items: { id: string; cwd: string; title: string; modified: number }[] }
	/** Current and recent workspaces (several folders) or projects (one folder) of PiCode. */
	| { type: 'workspaces'; current: string | null; workspaces: { id: string; name: string; kind: 'workspace' | 'project'; folders: string[]; cwd: string; current: boolean }[] }
	/** Shared settings owned by PiCode's Remote Mobile panel: new-session defaults and voice switches. */
	| { type: 'mobile_settings'; settings: MobileSharedSettingsWire }
	| { type: 'home'; projects: ProjectItem[]; recent: { id: string; cwd: string; title: string; modified: number }[]; artifacts: ArtifactItem[]; running: number }
	| { type: 'projects'; projects: ProjectItem[] }
	| { type: 'artifacts'; project: string | null; items: ArtifactItem[] }
	| { type: 'artifact'; id: string; name: string; mime: string; size: number; data: string }
	| ({ type: 'performance' } & PerformanceSnapshot)
	| ({ type: 'processes' } & ProcessList)
	/** One conversation's tasks and agents as PiCode reports them, read only. */
	| { type: 'tasks'; sessionId: string; running: MobileTaskItem[]; finished: MobileTaskItem[] }
	/** What one task of a conversation is doing or did: a job's live output or an agent's transcript. */
	| { type: 'task_detail'; sessionId: string; taskId: string; available: boolean; content: string }
	| ({ type: 'memory' } & MemoryOverview)
	| { type: 'memories'; project: string | null; query: string | null; available: boolean; items: MemoryItem[] }
	| ({ type: 'memory_item' } & MemoryDetail)
	| { type: 'attached'; sessionId: string; lastSeq: number; oldestSeq: number; gap: boolean; owner: SessionOwner }
	| { type: 'event'; sessionId: string; seq: number; event: JsonObject }
	| { type: 'response'; sessionId: string; id?: string; response: JsonObject }
	| { type: 'session_closed'; sessionId: string }
	/** Pushed to every authenticated device when a session starts/stops running or exits. */
	/** `handled` false: no PiCode window could do it; the phone tells the person to do it on the computer. */
	| { type: 'host_action_result'; action: HostAction; handled: boolean }
	| { type: 'session_updated'; session: SessionInfo }
	/** PiCode's connectors. Without an `id` it was pushed because they changed. */
	| { type: 'connectors'; id?: string; available: boolean; items: readonly MobileConnector[] }
	/** Open issues to attach to a prompt; never their text. */
	| { type: 'issues'; id: string; source: MobileIssueSource; state: MobileIssuesState; stale: boolean; items: readonly MobileIssueItem[] }
	/** The bridge is shutting down on purpose; the socket closes right after with code 1001. */
	| { type: 'server_closing' }
	/** Answer to a `transcribe` frame: the model's text, punctuation included. */
	| { type: 'transcript'; id: string; text: string; language?: string }
	| { type: 'error'; id?: string; message: string };

/** Audio types the phone may send for transcription. */
export const TRANSCRIBE_MIME_TYPES: ReadonlySet<string> = new Set([
	'audio/wav',
	'audio/x-wav',
	'audio/mp4',
	'audio/m4a',
	'audio/x-m4a',
	'audio/webm',
	'audio/ogg',
	'audio/mpeg',
]);

/** Base64 budget for one voice clip (~4 MB, about 90 s of 16 kHz mono PCM in WAV). */
export const MAX_TRANSCRIBE_AUDIO_BASE64 = 4_000_000;

export function isObject(value: unknown): value is JsonObject {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Validate an untrusted parsed JSON value as a ClientMessage. Returns an error string on failure. */
export function parseClientMessage(value: unknown): ClientMessage | string {
	if (!isObject(value) || typeof value.type !== "string") return "message must be an object with a string `type`";
	const str = (key: string): string | undefined => {
		const v = value[key];
		return typeof v === 'string' && v.length > 0 && v.length <= 4096 ? v : undefined;
	};
	switch (value.type) {
		case 'pair': {
			const code = str('code');
			const deviceName = typeof value.deviceName === 'string' ? value.deviceName.trim() : '';
			if (!code) return 'code required';
			if (deviceName.length === 0 || deviceName.length > 100) return 'deviceName must be 1-100 characters';
			return { type: 'pair', code, deviceName };
		}
		case 'auth': {
			const deviceId = str('deviceId');
			const token = str('token');
			return deviceId && token ? { type: 'auth', deviceId, token } : 'deviceId and token required';
		}
		case 'host_action': {
			const action = HOST_ACTIONS.find(candidate => candidate === value.action);
			return action ? { type: 'host_action', action } : 'unknown host action';
		}
		case 'get_connectors': {
			const id = str('id');
			return id ? { type: 'get_connectors', id } : 'id required';
		}
		case 'list_issues': {
			const id = str('id');
			if (!id) return 'id required';
			if (value.source !== 'github' && value.source !== 'jira') return 'unknown issue source';
			if (value.sessionId !== undefined && str('sessionId') === undefined) return 'sessionId must be a non-empty string';
			return { type: 'list_issues', id, source: value.source, sessionId: str('sessionId') };
		}
		case 'transcribe': {
			const id = str('id');
			const mime = str('mime');
			const audio = typeof value.audio === 'string' ? value.audio : undefined;
			if (!id) return 'id required';
			if (!mime || !TRANSCRIBE_MIME_TYPES.has(mime)) return 'unsupported audio type';
			if (!audio) return 'audio required';
			if (audio.length > MAX_TRANSCRIBE_AUDIO_BASE64) return 'audio too large';
			if (!/^[A-Za-z0-9+/]+={0,2}$/.test(audio)) return 'audio must be base64';
			if (value.language !== undefined && (typeof value.language !== 'string' || !/^[a-zA-Z]{2,3}(-[A-Za-z0-9]+)?$/.test(value.language))) {
				return 'invalid language';
			}
			if (value.interim !== undefined && typeof value.interim !== 'boolean') {
				return 'interim must be a boolean';
			}
			return {
				type: 'transcribe',
				id,
				mime,
				audio,
				language: value.language as string | undefined,
				interim: value.interim as boolean | undefined,
			};
		}
		case 'list_sessions':
			return { type: 'list_sessions' };
		case 'list_folders': {
			if (value.path !== undefined && str('path') === undefined) return 'path must be a non-empty string';
			return { type: 'list_folders', path: str('path') };
		}
		case 'list_history':
			return { type: 'list_history' };
		case 'list_workspaces':
			return { type: 'list_workspaces' };
		case 'get_mobile_settings':
			return { type: 'get_mobile_settings' };
		case 'get_home':
			return { type: 'get_home' };
		case 'list_projects':
			return { type: 'list_projects' };
		case 'list_artifacts': {
			if (value.project !== undefined && str('project') === undefined) return 'project must be a non-empty string';
			return { type: 'list_artifacts', project: str('project') };
		}
		case 'get_performance':
			return { type: 'get_performance' };
		case 'get_processes':
			return { type: 'get_processes' };
		case 'get_tasks': {
			const sessionId = str('sessionId');
			return sessionId ? { type: 'get_tasks', sessionId } : 'sessionId required';
		}
		case 'get_task_detail': {
			const sessionId = str('sessionId');
			const taskId = str('taskId');
			if (!sessionId) return 'sessionId required';
			if (!taskId || taskId.length > 200) return 'taskId required';
			return { type: 'get_task_detail', sessionId, taskId };
		}
		case 'get_memory':
			return { type: 'get_memory' };
		case 'list_memories': {
			if (value.project !== undefined && str('project') === undefined) return 'project must be a non-empty string';
			if (value.query !== undefined && typeof value.query !== 'string') return 'query must be text';
			return { type: 'list_memories', project: str('project'), query: value.query as string | undefined };
		}
		case 'get_memory_item':
			return Number.isSafeInteger(value.id) && (value.id as number) >= 0 ? { type: 'get_memory_item', id: value.id as number } : 'id must be a whole number';
		case 'get_artifact': {
			const id = str('id');
			return id ? { type: 'get_artifact', id } : 'id required';
		}
		case 'create_session': {
			if (value.resumeId !== undefined && str('resumeId') === undefined) return 'resumeId must be a non-empty string';
			if (value.cwd !== undefined && str('cwd') === undefined) return 'cwd must be a non-empty string';
			if (value.name !== undefined && (typeof value.name !== 'string' || value.name.length > 200)) {
				return 'name must be a string of at most 200 characters';
			}
			if (value.workspaceId !== undefined && (typeof value.workspaceId !== 'string' || value.workspaceId.length === 0 || value.workspaceId.length > 1000)) {
				return 'workspaceId must be a non-empty string';
			}
			return {
				type: 'create_session',
				cwd: str('cwd'),
				name: value.name as string | undefined,
				resumeId: str('resumeId'),
				workspaceId: value.workspaceId as string | undefined,
			};
		}
		case 'attach': {
			const sessionId = str('sessionId');
			if (!sessionId) return 'sessionId required';
			const since = value.since;
			if (since !== undefined && (typeof since !== 'number' || !Number.isInteger(since) || since < 0)) {
				return 'since must be a non-negative integer';
			}
			return { type: 'attach', sessionId, since: since as number | undefined };
		}
		case 'detach':
		case 'close_session': {
			const sessionId = str('sessionId');
			return sessionId ? { type: value.type, sessionId } : 'sessionId required';
		}
		case 'command': {
			const sessionId = str('sessionId');
			if (!sessionId) return 'sessionId required';
			if (!isObject(value.command) || typeof value.command.type !== 'string') return 'command.type required';
			if (value.id !== undefined && typeof value.id !== 'string') return 'id must be a string';
			return { type: 'command', sessionId, id: value.id as string | undefined, command: value.command };
		}
		case 'ui_response': {
			const sessionId = str('sessionId');
			if (!sessionId) return 'sessionId required';
			const r = value.response;
			if (!isObject(r) || typeof r.id !== 'string' || r.id.length === 0) return 'response.id required';
			if (r.confirmed !== undefined && typeof r.confirmed !== 'boolean') return 'response.confirmed must be boolean';
			if (r.cancelled !== undefined && typeof r.cancelled !== 'boolean') return 'response.cancelled must be boolean';
			return {
				type: 'ui_response',
				sessionId,
				response: { id: r.id, value: r.value, confirmed: r.confirmed, cancelled: r.cancelled },
			};
		}
		default:
			return `unknown message type: ${value.type}`;
	}
}

/**
 * Commands that change how much the agent asks before acting. Pi reads slash commands out of the
 * text of a prompt, so the command allowlist cannot see them: this guard reads the text instead.
 * The phone follows the mode PiCode is in and can never change it (`/gentle:mode`, `/gentle:yolo`,
 * the customize screen). Both the `:` and the space spelling are refused, because the editor's own
 * menu writes the second one.
 */
const MODE_COMMAND = /^\/gentle[:\s]+(mode|yolo|super-yolo|customi[sz]e|permissions?)(?![\w-])/;

/** Characters that render as nothing and could hide a command from a plain comparison. */
const INVISIBLE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u202a-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0]/g;

/** Why this command may not go to pi, or `undefined` when it may. Only prompts carry text pi can read as a command. */
export function promptGuardProblem(command: Record<string, unknown>): string | undefined {
	const type = command['type'];
	if (type !== 'prompt' && type !== 'steer' && type !== 'follow_up') {
		return undefined;
	}
	const message = command['message'];
	if (typeof message !== 'string') {
		return undefined;
	}
	const text = message.normalize('NFKC').replace(INVISIBLE, '').trimStart().toLowerCase();
	return MODE_COMMAND.test(text) ? 'The phone cannot change how much PiCode asks before acting. Change it on the computer.' : undefined;
}
