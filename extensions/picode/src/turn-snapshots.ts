/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/**
 * The time machine: how the project looked before and after each request, so any of it can be
 * put back — including what a shell command deleted, and after a restart.
 *
 * The copies live in PiCode's own storage, never in the project and never in its `.git`. Each
 * distinct content is stored once, compressed, under its hash; a turn only records which files
 * changed and between which two contents. Files `.gitignore` names, files above the size limit
 * and anything outside the project folder are not covered.
 *
 * The rule when putting things back is the same one the chat's undo always had: a file is only
 * touched while it still reads exactly as the turn left it, so nobody's later work is lost.
 *
 * No `vscode` import: the editor hands in the storage folder and the way to list files.
 */

import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';

const compress = promisify(gzip);
const decompress = promisify(gunzip);

/** The project's files, relative and `/`-separated; `undefined` when there are too many to copy. */
export type ListFiles = (root: string) => Promise<readonly string[] | undefined>;

export interface TimeMachineOptions {
	readonly storeDir: string;
	readonly listFiles: ListFiles;
	readonly maxFileBytes?: number;
	readonly maxFiles?: number;
	readonly maxTurns?: number;
	readonly maxAgeMs?: number;
	readonly now?: () => number;
}

export interface FileChange {
	readonly path: string;
	/** The content's hash before the turn; `null` when the file did not exist. */
	readonly before: string | null;
	/** The content's hash after the turn; `null` when the turn deleted the file. */
	readonly after: string | null;
}

export interface TurnRecord {
	readonly id: string;
	readonly root: string;
	/** What was asked, in the person's words. */
	readonly label: string;
	readonly createdAt: number;
	readonly changes: readonly FileChange[];
}

export interface RestoreResult {
	readonly restored: number;
	readonly removed: number;
	/** Files left as they are because they changed since. */
	readonly kept: readonly string[];
}

export interface EndOptions {
	/** Files the person saved while the turn ran: their work, not the turn's. */
	readonly savedByPerson?: readonly string[];
	/** Files the turn's own tools wrote. With two turns at once, only these can be told apart. */
	readonly writtenByTools?: readonly string[];
}

export interface OpenTurn {
	/** Records what changed; `undefined` when nothing did. */
	end(options?: EndOptions): Promise<TurnRecord | undefined>;
}

/** Size, modification time and change time: while all three match, the file was not rewritten. */
type IndexEntry = readonly [size: number, mtimeMs: number, ctimeMs: number, hash: string];
type Manifest = Map<string, string>;

const DEFAULT_MAX_FILE_BYTES = 2 * 1024 * 1024;
const DEFAULT_MAX_FILES = 40_000;
const DEFAULT_MAX_TURNS = 100;
const DEFAULT_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const PARALLEL_READS = 32;
const IGNORE_FILES = new Set(['.gitignore', '.ignore', '.rgignore']);

interface Running {
	readonly before: Manifest;
	/** Set when another turn ran in the same folder at the same time. */
	shared: boolean;
}

export class TimeMachine {
	private readonly running = new Map<string, Set<Running>>();
	private lastStamp = 0;
	/** Scans and cleanups run one at a time: they share the index and the stored copies. */
	private queue: Promise<unknown> = Promise.resolve();

	private readonly options: TimeMachineOptions;

	constructor(options: TimeMachineOptions) {
		this.options = options;
	}

	/** Copies the project before a turn. `undefined` when the project is too big to copy. */
	async begin(root: string, label: string): Promise<OpenTurn | undefined> {
		const before = await this.serially(() => this.scan(root));
		if (before === undefined) {
			return undefined;
		}
		const key = path.resolve(root);
		const others = this.running.get(key) ?? new Set<Running>();
		this.running.set(key, others);
		const turn: Running = { before, shared: others.size > 0 };
		for (const other of others) {
			other.shared = true;
		}
		others.add(turn);
		let ended = false;
		return {
			end: async (options: EndOptions = {}) => {
				if (ended) {
					return undefined;
				}
				ended = true;
				try {
					return await this.serially(() => this.record(root, label, turn, options));
				} finally {
					others.delete(turn);
				}
			},
		};
	}

