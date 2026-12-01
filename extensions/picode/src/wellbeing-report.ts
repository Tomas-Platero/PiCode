/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The Wellbeing report ("Your report" in Settings › Wellbeing): what the chat was used for and how,
 * over the last days, worked out from pi's own transcripts in PiCode's profile. Nothing leaves the
 * computer and nothing of the conversations' text is returned: only counts, times, model names,
 * folder names and the titles pi gave its conversations.
 *
 * Active time is the time between a conversation's entries, with any gap longer than
 * {@link IDLE_GAP_MS} left out: a conversation left open over lunch does not count as an hour of
 * work. Delegations (a header with `parentSession`) are the agents pi launched, not the person's
 * own conversations, so they are left out too.
 *
 * No `vscode` import, so `node --test` runs this file directly.
 */

import { promises as fsp } from 'node:fs';
import * as path from 'node:path';

/** A gap between two entries longer than this is a pause, not time spent with pi. */
export const IDLE_GAP_MS = 5 * 60_000;
const DAY_MS = 24 * 60 * 60_000;
const TOP = 5;

export interface WellbeingReport {
	/** How many days the report covers, today included. */
	readonly days: number;
	/** Conversations with at least one message of yours in the period. */
	readonly sessions: number;
	readonly activeMinutes: number;
	/** Messages you sent. */
	readonly messages: number;
	/** Days with any activity. */
	readonly activeDays: number;
	/** One entry per day of the period, oldest first, as local `YYYY-MM-DD`. */
	readonly byDay: readonly { readonly day: string; readonly minutes: number }[];
	/** Active minutes per local hour of the day, 0 to 23. */
	readonly byHour: readonly number[];
	readonly models: readonly { readonly name: string; readonly answers: number }[];
	readonly projects: readonly { readonly name: string; readonly minutes: number; readonly sessions: number }[];
	readonly topics: readonly { readonly name: string; readonly minutes: number }[];
}

type Entry = Record<string, unknown>;

/** One transcript, already split into its entries. */
export interface WellbeingTranscript {
	readonly entries: readonly Entry[];
}

function recordOf(value: unknown): Record<string, unknown> | undefined {
	return typeof value === 'object' && value !== null ? value as Record<string, unknown> : undefined;
}

function timeOf(entry: Entry): number | undefined {
	const stamp = entry['timestamp'];
	const time = typeof stamp === 'string' ? Date.parse(stamp) : typeof stamp === 'number' ? stamp : NaN;
	return Number.isFinite(time) ? time : undefined;
}

