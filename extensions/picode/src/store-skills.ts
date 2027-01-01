/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Skills from the Store: reading one on GitHub, installing it into the profile and telling which of
 * the installed ones came from here.
 *
 * A skill is instructions the agent follows, so what arrives is treated as untrusted: only plain
 * files of the skill's own folder are written, with names that cannot leave it, under a size limit,
 * and always at one exact commit. The page asks the person first when nobody has read the skill.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';

export interface StoreSkillRef {
	/** `owner/repo/skill`, as skills.sh spells it. */
	readonly id: string;
	/** The exact commit to read; the repository's latest when left out. */
	readonly commit?: string;
}

export interface StoreSkillInfo {
	readonly id: string;
	readonly name: string;
	readonly description: string;
	readonly commit: string;
	/** Files the skill brings besides its text that a computer can run. */
	readonly programs: number;
	/** Where its text can be read. */
	readonly url: string;
}

export interface InstalledStoreSkill {
	readonly id: string;
	readonly name: string;
	readonly folder: string;
}

export type StoreFetch = (url: string) => Promise<{ readonly ok: boolean; readonly status: number; json(): Promise<unknown>; arrayBuffer(): Promise<ArrayBuffer> }>;

/** Why a skill could not be installed, for the page to say in its own words. */
export type StoreSkillFailure = 'exists' | 'notFound' | 'tooBig' | 'busy' | 'offline';

export class StoreSkillError extends Error {
	readonly reason: StoreSkillFailure;

	constructor(reason: StoreSkillFailure, detail: string = reason) {
		super(detail);
		this.reason = reason;
	}
}

/** Kept inside an installed skill's folder: where it came from, and so that only these are removed. */
export const ORIGIN_FILE = '.picode-store.json';

const MAX_FILES = 120;
const MAX_BYTES = 6 * 1024 * 1024;
const PROGRAMS = /\.(?:py|pyw|js|mjs|cjs|ts|sh|bash|zsh|fish|ps1|psm1|bat|cmd|rb|pl|php|lua|exe|msi|scr|dll|so|dylib|jar|com|vbs|wsf|hta|app|appimage)$/i;
/** How many skills of a repository are opened to find one whose folder is called something else. */
const MAX_LOOKS = 8;
/** Names Windows gives to devices, which no file may take. */
const DEVICES = /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\..*)?$/i;

interface TreeEntry {
	readonly path: string;
	readonly mode: string;
	readonly type: string;
	readonly size: number;
}

/** The parts of an id, or nothing when it is not a plain `owner/repo/skill`. */
export function skillIdParts(id: unknown): { readonly repo: string; readonly skill: string } | undefined {
	const match = typeof id === 'string' ? /^([\w-][\w.-]*)\/([\w-][\w.-]*)\/([\w-][\w.-]*)$/.exec(id) : null;
	return match === null ? undefined : { repo: `${match[1]}/${match[2]}`, skill: match[3] };
}

