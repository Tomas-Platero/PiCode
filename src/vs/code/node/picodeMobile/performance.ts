/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { execFile } from 'node:child_process';
import { cpus, freemem, totalmem, uptime } from 'node:os';
import { basename } from 'node:path';

/**
 * What the phone shows for "how is my computer doing": processor load, memory, and how much of it
 * PiCode itself uses. Plain numbers only; no process names, paths or command lines leave the computer.
 */
export interface PerformanceSnapshot {
	/** Epoch ms. */
	at: number;
	/** Processor load over the last moment, 0-100. */
	cpuPercent: number;
	cores: number;
	/** Bytes. `used` is what other programs cannot get back without it being freed. */
	memory: { total: number; used: number };
	/** Everything PiCode runs on this computer (the editor, its agents and the phone link). Missing when the system does not say. */
	picode?: { memory: number; processes: number };
	/** Seconds since the computer started. */
	uptimeSec: number;
}

interface CpuTimes { idle: number; total: number }

export interface PerformanceSources {
	cpuTimes(): { cores: number; times: CpuTimes };
	totalMemory(): number;
	freeMemory(): number;
	uptimeSec(): number;
	now(): number;
	/** Memory in bytes and process count for the image name, or undefined when it cannot be read. */
	picodeUsage(imageName: string): Promise<{ memory: number; processes: number } | undefined>;
	sleep(ms: number): Promise<void>;
	imageName: string;
}

const MIN_WINDOW_MS = 500;
const FIRST_WINDOW_MS = 400;
const USAGE_TIMEOUT_MS = 3000;

function readCpu(): { cores: number; times: CpuTimes } {
	const all = cpus();
	let idle = 0;
	let total = 0;
	for (const cpu of all) {
		idle += cpu.times.idle;
		total += cpu.times.user + cpu.times.nice + cpu.times.sys + cpu.times.idle + cpu.times.irq;
	}
	return { cores: all.length, times: { idle, total } };
}

function run(command: string, args: string[]): Promise<string | undefined> {
	return new Promise((resolve) => {
		execFile(command, args, { timeout: USAGE_TIMEOUT_MS, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (error, stdout) => resolve(error ? undefined : stdout));
	});
}

/** `tasklist` rows look like `"PiCode.exe","1234","Console","1","123,456 K"`. */
export function parseTasklist(output: string): { memory: number; processes: number } | undefined {
	let memory = 0;
	let processes = 0;
	for (const line of output.split(/\r?\n/)) {
		const cells = line.match(/"([^"]*)"/g)?.map((cell) => cell.slice(1, -1));
		if (cells === undefined || cells.length < 5) continue;
		const kilobytes = Number(cells[4].replace(/[^\d]/g, ''));
		if (!Number.isFinite(kilobytes) || cells[4].replace(/[^\d]/g, '').length === 0) continue;
		memory += kilobytes * 1024;
		processes++;
	}
	return processes > 0 ? { memory, processes } : undefined;
}

/** `ps -A -o rss=,comm=` rows look like `  123456 PiCode`; rss is in kilobytes. */
export function parsePs(output: string, imageName: string): { memory: number; processes: number } | undefined {
	let memory = 0;
	let processes = 0;
	for (const line of output.split(/\r?\n/)) {
		const match = /^\s*(\d+)\s+(.+?)\s*$/.exec(line);
		if (match === null || basename(match[2]) !== imageName) continue;
		memory += Number(match[1]) * 1024;
		processes++;
	}
	return processes > 0 ? { memory, processes } : undefined;
}

async function systemPicodeUsage(imageName: string): Promise<{ memory: number; processes: number } | undefined> {
	if (process.platform === 'win32') {
		const out = await run('tasklist', ['/FI', `IMAGENAME eq ${imageName}`, '/FO', 'CSV', '/NH']);
		return out === undefined ? undefined : parseTasklist(out);
	}
	const out = await run('ps', ['-A', '-o', 'rss=,comm=']);
	return out === undefined ? undefined : parsePs(out, imageName);
}

export const systemPerformanceSources: PerformanceSources = {
	cpuTimes: readCpu,
	totalMemory: totalmem,
	freeMemory: freemem,
	uptimeSec: uptime,
	now: Date.now,
	picodeUsage: systemPicodeUsage,
	sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
	imageName: basename(process.execPath),
};

/**
 * Takes a reading each time the phone asks. The processor load is measured between two readings,
 * so a phone asking every few seconds sees a steady number and several phones asking at once share
 * one measurement instead of each causing their own.
 */
export class PerformanceMonitor {
	private last: { times: CpuTimes; at: number; cpuPercent: number } | undefined;
	private pending: Promise<PerformanceSnapshot> | undefined;

	private readonly sources: PerformanceSources;

	constructor(sources: PerformanceSources = systemPerformanceSources) {
		this.sources = sources;
	}

	sample(): Promise<PerformanceSnapshot> {
		this.pending ??= this.measure().finally(() => {
			this.pending = undefined;
		});
		return this.pending;
	}

	private async measure(): Promise<PerformanceSnapshot> {
		const { sources } = this;
		let cores: number;
		if (this.last === undefined) {
			const first = sources.cpuTimes();
			this.last = { times: first.times, at: sources.now(), cpuPercent: 0 };
			await sources.sleep(FIRST_WINDOW_MS);
			cores = first.cores;
		} else {
			cores = sources.cpuTimes().cores;
		}
		const now = sources.cpuTimes();
		const at = sources.now();
		if (at - this.last.at >= MIN_WINDOW_MS || this.last.cpuPercent === 0 && at - this.last.at >= 1) {
			const total = now.times.total - this.last.times.total;
			const idle = now.times.idle - this.last.times.idle;
			const percent = total > 0 ? Math.min(100, Math.max(0, (1 - idle / total) * 100)) : this.last.cpuPercent;
			this.last = { times: now.times, at, cpuPercent: percent };
		}
		const totalMemory = sources.totalMemory();
		const usage = await sources.picodeUsage(sources.imageName);
		return {
			at,
			cpuPercent: Math.round(this.last.cpuPercent * 10) / 10,
			cores,
			memory: { total: totalMemory, used: Math.max(0, totalMemory - sources.freeMemory()) },
			...(usage === undefined ? {} : { picode: usage }),
			uptimeSec: Math.round(sources.uptimeSec()),
		};
	}
}
