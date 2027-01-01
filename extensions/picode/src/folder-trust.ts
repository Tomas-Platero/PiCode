/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from 'vscode';
import { SUMMARIZE_AT_SETTING, limitCompaction } from './compaction-limit';
import { isProjectTrusted, projectSettingsOption, type ProjectSettingsSdk } from './project-trust';

/** Whether pi may load what `cwd` brings with it, in this window. */
export function isFolderTrusted(cwd: string): boolean {
	const folders = (vscode.workspace.workspaceFolders ?? []).map(folder => folder.uri.fsPath);
	return isProjectTrusted(cwd, vscode.workspace.isTrusted, folders);
}

/**
 * The option every start of pi passes, answered from this window's workspace trust
 * (see `project-trust.ts`). Without it pi loads the folder's `.pi` unasked. It also carries when a
 * long chat is summarized (see `compaction-limit.ts`).
 */
export function settingsForFolder<Settings>(sdk: ProjectSettingsSdk<Settings>, cwd: string, agentDir: string | undefined): { settingsManager: Settings } {
	const { settingsManager } = projectSettingsOption(sdk, cwd, agentDir, isFolderTrusted(cwd));
	return { settingsManager: limitCompaction(settingsManager, () => vscode.workspace.getConfiguration().get(SUMMARIZE_AT_SETTING)) };
}
