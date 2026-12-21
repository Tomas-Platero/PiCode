/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The tasks of the sessions the phone runs on its own: gentle-pi's background jobs and subagents,
 * read from pi's RPC events while the bridge owns the conversation.
 *
 * Conversations open in PiCode are reported by the window instead (the editor holds those jobs and
 * agents); a chat started from the phone has no editor chat to report it, so the bridge follows its
 * own pi process. Only plain task fields and the text to show are kept; file paths stay here.
 */

import type { JsonObject } from './protocol.js';
import { TASK_DETAIL_LIMIT, type MobileTaskBoard, type MobileTaskEntry, type MobileTaskKind, type MobileTaskState } from './tasks.js';

interface GentleJob {
	readonly key: string;
	readonly jobNumber: string;
	readonly label?: string;
	readonly outputPath?: string;
	readonly running: boolean;
	readonly outcome: 'running' | 'finished' | 'failed' | 'stopped';
}

interface BridgeJob {
	readonly key: string;
	readonly jobNumber: string;
	label?: string;
	command?: string;
	outputPath?: string;
	readonly startedAt: number;
	endedAt?: number;
	outcome: 'running' | 'finished' | 'failed' | 'stopped';
}

interface AgentItem {
	readonly id: string;
	readonly agent: string;
	readonly label: string;
	readonly status: string;
	readonly startedAt?: number;
	readonly endedAt?: number;
	readonly lastStep: string;
	readonly error?: string;
	readonly transcript: string;
}

interface SessionState {
	readonly jobs: BridgeJob[];
	agents?: readonly AgentItem[];
}

const SCHEMA_TAG = 'gentle-agents.activity/v1';
const MAX_SESSIONS = 50;
const MAX_FINISHED = 10;
const TOOL_OUTPUT_LIMIT = 2_000;

function isObject(value: unknown): value is JsonObject {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: unknown): string {
	return typeof value === 'string' ? value : '';
}

