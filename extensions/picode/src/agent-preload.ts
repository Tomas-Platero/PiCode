/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License. See License.txt
 *--------------------------------------------------------------------------------------------*/

/**
 * Loading pi's extensions without freezing the window.
 *
 * pi translates every TypeScript file of its extensions the first time it meets them, and loads
 * them all in one go on this process's only thread: measured, 8 s on an idle computer and up to
 * 48 s right after Windows starts, with every chat, view and message waiting. So a process apart
 * loads them first (`agent-preload-worker.ts`), which leaves the translations and the files at
 * hand, and then they are loaded here one by one, letting the window breathe in between.
 *
 * It only ever saves time: if any of it fails, pi loads its extensions the way it always does.
 */

import { fork } from 'node:child_process';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';

export interface PreloadRequest {
	/** pi's SDK entry: the process apart has to load the same pi this one will. */
	readonly entry: string;
	readonly agentDir: string;
	readonly cwd: string;
	readonly projectTrusted: boolean;
}

/** The part of pi's extension loader used here (`dist/core/extensions/loader.js`). */
interface ExtensionLoader {
	loadExtensionsCached?(paths: readonly string[], cwd: string): Promise<unknown>;
}

interface PreloadSdk {
	readonly SettingsManager: { create(cwd: string, agentDir: string, options: { projectTrusted: boolean }): unknown };
	readonly DefaultPackageManager: new (options: { cwd: string; agentDir: string; settingsManager: unknown; commandOutput: 'capture' }) => {
		resolve(onMissing: () => Promise<'skip'>): Promise<{ extensions: readonly { readonly path: string; readonly enabled: boolean }[] }>;
	};
}

/** A process apart that takes longer than this is not helping any more. */
const PRELOAD_TIMEOUT_MS = 90_000;

// A real `import()`: TypeScript would turn a plain one into `require`, which cannot load pi (see `piSdk.ts`).
const importModule = new Function('url', 'return import(url)') as (url: string) => Promise<unknown>;

/** What the process apart does: finds the extensions this profile loads, and loads them once. */
export async function preloadExtensions(request: PreloadRequest, load: (url: string) => Promise<unknown> = importModule): Promise<string[]> {
	const sdk = await load(pathToFileURL(request.entry).href) as PreloadSdk;
	const loader = await load(loaderUrl(request.entry)) as ExtensionLoader;
	const { cwd, agentDir } = request;
	const settingsManager = sdk.SettingsManager.create(cwd, agentDir, { projectTrusted: request.projectTrusted });
	const packages = new sdk.DefaultPackageManager({ cwd, agentDir, settingsManager, commandOutput: 'capture' });
	// Nothing is installed from here: a missing package is the window's business.
	const resolved = await packages.resolve(async () => 'skip');
	const paths = resolved.extensions.filter(extension => extension.enabled && path.isAbsolute(extension.path)).map(extension => extension.path);
	await loader.loadExtensionsCached?.(paths, cwd);
	return paths;
}

/**
 * Runs `preloadExtensions` in a process apart and returns the extensions it found, or nothing when
 * it failed or `signal` stopped it: a message waiting for an answer does not wait for this.
 */
export function preloadElsewhere(script: string, request: PreloadRequest, signal: AbortSignal): Promise<readonly string[]> {
	return new Promise(resolve => {
		if (signal.aborted) {
			resolve([]);
			return;
		}
		const child = fork(script, [], {
			execPath: process.execPath,
			execArgv: [],
			env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', PI_CODING_AGENT_DIR: request.agentDir },
			silent: true,
			windowsHide: true,
		});
		child.stdout?.resume();
		child.stderr?.resume();
		const finish = (paths: readonly string[]) => {
			clearTimeout(timer);
			signal.removeEventListener('abort', stop);
			child.kill();
			resolve(paths);
		};
		const stop = () => finish([]);
		const timer = setTimeout(stop, PRELOAD_TIMEOUT_MS);
		signal.addEventListener('abort', stop);
		child.on('message', message => finish(Array.isArray(message) ? message.filter(entry => typeof entry === 'string') : []));
		child.on('exit', stop);
		child.on('error', stop);
		child.send(request, error => {
			if (error) {
				stop();
			}
		});
	});
}

/**
 * Loads the extensions into pi's own cache one at a time. pi then finds them loaded and only
 * registers them, as it does for every chat after the first.
 */
export async function loadOneByOne(entry: string, paths: readonly string[], cwd: string, signal: AbortSignal, load: (url: string) => Promise<unknown> = importModule): Promise<void> {
	if (paths.length === 0) {
		return;
	}
	const loader = await load(loaderUrl(entry)) as ExtensionLoader;
	for (const extension of paths) {
		await new Promise<void>(resolve => setTimeout(resolve, 0));
		if (signal.aborted) {
			return;
		}
		await loader.loadExtensionsCached?.([extension], cwd);
	}
	await new Promise<void>(resolve => setTimeout(resolve, 0));
}

function loaderUrl(entry: string): string {
	return pathToFileURL(path.join(path.dirname(entry), 'core', 'extensions', 'loader.js')).href;
}
