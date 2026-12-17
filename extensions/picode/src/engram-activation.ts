/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/**
 * Wakes the memory up when the editor starts, and leaves it declared to pi.
 *
 * Two things happen, in this order and for different reasons:
 *
 *  1. **The declaration**, because it is a file write and it is what gives every chat session its
 *     memory tools. It does not wait for the engine to be awake: pi reads `mcp.json` when a
 *     session starts, and the session's own `engram mcp` process opens the store by itself.
 *  2. **The wake-up**, because the editor's own surfaces read over HTTP and need somebody serving.
 *     The store is the user's and is shared with whatever other agent on the machine points at
 *     it, so a server that was already serving is joined and never stopped. One this editor
 *     started itself is its own: the last window of the editor to close stops it, so closing
 *     PiCode leaves nothing running behind it (`engram-leases.ts`).
 *
 * Nothing here can break a turn. Every failure is one line in the log and a state the surfaces
 * read; the chat keeps answering without memory, which is the whole point of memory being support.
 */

import { execFileSync, spawn } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import {
	engramBinaryName,
	firstEngramBinary,
	engramStateLine,
	ensureEngramServer,
	isOurEngramDeclaration,
	nodeEngramProbeIo,
	probeEngram,
	SHIPPED_ENGRAM_FOLDER,
	type EngramProbeIo
} from './engram';
import { setStartupState } from './startup-status';
import { forgetStartedEngine, leaveEngine, markEngineStarted, moveLeases, processIsAlive, startedEngine, takeLease, undoEngineStart } from './engram-leases';
import { mcpServersTextWithRemoved, serverEntry } from './mcp-add';
import { userEngineBinary } from './memory-update';
import { pendingEngineRecovery, recoverEngineOnStartup, RecoveryBusyError, restoreEngineRecovery } from './update-recovery';

/** The setting that turns memory on and off, and the context key the Memory block hangs on. */
export const MEMORY_ENABLED_SETTING = 'picode.memory.enabled';

/** On unless the owner said otherwise: the product ships with memory working. */
export function memoryEnabled(): boolean {
	return vscode.workspace.getConfiguration('picode.memory').get<boolean>('enabled') !== false;
}

/** Everything memory needs from the editor, in one place so the tests can leave the editor out. */
function memoryIo(): EngramProbeIo {
	// Always the engine PiCode carries: there is no setting to point memory at another one.
	return nodeEngramProbeIo({
		env: process.env,
		home: os.homedir(),
		appRoot: vscode.env.appRoot,
		workspaceFolders: (vscode.workspace.workspaceFolders ?? []).map(folder => folder.uri.fsPath)
	});
}

export async function activeMemoryVersion(): Promise<string | undefined> {
	const result = await probeEngram(memoryIo());
	return result.state.kind === 'foreign' ? undefined : result.server?.version;
}

/** Reads the profile's MCP file as an object, or `undefined` when there is nothing usable there. */
function readServersFile(file: string): Record<string, unknown> | undefined {
	try {
		const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
		return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? parsed as Record<string, unknown> : undefined;
	} catch {
		return undefined;
	}
}

/** Where the engine and this editor's bookkeeping live; known once the engine's binary is. */
let memoryDir: string | undefined;

/** Runs the engine for this store and records that PiCode started it, so the last window out can stop it. */
function spawnDetached(binary: string, args: readonly string[], env: Readonly<Record<string, string | undefined>>): void {
	const child = spawn(binary, [...args], {
		detached: true,
		stdio: 'ignore',
		windowsHide: true,
		env: { ...env } as NodeJS.ProcessEnv
	});
	child.unref();
	if (child.pid !== undefined) {
		const dir = path.dirname(binary);
		const pid = child.pid;
		const previous = startedEngine(dir);
		markEngineStarted(dir, pid);
		// A second engine that could not take the port exits at once: hand the marker back to the one
		// still serving, or the last window out would try to stop a process that is gone.
		child.once('exit', () => undoEngineStart(dir, pid, previous));
	}
}

