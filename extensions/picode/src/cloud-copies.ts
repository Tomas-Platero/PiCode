/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The two Pro things that use PiCode Cloud, both off until the person turns them on:
 *
 * - Safe copies: the files each answer changed, kept in the cloud, to get them back on any computer.
 * - Memory everywhere: what PiCode remembers about the projects travels between computers. The
 *   memory engine's own export and import do the merging, so nothing is duplicated.
 */

import * as vscode from 'vscode';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { MAX_BUNDLE_BYTES, openBundle, packBundle, partsBody, readParts, restoreBundle, safeRelativePath, splitBody, type RestoreBundle } from './cloud-bundle';
import { storedContent } from './time-machine-live';
import type { TurnRecord } from './turn-snapshots';

const run = promisify(execFile);
export const PICODE_API = 'https://www.getpicode.app/api/v1';
const COPIES_RESOURCE = 'picodeSafeCopies';
const MEMORY_RESOURCE = 'picodeMemory';
const COPIES_SETTING = 'picode.cloud.safeCopies';
const MEMORY_SETTING = 'picode.cloud.memory';
const MEMORY_SENT_KEY = 'picode.cloud.memorySent';
const MEMORY_EVERY_MS = 30 * 60_000;

export const RECOVER_COMMAND_ID = 'picode.recoverFromCloud';
export const SYNC_MEMORY_COMMAND_ID = 'picode.syncMemory';

function enabled(setting: string): boolean {
	return vscode.workspace.getConfiguration().get<boolean>(setting, false);
}

class CloudError extends Error {
	readonly status: number;
	constructor(status: number) {
		super(`PiCode Cloud answered ${status}`);
		this.status = status;
	}
}

export async function cloud(url: string, init: RequestInit = {}): Promise<Response> {
	const session = await vscode.authentication.getSession('picode', ['sync'], { createIfNone: false }) as (vscode.AuthenticationSession & { idToken?: string }) | undefined;
	if (session === undefined) {
		throw new CloudError(401);
	}
	const response = await fetch(url, { ...init, headers: { authorization: `Bearer ${session.idToken ?? session.accessToken}`, 'x-client-name': 'picode', 'x-account-type': 'picode', ...init.headers } });
	if (!response.ok) {
		throw new CloudError(response.status);
	}
	return response;
}

async function refs(resource: string): Promise<{ url: string; created: number }[]> {
	const list = await (await cloud(`${PICODE_API}/resource/${resource}`)).json() as { url: string; created: number }[];
	// The server answers a full address; an older one answers only its last part.
	return list.map(entry => ({ ...entry, url: entry.url.startsWith('http') ? entry.url : `${PICODE_API}/resource/${resource}/${entry.url.split('/').pop()}` }))
		.sort((a, b) => b.created - a.created);
}

/** Sends one record and answers its ref. */
async function upload(resource: string, body: string): Promise<string> {
	const response = await cloud(`${PICODE_API}/resource/${resource}`, { method: 'POST', body, headers: { 'content-type': 'text/plain' } });
	return (response.headers.get('etag') ?? '').replace(/^W\/|"/g, '');
}

/** The memory, whole: as it was stored, or put back together when it went in parts. */
async function memoryBody(url: string): Promise<string> {
	const body = await (await cloud(url)).text();
	const parts = readParts(body);
	if (parts === undefined) {
		return body;
	}
	const contents = await Promise.all(parts.map(async part => (await cloud(`${PICODE_API}/resource/${part.resource}/${part.ref}`)).text()));
	return contents.join('');
}

/** Each part has a resource of its own, so a full account never drops the latest of any of them. */
async function uploadMemory(body: string): Promise<void> {
	const pieces = splitBody(body);
	if (pieces.length === 1) {
		await upload(MEMORY_RESOURCE, body);
		return;
	}
	const parts = [];
	for (const [index, piece] of pieces.entries()) {
		const resource = `${MEMORY_RESOURCE}-${index + 1}`;
		parts.push({ resource, ref: await upload(resource, piece) });
	}
	// Last, so another computer never reads a list whose parts are not there yet.
	await upload(MEMORY_RESOURCE, partsBody(parts));
}

export function explain(error: unknown): string {
	const status = error instanceof CloudError ? error.status : 0;
	if (status === 401) {
		return vscode.l10n.t('Sign in to your PiCode account first.');
	}
	if (status === 402) {
		return vscode.l10n.t('This is part of PiCode Pro.');
	}
	if (status === 413) {
		return vscode.l10n.t('Your memory is too big for the cloud for now.');
	}
	return vscode.l10n.t('PiCode Cloud could not be reached. Try again in a moment.');
}

/* -- Safe copies ----------------------------------------------------------------------------- */

/** Sends what one answer changed. Quiet: a copy that fails never interrupts the work. */
export async function copyToCloud(record: TurnRecord, log: (line: string) => void): Promise<void> {
	if (!enabled(COPIES_SETTING)) {
		return;
	}
	try {
		const files = await Promise.all(record.changes.map(async change => ({ path: change.path, content: await storedContent(change.after) })));
		const bundle = restoreBundle({ label: record.label, createdAt: record.createdAt, project: path.basename(record.root) }, files);
		if (bundle !== undefined) {
			await upload(COPIES_RESOURCE, packBundle('restore', bundle));
		}
	} catch (error) {
		log(`safe copy not sent: ${error instanceof Error ? error.message : String(error)}`);
	}
}

async function recover(): Promise<void> {
	let copies: RestoreBundle[];
	try {
		copies = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: vscode.l10n.t('Looking for your copies…') }, async () => {
			const bundles = await Promise.all((await refs(COPIES_RESOURCE)).map(async ref => openBundle('restore', await (await cloud(ref.url)).text()) as RestoreBundle | undefined));
			return bundles.filter((bundle): bundle is RestoreBundle => Array.isArray(bundle?.files));
		});
	} catch (error) {
		void vscode.window.showWarningMessage(explain(error));
		return;
	}
	if (copies.length === 0) {
		void vscode.window.showInformationMessage(vscode.l10n.t('There are no copies in the cloud yet. Turn on safe copies in Settings and they will appear after PiCode changes your files.'));
		return;
	}
	const picked = await vscode.window.showQuickPick(copies.map(copy => ({
		label: `$(cloud) ${copy.label}`,
		description: new Date(copy.createdAt).toLocaleString(vscode.env.language),
		detail: `${copy.project} · ${copy.files.length === 1 ? vscode.l10n.t('{0} file', copy.files.length) : vscode.l10n.t('{0} files', copy.files.length)}`,
		copy,
	})), { title: vscode.l10n.t('Recover files from the cloud') });
	if (picked === undefined) {
		return;
	}
	const folder = (await vscode.window.showOpenDialog({ canSelectFiles: false, canSelectFolders: true, canSelectMany: false, openLabel: vscode.l10n.t('Save them here') }))?.[0];
	if (folder === undefined) {
		return;
	}
	// Into a new folder of their own, so nothing that exists is ever overwritten.
	const target = path.join(folder.fsPath, `${picked.copy.project} ${new Date(picked.copy.createdAt).toISOString().slice(0, 16).replace(/[T:]/g, '-')}`);
	let written = 0;
	for (const file of picked.copy.files) {
		const relative = safeRelativePath(file.path);
		if (relative === undefined) {
			continue;
		}
		const full = path.join(target, relative);
		await fs.mkdir(path.dirname(full), { recursive: true });
		if (await fs.writeFile(full, Buffer.from(file.content, 'base64'), { flag: 'wx' }).then(() => true, () => false)) {
			written++;
		}
	}
	const show = vscode.l10n.t('Show them');
	if (await vscode.window.showInformationMessage(written === 1 ? vscode.l10n.t('Recovered {0} file.', written) : vscode.l10n.t('Recovered {0} files.', written), show) === show) {
		await vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(target));
	}
}

