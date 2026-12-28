/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/*
 * The folders a portable update is staged in: `<app>.update`, or `<app>.update-<timestamp>` when
 * that one cannot be emptied. Only `node:`-style erasable TypeScript here, so `node --test` can run it.
 */

/** The filesystem calls this file needs. In the editor they come from `original-fs`: see `removeStagedFolder`. */
export interface IStagingFs {
	readdir(dir: string, options: { withFileTypes: true }): Promise<readonly { name: string; isDirectory(): boolean }[]>;
	rm(target: string, options: { recursive: true; force: true; maxRetries: number }): Promise<void>;
}

/**
 * Deletes a staged copy of the app. `fs` must be the `original-fs` one: Electron's own `fs` takes the
 * `node_modules.asar` inside for a folder and always fails with EBUSY, which left every copy behind
 * and made the small update impossible. The editor's `fs` import is only redirected to `original-fs`
 * for modules loaded after startup, and the main process is one bundle resolved before that.
 */
export async function removeStagedFolder(dir: string, fs: IStagingFs): Promise<void> {
	await fs.rm(dir, { recursive: true, force: true, maxRetries: 3 });
}

/** Whether `name` is a folder an update of the app folder `appName` was staged in. */
export function isStagedFolderName(name: string, appName: string): boolean {
	const prefix = `${appName}.update`;
	return name.startsWith(prefix) && /^(?:-\d{13})?$/.test(name.slice(prefix.length));
}

/**
 * Deletes the staged copies earlier updates left beside the app and answers their names. Call it only
 * while this process has nothing staged. One that cannot be deleted is reported and skipped. `<app>.old`
 * and `<app>.bad` are never touched: they can still hold the person's profile.
 */
export async function removeLeftoverStagings(parentDir: string, appName: string, fs: IStagingFs, onError: (name: string, error: unknown) => void): Promise<string[]> {
	const removed: string[] = [];
	for (const entry of await fs.readdir(parentDir, { withFileTypes: true })) {
		if (!entry.isDirectory() || !isStagedFolderName(entry.name, appName)) {
			continue;
		}
		try {
			await removeStagedFolder(`${parentDir}/${entry.name}`, fs);
			removed.push(entry.name);
		} catch (error) {
			onError(entry.name, error);
		}
	}
	return removed;
}