/** Whether a process id still belongs to the memory engine, so a recycled id is never signalled. */
function isEngineProcess(pid: number): boolean {
	try {
		const answer = process.platform === 'win32'
			? execFileSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true })
			: execFileSync('ps', ['-p', String(pid), '-o', 'comm='], { encoding: 'utf8' });
		return answer.toLowerCase().includes('engram');
	} catch {
		return false;
	}
}

/**
 * This window is closing: the last one out stops the engine, if PiCode is the one that started it.
 *
 * Other windows keep the engine alive (each holds a lease), and an engine somebody else started has
 * no marker, so it is left running whatever happens here (`engram-leases.ts`).
 */
export function stopStartedMemory(): void {
	if (memoryDir === undefined) {
		return;
	}
	// The engine may have moved to another folder since this window opened (an update restarts it
	// from the new binary), so both the folder this window knows and the one it would pick now count.
	const current = firstEngramBinary(memoryIo());
	const folders = new Set([memoryDir, ...(current === undefined ? [] : [path.dirname(current)])]);
	for (const folder of folders) {
		const enginePid = leaveEngine(folder, process.pid);
		if (enginePid !== undefined && isEngineProcess(enginePid)) {
			try {
				process.kill(enginePid);
			} catch {
				// Already gone: nothing is left to stop.
			}
		}
	}
}

/** What a restart of the memory engine came to. */
export type MemoryRestart = 'restarted' | 'not-ours' | 'failed';

/**
 * Stops the engine PiCode started and starts it again from the newest binary, so an update is used
 * without closing every window. An engine somebody else started is never stopped: `'not-ours'`.
 */
export async function restartMemory(log: (line: string) => void, profileDir?: string): Promise<MemoryRestart> {
	const io = memoryIo();
	const previous = memoryDir;
	const enginePid = previous === undefined ? undefined : startedEngine(previous);
	if (previous === undefined || enginePid === undefined || !isEngineProcess(enginePid)) {
		return 'not-ours';
	}
	try {
		process.kill(enginePid);
	} catch {
		// Already gone: the start below is what matters.
	}
	// The old engine must be gone before the new one starts, or the probe joins it.
	for (let attempt = 0; attempt < 20 && processIsAlive(enginePid); attempt++) {
		await new Promise<void>(resolve => setTimeout(resolve, 250));
	}
	forgetStartedEngine(previous);

	const binary = firstEngramBinary(io);
	if (binary === undefined) {
		return 'failed';
	}
	process.env['ENGRAM_BIN'] = binary;
	memoryDir = path.dirname(binary);
	moveLeases(previous, memoryDir);
	try {
		takeLease(memoryDir, process.pid);
	} catch (error) {
		log(`memory: this window could not be recorded as using the engine (${error instanceof Error ? error.message : String(error)})`);
	}
	const settled = await ensureEngramServer(io, { spawn: spawnDetached });
	log(`memory: ${engramStateLine(settled.state)}`);
	if (settled.server === undefined && profileDir !== undefined && await pendingEngineRecovery(profileDir)) {
		try { await restoreMemoryEngine(profileDir, log); } catch (error) { log(`memory: could not restore the previous engine (${String(error)})`); }
	}
	return settled.server !== undefined ? 'restarted' : 'failed';
}

/** Restore only PiCode's own engine; a server owned by another program is never stopped. */
export async function restoreMemoryEngine(profileDir: string, log: (line: string) => void): Promise<void> {
	const pid = memoryDir === undefined ? undefined : startedEngine(memoryDir);
	if (pid !== undefined && isEngineProcess(pid)) {
		try { process.kill(pid); } catch { /* The process may already have exited. */ }
		for (let attempt = 0; attempt < 20 && processIsAlive(pid); attempt++) { await new Promise<void>(resolve => setTimeout(resolve, 250)); }
		if (processIsAlive(pid)) { throw new Error('The previous engine is still running'); }
		if (memoryDir !== undefined) { forgetStartedEngine(memoryDir); }
	}
	await restoreEngineRecovery(profileDir, userEngineBinary(os.homedir()));
	void vscode.window.showWarningMessage(vscode.l10n.t('We went back to the previous version of {0} because the new one didn\'t work with PiCode.', vscode.l10n.t('Memory engine')));
	startMemory(profileDir, log);
}

