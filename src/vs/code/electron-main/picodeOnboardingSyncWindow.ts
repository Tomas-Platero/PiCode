/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved. Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/** A window owned solely by an in-progress setup sync. */
export interface OnboardingSyncWindow {
	waitUntilReady(): Promise<void>;
	close(): Promise<void>;
	readonly signal?: AbortSignal;
}

/** Keeps the owner alive until initialization succeeds and disposes it on every failed start. */
export async function openOnboardingSyncWindow(create: () => Promise<OnboardingSyncWindow>, options: { signal?: AbortSignal; timeoutMs?: number } = {}): Promise<{ dispose(): Promise<void>; signal: AbortSignal }> {
	let window: OnboardingSyncWindow | undefined;
	let disposing: Promise<void> | undefined;
	let stopped = false;
	const dispose = (): Promise<void> => {
		stopped = true;
		return window ? disposing ??= window.close() : Promise.resolve();
	};
	let timer: ReturnType<typeof setTimeout> | undefined;
	let abort: (() => void) | undefined;
	let crashed: (() => void) | undefined;
	const ready = (async () => {
		window = await create();
		if (stopped) { await dispose(); throw new Error('Sync window cancelled'); }
		await Promise.race([
			window.waitUntilReady(),
			new Promise<never>((_, reject) => {
				crashed = () => reject(new Error('Sync window closed'));
				if (window?.signal?.aborted) { crashed(); } else { window?.signal?.addEventListener('abort', crashed, { once: true }); }
			}),
		]);
		return window;
	})();
	try {
		const result = await Promise.race([
			ready,
			new Promise<never>((_, reject) => {
				abort = () => reject(new Error('Sync window cancelled'));
				if (options.signal?.aborted) { abort(); } else { options.signal?.addEventListener('abort', abort, { once: true }); }
				timer = setTimeout(() => reject(new Error('Sync window timed out')), options.timeoutMs ?? 30000);
			}),
		]);
		return { dispose, signal: result.signal ?? new AbortController().signal };
	} catch (error) {
		await dispose();
		throw error;
	} finally {
		if (timer !== undefined) { clearTimeout(timer); }
		if (abort !== undefined) { options.signal?.removeEventListener('abort', abort); }
		if (crashed !== undefined) { window?.signal?.removeEventListener('abort', crashed); }
	}
}