/* -- Memory everywhere ------------------------------------------------------------------------ */

type EngramBinary = () => string | undefined;

/** Brings in what other computers remembered, then sends the whole memory back if it changed. */
async function syncMemory(binary: EngramBinary, state: vscode.Memento): Promise<'done' | 'no-engine' | 'too-big'> {
	const engram = binary();
	if (engram === undefined) {
		return 'no-engine';
	}
	const work = await fs.mkdtemp(path.join(os.tmpdir(), 'picode-memory-'));
	try {
		const latest = (await refs(MEMORY_RESOURCE))[0];
		const remote = latest === undefined ? undefined : openBundle('memory', await memoryBody(latest.url)) as { export?: string } | undefined;
		if (typeof remote?.export === 'string') {
			const incoming = path.join(work, 'incoming.json');
			await fs.writeFile(incoming, remote.export);
			await run(engram, ['import', incoming], { windowsHide: true, timeout: 120_000 });
		}
		const outgoing = path.join(work, 'outgoing.json');
		await run(engram, ['export', outgoing, '--all'], { windowsHide: true, timeout: 120_000 });
		const exported = await fs.readFile(outgoing, 'utf8');
		// The export carries the moment it was made; the memory inside is what counts.
		const hash = createHash('sha1').update(exported.replace(/"exported_at":\s*"[^"]*"/, '')).digest('hex');
		if (state.get<string>(MEMORY_SENT_KEY) !== hash) {
			const body = packBundle('memory', { export: exported });
			if (body.length > MAX_BUNDLE_BYTES) {
				return 'too-big';
			}
			await uploadMemory(body);
			await state.update(MEMORY_SENT_KEY, hash);
		}
		return 'done';
	} finally {
		await fs.rm(work, { recursive: true, force: true });
	}
}

export function startCloudCopies(state: vscode.Memento, binary: EngramBinary, log: (line: string) => void): vscode.Disposable {
	let running = false;
	const quietly = async (): Promise<void> => {
		if (running || !enabled(MEMORY_SETTING)) {
			return;
		}
		running = true;
		try {
			const result = await syncMemory(binary, state);
			if (result !== 'done') {
				log(`memory not synced: ${result}`);
			}
		} catch (error) {
			log(`memory not synced: ${error instanceof Error ? error.message : String(error)}`);
		} finally {
			running = false;
		}
	};
	// A while after opening, so it never competes with the start.
	const first = setTimeout(() => void quietly(), 60_000);
	const every = setInterval(() => void quietly(), MEMORY_EVERY_MS);
	return vscode.Disposable.from(
		new vscode.Disposable(() => { clearTimeout(first); clearInterval(every); }),
		vscode.workspace.onDidChangeConfiguration(event => {
			if (event.affectsConfiguration(MEMORY_SETTING)) {
				void quietly();
			}
		}),
		vscode.commands.registerCommand(RECOVER_COMMAND_ID, recover),
		vscode.commands.registerCommand(SYNC_MEMORY_COMMAND_ID, async () => {
			try {
				const result = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: vscode.l10n.t('Syncing your memory…') }, () => syncMemory(binary, state));
				void vscode.window.showInformationMessage(result === 'done'
					? vscode.l10n.t('Your memory is up to date.')
					: result === 'too-big' ? vscode.l10n.t('Your memory is too big for the cloud for now.') : vscode.l10n.t('The memory is not available on this computer.'));
			} catch (error) {
				void vscode.window.showWarningMessage(explain(error));
			}
		}),
	);
}
