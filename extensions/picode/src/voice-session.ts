/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/**
 * The editor's side of a dictation: start listening, stop, get the words.
 *
 * The listening itself happens in a child process (`voice-worker.ts`). This keeps that process
 * alive between dictations — loading the model takes seconds — and lets it go after a quiet
 * while, since it holds ~800 MB. A worker that dies is not an error to carry around: the next
 * dictation starts a fresh one.
 */

import { l10n } from './l10n.ts';
import type { Microphone } from './voice-microphone.ts';

export interface WorkerChannel {
	send(message: Record<string, unknown>): void;
	onMessage(listener: (message: Record<string, unknown>) => void): void;
	onExit(listener: () => void): void;
	kill(): void;
}

/** What a dictation reports while it runs: the phrase so far, a finished phrase, how loud it is, or the end at the time limit. */
export type SessionEvent =
	| { readonly kind: 'partial'; readonly text: string }
	| { readonly kind: 'final'; readonly text: string }
	| { readonly kind: 'level'; readonly value: number }
	| { readonly kind: 'limit' };

export type SessionState = 'idle' | 'loading' | 'listening' | 'stopping';

interface Waiter {
	readonly accept: Set<string>;
	readonly resolve: (message: Record<string, unknown>) => void;
	readonly reject: (error: Error) => void;
}

/** What the person reads when the listening process reports a failure it has a name for. */
function failureText(message: Record<string, unknown>): string {
	switch (message['code']) {
		case 'no-microphone': return l10n.t('No microphone was found.');
		case 'microphone-missing': return l10n.t('The microphone you chose is not connected. Connect it, or choose another in Settings › Chat › Dictation.');
		default: return String(message['message'] ?? l10n.t('Dictation failed.'));
	}
}

/** Asks a listening process of its own which microphones are connected, without loading the speech model. */
export function readMicrophones(spawn: () => WorkerChannel, dir: string, timeoutMs: number = 10_000): Promise<Microphone[]> {
	return new Promise(resolve => {
		const worker = spawn();
		const finish = (list: Microphone[]) => {
			clearTimeout(timer);
			resolve(list);
			worker.kill();
		};
		const timer = setTimeout(() => finish([]), timeoutMs);
		worker.onMessage(message => finish(message['type'] === 'microphones' ? message['list'] as Microphone[] : []));
		worker.onExit(() => finish([]));
		worker.send({ type: 'microphones', dir });
	});
}

export class VoiceSession {
	private worker: WorkerChannel | undefined;
	private loaded = false;
	/** The words the loaded engine leans towards; they are part of how it loads. */
	private loadedWords = '';
	private current: SessionState = 'idle';
	private waiter: Waiter | undefined;
	private idleTimer: ReturnType<typeof setTimeout> | undefined;
	private readonly spawn: () => WorkerChannel;
	private readonly dir: string;
	private readonly listener: (event: SessionEvent) => void;
	private readonly idleMs: number;
	/** A folder with the person's own model and the language to listen for, read each time the engine loads. */
	customModel: () => { readonly folder: string; readonly language: string } | undefined = () => undefined;
	/** The person's own words, read each time a dictation starts: when they changed, the engine loads again. */
	words: () => readonly string[] = () => [];
	/** The chosen microphone, read each time a dictation starts; empty is the system's. */
	microphone: () => string = () => '';

	/** `listener` hears every phrase as it is spoken and, at the time limit, `limit` (the session then stops itself). */
	constructor(spawn: () => WorkerChannel, dir: string, listener: (event: SessionEvent) => void, idleMs: number = 5 * 60_000) {
		this.spawn = spawn;
		this.dir = dir;
		this.listener = listener;
		this.idleMs = idleMs;
	}

	get state(): SessionState {
		return this.current;
	}

