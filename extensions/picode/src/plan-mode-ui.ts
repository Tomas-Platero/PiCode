/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The editor's side of plan mode (`plan-mode.ts`): where plans are kept, how one opens next to the
 * chat, and the commands behind the Plan toggle in the chat input, `/plan` and "Open plan" on a
 * session row.
 */

import * as path from 'node:path';
import * as vscode from 'vscode';
import { existingPlan, isPlanning, onDidChangePlanning, setPlanning } from './plan-mode';
import { chatAgentDir } from './runtime';

export const OPEN_PLAN_COMMAND = 'picode.plan.open';
const PLAN_STATE_COMMAND = 'picode.plan.state';
const PLAN_TOGGLE_COMMAND = 'picode.plan.toggle';
const OPEN_SESSION_PLAN_COMMAND = 'picode.session.openPlan';
/** Registered by the Plan toggle in the chat input, so it lights up as soon as the mode changes. */
const PLAN_CHIP_REFRESH_COMMAND = 'picode.chat.planChip.refresh';

/**
 * Where a chat's plans are kept: `plans/` in PiCode's own profile, or in the editor's storage when
 * the chat runs on a pi without that profile. Never in `~/.pi`.
 */
export function plansDirOf(agentDir: string | undefined, fallbackRoot: string): string {
	return path.join(agentDir ?? fallbackRoot, 'plans');
}

/** The approval question, in the editor's language. */
export function planLabels(): { question: string; approve: string; keep: string } {
	return {
		question: vscode.l10n.t('Your plan is ready. Want me to start?'),
		approve: vscode.l10n.t('Approve and start'),
		keep: vscode.l10n.t('Keep planning'),
	};
}

/**
 * Shows a plan as its own document. In the Agent layout an editor opens next to the chat on its own;
 * the plan is shown rendered, the way it reads best, and the source is one click away.
 */
export async function openPlanFile(file: string): Promise<void> {
	const uri = vscode.Uri.file(file);
	try {
		await vscode.commands.executeCommand('markdown.showPreview', uri);
	} catch {
		await vscode.window.showTextDocument(uri, { preview: false, preserveFocus: true });
	}
}

/** The session id a row command receives (`pi:/<id>`). */
function sessionIdOf(item: unknown): string | undefined {
	const resource = (item as { resource?: unknown } | undefined)?.resource ?? item;
	const text = resource instanceof vscode.Uri ? resource.toString() : typeof resource === 'string' ? resource : undefined;
	return text?.startsWith('pi:') ? text.split('/').pop() : undefined;
}

export function registerPlanMode(context: vscode.ExtensionContext, distributionRoot: string): vscode.Disposable {
	const plansDir = (): string => plansDirOf(chatAgentDir(distributionRoot), context.globalStorageUri.fsPath);
	return vscode.Disposable.from(
		vscode.commands.registerCommand(OPEN_PLAN_COMMAND, (file: unknown) => typeof file === 'string' ? openPlanFile(file) : undefined),
		vscode.commands.registerCommand(PLAN_STATE_COMMAND, (chatKey: unknown) => ({ on: typeof chatKey === 'string' && isPlanning(chatKey) })),
		vscode.commands.registerCommand(PLAN_TOGGLE_COMMAND, (chatKey: unknown) => {
			if (typeof chatKey !== 'string' || chatKey.length === 0) {
				return false;
			}
			setPlanning(chatKey, !isPlanning(chatKey));
			return isPlanning(chatKey);
		}),
		vscode.commands.registerCommand(OPEN_SESSION_PLAN_COMMAND, async (item: unknown) => {
			const id = sessionIdOf(item);
			const file = id === undefined ? undefined : existingPlan(plansDir(), id);
			if (file === undefined) {
				void vscode.window.showInformationMessage(vscode.l10n.t('This session doesn’t have a plan yet. Turn on Plan in the chat to make one.'));
				return;
			}
			await openPlanFile(file);
		}),
		onDidChangePlanning(() => {
			void Promise.resolve(vscode.commands.executeCommand(PLAN_CHIP_REFRESH_COMMAND)).catch(() => undefined);
		}),
	);
}
