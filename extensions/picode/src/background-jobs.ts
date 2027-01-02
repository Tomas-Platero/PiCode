/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The agent's background jobs that are still running, as one list.
 *
 * The agent's `background` tool returns at once, and the job's ending arrives later as a
 * message into the conversation (`background-cards.ts` draws both ends as chat cards). This
 * is the third view of the same facts: the jobs **running right now**, for the pill above
 * the chat input — the answer to "how much work did I leave running?" without opening the
 * transcript.
 *
 * A job enters when its start names it ("Started background job 3 (web lint). It keeps
 * running…") and leaves when its completion message says it ended. The tie between the two
 * ends is the job's **number**, with the label as the fallback the completion repeats; a
 * completion that names neither an open job nor a known label is ignored, because removing
 * a job on an unrelated message would be the pill claiming work stopped that did not.
 *
 * No `vscode` import, so `node --test` runs this file directly.
 */

/** How a job that is no longer running ended. */
export type JobOutcome = 'finished' | 'failed' | 'stopped';

/** One background job from its start until its completion. */
export interface BackgroundJob {
	/** The job's number, as the start's result named it ("Started background job 3"). */
	readonly jobNumber: string;
	/** The label the agent gave the job, when it gave one. */
	readonly label?: string;
	/** The command, capped to what a card shows; the pill shows this, not a transcript. */
	readonly command?: string;
	/** The file the job writes its output to, when the start named it. */
	readonly outputPath?: string;
	/** When the start was seen, in the same clock the caller passed in. */
	readonly startedAt: number;
	/** How it ended, once a completion closed it. */
	readonly outcome?: JobOutcome;
	/** The last lines of its output, when the completion carried them. */
	readonly tail?: string;
}

/** What a job's start carries: the number and the call's own facts. */
export interface BackgroundJobStart {
	readonly jobNumber: string;
	readonly label?: string;
	readonly command?: string;
	readonly outputPath?: string;
}

/** What a job's completion carries, reduced to what closes a job. */
export interface BackgroundJobCompletion {
	/** The job's id, as the completion message's details carry it. */
	readonly id?: string;
	/** The label, read from the completion message's first line. */
	readonly label?: string;
	/** The command the job ran, read from the message's `Command:` line. */
	readonly command?: string;
	/** How it ended; a completion that says nothing is taken as finished. */
	readonly outcome?: JobOutcome;
	/** The last lines of output, when the message carried them. */
	readonly tail?: string;
}

/** A JSON object from an unknown value, or `undefined` when it is not one. */
function recordOf(value: unknown): Record<string, unknown> | undefined {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
		? value as Record<string, unknown>
		: undefined;
}

/** A non-empty string from an unknown value, or `undefined`. */
function textOf(value: unknown): string | undefined {
	return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

/** How many ended jobs the tracker remembers for the Tasks block. */
const ENDED_JOBS_KEPT = 5;

/**
 * The jobs still running, kept by one window's agent.
 *
 * The tracker holds **facts seen**, not promises: it only knows a job started when the
 * transcript said so, which is exactly what the pill may claim. Jobs whose ends arrive are
 * removed; nothing expires on a timer, because a job the pill forgets would read as "the
 * work is done" when it never said so.
 */
export class BackgroundJobTracker {
	/** Keyed by chat and number: every chat's session counts its jobs from 1. */
	private readonly jobs = new Map<string, BackgroundJob>();
	private readonly ended: Array<BackgroundJob & { readonly endedAt: number }> = [];
	private readonly owners = new WeakMap<BackgroundJob, string>();

	/**
	 * Records a job's start. A start without a number cannot be closed by a completion
	 * (nothing ties the ends together), so it is not a trackable job and is dropped.
	 */
	start(start: BackgroundJobStart, startedAt: number, owner = ''): void {
		if (start.jobNumber.length === 0) {
			return;
		}
		const job: BackgroundJob = {
			jobNumber: start.jobNumber,
			...(start.label === undefined ? {} : { label: start.label }),
			...(start.command === undefined ? {} : { command: start.command }),
			...(start.outputPath === undefined ? {} : { outputPath: start.outputPath }),
			startedAt,
		};
		this.owners.set(job, owner);
		this.jobs.set(`${owner}\n${start.jobNumber}`, job);
	}

	/**
	 * Closes the job a completion describes, if one is open.
	 *
	 * The completion's `id` is matched against the starts' job numbers first; when there is
	 * no such job, the completion's label and command are matched against the open jobs'
	 * — the two facts a completion repeats from its start. The first matching job closes.
	 * Returns the closed job, so a caller can remember how it ended.
	 */
	complete(completion: BackgroundJobCompletion, endedAt: number = Date.now(), owner?: string): (BackgroundJob & { readonly endedAt: number }) | undefined {
		const open = [...this.jobs].filter(([, job]) => owner === undefined || this.owners.get(job) === owner);
		const byId = open.find(([, job]) => job.jobNumber === completion.id);
		if (byId !== undefined) {
			return this.close(byId[0], endedAt, completion);
		}
		for (const [key, job] of open) {
			const labelMatches = completion.label !== undefined && completion.label === job.label;
			const commandMatches = completion.command !== undefined && completion.command === job.command;
			if (labelMatches || commandMatches) {
				return this.close(key, endedAt, completion);
			}
		}
		return undefined;
	}

	/** Takes a job out of the running ones and keeps it among the last that ended. */
	private close(key: string, endedAt: number, completion: BackgroundJobCompletion): (BackgroundJob & { readonly endedAt: number }) | undefined {
		const job = this.jobs.get(key);
		this.jobs.delete(key);
		if (job === undefined) {
			return undefined;
		}
		const ended = {
			...job,
			endedAt,
			outcome: completion.outcome ?? 'finished',
			...(completion.tail === undefined ? {} : { tail: completion.tail }),
		};
		this.owners.set(ended, this.owners.get(job) ?? '');
		this.ended.unshift(ended);
		this.ended.length = Math.min(this.ended.length, ENDED_JOBS_KEPT);
		return ended;
	}

	/** The jobs that ended most recently, newest first — what the Tasks block lists as done. */
	finished(owner?: string): ReadonlyArray<BackgroundJob & { readonly endedAt: number }> {
		return this.ended.filter(job => owner === undefined || this.owners.get(job) === owner);
	}

	/** The jobs still running, oldest first — the order the pill shows. */
	list(owner?: string): readonly BackgroundJob[] {
		return [...this.jobs.values()].filter(job => owner === undefined || this.owners.get(job) === owner).toSorted((a, b) => a.startedAt - b.startedAt);
	}

	/** Whether nothing is running — the pill's reason to hide. */
	isEmpty(): boolean {
		return this.jobs.size === 0;
	}

	/** Forgets the running jobs of one chat, whose session is gone, or every job when none is named. */
	clear(owner?: string): void {
		if (owner === undefined) {
			this.jobs.clear();
			this.ended.length = 0;
			return;
		}
		for (const [key, job] of this.jobs) {
			if (this.owners.get(job) === owner) {
				this.jobs.delete(key);
			}
		}
	}
}

/**
 * The job's start from a `background` tool result, or `undefined` for any other result.
 *
 * The result's own sentence is the source: "Started background job 3 (web lint). It keeps
 * running…" — the same words the start card reads (`background-cards.ts`), so the pill and
 * the card can never disagree about which jobs exist.
 */
export function backgroundJobStartOf(resultText: string | undefined): BackgroundJobStart | undefined {
	const text = textOf(resultText);
	const match = text === undefined ? null : /^Started background job\s+(\S+?)\s*(?:\((.+)\))?\./.exec(text);
	if (match === null) {
		return undefined;
	}
	const label = textOf(match[2]);
	const outputPath = textOf(/^Output:\s*(.+)$/m.exec(text ?? '')?.[1]);
	return {
		jobNumber: match[1],
		...(label === undefined ? {} : { label }),
		...(outputPath === undefined ? {} : { outputPath }),
	};
}

/** The row the pill is told about for one running job, without internal paths. */
export interface BackgroundJobRow {
	readonly jobNumber: string;
	readonly label?: string;
	readonly command?: string;
	/** Where the job writes its output; the Tasks block opens it as a live view. */
	readonly outputPath?: string;
	/** When the start was seen, in the same clock the caller passed in; the pill reads elapsed from it. */
	readonly startedAt: number;
}

/** The answer for the pill: every open job, oldest first. */
export function backgroundJobRows(jobs: readonly BackgroundJob[], _now: number): readonly BackgroundJobRow[] {
	return jobs.map(job => ({
		jobNumber: job.jobNumber,
		...(job.label === undefined ? {} : { label: job.label }),
		...(job.command === undefined ? {} : { command: job.command }),
		...(job.outputPath === undefined ? {} : { outputPath: job.outputPath }),
		startedAt: job.startedAt,
	}));
}

/** The row for one job that ended: the pill's row plus when it ended. */
export interface FinishedBackgroundJobRow extends BackgroundJobRow {
	readonly endedAt: number;
}

export function finishedJobRows(jobs: ReadonlyArray<BackgroundJob & { readonly endedAt: number }>): readonly FinishedBackgroundJobRow[] {
	return jobs.map(job => ({ ...backgroundJobRows([job], 0)[0], endedAt: job.endedAt }));
}

export { recordOf, textOf };

/** gentle-pi's tools that start a job, and the one that stops it. */
const GENTLE_JOB_START_TOOLS: ReadonlySet<string> = new Set(['bash_background', 'monitor']);
const GENTLE_JOB_STOP_TOOL = 'job_stop';

/** The message gentle-pi posts when a job ends or a monitor reports lines. */
const GENTLE_JOB_NOTICE_TYPE = 'gentle-jobs.notice';

/** What gentle-pi says about one job (`details.gentleJobs`). */
export interface GentleJob {
	/**
	 * What the job is known by here. gentle-pi numbers jobs per chat, so `job-1` repeats across chats;
	 * its output file does not.
	 */
	readonly key: string;
	readonly label?: string;
	readonly outputPath?: string;
	/** False once it exited, failed or was stopped. */
	readonly running: boolean;
	/** How it stands: an exit with an error counts as failed. */
	readonly outcome: 'running' | 'finished' | 'failed' | 'stopped';
}

function gentleJobOutcome(status: unknown, exitCode: unknown): GentleJob['outcome'] {
	switch (status) {
		case 'running': return 'running';
		// 'stopping' is a stop gentle-pi asked for and did not see end in two seconds: no notice follows it.
		case 'stopping':
		case 'stopped': return 'stopped';
		case 'failed': return 'failed';
		default: return typeof exitCode === 'number' && exitCode !== 0 ? 'failed' : 'finished';
	}
}

function gentleJobOf(details: unknown): GentleJob | undefined {
	const job = (details as { gentleJobs?: Record<string, unknown> } | null | undefined)?.gentleJobs;
	const id = textOf(job?.['jobId']);
	if (job === undefined || id === undefined) {
		return undefined;
	}
	const outputPath = textOf(job['outputPath']);
	const label = textOf(job['label']);
	return {
		key: outputPath ?? id,
		...(label === undefined ? {} : { label }),
		...(outputPath === undefined ? {} : { outputPath }),
		running: job['status'] === 'running',
		outcome: gentleJobOutcome(job['status'], job['exitCode']),
	};
}

/** The job a finished tool call started or stopped, or `undefined` when the call has nothing to do with jobs. */
export function gentleJobOfToolResult(toolName: unknown, result: unknown): GentleJob | undefined {
	if (typeof toolName !== 'string' || !(GENTLE_JOB_START_TOOLS.has(toolName) || toolName === GENTLE_JOB_STOP_TOOL)) {
		return undefined;
	}
	const job = gentleJobOf((result as { details?: unknown } | null | undefined)?.details);
	// Only a start can open a job.
	return job !== undefined && job.running && toolName === GENTLE_JOB_STOP_TOOL ? undefined : job;
}

/** The job a notice is about: one that ended, or a monitor reporting new lines. */
export function gentleJobNoticeOf(message: unknown): GentleJob | undefined {
	const record = message as { customType?: unknown; details?: unknown } | null | undefined;
	return record?.customType === GENTLE_JOB_NOTICE_TYPE ? gentleJobOf(record.details) : undefined;
}

/** The job a notice says has ended. A monitor's report of new lines is not an ending. */
export function gentleJobEndedBy(message: unknown): GentleJob | undefined {
	const job = gentleJobNoticeOf(message);
	return job === undefined || job.running ? undefined : job;
}
