/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { JsonlSplitter, serializeRecord } from './jsonl.js';
import { unref } from './unref.js';
import { isObject, type JsonObject } from './protocol.js';

export interface PiLaunchSpec {
	command: string;
	args: string[];
	cwd?: string;
	/** Extra environment for the child, on top of this process's own. */
	env?: Record<string, string>;
}

export interface PiProcessHandlers {
	/** Every stdout record that is not the response to a `request()`. */
	onRecord(record: JsonObject): void;
	onExit(code: number | null): void;
	onStderr?(text: string): void;
}

interface Pending {
	resolve(response: JsonObject): void;
	reject(error: Error): void;
	timer: ReturnType<typeof setTimeout>;
}

/** One `pi --mode rpc` child process speaking strict JSONL. */
export class PiProcess {
	private readonly spec: PiLaunchSpec;
	private readonly handlers: PiProcessHandlers;
	private child: ChildProcessWithoutNullStreams | undefined;
	private readonly pending = new Map<string, Pending>();
	private nextId = 1;
	private exited = false;

	constructor(spec: PiLaunchSpec, handlers: PiProcessHandlers) {
		this.spec = spec;
		this.handlers = handlers;
	}

	get isRunning(): boolean {
		return this.child !== undefined && !this.exited;
	}

	start(): void {
		if (this.child) throw new Error('already started');
		const child = spawn(this.spec.command, this.spec.args, {
			cwd: this.spec.cwd,
			env: this.spec.env ? { ...process.env, ...this.spec.env } : process.env,
			shell: false,
			stdio: ['pipe', 'pipe', 'pipe'],
			windowsHide: true,
		});
		this.child = child;

		const splitter = new JsonlSplitter();
		child.stdout.setEncoding('utf8');
		const handleLine = (line: string) => {
			let record: unknown;
			try {
				record = JSON.parse(line);
			} catch {
				this.handlers.onStderr?.(`[non-JSON stdout] ${line.slice(0, 200)}\n`);
				return;
			}
			if (!isObject(record)) return;
			if (record.type === 'response' && typeof record.id === 'string') {
				const entry = this.pending.get(record.id);
				if (entry) {
					clearTimeout(entry.timer);
					this.pending.delete(record.id);
					entry.resolve(record);
					return;
				}
			}
			this.handlers.onRecord(record);
		};
		child.stdout.on('data', (chunk: string) => splitter.push(chunk).forEach(handleLine));
		child.stdout.on('end', () => splitter.flush().forEach(handleLine));

		child.stderr.setEncoding('utf8');
		child.stderr.on('data', (text: string) => this.handlers.onStderr?.(text));

		// stdin errors (EPIPE after the child died) are reported through `exit`.
		child.stdin.on('error', () => {});
		child.on('error', (error) => {
			this.handlers.onStderr?.(`[spawn error] ${error.message}\n`);
			this.finish(null);
		});
		child.on('close', (code) => this.finish(code));
	}

	/** Send a pi command and resolve with its `response` record (success or not). */
	request(command: JsonObject, timeoutMs = 30_000): Promise<JsonObject> {
		return new Promise((resolve, reject) => {
			if (!this.isRunning) return reject(new Error('pi process is not running'));
			const id = `b${this.nextId++}`;
			const timer = setTimeout(() => {
				this.pending.delete(id);
				reject(new Error(`pi did not answer ${String(command.type)} within ${timeoutMs} ms`));
			}, timeoutMs);
			this.pending.set(id, { resolve, reject, timer });
			this.child!.stdin.write(serializeRecord({ ...command, id }));
		});
	}

	/** Fire-and-forget write (used for `extension_ui_response`, which has no response). */
	write(record: JsonObject): void {
		if (!this.isRunning) throw new Error('pi process is not running');
		this.child!.stdin.write(serializeRecord(record));
	}

	/** Orderly shutdown: close stdin, then force-kill if pi lingers. */
	stop(graceMs = 5_000): void {
		if (!this.child || this.exited) return;
		this.child.stdin.end();
		const killer = setTimeout(() => this.child?.kill(), graceMs);
		unref(killer);
	}

	private finish(code: number | null): void {
		if (this.exited) return;
		this.exited = true;
		for (const [id, entry] of this.pending) {
			clearTimeout(entry.timer);
			entry.reject(new Error('pi process exited'));
			this.pending.delete(id);
		}
		this.handlers.onExit(code);
	}
}
