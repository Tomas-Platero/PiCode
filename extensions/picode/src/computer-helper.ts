/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The line to the Windows helper (`computer/helper.ps1`): started on first use, one for the editor,
 * one JSON request and answer per line.
 *
 * No `vscode` import, so `node --test` runs this file directly.
 */

import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import * as path from 'node:path';

/** What the helper said went wrong, with its reason when it gave one (`background-unsupported`, `minimized`…). */
export class ComputerHelperError extends Error {
	readonly code: string | undefined;
	constructor(message: string, code?: string) {
		super(message);
		this.code = code;
	}
}

export interface ComputerHelper {
	request<T = Record<string, unknown>>(op: string, args?: Record<string, unknown>): Promise<T>;
	/** Whether the helper is already running: nothing starts it just to tidy up. */
	readonly running: boolean;
	dispose(): void;
}

const TIMEOUT_MS = 45_000;

export function createComputerHelper(folder: string, stopText: () => string, log: (line: string) => void): ComputerHelper {
	let child: ChildProcessWithoutNullStreams | undefined;
	let next = 0;
	const waiting = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>();

	const end = (reason: string) => {
		child?.kill();
		child = undefined;
		for (const one of waiting.values()) {
			one.reject(new Error(reason));
		}
		waiting.clear();
	};

	const start = () => {
		// Windows' own PowerShell by full path, so nothing on PATH can stand in for it.
		const powershell = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
		const started = spawn(powershell, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'RemoteSigned', '-File', path.join(folder, 'helper.ps1'), '-StopText', stopText()], { windowsHide: true });
		child = started;
		let buffered = '';
		started.stdout.setEncoding('utf8');
		started.stdout.on('data', (chunk: string) => {
			buffered += chunk;
			for (let at = buffered.indexOf('\n'); at >= 0; at = buffered.indexOf('\n')) {
				const line = buffered.slice(0, at).trim();
				buffered = buffered.slice(at + 1);
				try {
					const answer = JSON.parse(line) as { id: number; ok: boolean; error?: string; code?: string };
					const one = waiting.get(answer.id);
					waiting.delete(answer.id);
					if (answer.ok) {
						one?.resolve(answer);
					} else {
						one?.reject(new ComputerHelperError(answer.error ?? 'Windows would not do it.', answer.code));
					}
				} catch {
					log(`computer helper: ${line.slice(0, 200)}`);
				}
			}
		});
		started.stderr.on('data', chunk => log(`computer helper: ${String(chunk).slice(0, 500)}`));
		started.on('error', error => { if (child === started) { end(`The computer helper could not start: ${error.message}`); } });
		started.on('exit', () => { if (child === started) { end('The computer helper stopped.'); } });
		return started;
	};

	return {
		get running() {
			return child !== undefined;
		},
		request: <T>(op: string, args: Record<string, unknown> = {}) => new Promise<T>((resolve, reject) => {
			const running = child ?? start();
			const id = ++next;
			// Typing takes as long as the text is.
			const typing = typeof args.text === 'string' ? args.text.length * 40 : 0;
			const timer = setTimeout(() => end('Windows did not answer in time.'), TIMEOUT_MS + typing);
			waiting.set(id, {
				resolve: value => { clearTimeout(timer); resolve(value as T); },
				reject: error => { clearTimeout(timer); reject(error); },
			});
			running.stdin.write(`${JSON.stringify({ ...args, id, op })}\n`);
		}),
		dispose: () => end('PiCode is closing.'),
	};
}