	/** Starts listening. Rejects with words the owner can read, and leaves the session idle. */
	async start(): Promise<void> {
		if (this.current === 'listening' || this.current === 'loading' || this.current === 'stopping') {
			throw new Error(l10n.t('Dictation is already running.'));
		}
		this.clearIdle();
		const custom = this.customModel();
		// Only PiCode's own model can lean towards words.
		const words = custom === undefined ? this.words() : [];
		if (this.loaded && this.loadedWords !== words.join('\n')) {
			this.drop(new Error(l10n.t('Dictation was closed.')));
		}
		this.current = 'loading';
		try {
			const worker = this.ensureWorker();
			if (!this.loaded) {
				const ready = this.wait(['ready']);
				worker.send({ type: 'init', dir: this.dir, ...(words.length === 0 ? {} : { words }), ...(custom === undefined ? {} : { customModel: custom.folder, language: custom.language }) });
				await ready;
				this.loaded = true;
				this.loadedWords = words.join('\n');
			}
			const listening = this.wait(['listening']);
			const microphone = this.microphone();
			worker.send({ type: 'start', ...(microphone === '' ? {} : { microphone }) });
			await listening;
			this.current = 'listening';
		} catch (err) {
			this.current = 'idle';
			this.armIdle();
			throw err;
		}
	}

	/** Stops listening. The phrase still open is offered as final before this resolves. */
	async stop(): Promise<void> {
		if (this.current !== 'listening' || this.worker === undefined) {
			return;
		}
		this.current = 'stopping';
		try {
			const stopped = this.wait(['stopped']);
			this.worker.send({ type: 'stop' });
			await stopped;
		} finally {
			this.current = 'idle';
			this.armIdle();
		}
	}

	/** Lets go of the worker and the memory it holds. */
	dispose(): void {
		this.clearIdle();
		this.drop(new Error(l10n.t('Dictation was closed.')));
	}

	private ensureWorker(): WorkerChannel {
		if (this.worker !== undefined) {
			return this.worker;
		}
		const worker = this.spawn();
		this.worker = worker;
		this.loaded = false;
		worker.onMessage(message => this.receive(worker, message));
		worker.onExit(() => {
			if (this.worker === worker) {
				this.drop(new Error(l10n.t('The speech engine stopped unexpectedly.')));
			}
		});
		return worker;
	}

	private receive(worker: WorkerChannel, message: Record<string, unknown>): void {
		if (this.worker !== worker) {
			return;
		}
		const type = String(message['type']);
		if (type === 'partial' || type === 'final') {
			this.listener({ kind: type, text: String(message['text'] ?? '') });
			return;
		}
		if (type === 'level') {
			this.listener({ kind: 'level', value: Number(message['value']) || 0 });
			return;
		}
		if (type === 'limit') {
			this.listener({ kind: 'limit' });
			void this.stop().catch(() => undefined);
			return;
		}
		const waiter = this.waiter;
		if (waiter === undefined) {
			return;
		}
		if (type === 'error') {
			this.waiter = undefined;
			waiter.reject(new Error(failureText(message)));
		} else if (waiter.accept.has(type)) {
			this.waiter = undefined;
			waiter.resolve(message);
		}
	}

	private wait(types: readonly string[]): Promise<Record<string, unknown>> {
		return new Promise((resolve, reject) => {
			this.waiter = { accept: new Set(types), resolve, reject };
		});
	}

	private drop(reason: Error): void {
		const worker = this.worker;
		this.worker = undefined;
		this.loaded = false;
		this.current = 'idle';
		const waiter = this.waiter;
		this.waiter = undefined;
		waiter?.reject(reason);
		worker?.kill();
	}

	private armIdle(): void {
		this.clearIdle();
		this.idleTimer = setTimeout(() => { if (this.current === 'idle') { this.drop(new Error(l10n.t('Dictation went idle.'))); } }, this.idleMs);
		this.idleTimer.unref?.();
	}

	private clearIdle(): void {
		if (this.idleTimer !== undefined) {
			clearTimeout(this.idleTimer);
			this.idleTimer = undefined;
		}
	}
}
