/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License. See License.txt
 *--------------------------------------------------------------------------------------------*/

/**
 * Preparing the agent before the first message. Loading it is most of what that message waits
 * for, so the window does it on its own shortly after opening.
 */

export interface Warmup {
	/** Starts the work after `delayMs`; later calls do nothing. */
	schedule(delayMs: number): void;
	/** For a message that needs the agent now: waits for a running preparation, cancels a pending one. */
	settled(): Promise<void>;
	/** Resolves once it has run or been cancelled; asking never changes anything. */
	finished(): Promise<void>;
	dispose(): void;
}

/** `work` gets a signal that fires when a message starts waiting for it: whatever only saves time stops there. */
export function createWarmup(work: (waitedFor: AbortSignal) => Promise<void>, log: (line: string) => void): Warmup {
	const waitedFor = new AbortController();
	let scheduled = false;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let running: Promise<void> | undefined;
	let done!: () => void;
	const finished = new Promise<void>(resolve => { done = resolve; });
	const cancel = () => {
		if (timer !== undefined) {
			clearTimeout(timer);
			timer = undefined;
			done();
		}
	};
	return {
		schedule(delayMs) {
			if (scheduled) {
				return;
			}
			scheduled = true;
			timer = setTimeout(() => {
				timer = undefined;
				running = work(waitedFor.signal).catch((error: unknown) =>
					log(`the agent could not be prepared in advance: ${error instanceof Error ? error.message : String(error)}`)).finally(done);
			}, delayMs);
		},
		settled() {
			scheduled = true;
			cancel();
			waitedFor.abort();
			return running ?? Promise.resolve();
		},
		finished: () => finished,
		dispose: cancel,
	};
}

export interface PrepareFacts {
	readonly key: string;
	readonly hasSession: boolean;
	readonly hasTranscript: boolean;
	readonly hasTask: boolean;
	readonly wantsWorktree: boolean;
	readonly asksName: boolean;
	readonly recoveryPending: boolean;
}

/** Only a brand-new chat, with nothing to ask or restore, has its session built before the message. */
export function canPrepareSession(facts: PrepareFacts): boolean {
	return !facts.key.startsWith('pi:') && !facts.hasSession && !facts.hasTranscript && !facts.hasTask
		&& !facts.wantsWorktree && !facts.asksName && !facts.recoveryPending;
}
