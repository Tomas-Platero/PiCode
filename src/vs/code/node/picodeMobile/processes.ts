/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { execFile } from 'node:child_process';
import { cpus } from 'node:os';
import { basename } from 'node:path';

/**
 * The programs PiCode is running, for the phone: the same list the Control panel shows in the editor
 * (`extensions/picode/src/control-panel.ts`, whose naming rules this mirrors — change one, change the
 * other). Only programs the editor itself started are listed, and only plain words leave the
 * computer: a name for what each one does, never a path or a command line. The phone cannot stop any of them.
 */

export type ProcessKind = 'agent' | 'memory' | 'mcp' | 'job' | 'terminal' | 'editor' | 'other';

export interface ProcessItem {
	pid: number;
	kind: ProcessKind;
	label: string;
	/** Share of the whole computer's processor, 0-100. */
	cpu: number;
	/** Bytes the program holds. */
	memory: number;
	/** Which connected service it is, when that is known. */
	brand?: string;
	/** Says which one it is when several share a label (an extension's name). */
	detail?: string;
}

export interface ProcessList {
	at: number;
	items: ProcessItem[];
	/** False when the system would not say, so the phone can tell "nothing running" from "could not look". */
	available: boolean;
}

export interface RawProcess {
	pid: number;
	ppid: number;
	name: string;
	commandLine: string;
	memory: number;
	/** Processor as a share of one core: one busy core is 100. */
	cpu: number;
	/** Processor time used since the program started, in 100 ns units (Windows). */
	cpuTime?: number;
}

const NOISE = /^(conhost|openconsole|crashpad_handler|chrome_crashpad_handler)(\.exe)?$/i;
const OWN_READING = /Win32_Process|pcpu=CPU/;
const BRANDS = ['atlassian', 'supabase', 'sentry', 'vercel', 'firebase', 'github', 'context7', 'playwright', 'repomix', 'codegraph', 'sequential-thinking', 'aikido', 'linear', 'notion', 'stripe', 'figma', 'cloudflare', 'slack', 'engram'];

export function brandOf(commandLine: string): string | undefined {
	const line = commandLine.toLowerCase();
	return BRANDS.find((brand) => line.includes(brand));
}

export function editorPartLabel(line: string): string {
	if (/--type=renderer/.test(line)) { return 'Window'; }
	if (/--type=gpu-process/.test(line)) { return 'Graphics'; }
	if (/network\.mojom\.networkservice/.test(line)) { return 'Network'; }
	if (/storage\.mojom|storageservice/.test(line)) { return 'Storage'; }
	if (/pty-?host/.test(line)) { return 'Terminals host'; }
	if (/file-?watcher|watcher/.test(line)) { return 'File watcher'; }
	if (/extension-?host/.test(line)) { return 'Extensions host'; }
	if (/shared-?process/.test(line)) { return 'Shared services'; }
	if (/agent-?host/.test(line)) { return 'Agent host'; }
	if (/--inspect-port|--experimental-network-inspection/.test(line) && /--type=utility/.test(line)) { return 'Extensions host'; }
	if (/--type=utility/.test(line)) { return 'Helper'; }
	return 'PiCode';
}

export function extensionNameOf(commandLine: string): string | undefined {
	const match = /[\\/]extensions[\\/]([^\\/]+)[\\/]/i.exec(commandLine);
	if (!match) { return undefined; }
	return match[1].replace(/-\d+\.\d+[^\\/]*$/, '').replace(/^[^.]+\./, '');
}