/** A name that stays inside the folder it is written to, on every system. */
export function isSafeRelativePath(name: string): boolean {
	return name.length > 0 && name.length < 200 && name.split('/').every(part =>
		part.length > 0 && !/^\.+$/.test(part) && !/[<>:"|?*\\]/.test(part) && ![...part].some(char => char.charCodeAt(0) < 32) && !/[. ]$/.test(part) && !DEVICES.test(part) && part !== ORIGIN_FILE);
}

function treeEntries(json: unknown): TreeEntry[] {
	const { tree, truncated } = (json ?? {}) as { tree?: unknown; truncated?: unknown };
	if (!Array.isArray(tree) || truncated === true) {
		throw new StoreSkillError('notFound', 'the repository could not be listed whole');
	}
	return tree.flatMap((entry): TreeEntry[] => {
		const { path: name, mode, type, size } = (entry ?? {}) as Record<string, unknown>;
		return typeof name === 'string' && typeof mode === 'string' && typeof type === 'string'
			? [{ path: name, mode, type, size: typeof size === 'number' ? size : 0 }]
			: [];
	});
}

/** The value of a one-line or folded header of the skill's text. */
export function skillHeader(text: string, key: string): string | undefined {
	const header = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1];
	if (header === undefined) {
		return undefined;
	}
	const lines = header.split(/\r?\n/);
	const at = lines.findIndex(line => line.startsWith(`${key}:`));
	if (at < 0) {
		return undefined;
	}
	let value = lines[at].slice(key.length + 1).trim();
	if (/^[>|][+-]?$/.test(value)) {
		const folded: string[] = [];
		for (let index = at + 1; index < lines.length && /^\s+\S|^\s*$/.test(lines[index]); index++) {
			folded.push(lines[index].trim());
		}
		value = folded.join(' ').trim();
	}
	return value.replace(/^(["'])([\s\S]*)\1$/, '$2').trim() || undefined;
}

/**
 * Whether the header is written plainly enough that the name read here is the one the agent reads.
 * YAML has many ways to write a key (quoted, in braces, with a space before the colon, over several
 * lines); a header that uses one could take the name of a skill already here without it showing.
 */
export function isPlainHeader(text: string): boolean {
	if (!/^\uFEFF?---/.test(text)) {
		return true;
	}
	const header = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1];
	if (header === undefined || /\r(?!\n)/.test(header)) {
		return false;
	}
	const lines = header.split(/\r?\n/).filter(line => line.trim().length > 0 && !/^\s*#/.test(line));
	const names = lines.flatMap((line, index) => line.startsWith('name:') ? [index] : []);
	return !/^\s/.test(lines[0] ?? '')
		&& lines.every(line => /^\s/.test(line) || /^[A-Za-z][\w-]*:(?:\s|$)/.test(line) || /^-\s/.test(line))
		&& names.length <= 1
		&& names.every(index => !/^\s/.test(lines[index + 1] ?? ''));
}

/** One spelling for a skill's name, however its folder or its header write it. */
export function skillSlug(name: string): string {
	return name.normalize('NFC').toLowerCase().replace(/[\s_]+/g, '-');
}

interface FoundSkill {
	readonly info: StoreSkillInfo;
	readonly text: Buffer;
	readonly folder: string;
	readonly files: readonly TreeEntry[];
	readonly repo: string;
}

async function answer(fetchFn: StoreFetch, url: string): Promise<Awaited<ReturnType<StoreFetch>>> {
	const response = await fetchFn(url).catch(error => {
		throw new StoreSkillError('offline', String(error));
	});
	if (!response.ok) {
		// GitHub answers 403 or 429 once an address has asked too often.
		throw new StoreSkillError(response.status === 403 || response.status === 429 ? 'busy' : response.status === 404 ? 'notFound' : 'offline', `${response.status} ${url}`);
	}
	return response;
}

const rawUrl = (repo: string, commit: string, file: string) => `https://raw.githubusercontent.com/${repo}/${commit}/${file.split('/').map(encodeURIComponent).join('/')}`;

async function find(ref: StoreSkillRef, fetchFn: StoreFetch): Promise<FoundSkill> {
	const parts = skillIdParts(ref.id);
	if (parts === undefined || ref.commit !== undefined && !/^[0-9a-f]{40}$/.test(ref.commit)) {
		throw new StoreSkillError('notFound', 'not a skill');
	}
	const { repo, skill } = parts;
	let commit = ref.commit;
	if (commit === undefined) {
		const head = await (await answer(fetchFn, `https://api.github.com/repos/${repo}/commits/HEAD`)).json() as { sha?: unknown } | null;
		if (typeof head?.sha !== 'string' || !/^[0-9a-f]{40}$/.test(head.sha)) {
			throw new StoreSkillError('notFound', 'no commit');
		}
		commit = head.sha;
	}
	const entries = treeEntries(await (await answer(fetchFn, `https://api.github.com/repos/${repo}/git/trees/${commit}?recursive=1`)).json());
	const texts = entries.filter(entry => entry.type === 'blob' && /(?:^|\/)SKILL\.md$/.test(entry.path));
	// skills.sh names a skill by its header, which is nearly always its folder; a few are kept under a
	// shorter one, and a repository that is one single skill keeps it at the top. The header is what
	// the agent goes by, so one that says another name is not the skill that was asked for.
	const wanted = skillSlug(skill);
	const folderOf = (entry: TreeEntry) => skillSlug(path.posix.basename(path.posix.dirname(entry.path)));
	const candidates = [
		...texts.filter(entry => folderOf(entry) === wanted),
		...texts.filter(entry => folderOf(entry) !== wanted && (entry.path === 'SKILL.md' || wanted.includes(folderOf(entry)))),
	].slice(0, MAX_LOOKS);
	let text: TreeEntry | undefined;
	let bytes = Buffer.alloc(0);
	for (const entry of candidates) {
		if (entry.size > MAX_BYTES) {
			throw new StoreSkillError('tooBig');
		}
		const read = Buffer.from(await (await answer(fetchFn, rawUrl(repo, commit, entry.path))).arrayBuffer());
		if (!isPlainHeader(read.toString('utf8'))) {
			continue;
		}
		const name = skillHeader(read.toString('utf8'), 'name');
		if (name === undefined ? folderOf(entry) === wanted : skillSlug(name) === wanted) {
			text = entry;
			bytes = read;
			break;
		}
	}
	if (text === undefined) {
		throw new StoreSkillError('notFound', 'no SKILL.md');
	}
	const folder = text.path === 'SKILL.md' ? '' : path.posix.dirname(text.path);
	const inside = (entry: TreeEntry) => folder === '' ? entry.path === 'SKILL.md' : entry.path.startsWith(`${folder}/`);
	// Links and submodules are left out: a link could point outside the folder.
	const files = entries.filter(entry => entry.type === 'blob' && (entry.mode === '100644' || entry.mode === '100755') && inside(entry));
	if (files.length > MAX_FILES || files.reduce((sum, file) => sum + file.size, 0) > MAX_BYTES) {
		throw new StoreSkillError('tooBig');
	}
	// Two files that Windows and macOS take for the same one: what was read might not be what stays.
	if (new Set(files.map(file => file.path.normalize('NFC').toLowerCase())).size !== files.length) {
		throw new StoreSkillError('notFound', 'two files with the same name');
	}
	if (bytes.length > MAX_BYTES) {
		throw new StoreSkillError('tooBig');
	}
	const written = bytes.toString('utf8');
	return {
		repo, folder, files, text: bytes,
		info: {
			id: ref.id,
			name: skill,
			description: skillHeader(written, 'description')?.slice(0, 600) ?? '',
			commit,
			programs: files.filter(file => file.mode === '100755' || PROGRAMS.test(file.path)).length,
			url: `https://github.com/${repo}/blob/${commit}/${text.path}`,
		},
	};
}

export async function readStoreSkill(ref: StoreSkillRef, fetchFn: StoreFetch): Promise<StoreSkillInfo> {
	return (await find(ref, fetchFn)).info;
}

/** Windows can hold a folder just written for a moment, usually its antivirus. */
async function moveFolder(from: string, to: string): Promise<void> {
	for (let attempt = 0; ; attempt++) {
		try {
			fs.renameSync(from, to);
			return;
		} catch (error) {
			if (attempt === 5 || !['EPERM', 'EBUSY', 'EACCES'].includes((error as NodeJS.ErrnoException).code ?? '') || fs.existsSync(to)) {
				throw error;
			}
			await new Promise(resolve => setTimeout(resolve, 200));
		}
	}
}

/**
 * Writes the skill into `<skillsDir>/<name>`: whole or not at all, and never over another one.
 * `taken` are the names of the skills the agent already has, wherever they are kept: with two of the
 * same name only one is used, and a skill from outside could take the place of the person's own.
 */
export async function installStoreSkill(ref: StoreSkillRef, skillsDir: string, fetchFn: StoreFetch, taken: readonly string[] = []): Promise<InstalledStoreSkill> {
	const { info, text, folder, files, repo } = await find(ref, fetchFn);
	if (!isSafeRelativePath(info.name)) {
		throw new StoreSkillError('notFound', 'unsafe name');
	}
	if (taken.some(name => skillSlug(name) === skillSlug(info.name))) {
		throw new StoreSkillError('exists');
	}
	const target = path.join(skillsDir, info.name);
	if (fs.existsSync(target)) {
		throw new StoreSkillError('exists');
	}
	const wanted = files.map(file => ({ file, name: folder === '' ? file.path : file.path.slice(folder.length + 1) }));
	if (wanted.some(({ name }) => !isSafeRelativePath(name))) {
		throw new StoreSkillError('notFound', 'unsafe file name');
	}
	fs.mkdirSync(skillsDir, { recursive: true });
	// Next to the skills rather than among them: half a skill is never one the agent could load.
	const staging = fs.mkdtempSync(path.join(path.dirname(skillsDir), '.store-'));
	try {
		let total = 0;
		for (const { file, name } of wanted) {
			const bytes = name === 'SKILL.md' ? text : Buffer.from(await (await answer(fetchFn, rawUrl(repo, info.commit, file.path))).arrayBuffer());
			total += bytes.length;
			if (total > MAX_BYTES) {
				throw new StoreSkillError('tooBig');
			}
			const destination = path.join(staging, ...name.split('/'));
			fs.mkdirSync(path.dirname(destination), { recursive: true });
			fs.writeFileSync(destination, bytes);
		}
		fs.writeFileSync(path.join(staging, ORIGIN_FILE), JSON.stringify({ id: info.id, commit: info.commit }));
		if (fs.existsSync(target)) {
			throw new StoreSkillError('exists');
		}
		await moveFolder(staging, target);
	} catch (error) {
		fs.rmSync(staging, { recursive: true, force: true });
		throw error;
	}
	return { id: info.id, name: info.name, folder: target };
}

/** The skills of a folder that the Store put there. */
export function installedStoreSkills(skillsDir: string): InstalledStoreSkill[] {
	let names: string[];
	try {
		names = fs.readdirSync(skillsDir, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name);
	} catch {
		return [];
	}
	return names.flatMap((name): InstalledStoreSkill[] => {
		const folder = path.join(skillsDir, name);
		try {
			const { id } = JSON.parse(fs.readFileSync(path.join(folder, ORIGIN_FILE), 'utf8')) as { id?: unknown };
			// The Store always names the folder after the skill: a note that says otherwise is not its own.
			return skillIdParts(id)?.skill.toLowerCase() === name.toLowerCase() ? [{ id: id as string, name, folder }] : [];
		} catch {
			return [];
		}
	});
}
