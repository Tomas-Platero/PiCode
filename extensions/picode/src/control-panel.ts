/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * What the control panel's *Processes* section lists: every program PiCode started on this machine
 * (the agent, the memory engine, MCP servers, background jobs…), each with the CPU it is using and
 * its memory. They are the descendants of the editor's own main process, so another program never
 * shows up and nothing outside that tree can be stopped from the panel.
 */

import { execFile } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

export const CONTROL_PANEL_PROCESSES_COMMAND = 'picode.controlPanel.processes';
export const CONTROL_PANEL_STOP_COMMAND = 'picode.controlPanel.stop';
export const CONTROL_PANEL_PARTS_COMMAND = 'picode.controlPanel.parts';

export type ProcessKind = 'agent' | 'memory' | 'mcp' | 'job' | 'terminal' | 'editor' | 'other';

export interface PanelProcess {
	readonly pid: number;
	readonly kind: ProcessKind;
	/** The program in a few words the person can read: never a path or a command line. */
	readonly label: string;
	/** Share of the whole machine's CPU, 0 to 100. */
	readonly cpu: number;
	/** Memory the program holds, in bytes. */
	readonly memory: number;
	/** Whether the panel may stop it: only what PiCode started for the person's work. */
	readonly stoppable: boolean;
	/** The service it belongs to when it is a known one (a connected tool), so the page can show its mark. */
	readonly brand?: string;
	/** A few words that say which one it is when several share a label (an extension's name). Never a path. */
	readonly detail?: string;
}

export interface RawProcess {
	readonly pid: number;
	readonly ppid: number;
	readonly name: string;
	readonly commandLine: string;
	readonly memory: number;
	/** CPU as a share of one core: one busy core is 100. */
	readonly cpu: number;
	/** Processor time used since the program started, in 100 ns units, when the system tells it. */
	readonly cpuTime?: number;
}

/** Only the shell windows that carry another program are left out: everything else the editor started is listed. */
const NOISE = /^(conhost|openconsole|crashpad_handler|chrome_crashpad_handler)(\.exe)?$/i;

/** The command lines of the panel's own readings of the process list. */
const OWN_READING = /Win32_Process|pcpu=CPU/;

/** Services whose name in a command line says which tool it is. */
const BRANDS = ['atlassian', 'supabase', 'sentry', 'vercel', 'firebase', 'github', 'context7', 'playwright', 'repomix', 'codegraph', 'sequential-thinking', 'aikido', 'linear', 'notion', 'stripe', 'figma', 'cloudflare', 'slack', 'engram'];

export function brandOf(commandLine: string): string | undefined {
	const line = commandLine.toLowerCase();
	return BRANDS.find(brand => line.includes(brand));
}

/** The editor's own helper programs, named for what they do. */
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

/** `dbaeumer.vscode-eslint-3.0.34-universal` as the person would say it: `vscode-eslint`. */
export function extensionNameOf(commandLine: string): string | undefined {
	const match = /[\\/]extensions[\\/]([^\\/]+)[\\/]/i.exec(commandLine);
	if (!match) { return undefined; }
	return match[1].replace(/-\d+\.\d+[^\\/]*$/, '').replace(/^[^.]+\./, '');
}

