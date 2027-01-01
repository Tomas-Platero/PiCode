/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The commands behind Settings › Your agent › Your instructions (docs/INSTRUCCIONES.md). The page reads
 * and saves through them; a save restarts the chat's session, so the next message carries it.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { instructionsFileOf, instructionsState, writeInstructions, type InstructionsState } from './instructions';
import { SUGGEST_INSTRUCTIONS_SETTING, type InstructionLabels } from './instruction-proposal';

export const INSTRUCTIONS_STATE_COMMAND = 'picode.instructions.state';
export const INSTRUCTIONS_SET_COMMAND = 'picode.instructions.set';
export const INSTRUCTIONS_OPEN_FILE_COMMAND = 'picode.instructions.openFile';
export const INSTRUCTIONS_EDIT_PROJECT_COMMAND = 'picode.instructions.editProject';

/** Whether PiCode may offer to save a preference (`instruction-proposal.ts`). On by default. */
export function instructionProposalsEnabled(): boolean {
	return vscode.workspace.getConfiguration().get<boolean>(SUGGEST_INSTRUCTIONS_SETTING, true) !== false;
}

/** The proposal card's question and buttons, in the editor's language. */
export function instructionLabels(): InstructionLabels {
	return {
		saveQuestion: line => vscode.l10n.t('Save to your instructions? “{0}”', line),
		removeQuestion: line => vscode.l10n.t('Remove from your instructions? “{0}”', line),
		save: vscode.l10n.t('Save'),
		remove: vscode.l10n.t('Remove'),
		notNow: vscode.l10n.t('Not now'),
	};
}

function openFolder(): string | undefined {
	return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}

/**
 * `agentDir` answers the chat's agent directory at the moment of the call: the runtime can be
 * switched while PiCode runs, and the agent installed on the computer keeps its own files.
 */
export function registerInstructionsCommands(agentDir: () => string | undefined, onSaved: () => void): vscode.Disposable[] {
	return [
		vscode.commands.registerCommand(INSTRUCTIONS_STATE_COMMAND, (): InstructionsState => instructionsState(agentDir(), openFolder())),
		vscode.commands.registerCommand(INSTRUCTIONS_SET_COMMAND, (text: unknown): InstructionsState => {
			writeInstructions(agentDir(), text);
			onSaved();
			return instructionsState(agentDir(), openFolder());
		}),
		vscode.commands.registerCommand(INSTRUCTIONS_OPEN_FILE_COMMAND, async () => {
			const dir = agentDir();
			if (dir === undefined) {
				return;
			}
			const file = instructionsFileOf(dir);
			if (!fs.existsSync(file)) {
				fs.mkdirSync(dir, { recursive: true });
				fs.writeFileSync(file, '', 'utf8');
			}
			await vscode.window.showTextDocument(vscode.Uri.file(file));
		}),
		vscode.commands.registerCommand(INSTRUCTIONS_EDIT_PROJECT_COMMAND, async () => {
			const folder = openFolder();
			if (folder === undefined) {
				return;
			}
			const file = path.join(folder, 'AGENTS.md');
			if (!fs.existsSync(file)) {
				fs.writeFileSync(file, '# AGENTS.md\n\n', 'utf8');
			}
			await vscode.window.showTextDocument(vscode.Uri.file(file));
		}),
	];
}