	/** The recorded turns of a project, newest first. */
	async turns(root: string): Promise<readonly TurnRecord[]> {
		const key = path.resolve(root);
		return (await this.allTurns()).filter(turn => path.resolve(turn.root) === key);
	}

	async turn(id: string): Promise<TurnRecord | undefined> {
		return (await this.allTurns()).find(turn => turn.id === id);
	}

	/** A stored copy, by the hash a change names; `undefined` once it was cleared away. */
	async content(hash: string): Promise<Buffer | undefined> {
		if (!/^[0-9a-f]{40}$/.test(hash)) {
			return undefined;
		}
		return fs.promises.readFile(this.objectPath(hash)).then(data => decompress(data), () => undefined);
	}

	/** Puts back what one turn changed. */
	async undo(id: string): Promise<RestoreResult> {
		const record = await this.turn(id);
		if (record === undefined) {
			return { restored: 0, removed: 0, kept: [] };
		}
		const result = await this.apply(record.root, record.changes.map(change => ({ path: change.path, expected: change.after, target: change.before })));
		await this.forget([record]);
		return result;
	}

	/** The files going back to before a turn would touch. */
	async preview(id: string): Promise<readonly string[]> {
		return (await this.since(id)).steps.map(step => step.path);
	}

	/** Goes back to how the project was before a turn: that one and every later one. */
	async rewind(id: string): Promise<RestoreResult> {
		const { root, records, steps } = await this.since(id);
		if (root === undefined) {
			return { restored: 0, removed: 0, kept: [] };
		}
		const result = await this.apply(root, steps);
		await this.forget(records);
		return result;
	}

	private async since(id: string): Promise<{ root?: string; records: TurnRecord[]; steps: Step[] }> {
		const target = await this.turn(id);
		if (target === undefined) {
			return { records: [], steps: [] };
		}
		const history = await this.turns(target.root);
		const records = history.slice(0, history.findIndex(turn => turn.id === id) + 1);
		const steps = new Map<string, Step & { closed?: boolean }>();
		// Newest first, each older turn pushes the destination further back. The chain breaks when
		// the person edited the file between two turns: their version is as far back as it goes.
		for (const record of records) {
			for (const change of record.changes) {
				const step = steps.get(change.path);
				if (step === undefined) {
					steps.set(change.path, { path: change.path, expected: change.after, target: change.before });
				} else if (!step.closed) {
					if (change.after === step.target) {
						step.target = change.before;
					} else {
						step.closed = true;
					}
				}
			}
		}
		return { root: target.root, records, steps: [...steps.values()] };
	}

	private async apply(root: string, steps: readonly Step[]): Promise<RestoreResult> {
		let restored = 0;
		let removed = 0;
		const kept: string[] = [];
		for (const step of steps) {
			const file = path.join(root, step.path);
			try {
				const current = await fs.promises.readFile(file).then(hashOf, (error: NodeJS.ErrnoException) => {
					if (error.code === 'ENOENT') {
						return null;
					}
					throw error;
				});
				if (current === step.target) {
					continue;
				}
				if (current !== step.expected) {
					kept.push(file);
				} else if (step.target === null) {
					await fs.promises.rm(file, { force: true });
					removed++;
				} else {
					const content = await decompress(await fs.promises.readFile(this.objectPath(step.target)));
					await fs.promises.mkdir(path.dirname(file), { recursive: true });
					await fs.promises.writeFile(file, content);
					restored++;
				}
			} catch {
				kept.push(file);
			}
		}
		return { restored, removed, kept };
	}