export function classifyProcess(name: string, commandLine: string): { kind: ProcessKind; label: string; brand?: string; detail?: string } {
	const line = commandLine.toLowerCase();
	const program = name.toLowerCase().replace(/\.exe$/, '');
	const isEditorProgram = program === 'picode' || program === 'code - oss' || program === 'code';
	// A helper of the editor says so in its flags, and those flags carry words like "background".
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
		// The editor running an extension's own script: a language server or a helper of that extension.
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
	const byPid = new Map(rows.map(row => [row.pid, row]));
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

/** Everything the editor started, below its root, and the root itself left out. */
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

export function toPanelProcesses(rows: readonly RawProcess[], root: number, cores: number): PanelProcess[] {
	const share = Math.max(1, cores);
	const main = rows.find(row => row.pid === root);
	// The panel's own reading (a PowerShell or `ps` it just started) is not something PiCode runs for the person.
	const listed = [...(main ? [main] : []), ...descendantsOf(rows, root)].filter(row => !NOISE.test(row.name) && !OWN_READING.test(row.commandLine));
	const classified = new Map(listed.map(row => [row.pid, classifyProcess(row.name, row.commandLine)]));
	const hasChild = (pid: number, test: (kind: ProcessKind) => boolean): boolean => listed.some(row => row.ppid === pid && test(classified.get(row.pid)!.kind));
	return listed
		.map(row => {
			let { kind, label, brand, detail } = classified.get(row.pid)!;
			// The editor's background helpers look alike from outside: what they carry says which one each is.
			if (kind === 'editor' && label === 'Helper' && hasChild(row.pid, child => child === 'terminal')) { label = 'Terminals host'; }
			else if (kind === 'editor' && label === 'PiCode' && row.pid !== root) { label = 'Helper'; }
			return {
				pid: row.pid,
				kind,
				label,
				cpu: Math.min(100, Math.round(Math.max(0, row.cpu) / share * 10) / 10),
				memory: Math.max(0, row.memory),
				stoppable: kind !== 'editor' && kind !== 'other',
				...(brand ? { brand } : {}),
				...(detail ? { detail } : {}),
			};
		})
		.sort((a, b) => b.cpu - a.cpu || b.memory - a.memory);
}

/**
 * One query, and the processor time each program has used in total: the share of the machine is the
 * difference between two readings, which is far cheaper than asking Windows for its live counters.
 */
const WINDOWS_SCRIPT = [
	'$ErrorActionPreference="SilentlyContinue"',
	'$rows=Get-CimInstance Win32_Process|ForEach-Object{[pscustomobject]@{pid=[int]$_.ProcessId;ppid=[int]$_.ParentProcessId;name=$_.Name;commandLine=[string]$_.CommandLine;memory=[double]$_.WorkingSetSize;cpuTime=[double]$_.KernelModeTime+[double]$_.UserModeTime}}',
	'ConvertTo-Json -Compress -InputObject @($rows)',
].join(';');

function run(file: string, args: readonly string[]): Promise<string> {
	return new Promise(resolve => {
		execFile(file, [...args], { windowsHide: true, timeout: 15_000, maxBuffer: 16 * 1024 * 1024 }, (error, stdout) => resolve(error ? '' : String(stdout)));
	});
}

export function parseWindowsRows(output: string): RawProcess[] {
	try {
		const parsed = JSON.parse(output) as (RawProcess | undefined)[] | RawProcess;
		return (Array.isArray(parsed) ? parsed : [parsed]).filter((row): row is RawProcess => Number.isFinite(row?.pid)).map(row => ({ ...row, cpu: row.cpu ?? 0 }));
	} catch {
		return [];
	}
}

/** The last reading of each program's processor time, so the next one can say how much it used since. */
let lastSample: { readonly at: number; readonly times: ReadonlyMap<number, number> } | undefined;

/** Fills each row's `cpu` from the time it used since the previous reading; the first reading has none to compare with. */
export function withCpuShare(rows: readonly RawProcess[], at: number, previous: typeof lastSample): RawProcess[] {
	const seconds = previous ? (at - previous.at) / 1000 : 0;
	return rows.map(row => {
		const before = previous?.times.get(row.pid);
		const used = row.cpuTime !== undefined && before !== undefined ? Math.max(0, row.cpuTime - before) / 1e7 : 0;
		return { ...row, cpu: seconds > 0.2 ? used / seconds * 100 : 0 };
	});
}

export function parsePsRows(output: string): RawProcess[] {
	const rows: RawProcess[] = [];
	for (const line of output.split('\n').slice(1)) {
		const match = /^\s*(\d+)\s+(\d+)\s+([\d.]+)\s+(\d+)\s+(\S+)\s*(.*)$/.exec(line);
		if (match) {
			rows.push({ pid: +match[1], ppid: +match[2], cpu: +match[3], memory: +match[4] * 1024, name: path.basename(match[5]), commandLine: match[6] });
		}
	}
	return rows;
}

async function readRows(): Promise<RawProcess[]> {
	if (process.platform === 'win32') {
		const at = Date.now();
		const rows = parseWindowsRows(await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WINDOWS_SCRIPT]));
		const shared = withCpuShare(rows, at, lastSample);
		lastSample = { at, times: new Map(rows.filter(row => row.cpuTime !== undefined).map(row => [row.pid, row.cpuTime!])) };
		return shared;
	}
	return parsePsRows(await run('ps', ['-eo', 'pid=PID,ppid=PPID,pcpu=CPU,rss=RSS,comm=NAME,args=ARGS']));
}