/**
 * Takes out the `engram` server this product used to write into the profile's `mcp.json`.
 *
 * Memory reaches pi through gentle-engram now (ADR-030), which brings its own tools: a second
 * set through MCP would offer the model the same memory twice. Only the declaration this
 * product wrote leaves; one the owner wrote or changed stays. The store itself is never touched:
 * turning memory off is not deleting what it remembers, and a person who switches back on finds
 * everything where it was.
 */
export function forgetMemory(profileDir: string, log: (line: string) => void): void {
	const file = path.join(profileDir, 'mcp.json');
	const existing = readServersFile(file);
	if (isOurEngramDeclaration(serverEntry(existing, 'engram'))) {
		const text = mcpServersTextWithRemoved(existing, 'engram');
		if (text !== undefined) {
			try {
				fs.writeFileSync(file, text, { mode: 0o600 });
				log('memory: the engram server this product declared was removed from the profile');
			} catch (error) {
				log(`memory: the declaration could not be removed — ${error instanceof Error ? error.message : String(error)}`);
			}
		}
	}
}

/** The folder this installation carries the engine in, when it carries one. */
function shippedEngineFolder(): string | undefined {
	const folder = path.join(vscode.env.appRoot, 'resources', SHIPPED_ENGRAM_FOLDER);
	return fs.existsSync(path.join(folder, engramBinaryName())) ? folder : undefined;
}

/** How the terminal's environment setting is spelled on this platform. */
function terminalEnvKey(): { readonly key: string; readonly separator: string } {
	if (process.platform === 'win32') {
		return { key: 'windows', separator: ';' };
	}
	return { key: process.platform === 'darwin' ? 'osx' : 'linux', separator: ':' };
}

/**
 * Puts the engine on the integrated terminal's PATH, so typing `engram` in there does something.
 *
 * There is no API for an extension to hand a terminal an extra folder, so this is the editor's own
 * setting, written the only safe way: the folder is **prepended** to whatever PATH already is, and
 * `${env:PATH}` is used when the owner never set one — never a bare folder, which would replace
 * the whole PATH with it. The value is read first, so a second activation and a PATH the owner
 * edited by hand are both left alone.
 */
function exposeOnTerminalPath(log: (line: string) => void): void {
	const folder = shippedEngineFolder();
	if (folder === undefined) {
		return;
	}
	const { key, separator } = terminalEnvKey();
	const config = vscode.workspace.getConfiguration('terminal.integrated.env');
	const current = config.get<Record<string, string>>(key) ?? {};
	const pathKey = Object.keys(current).find(name => name.toUpperCase() === 'PATH') ?? 'PATH';
	const value = current[pathKey];
	if (typeof value === 'string' && value.split(separator).includes(folder)) {
		return;
	}
	const base = typeof value === 'string' && value.trim() !== '' ? value : '${env:PATH}';
	void config.update(key, { ...current, [pathKey]: `${folder}${separator}${base}` }, vscode.ConfigurationTarget.Global).then(
		undefined,
		(error: unknown) => log(`memory: the terminal PATH could not be updated — ${error instanceof Error ? error.message : String(error)}`)
	);
}

/** Takes our folder back out of the terminal's PATH, leaving every other entry as it was. */
function hideFromTerminalPath(log: (line: string) => void): void {
	const folder = shippedEngineFolder();
	if (folder === undefined) {
		return;
	}
	const { key, separator } = terminalEnvKey();
	const config = vscode.workspace.getConfiguration('terminal.integrated.env');
	const current = config.get<Record<string, string>>(key) ?? {};
	const pathKey = Object.keys(current).find(name => name.toUpperCase() === 'PATH');
	const value = pathKey === undefined ? undefined : current[pathKey];
	if (pathKey === undefined || typeof value !== 'string') {
		return;
	}
	const parts = value.split(separator);
	const kept = parts.filter(entry => entry !== folder);
	if (kept.length === parts.length) {
		return;
	}
	void config.update(key, { ...current, [pathKey]: kept.join(separator) }, vscode.ConfigurationTarget.Global).then(
		undefined,
		(error: unknown) => log(`memory: the terminal PATH could not be restored — ${error instanceof Error ? error.message : String(error)}`)
	);
}

