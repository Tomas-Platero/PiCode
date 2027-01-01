/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** The editor's side of learning a skill (`learn-skill.ts`): the draft as a document, and the words. */

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import type { SkillLabels } from './learn-skill';

export function skillLabels(): SkillLabels {
	return {
		question: name => vscode.l10n.t('Save “{0}” as a skill? You can edit it first.', name),
		everywhere: vscode.l10n.t('Save for all projects'),
		project: vscode.l10n.t('Save for this project'),
		notNow: vscode.l10n.t('Not now'),
	};
}

/** What `/learn` asks for, in the person's language: it stays in the conversation as their message. */
export function learnRequest(what: string): string {
	return what === ''
		? vscode.l10n.t('Turn what we did in this chat into a skill I can use again.')
		: vscode.l10n.t('Turn this into a skill I can use again: {0}', what);
}

function same(uri: vscode.Uri, file: string): boolean {
	return uri.scheme === 'file' && path.resolve(uri.fsPath).toLowerCase() === path.resolve(file).toLowerCase();
}

export async function showSkillDraft(file: string): Promise<void> {
	await vscode.window.showTextDocument(vscode.Uri.file(file), { preview: false, preserveFocus: true });
}

/** The draft as it is on screen, with changes not saved yet. */
export function readSkillDraft(file: string): string | undefined {
	const open = vscode.workspace.textDocuments.find(document => same(document.uri, file));
	if (open !== undefined) {
		return open.getText();
	}
	try {
		return fs.readFileSync(file, 'utf8');
	} catch {
		return undefined;
	}
}

export async function closeSkillDraft(file: string): Promise<void> {
	const open = vscode.workspace.textDocuments.find(document => same(document.uri, file));
	if (open?.isDirty) {
		// Saved first, so closing the tab does not ask about a file that is about to go.
		await open.save();
	}
	const tabs = vscode.window.tabGroups.all.flatMap(group => group.tabs).filter(tab => tab.input instanceof vscode.TabInputText && same(tab.input.uri, file));
	if (tabs.length > 0) {
		await vscode.window.tabGroups.close(tabs, true);
	}
}