export function classifyProcess(name: string, commandLine: string): { kind: ProcessKind; label: string; brand?: string; detail?: string } {
	const line = commandLine.toLowerCase();
	const program = name.toLowerCase().replace(/\.exe$/, '');
	const isEditorProgram = program === 'picode' || program === 'code - oss' || program === 'code';
	if (isEditorProgram && /--type=/.test(line)) {
		return { kind: 'editor', label: editorPartLabel(line) };
	}
	if (/\bengram\b/.test(line) || program === 'engram') {
		return { kind: 'memory', label: 'Memory engine', brand: 'engram' };
	}
	if (/(^|[\\/ ])mcp[-_a-z0-9]*|mcp-server|@modelcontextprotocol|server-sequential|context7/.test(line)) {
		return { kind: 'mcp', label: 'Connected tool', brand: brandOf(line) };
	}
	if (/[\\/]pi(\.cmd|\.js)?( |$)|pi-coding-agent|@earendil-works[\\/]pi|--mode rpc/.test(line)) {
		return { kind: 'agent', label: 'Agent' };
	}
	if (/gentle-jobs|background/.test(line)) {
		return { kind: 'job', label: 'Background work' };
	}
	if (isEditorProgram) {
		const extension = extensionNameOf(commandLine);
		if (extension) {
			return { kind: 'editor', label: /server/.test(line) ? 'Language server' : 'Extension process', detail: extension };
		}
		return { kind: 'editor', label: 'PiCode' };
	}
	if (/^(powershell|pwsh|cmd|bash|zsh|sh|fish)$/.test(program)) {
		return { kind: 'terminal', label: 'Terminal' };
	}
	return { kind: 'other', label: name.replace(/\.exe$/i, '') || 'Program' };
}

/** The main editor process: the highest ancestor of this one that is the same program. */
export function editorRoot(rows: readonly RawProcess[], ownPid: number, ownName: string): number {
	const byPid = new Map(rows.map((row) => [row.pid, row]));
	let pid = ownPid;
	for (let guard = 0; guard < 16; guard++) {
		const parent = byPid.get(byPid.get(pid)?.ppid ?? -1);
		if (!parent || parent.name.toLowerCase() !== ownName.toLowerCase()) {
			break;
		}
		pid = parent.pid;
	}
	return pid;
}

export function descendantsOf(rows: readonly RawProcess[], root: number): RawProcess[] {
	const children = new Map<number, RawProcess[]>();
	for (const row of rows) {
		const list = children.get(row.ppid) ?? [];
		list.push(row);
		children.set(row.ppid, list);
	}
	const found: RawProcess[] = [];
	const seen = new Set<number>([root]);
	const queue = [root];
	while (queue.length) {
		for (const child of children.get(queue.shift()!) ?? []) {
			if (!seen.has(child.pid)) {
				seen.add(child.pid);
				found.push(child);
				queue.push(child.pid);
			}
		}
	}
	return found;
}

export function toProcessItems(rows: readonly RawProcess[], root: number, cores: number): ProcessItem[] {
	const share = Math.max(1, cores);
	const main = rows.find((row) => row.pid === root);
	const listed = [...(main ? [main] : []), ...descendantsOf(rows, root)].filter((row) => !NOISE.test(row.name) && !OWN_READING.test(row.commandLine));
	const classified = new Map(listed.map((row) => [row.pid, classifyProcess(row.name, row.commandLine)]));
	const hasChild = (pid: number, test: (kind: ProcessKind) => boolean): boolean => listed.some((row) => row.ppid === pid && test(classified.get(row.pid)!.kind));
	return listed
		.map((row): ProcessItem => {
			const found = classified.get(row.pid)!;
			let label = found.label;
			if (found.kind === 'editor' && label === 'Helper' && hasChild(row.pid, (child) => child === 'terminal')) { label = 'Terminals host'; }
			else if (found.kind === 'editor' && label === 'PiCode' && row.pid !== root) { label = 'Helper'; }
			return {
				pid: row.pid,
				kind: found.kind,
				label,
				cpu: Math.min(100, Math.round(Math.max(0, row.cpu) / share * 10) / 10),
				memory: Math.max(0, row.memory),
				...(found.brand ? { brand: found.brand } : {}),
				...(found.detail ? { detail: found.detail } : {}),
			};
		})
		.sort((a, b) => b.cpu - a.cpu || b.memory - a.memory);
}

const WINDOWS_SCRIPT = [
	'$ErrorActionPreference="SilentlyContinue"',
	'$rows=Get-CimInstance Win32_Process|ForEach-Object{[pscustomobject]@{pid=[int]$_.ProcessId;ppid=[int]$_.ParentProcessId;name=$_.Name;commandLine=[string]$_.CommandLine;memory=[double]$_.WorkingSetSize;cpuTime=[double]$_.KernelModeTime+[double]$_.UserModeTime}}',
	'ConvertTo-Json -Compress -InputObject @($rows)',
].join(';');