function stamp(value: unknown): number | undefined {
	return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

function clip(value: string, limit: number): string {
	const text = value.trim();
	return text.length <= limit ? text : `${text.slice(0, limit).trimEnd()}…`;
}

function gentleJobOf(container: unknown): GentleJob | undefined {
	const details = isObject(container) ? container['details'] : undefined;
	const job = isObject(details) ? details['gentleJobs'] : undefined;
	if (!isObject(job)) {
		return undefined;
	}
	const jobId = clip(str(job['jobId']), 80);
	const status = str(job['status']);
	if (jobId.length === 0 || status.length === 0) {
		return undefined;
	}
	const outputPath = str(job['outputPath']).trim();
	const label = str(job['label']).trim();
	const exitCode = job['exitCode'];
	const running = status === 'running';
	const outcome: GentleJob['outcome'] = running ? 'running'
		: status === 'stopping' || status === 'stopped' ? 'stopped'
			: status === 'failed' || (typeof exitCode === 'number' && exitCode !== 0) ? 'failed'
				: 'finished';
	return {
		key: outputPath.length > 0 ? outputPath : jobId,
		jobNumber: jobId,
		...(label.length > 0 ? { label } : {}),
		...(outputPath.length > 0 ? { outputPath } : {}),
		running,
		outcome,
	};
}

const JOB_START_TOOLS: ReadonlySet<string> = new Set(['bash_background', 'monitor']);

function isActiveAgent(status: string): boolean {
	return status === 'running' || status === 'queued' || status === 'waiting';
}

function agentState(status: string): MobileTaskState {
	switch (status) {
		case 'running': return 'running';
		case 'queued': return 'queued';
		case 'waiting': return 'waiting';
		case 'failed':
		case 'timed_out': return 'failed';
		case 'cancelled': return 'stopped';
		default: return 'done';
	}
}

function statusWord(status: string): string {
	switch (status) {
		case 'running': return 'Working';
		case 'queued': return 'Waiting to start';
		case 'waiting': return 'Waiting';
		case 'completed': return 'Done';
		case 'failed': return 'Failed';
		case 'cancelled': return 'Stopped';
		case 'timed_out': return 'Timed out';
		default: return status;
	}
}

/** The task read from gentle's published record (`{task, thread}`) as plain text for the phone. */
function plainTranscript(task: JsonObject, thread: unknown): string {
	const lines: string[] = [];
	const who = [str(task['agent']), str(task['label'])].filter(part => part.length > 0).join(' · ');
	if (who.length > 0) {
		lines.push(who);
	}
	const meta = [statusWord(str(task['status'])), str(task['model']), str(task['thinking'])].filter(part => part.length > 0);
	if (meta.length > 0) {
		lines.push(meta.join(' · '));
	}
	const prompt = str(task['prompt']).trim();
	if (prompt.length > 0) {
		lines.push('', 'Task:', prompt);
	}
	const items = isObject(thread) && Array.isArray(thread['items']) ? thread['items'] : [];
	const dropped = isObject(thread) && typeof thread['dropped'] === 'number' && thread['dropped'] > 0 ? Math.round(thread['dropped']) : 0;
	if (dropped > 0) {
		lines.push('', `The first ${dropped} steps are not shown.`);
	}
	for (const raw of items) {
		if (!isObject(raw)) {
			continue;
		}
		const kind = raw['kind'];
		if (kind === 'text' || kind === 'thinking' || kind === 'note') {
			const said = str(raw['text']).trim();
			if (said.length === 0) {
				continue;
			}
			if (kind === 'thinking') {
				lines.push('', 'Thinking:', said);
			} else {
				lines.push('', said);
			}
		} else if (kind === 'tool') {
			const name = str(raw['name']) || 'tool';
			const args = raw['args'];
			const argText = args === undefined ? '' : typeof args === 'string' ? args : JSON.stringify(args);
			const state = raw['isError'] === true ? 'Failed' : raw['running'] === true ? 'Working' : '';
			lines.push('', `▸ ${name}${argText.length > 0 ? ` ${clip(argText, 200)}` : ''}${state.length > 0 ? ` (${state})` : ''}`);
			const output = str(raw['output']).trim();
			if (output.length > 0) {
				lines.push(clip(output, TOOL_OUTPUT_LIMIT));
			}
		}
	}
	const result = str(task['result']).trim();
	if (result.length > 0) {
		lines.push('', result);
	}
	const error = str(task['error']).trim();
	if (error.length > 0) {
		lines.push('', error);
	}
	return lines.join('\n').trim().slice(0, 24_000);
}

/** The subagent rows of one gentle activity line (`gentle-agents.activity/v1`), or `undefined`. */
function parseAgents(lines: unknown): readonly AgentItem[] | undefined {
	if (!Array.isArray(lines)) {
		return undefined;
	}
	const line = lines.find(candidate => typeof candidate === 'string' && candidate.includes(SCHEMA_TAG));
	if (typeof line !== 'string') {
		return undefined;
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(line);
	} catch {
		return undefined;
	}
	if (!isObject(parsed) || parsed['schema'] !== SCHEMA_TAG || !Array.isArray(parsed['tasks'])) {
		return undefined;
	}
	const rows: AgentItem[] = [];
	for (const entry of parsed['tasks']) {
		const summary = isObject(entry) && isObject(entry['summary']) ? entry['summary'] : undefined;
		const id = summary === undefined ? '' : str(summary['id']);
		const status = summary === undefined ? '' : str(summary['status']);
		if (summary === undefined || id.length === 0 || status.length === 0) {
			continue;
		}
		const error = str(summary['error']).trim();
		const thread = isObject(entry) ? entry['thread'] : undefined;
		rows.push({
			id,
			agent: str(summary['agent']),
			label: str(summary['label']),
			status,
			...(stamp(summary['startedAt']) === undefined ? {} : { startedAt: stamp(summary['startedAt']) }),
			...(stamp(summary['endedAt']) === undefined ? {} : { endedAt: stamp(summary['endedAt']) }),
			lastStep: str(summary['lastStep']),
			...(error.length === 0 ? {} : { error }),
			transcript: plainTranscript(summary, thread),
		});
	}
	return rows;
}

/** Job and agent tasks of the phone-owned pi sessions, from the events those processes emit. */
export class BridgeTaskTracker {
	private readonly sessions = new Map<string, SessionState>();
	private readonly toolArgs = new Map<string, JsonObject>();

	private stateOf(sessionId: string): SessionState {
		let state = this.sessions.get(sessionId);
		if (state === undefined) {
			if (this.sessions.size >= MAX_SESSIONS) {
				const oldest = this.sessions.keys().next().value;
				if (oldest !== undefined) {
					this.sessions.delete(oldest);
				}
			}
			state = { jobs: [] };
			this.sessions.set(sessionId, state);
		}
		return state;
	}

	/** Follows one RPC event of a session: jobs start/end by gentle-jobs, agents from their widget push. */
	handle(sessionId: string, event: JsonObject): void {
		const type = event['type'];
		if (type === 'tool_execution_start' && typeof event['toolCallId'] === 'string' && isObject(event['args'])) {
			this.toolArgs.set(`${sessionId}\n${event['toolCallId']}`, event['args']);
			return;
		}
		if (type === 'tool_execution_end') {
			const toolCallId = typeof event['toolCallId'] === 'string' ? event['toolCallId'] : '';
			const args = toolCallId.length > 0 ? this.toolArgs.get(`${sessionId}\n${toolCallId}`) : undefined;
			if (toolCallId.length > 0) {
				this.toolArgs.delete(`${sessionId}\n${toolCallId}`);
			}
			if (event['isError'] === true) {
				return;
			}
			const toolName = str(event['toolName']);
			if (toolName.length > 0 && !JOB_START_TOOLS.has(toolName) && toolName !== 'job_stop') {
				return;
			}
			const job = gentleJobOf(event['result']);
			if (job !== undefined) {
				this.applyJob(sessionId, job, args);
			}
			return;
		}
		if (type === 'message_end' && isObject(event['message'])) {
			const message = event['message'];
			const customType = str(message['customType']);
			const role = str(message['role']);
			if (role === 'custom' || customType === 'gentle-jobs.notice') {
				const job = gentleJobOf(message);
				if (job !== undefined && !job.running) {
					this.applyJob(sessionId, job, undefined);
				}
			} else if (role === 'toolResult') {
				const toolName = str(message['toolName']);
				if (JOB_START_TOOLS.has(toolName) || toolName === 'job_stop') {
					const job = gentleJobOf(message);
					if (job !== undefined) {
						this.applyJob(sessionId, job, undefined);
					}
				}
			}
			return;
		}
		if (type === 'extension_ui_request' && event['method'] === 'setWidget' && event['widgetKey'] === 'gentle-agents') {
			const state = this.stateOf(sessionId);
			const agents = event['widgetLines'] === undefined || event['widgetLines'] === null ? undefined : parseAgents(event['widgetLines']);
			state.agents = agents;
		}
	}

	private commandOf(args: JsonObject | undefined): string | undefined {
		if (args === undefined) {
			return undefined;
		}
		if (typeof args['command'] === 'string') {
			return args['command'].trim();
		}
		if (typeof args['cmd'] === 'string') {
			return args['cmd'].trim();
		}
		return undefined;
	}

	private applyJob(sessionId: string, job: GentleJob, args: JsonObject | undefined): void {
		const state = this.stateOf(sessionId);
		const existing = state.jobs.find(candidate => candidate.key === job.key);
		if (job.running) {
			if (existing === undefined) {
				const command = this.commandOf(args);
				state.jobs.push({
					key: job.key,
					jobNumber: job.jobNumber,
					...(job.label === undefined ? {} : { label: job.label }),
					...(command !== undefined && command.length > 0 ? { command } : {}),
					...(job.outputPath === undefined ? {} : { outputPath: job.outputPath }),
					startedAt: Date.now(),
					outcome: 'running',
				});
			} else if (existing.endedAt === undefined) {
				if (job.label !== undefined) existing.label = job.label;
				if (job.outputPath !== undefined) existing.outputPath = job.outputPath;
				const command = this.commandOf(args);
				if (command !== undefined && command.length > 0) existing.command = command;
			}
			return;
		}
		if (existing === undefined) {
			return;
		}
		existing.endedAt = Date.now();
		existing.outcome = job.outcome;
	}

	/** The tasks of one session as the phone draws them. */
	board(sessionId: string): MobileTaskBoard {
		const state = this.sessions.get(sessionId);
		if (state === undefined) {
			return { running: [], finished: [] };
		}
		const running: MobileTaskEntry[] = [];
		const finished: Array<{ at: number; entry: MobileTaskEntry }> = [];
		for (const job of state.jobs) {
			const entry: MobileTaskEntry = {
				id: `job:${job.jobNumber}`,
				kind: 'job' as MobileTaskKind,
				state: job.endedAt === undefined ? 'running' : job.outcome === 'failed' ? 'failed' : job.outcome === 'stopped' ? 'stopped' : 'done',
				title: job.label ?? `Background job ${job.jobNumber}`,
				activity: job.command ?? '',
				startedAt: job.startedAt,
				...(job.endedAt === undefined ? {} : { endedAt: job.endedAt }),
				...(job.outputPath === undefined ? {} : { outputFile: job.outputPath }),
			};
			if (job.endedAt === undefined) {
				running.push(entry);
			} else {
				finished.push({ at: job.endedAt, entry });
			}
		}
		for (const agent of state.agents ?? []) {
			const entry: MobileTaskEntry = {
				id: `agent:${agent.id}`,
				kind: 'agent' as MobileTaskKind,
				state: agentState(agent.status),
				title: agent.label.length > 0 ? agent.label : agent.agent.length > 0 ? agent.agent : `Agent ${agent.id}`,
				activity: clip(agent.error ?? agent.lastStep, 500),
				...(agent.startedAt === undefined ? {} : { startedAt: agent.startedAt }),
				...(agent.endedAt === undefined ? {} : { endedAt: agent.endedAt }),
				...(agent.transcript.length === 0 ? {} : { transcript: agent.transcript.slice(0, TASK_DETAIL_LIMIT) }),
			};
			if (isActiveAgent(agent.status)) {
				running.push(entry);
			} else {
				finished.push({ at: agent.endedAt ?? 0, entry });
			}
		}
		finished.sort((a, b) => b.at - a.at);
		return { running, finished: finished.slice(0, MAX_FINISHED).map(item => item.entry) };
	}
}

/** The tasks of one session from both places: the window's boards (editor chats) and the bridge's own pi. */
export function mergeTaskBoards(editor: MobileTaskBoard, bridge: MobileTaskBoard): MobileTaskBoard {
	if (bridge.running.length === 0 && bridge.finished.length === 0) {
		return editor;
	}
	if (editor.running.length === 0 && editor.finished.length === 0) {
		return bridge;
	}
	const seen = new Set<string>();
	const unique = (entries: readonly MobileTaskEntry[]): MobileTaskEntry[] => entries.filter(entry => {
		if (seen.has(entry.id)) {
			return false;
		}
		seen.add(entry.id);
		return true;
	});
	return {
		running: [...unique(editor.running), ...unique(bridge.running)],
		finished: [...unique(editor.finished), ...unique(bridge.finished)],
	};
}