/** A local `YYYY-MM-DD`, so a day is the person's day and not UTC's. */
export function localDay(time: number): string {
	const date = new Date(time);
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The start of the local day `days - 1` days before `now`: the report's first moment. */
export function periodStart(now: number, days: number): number {
	const start = new Date(now);
	start.setHours(0, 0, 0, 0);
	start.setDate(start.getDate() - (days - 1));
	return start.getTime();
}

/** The last segment of a folder path, Windows or POSIX. */
function folderName(cwd: string): string {
	const parts = cwd.split(/[\\/]+/).filter(Boolean);
	return parts[parts.length - 1] ?? cwd;
}

/** `provider/vendor/model-id` reads as `model-id`. */
function modelName(id: string): string {
	const parts = id.split('/').filter(Boolean);
	return parts[parts.length - 1] ?? id;
}

function addTo<K>(map: Map<K, number>, key: K, amount: number): void {
	map.set(key, (map.get(key) ?? 0) + amount);
}

function top<T extends { readonly minutes?: number; readonly answers?: number }>(items: T[], by: (item: T) => number): T[] {
	return items.filter(item => by(item) > 0).sort((a, b) => by(b) - by(a)).slice(0, TOP);
}

/** The report for these transcripts over the last `days` days ending at `now`. */
export function buildWellbeingReport(transcripts: readonly WellbeingTranscript[], now: number, days: number): WellbeingReport {
	const from = periodStart(now, days);
	const byDay = new Map<string, number>();
	const byHour = new Array<number>(24).fill(0);
	const models = new Map<string, number>();
	const projects = new Map<string, { minutes: number; sessions: number }>();
	const topics = new Map<string, number>();
	let sessions = 0;
	let messages = 0;
	let activeMs = 0;

	for (const transcript of transcripts) {
		const header = transcript.entries.find(entry => entry['type'] === 'session');
		if (header !== undefined && typeof header['parentSession'] === 'string') {
			continue;
		}
		const project = typeof header?.['cwd'] === 'string' ? folderName(header['cwd']) : undefined;
		let title: string | undefined;
		let model: string | undefined;
		let sent = 0;
		let sessionMs = 0;
		let previous: number | undefined;
		for (const entry of transcript.entries) {
			const type = entry['type'];
			if (type === 'session_info' && typeof entry['name'] === 'string' && entry['name'].trim()) {
				title = entry['name'].trim();
			}
			if (type === 'model_change' && typeof entry['modelId'] === 'string') {
				model = modelName(entry['modelId']);
			}
			const time = timeOf(entry);
			if (time === undefined || time > now) {
				continue;
			}
			if (previous !== undefined && time >= from) {
				const gap = time - previous;
				if (gap > 0 && gap <= IDLE_GAP_MS) {
					// The gap belongs to the moment it started, but never before the period.
					const start = Math.max(previous, from);
					const span = time - start;
					sessionMs += span;
					addTo(byDay, localDay(start), span);
					byHour[new Date(start).getHours()] += span;
				}
			}
			previous = time;
			if (time < from || type !== 'message') {
				continue;
			}
			const message = recordOf(entry['message']);
			if (message?.['role'] === 'user') {
				sent++;
			} else if (message?.['role'] === 'assistant') {
				const own = typeof message['model'] === 'string' ? modelName(message['model']) : model;
				if (own !== undefined) {
					addTo(models, own, 1);
				}
			}
		}
		if (sent === 0) {
			continue;
		}
		sessions++;
		messages += sent;
		activeMs += sessionMs;
		if (project !== undefined) {
			const kept = projects.get(project) ?? { minutes: 0, sessions: 0 };
			projects.set(project, { minutes: kept.minutes + sessionMs, sessions: kept.sessions + 1 });
		}
		if (title !== undefined) {
			addTo(topics, title, sessionMs);
		}
	}

	const minutes = (ms: number) => Math.round(ms / 60_000);
	const dayList: { day: string; minutes: number }[] = [];
	for (let i = 0; i < days; i++) {
		// Noon of each day, so a daylight-saving change never skips or repeats one.
		const day = localDay(from + i * DAY_MS + 12 * 60 * 60_000);
		dayList.push({ day, minutes: minutes(byDay.get(day) ?? 0) });
	}
	return {
		days,
		sessions,
		activeMinutes: minutes(activeMs),
		messages,
		activeDays: dayList.filter(day => day.minutes > 0).length,
		byDay: dayList,
		byHour: byHour.map(minutes),
		models: top([...models].map(([name, answers]) => ({ name, answers })), item => item.answers),
		projects: top([...projects].map(([name, value]) => ({ name, minutes: minutes(value.minutes), sessions: value.sessions })), item => item.minutes),
		topics: top([...topics].map(([name, ms]) => ({ name, minutes: minutes(ms) })), item => item.minutes),
	};
}

/** Splits a transcript file into entries; a line that is not JSON is skipped. */
export function parseTranscript(text: string): Entry[] {
	const entries: Entry[] = [];
	for (const line of text.split('\n')) {
		if (!line.trim()) {
			continue;
		}
		try {
			const entry = recordOf(JSON.parse(line));
			if (entry !== undefined) {
				entries.push(entry);
			}
		} catch {
			// A line cut short while pi was writing it.
		}
	}
	return entries;
}

/** The disk reads this module needs, injectable so a test needs no disk. */
export interface WellbeingFs {
	readdir(dir: string): Promise<string[]>;
	mtime(file: string): Promise<number>;
	readFile(file: string): Promise<string>;
}

const nodeFs: WellbeingFs = {
	readdir: dir => fsp.readdir(dir).catch(() => []),
	mtime: file => fsp.stat(file).then(stat => stat.mtimeMs, () => 0),
	readFile: file => fsp.readFile(file, 'utf8'),
};

/**
 * Reads every transcript under `<profile>/sessions` changed in the period and builds the report.
 * A transcript last written before the period cannot have anything in it, so it is not opened.
 */
export async function readWellbeingReport(sessionsDir: string, days: number, now = Date.now(), io: WellbeingFs = nodeFs): Promise<WellbeingReport> {
	const from = periodStart(now, days);
	const transcripts: WellbeingTranscript[] = [];
	for (const project of await io.readdir(sessionsDir)) {
		const folder = path.join(sessionsDir, project);
		for (const file of await io.readdir(folder)) {
			if (!file.endsWith('.jsonl')) {
				continue;
			}
			const full = path.join(folder, file);
			if (await io.mtime(full) < from) {
				continue;
			}
			try {
				transcripts.push({ entries: parseTranscript(await io.readFile(full)) });
			} catch {
				// Gone or locked: the rest of the report still stands.
			}
		}
	}
	return buildWellbeingReport(transcripts, now, days);
}