export function parseWindowsRows(output: string): RawProcess[] {
	try {
		const parsed = JSON.parse(output) as (RawProcess | undefined)[] | RawProcess;
		return (Array.isArray(parsed) ? parsed : [parsed]).filter((row): row is RawProcess => Number.isFinite(row?.pid)).map((row) => ({ ...row, cpu: row.cpu ?? 0 }));
	} catch {
		return [];
	}
}

export function parsePsRows(output: string): RawProcess[] {
	const rows: RawProcess[] = [];
	for (const line of output.split('\n').slice(1)) {
		const match = /^\s*(\d+)\s+(\d+)\s+([\d.]+)\s+(\d+)\s+(\S+)\s*(.*)$/.exec(line);
		if (match) {
			rows.push({ pid: +match[1], ppid: +match[2], cpu: +match[3], memory: +match[4] * 1024, name: basename(match[5]), commandLine: match[6] });
		}
	}
	return rows;
}

type Sample = { readonly at: number; readonly times: ReadonlyMap<number, number> };

export function withCpuShare(rows: readonly RawProcess[], at: number, previous: Sample | undefined): RawProcess[] {
	const seconds = previous ? (at - previous.at) / 1000 : 0;
	return rows.map((row) => {
		const before = previous?.times.get(row.pid);
		const used = row.cpuTime !== undefined && before !== undefined ? Math.max(0, row.cpuTime - before) / 1e7 : 0;
		return { ...row, cpu: seconds > 0.2 ? used / seconds * 100 : 0 };
	});
}

function run(file: string, args: readonly string[]): Promise<string> {
	return new Promise((resolve) => {
		execFile(file, [...args], { windowsHide: true, timeout: 15_000, maxBuffer: 16 * 1024 * 1024 }, (error, stdout) => resolve(error ? '' : String(stdout)));
	});
}

export interface ProcessSources {
	/** The raw rows, or an empty list when the system would not say. */
	readRows(): Promise<RawProcess[]>;
	now(): number;
	ownPid: number;
	ownName: string;
	cores: number;
}

export const systemProcessSources = (): ProcessSources => ({
	readRows: async () => {
		if (process.platform === 'win32') {
			return parseWindowsRows(await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WINDOWS_SCRIPT]));
		}
		return parsePsRows(await run('ps', ['-eo', 'pid=PID,ppid=PPID,pcpu=CPU,rss=RSS,comm=NAME,args=ARGS']));
	},
	now: Date.now,
	ownPid: process.pid,
	ownName: basename(process.execPath),
	cores: cpus().length,
});

/**
 * Reads the list when the phone asks. A reading takes about half a second on Windows, so phones
 * asking together share one, and one that comes right after another gets the same answer.
 */
export class ProcessMonitor {
	private readonly sources: ProcessSources;
	private previous: Sample | undefined;
	private pending: Promise<ProcessList> | undefined;
	private recent: ProcessList | undefined;

	constructor(sources: ProcessSources = systemProcessSources()) {
		this.sources = sources;
	}

	list(): Promise<ProcessList> {
		const { recent } = this;
		if (recent !== undefined && this.sources.now() - recent.at < 1000) return Promise.resolve(recent);
		this.pending ??= this.read().finally(() => {
			this.pending = undefined;
		});
		return this.pending;
	}

	private async read(): Promise<ProcessList> {
		const { sources } = this;
		const at = sources.now();
		const rows = await sources.readRows();
		if (rows.length === 0) {
			return { at, items: [], available: false };
		}
		const shared = rows.some((row) => row.cpuTime !== undefined) ? withCpuShare(rows, at, this.previous) : rows;
		this.previous = { at, times: new Map(rows.filter((row) => row.cpuTime !== undefined).map((row) => [row.pid, row.cpuTime!])) };
		const root = editorRoot(rows, sources.ownPid, sources.ownName);
		this.recent = { at, items: toProcessItems(shared, root, sources.cores), available: true };
		return this.recent;
	}
}