	private async record(root: string, label: string, turn: Running, options: EndOptions): Promise<TurnRecord | undefined> {
		const after = await this.scan(root);
		if (after === undefined) {
			return undefined;
		}
		const relative = (files: readonly string[] = []) => new Set(files.map(file => comparable(path.relative(root, file).split(path.sep).join('/'))));
		const savedByPerson = relative(options.savedByPerson);
		const writtenByTools = relative(options.writtenByTools);

		const changes: FileChange[] = [];
		for (const name of new Set([...turn.before.keys(), ...after.keys()])) {
			const before = turn.before.get(name) ?? null;
			const now = after.get(name) ?? null;
			if (before === now) {
				continue;
			}
			const byTools = writtenByTools.has(comparable(name));
			if ((turn.shared && !byTools) || (savedByPerson.has(comparable(name)) && !byTools)) {
				continue;
			}
			// Gone from the list but still on disk: it became ignored or too big, nobody deleted it.
			if (now === null && fs.existsSync(path.join(root, name))) {
				continue;
			}
			changes.push({ path: name, before, after: now });
		}

		// When what is ignored changed, a file that "appears" may have been there all along. Calling
		// it new would let undo delete it.
		const ignoreChanged = changes.some(change => IGNORE_FILES.has(path.posix.basename(change.path)));
		const trusted = ignoreChanged
			? changes.filter(change => change.before !== null || writtenByTools.has(comparable(change.path)))
			: changes;
		if (trusted.length === 0) {
			return undefined;
		}

		this.lastStamp = Math.max(this.now(), this.lastStamp + 1);
		const record: TurnRecord = {
			id: `${this.lastStamp.toString(36).padStart(10, '0')}-${randomBytes(3).toString('hex')}`,
			root,
			label,
			createdAt: this.lastStamp,
			changes: trusted,
		};
		await writeAtomically(path.join(this.options.storeDir, 'turns', `${record.id}.json`), JSON.stringify(record));
		await this.prune();
		return record;
	}

	/** Reads the project, storing every content not stored yet. */
	private async scan(root: string): Promise<Manifest | undefined> {
		const files = await this.options.listFiles(root);
		if (files === undefined || files.length > (this.options.maxFiles ?? DEFAULT_MAX_FILES)) {
			return undefined;
		}
		const indexFile = path.join(this.options.storeDir, 'index', `${hashOf(Buffer.from(comparable(path.resolve(root))))}.json`);
		const known = new Map<string, IndexEntry>(Object.entries(await readJson<Record<string, IndexEntry>>(indexFile) ?? {}));
		const index: Record<string, IndexEntry> = {};
		const manifest: Manifest = new Map();
		const limit = this.options.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES;

		await inParallel(files, async name => {
			try {
				const file = path.join(root, name);
				const stat = await fs.promises.lstat(file);
				if (!stat.isFile() || stat.size > limit) {
					return;
				}
				const entry = known.get(name);
				let hash: string;
				if (entry && entry[0] === stat.size && entry[1] === stat.mtimeMs && entry[2] === stat.ctimeMs) {
					hash = entry[3];
				} else {
					const content = await fs.promises.readFile(file);
					hash = hashOf(content);
					await this.store(hash, content);
				}
				index[name] = [stat.size, stat.mtimeMs, stat.ctimeMs, hash];
				manifest.set(name, hash);
			} catch {
				// Locked or gone while listing: that file is not covered this time.
			}
		});

		await writeAtomically(indexFile, JSON.stringify(index));
		return manifest;
	}

	private objectPath(hash: string): string {
		return path.join(this.options.storeDir, 'objects', hash.slice(0, 2), `${hash.slice(2)}.gz`);
	}

	private async store(hash: string, content: Buffer): Promise<void> {
		const file = this.objectPath(hash);
		if (!fs.existsSync(file)) {
			await writeAtomically(file, await compress(content, { level: 1 }));
		}
	}

	private async allTurns(): Promise<TurnRecord[]> {
		const folder = path.join(this.options.storeDir, 'turns');
		const names = await fs.promises.readdir(folder).catch(() => []);
		const records = await Promise.all(names.filter(name => name.endsWith('.json')).map(name => readJson<TurnRecord>(path.join(folder, name))));
		return records.filter((record): record is TurnRecord => record !== undefined).sort((a, b) => b.createdAt - a.createdAt);
	}

	private async forget(records: readonly TurnRecord[]): Promise<void> {
		await Promise.all(records.map(record => fs.promises.rm(path.join(this.options.storeDir, 'turns', `${record.id}.json`), { force: true })));
	}