/** What the panel lists. Never rejects: a failed reading is an empty list, and the section says so. */
export async function readPanelProcesses(): Promise<PanelProcess[]> {
	const rows = await readRows();
	if (!rows.length) {
		return [];
	}
	const root = editorRoot(rows, process.pid, path.basename(process.execPath));
	return toPanelProcesses(rows, root, os.cpus().length);
}

/** Stops one program the panel listed. Anything else is refused, whatever number it is given. */
export async function stopPanelProcess(pid: number): Promise<boolean> {
	if (!Number.isInteger(pid) || pid <= 0) {
		return false;
	}
	const listed = (await readPanelProcesses()).find(row => row.pid === pid);
	if (!listed?.stoppable) {
		return false;
	}
	try {
		process.kill(pid);
		return true;
	} catch {
		return false;
	}
}


// -- What is installed: plugins and extensions ------------------------------------------------------------

export interface InstalledPackage {
	readonly name: string;
	readonly version?: string;
	/** Space it takes on disk, in bytes; absent when it could not be measured. */
	readonly bytes?: number;
}

/** Adds up the files under a folder, stopping at a bound so a huge tree can never freeze the panel. */
export function folderBytes(root: string, limit = 20_000): number | undefined {
	let total = 0;
	let seen = 0;
	const stack = [root];
	while (stack.length) {
		const dir = stack.pop()!;
		let entries: fs.Dirent[];
		try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
		for (const entry of entries) {
			if (++seen > limit) { return undefined; }
			const full = path.join(dir, entry.name);
			if (entry.isDirectory()) { stack.push(full); }
			else if (entry.isFile()) { try { total += fs.statSync(full).size; } catch { /* a file that went away */ } }
		}
	}
	return total;
}

function packageNameOf(source: string): string | undefined {
	const match = /^npm:(@[^/@]+\/[^@]+|[^@]+)(?:@.*)?$/.exec(source);
	return match?.[1];
}

/** The packages declared in the profile's settings, with the version on disk and the space they take. */
export function readInstalledPackages(profileDir: string): InstalledPackage[] {
	let declared: unknown[] = [];
	try {
		const parsed = JSON.parse(fs.readFileSync(path.join(profileDir, 'settings.json'), 'utf8')) as { packages?: unknown };
		declared = Array.isArray(parsed.packages) ? parsed.packages : [];
	} catch {
		return [];
	}
	const found = new Map<string, InstalledPackage>();
	for (const entry of declared) {
		const source = typeof entry === 'string' ? entry : (entry as { source?: unknown } | null)?.source;
		const name = typeof source === 'string' ? packageNameOf(source) : undefined;
		if (!name || found.has(name)) { continue; }
		const dir = path.join(profileDir, 'npm', 'node_modules', ...name.split('/'));
		let version: string | undefined;
		try { version = (JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')) as { version?: string }).version; } catch { /* not installed yet */ }
		found.set(name, { name, ...(version ? { version } : {}), ...(version ? { bytes: folderBytes(dir) } : {}) });
	}
	return [...found.values()];
}