/**
 * Called once at activation, and again whenever the switch or the binary changes. Never awaited by
 * the caller and never throws: a window that opens without memory is a window, and the owner finds
 * out from the block, not from a dialog.
 */
let memoryStartPromise: Promise<void> = Promise.resolve();

export function awaitMemoryReady(): Promise<void> { return memoryStartPromise; }

export function startMemory(profileDir: string, log: (line: string) => void): void {
	setStartupState('memory', 'starting');
	memoryStartPromise = startMemoryAttempt(profileDir, log, 0);
}

async function startMemoryAttempt(profileDir: string, log: (line: string) => void, attempt: number): Promise<void> {
	try {
		const resumed = await recoverEngineOnStartup(profileDir, userEngineBinary(os.homedir()), () => startMemoryReady(profileDir, log));
		if (resumed) { void vscode.window.showWarningMessage(vscode.l10n.t('We went back to the previous version of {0} because the new one didn\'t work with PiCode.', vscode.l10n.t('Memory engine'))); }
	} catch (error) {
		if (error instanceof RecoveryBusyError && attempt < 120) {
			await new Promise<void>(resolve => setTimeout(resolve, 1000));
			return startMemoryAttempt(profileDir, log, attempt + 1);
		}
		log(`memory: could not resume engine recovery (${String(error)})`);
	}
}

async function startMemoryReady(profileDir: string, log: (line: string) => void): Promise<void> {
	if (!memoryEnabled()) {
		setStartupState('memory', 'off');
		forgetMemory(profileDir, log);
		hideFromTerminalPath(log);
		// With no engine named, gentle-engram finds none of ours and has nothing to open.
		delete process.env['ENGRAM_BIN'];
		log('memory: turned off in the settings');
		return;
	}
	// The memory tools are gentle-engram's, not an MCP server's: an old declaration would offer the
	// model the same memory twice.
	forgetMemory(profileDir, log);
	const io = memoryIo();
	exposeOnTerminalPath(log);
	// gentle-engram runs the engine it is told to — the one this installation carries — so the memory
	// the chat reads is the memory the panel shows. It reads the answer once, when pi loads it, so it
	// is set here, before anything waits.
	const binary = firstEngramBinary(io);
	if (binary !== undefined) {
		process.env['ENGRAM_BIN'] = binary;
		// This window is open and uses the engine: taken before anything may start it, so a window
		// closing at the same moment cannot decide it was the last one.
		memoryDir = path.dirname(binary);
		try {
			takeLease(memoryDir, process.pid);
		} catch (error) {
			log(`memory: this window could not be recorded as using the engine (${error instanceof Error ? error.message : String(error)})`);
		}
	}
	await (async () => {
		const settled = await ensureEngramServer(io, { spawn: spawnDetached });
		log(`memory: ${engramStateLine(settled.state)}`);
		setStartupState('memory', settled.server !== undefined ? 'ready' : 'failed');
		if (settled.server === undefined && settled.state.kind !== 'foreign' && (io.env['ENGRAM_URL'] ?? '').trim() === '' && await pendingEngineRecovery(profileDir)) {
			setTimeout(() => { void restoreMemoryEngine(profileDir, log).catch(error => log(`memory: could not restore the previous engine (${String(error)})`)); }, 0);
		}
	})().catch(error => {
		setStartupState('memory', 'failed');
		log(`memory: ${error instanceof Error ? error.message : String(error)}`);
	});
}

/** The memory program this installation uses, for the cloud sync of the memory. */
export function memoryBinary(): string | undefined {
	return firstEngramBinary(memoryIo());
}
