/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The time machine inside the editor: where its copies live, the files the person saves while an
 * answer runs, and the questions it asks before putting anything back. The work itself is in
 * `turn-snapshots.ts`.
 */

import * as vscode from 'vscode';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { markRead } from './unread-live';
import { recordUndone } from './pulse-live';
import { ripgrepFiles, TimeMachine, type FileChange, type RestoreResult, type TurnRecord } from './turn-snapshots';

export const TIME_MACHINE_COMMAND_ID = 'picode.timeMachine';
export const SNAPSHOT_SCHEME = 'picode-snapshot';

let machine: TimeMachine | undefined;
let report: (line: string) => void = () => { };

function ripgrepPath(): string | undefined {
	const name = process.platform === 'win32' ? 'rg.exe' : 'rg';
	const target = `${process.platform}-${process.arch}`;
	return ['node_modules.asar.unpacked', 'node_modules']
		.map(folder => path.join(vscode.env.appRoot, folder, '@vscode', 'ripgrep-universal', 'bin', target, name))
		.find(file => fs.existsSync(file));
}

export function startTimeMachine(storageDir: string, log: (line: string) => void): vscode.Disposable {
	report = log;
	const rg = ripgrepPath();
	if (rg === undefined) {
		log('time machine: no file lister found, only the files the tools write can be undone');
		machine = undefined;
	} else {
		machine = new TimeMachine({ storeDir: path.join(storageDir, 'time-machine'), listFiles: ripgrepFiles(rg) });
	}
	return vscode.workspace.registerTextDocumentContentProvider(SNAPSHOT_SCHEME, {
		provideTextDocumentContent: async uri => (await machine?.content(uri.query))?.toString('utf8') ?? '',
	});
}

/** The address a file's earlier content is read at, for the diff's left side. */
export function snapshotUri(root: string, change: FileChange): vscode.Uri {
	return vscode.Uri.from({ scheme: SNAPSHOT_SCHEME, path: vscode.Uri.file(path.join(root, change.path)).path, query: change.before ?? '' });
}

export function storedContent(hash: string | null): Promise<Buffer | undefined> {
	return hash === null || machine === undefined ? Promise.resolve(undefined) : machine.content(hash);
}

export interface RunningSnapshot {
	/** Records what the answer changed. Safe to call twice. */
	end(writtenByTools: readonly string[]): Promise<TurnRecord | undefined>;
}

/** Copies the project before an answer. Never makes the answer fail. */
export async function beginSnapshot(root: string, label: string): Promise<RunningSnapshot | undefined> {
	const saved: string[] = [];
	// Only saves the person makes by hand: the editor also saves on its own when a tool writes.
	const watching = vscode.workspace.onWillSaveTextDocument(event => {
		if (event.reason === vscode.TextDocumentSaveReason.Manual) {
			saved.push(event.document.uri.fsPath);
		}
	});
	try {
		const turn = await machine?.begin(root, label.replace(/\s+/g, ' ').trim().slice(0, 200));
		if (turn === undefined) {
			watching.dispose();
			return undefined;
		}
		return {
			end: async writtenByTools => {
				watching.dispose();
				try {
					return await turn.end({ savedByPerson: saved, writtenByTools });
				} catch (error) {
					report(`time machine: could not record the answer: ${error instanceof Error ? error.message : String(error)}`);
					return undefined;
				}
			},
		};
	} catch (error) {
		watching.dispose();
		report(`time machine: could not copy the project: ${error instanceof Error ? error.message : String(error)}`);
		return undefined;
	}
}

export function recordedTurn(id: string): Promise<TurnRecord | undefined> {
	return machine?.turn(id) ?? Promise.resolve(undefined);
}

function filesText(count: number): string {
	return count === 1 ? vscode.l10n.t('{0} file', count) : vscode.l10n.t('{0} files', count);
}

function tell(result: RestoreResult): void {
	const done = result.restored + result.removed;
	void vscode.window.showInformationMessage(
		result.kept.length === 0
			? vscode.l10n.t('Undid the changes in {0}.', filesText(done))
			: vscode.l10n.t('Undid {0}. {1} changed since and were left as they are.', filesText(done), filesText(result.kept.length)),
	);
}

/** The card's button: asks, then puts back what that one answer changed. */
export async function undoRecordedTurn(record: TurnRecord): Promise<boolean> {
	const undo = vscode.l10n.t('Undo');
	const count = record.changes.length;
	const answer = await vscode.window.showWarningMessage(
		count === 1 ? vscode.l10n.t('Undo the changes in {0} file?', count) : vscode.l10n.t('Undo the changes in {0} files?', count),
		{ modal: true, detail: vscode.l10n.t('Files go back to how they were before this answer. Files you changed since are left as they are.') },
		undo,
	);
	if (answer !== undo || machine === undefined) {
		return false;
	}
	tell(await machine.undo(record.id));
	recordUndone([record.id]);
	markRead(record.changes.map(change => path.join(record.root, change.path)));
	return true;
}

function whenText(at: number): string {
	return new Date(at).toLocaleString(vscode.env.language, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** `PiCode: Go Back in Time`: pick a request, and the project goes back to how it was before it. */
export async function showTimeMachine(): Promise<void> {
	const folders = vscode.workspace.workspaceFolders ?? [];
	const records = (await Promise.all(folders.map(folder => machine?.turns(folder.uri.fsPath) ?? Promise.resolve([]))))
		.flat()
		.sort((a, b) => b.createdAt - a.createdAt);
	if (records.length === 0) {
		void vscode.window.showInformationMessage(vscode.l10n.t('There is nothing to go back to yet. PiCode saves a point every time it changes your files.'));
		return;
	}
	const picked = await vscode.window.showQuickPick(records.map(record => ({
		label: `$(history) ${record.label}`,
		description: whenText(record.createdAt),
		detail: [folders.length > 1 ? path.basename(record.root) : undefined, filesText(record.changes.length)].filter(Boolean).join(' · '),
		record,
	})), { title: vscode.l10n.t('Go back in time'), placeHolder: vscode.l10n.t('Pick a request to go back to how things were before it'), matchOnDescription: true });
	if (picked === undefined || machine === undefined) {
		return;
	}
	const files = await machine.preview(picked.record.id);
	const goBack = vscode.l10n.t('Go back');
	const shown = files.slice(0, 12).join('\n') + (files.length > 12 ? '\n…' : '');
	const answer = await vscode.window.showWarningMessage(
		vscode.l10n.t('Go back to before “{0}”?', picked.record.label),
		{ modal: true, detail: `${vscode.l10n.t('These files go back to how they were. Files you changed since are left as they are.')}\n\n${shown}` },
		goBack,
	);
	if (answer === goBack) {
		tell(await machine.rewind(picked.record.id));
		recordUndone(records.filter(record => record.root === picked.record.root && record.createdAt >= picked.record.createdAt).map(record => record.id));
		markRead(files.map(file => path.join(picked.record.root, file)));
	}
}
