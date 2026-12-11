/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The files the AI changed that nobody has looked at yet. A file leaves the list when it is
 * opened. No `vscode` import: the editor hands in where the list is kept.
 */

export interface UnreadEntry {
	readonly file: string;
	/** The stored copy from before the first change nobody saw; `null` for a new file. */
	readonly before: string | null;
	/** The latest request that changed it, in the person's words. */
	readonly label: string;
	readonly at: number;
}

export interface UnreadStore {
	load(): unknown;
	save(entries: readonly UnreadEntry[]): void;
}

const MAX_ENTRIES = 300;

function isEntry(value: unknown): value is UnreadEntry {
	const entry = value as Partial<UnreadEntry> | null;
	return typeof entry === 'object' && entry !== null && typeof entry.file === 'string' && typeof entry.label === 'string'
		&& typeof entry.at === 'number' && (entry.before === null || typeof entry.before === 'string');
}

/** Windows treats two spellings of a path that differ in case as the same file. */
function key(file: string): string {
	return process.platform === 'win32' ? file.toLowerCase() : file;
}

export class UnreadChanges {
	private readonly entries = new Map<string, UnreadEntry>();
	private readonly store: UnreadStore;
	private readonly limit: number;

	constructor(store: UnreadStore, limit: number = MAX_ENTRIES) {
		this.store = store;
		this.limit = limit;
		const saved = store.load();
		for (const entry of Array.isArray(saved) ? saved.filter(isEntry) : []) {
			this.entries.set(key(entry.file), entry);
		}
	}

	add(changes: ReadonlyArray<{ readonly file: string; readonly before: string | null }>, label: string, at: number): void {
		for (const change of changes) {
			const earlier = this.entries.get(key(change.file));
			this.entries.delete(key(change.file));
			this.entries.set(key(change.file), { file: change.file, before: earlier === undefined ? change.before : earlier.before, label, at });
		}
		while (this.entries.size > this.limit) {
			this.entries.delete(this.entries.keys().next().value!);
		}
		this.save();
	}

	has(file: string): boolean {
		return this.entries.has(key(file));
	}

	get(file: string): UnreadEntry | undefined {
		return this.entries.get(key(file));
	}

	/** Marks one file as seen; `false` when it was not waiting. */
	read(file: string): boolean {
		const removed = this.entries.delete(key(file));
		if (removed) {
			this.save();
		}
		return removed;
	}

	readAll(): void {
		this.entries.clear();
		this.save();
	}

	/** Newest first. */
	list(): UnreadEntry[] {
		return [...this.entries.values()].reverse();
	}

	private save(): void {
		this.store.save([...this.entries.values()]);
	}
}
