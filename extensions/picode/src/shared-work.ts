/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/** Later than this, something may have changed since the work began, so it is done again. */
const TOGETHER_MS = 250;

/** Whoever asks for the same work at the same moment gets one piece of work between them. */
export function sharedWork<T>(now: () => number = Date.now): (key: string, work: () => Promise<T>) => Promise<T> {
	const running = new Map<string, { readonly at: number; readonly work: Promise<T> }>();
	return (key, work) => {
		const current = running.get(key);
		if (current !== undefined && now() - current.at < TOGETHER_MS) {
			return current.work;
		}
		const started = { at: now(), work: work().finally(() => { if (running.get(key) === started) { running.delete(key); } }) };
		running.set(key, started);
		return started.work;
	};
}
