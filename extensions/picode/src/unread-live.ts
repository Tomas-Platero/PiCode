/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Unread code inside the editor: a mark on each file the AI changed and nobody opened, a count in
 * the status bar, and a list where each one can be reviewed or explained.
 */

import * as vscode from 'vscode';
import * as path from 'node:path';
import { UnreadChanges, type UnreadEntry } from './unread-changes';
import { SNAPSHOT_SCHEME } from './time-machine-live';

export const UNREAD_COMMAND_ID = 'picode.unreadChanges';
const STORAGE_KEY = 'picode.unreadChanges';
/** Opening a file for a blink, while moving between tabs, is not reading it. */
const SEEN_AFTER_MS = 1500;

let unread: UnreadChanges | undefined;
const changed = new vscode.EventEmitter<undefined>();

export function markUnread(changes: ReadonlyArray<{ readonly file: string; readonly before: string | null }>, label: string): void {
	if (unread === undefined || changes.length === 0) {
		return;
	}
	unread.add(changes, label.replace(/\s+/g, ' ').trim().slice(0, 200), Date.now());
	changed.fire(undefined);
}

/** Files that were just put back are as the person left them: nothing to review. */
export function markRead(files: readonly string[]): void {
	if (files.filter(file => unread?.read(file)).length > 0) {
		changed.fire(undefined);
	}
}

function beforeUri(entry: UnreadEntry): vscode.Uri {
	return vscode.Uri.from({ scheme: SNAPSHOT_SCHEME, path: vscode.Uri.file(entry.file).path, query: entry.before ?? '' });
}

async function review(entry: UnreadEntry): Promise<void> {
	const file = vscode.Uri.file(entry.file);
	const exists = await vscode.workspace.fs.stat(file).then(() => true, () => false);
	const name = path.basename(entry.file);
	if (exists && entry.before !== null) {
		await vscode.commands.executeCommand('vscode.diff', beforeUri(entry), file, name);
	} else if (exists) {
		await vscode.window.showTextDocument(file, { preview: true });
	} else if (entry.before !== null) {
		await vscode.window.showTextDocument(beforeUri(entry), { preview: true });
	}
	markRead([entry.file]);
}

/** Writes the question in the chat and leaves sending it to the person. */
async function explain(entry: UnreadEntry): Promise<void> {
	await review(entry);
	await vscode.commands.executeCommand('workbench.action.chat.open', {
		query: vscode.l10n.t('Explain in simple words what you changed in {0} when I asked “{1}”, and why.', vscode.workspace.asRelativePath(entry.file), entry.label),
		isPartialQuery: true,
	});
}

async function showUnread(): Promise<void> {
	const entries = unread?.list() ?? [];
	if (entries.length === 0) {
		void vscode.window.showInformationMessage(vscode.l10n.t('You’re up to date: there is nothing new to look at.'));
		return;
	}
	const explainButton: vscode.QuickInputButton = { iconPath: new vscode.ThemeIcon('comment-discussion'), tooltip: vscode.l10n.t('Explain this change') };
	const readButton: vscode.QuickInputButton = { iconPath: new vscode.ThemeIcon('check'), tooltip: vscode.l10n.t('Mark as read') };
	type Item = vscode.QuickPickItem & { readonly entry?: UnreadEntry };
	const items = (): Item[] => [
		...(unread?.list() ?? []).map((entry): Item => ({
			label: path.basename(entry.file),
			description: vscode.workspace.asRelativePath(path.dirname(entry.file)),
			detail: entry.label,
			resourceUri: vscode.Uri.file(entry.file),
			iconPath: vscode.ThemeIcon.File,
			buttons: [explainButton, readButton],
			entry,
		})),
		{ label: `$(check-all) ${vscode.l10n.t('Mark all as read')}`, alwaysShow: true },
	];
	const pick = vscode.window.createQuickPick<Item>();
	pick.title = vscode.l10n.t('Changes you haven’t looked at');
	pick.matchOnDescription = true;
	pick.matchOnDetail = true;
	pick.items = items();
	pick.onDidAccept(() => {
		const chosen = pick.selectedItems[0];
		pick.hide();
		if (chosen?.entry !== undefined) {
			void review(chosen.entry);
		} else if (chosen !== undefined) {
			unread?.readAll();
			changed.fire(undefined);
		}
	});
	pick.onDidTriggerItemButton(event => {
		const entry = event.item.entry!;
		if (event.button === readButton) {
			markRead([entry.file]);
			pick.items = items();
		} else {
			pick.hide();
			void explain(entry);
		}
	});
	pick.onDidHide(() => pick.dispose());
	pick.show();
}

export function startUnreadChanges(memento: vscode.Memento): vscode.Disposable {
	unread = new UnreadChanges({
		load: () => memento.get(STORAGE_KEY),
		save: entries => void memento.update(STORAGE_KEY, entries),
	});
	const status = vscode.window.createStatusBarItem('picode.unread', vscode.StatusBarAlignment.Left, 50);
	status.name = vscode.l10n.t('Changes you haven’t looked at');
	status.command = UNREAD_COMMAND_ID;
	const paint = (): void => {
		const count = unread?.list().length ?? 0;
		status.text = `$(eye) ${count}`;
		status.tooltip = count === 1 ? vscode.l10n.t('1 change you haven’t looked at') : vscode.l10n.t('{0} changes you haven’t looked at', count);
		if (count === 0) {
			status.hide();
		} else {
			status.show();
		}
	};
	paint();
	let timer: ReturnType<typeof setTimeout> | undefined;
	return vscode.Disposable.from(
		status,
		changed.event(paint),
		vscode.window.registerFileDecorationProvider({
			onDidChangeFileDecorations: changed.event,
			provideFileDecoration: uri => uri.scheme === 'file' && unread?.has(uri.fsPath)
				? { badge: '●', tooltip: vscode.l10n.t('Changed by PiCode, not looked at yet'), color: new vscode.ThemeColor('charts.blue') }
				: undefined,
		}),
		vscode.window.onDidChangeActiveTextEditor(editor => {
			clearTimeout(timer);
			const uri = editor?.document.uri;
			if (uri?.scheme === 'file') {
				timer = setTimeout(() => markRead([uri.fsPath]), SEEN_AFTER_MS);
			}
		}),
		vscode.commands.registerCommand(UNREAD_COMMAND_ID, showUnread),
		new vscode.Disposable(() => clearTimeout(timer)),
	);
}