	/** Drops turns beyond the limits, then the copies nothing refers to any more. */
	private async prune(): Promise<void> {
		const oldest = this.now() - (this.options.maxAgeMs ?? DEFAULT_MAX_AGE_MS);
		const maxTurns = this.options.maxTurns ?? DEFAULT_MAX_TURNS;
		const all = await this.allTurns();
		const dropped = all.filter((turn, position) => position >= maxTurns || turn.createdAt < oldest);
		if (dropped.length === 0) {
			return;
		}
		await this.forget(dropped);

		const used = new Set<string>();
		for (const turn of all.filter(turn => !dropped.includes(turn))) {
			for (const change of turn.changes) {
				if (change.before) { used.add(change.before); }
				if (change.after) { used.add(change.after); }
			}
		}
		for (const turns of this.running.values()) {
			for (const turn of turns) {
				turn.before.forEach(hash => used.add(hash));
			}
		}
		const indexes = path.join(this.options.storeDir, 'index');
		for (const name of await fs.promises.readdir(indexes).catch(() => [])) {
			Object.values(await readJson<Record<string, IndexEntry>>(path.join(indexes, name)) ?? {}).forEach(entry => used.add(entry[3]));
		}
		const objects = path.join(this.options.storeDir, 'objects');
		for (const prefix of await fs.promises.readdir(objects).catch(() => [])) {
			for (const name of await fs.promises.readdir(path.join(objects, prefix))) {
				if (!used.has(prefix + name.replace(/\.gz$/, ''))) {
					await fs.promises.rm(path.join(objects, prefix, name), { force: true });
				}
			}
		}
	}

	private now(): number {
		return this.options.now?.() ?? Date.now();
	}

	private serially<T>(work: () => Promise<T>): Promise<T> {
		const next = this.queue.then(work, work);
		this.queue = next.catch(() => undefined);
		return next;
	}
}

interface Step {
	readonly path: string;
	readonly expected: string | null;
	target: string | null;
}

/** Lists a project with ripgrep, which honours `.gitignore` with or without a repository. */
export function ripgrepFiles(rgPath: string, maxFiles: number = DEFAULT_MAX_FILES): ListFiles {
	return root => new Promise((resolve, reject) => {
		const child = spawn(rgPath, ['--files', '--hidden', '--no-require-git', '--null', '-g', '!.git', '-g', '!node_modules'], { cwd: root, windowsHide: true });
		const files: string[] = [];
		let rest = '';
		let tooMany = false;
		child.stdout.setEncoding('utf8');
		child.stdout.on('data', (chunk: string) => {
			const parts = (rest + chunk).split('\0');
			rest = parts.pop() ?? '';
			for (const part of parts) {
				files.push(part.split(path.sep).join('/'));
			}
			if (files.length > maxFiles) {
				tooMany = true;
				child.kill();
			}
		});
		child.stderr.resume();
		child.on('error', reject);
		// Exit code 1 is "no files"; 2 is "some could not be read", and the rest are still listed.
		child.on('close', () => resolve(tooMany ? undefined : files));
	});
}

function hashOf(content: Buffer): string {
	return createHash('sha1').update(content).digest('hex');
}

/** Windows treats two spellings of a path that differ in case as the same file. */
function comparable(file: string): string {
	return process.platform === 'win32' ? file.toLowerCase() : file;
}

async function readJson<T>(file: string): Promise<T | undefined> {
	try {
		return JSON.parse(await fs.promises.readFile(file, 'utf8')) as T;
	} catch {
		return undefined;
	}
}

/** Written aside and renamed into place, so a crash never leaves half a file. */
async function writeAtomically(file: string, content: string | Buffer): Promise<void> {
	await fs.promises.mkdir(path.dirname(file), { recursive: true });
	const temporary = `${file}.${randomBytes(4).toString('hex')}.tmp`;
	await fs.promises.writeFile(temporary, content);
	try {
		await fs.promises.rename(temporary, file);
	} catch (error) {
		await fs.promises.rm(temporary, { force: true });
		// Two files with the same content race for the same copy: the one that got there is as good.
		if (!fs.existsSync(file)) {
			throw error;
		}
	}
}

async function inParallel<T>(items: readonly T[], work: (item: T) => Promise<void>): Promise<void> {
	let next = 0;
	await Promise.all(Array.from({ length: Math.min(PARALLEL_READS, items.length) }, async () => {
		while (next < items.length) {
			await work(items[next++]);
		}
	}));
}
