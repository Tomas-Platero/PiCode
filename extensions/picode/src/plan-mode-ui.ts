/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The editor's side of plan mode (`plan-mode.ts`): where plans are kept, how one opens next to the
 * chat, and the commands behind the Plan toggle in the chat input, `/plan` and "Open plan" on a
 * session row.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import type { TodoRow } from './agent-todo';
import { existingPlan, isPlanning, onDidChangePlanning, setPlanning } from './plan-mode';
import { savedSteps, StepsRecorder } from './plan-steps';
import { chatAgentDir } from './runtime';

export const OPEN_PLAN_COMMAND = 'picode.plan.open';
/** Opens the agent's latest step list in full: the Status column's and the Tasks view's *Plan* row. */
export const OPEN_STEPS_COMMAND = 'picode.plan.openSteps';

/** Where each step list is saved; set once plan mode registers, so the lists live beside the plans. */
let stepsDir: (() => string) | undefined;
const steps = new StepsRecorder(() => stepsDir?.());

/** Saves a step list the agent wrote with its conversation. */
export function recordPlanSteps(sessionId: string, tasks: readonly TodoRow[]): void {
	steps.record(sessionId, tasks, Date.now());
}
const PLAN_STATE_COMMAND = 'picode.plan.state';
const PLAN_TOGGLE_COMMAND = 'picode.plan.toggle';
const OPEN_SESSION_PLAN_COMMAND = 'picode.session.openPlan';
/** Run by the chat input when the chat in front changes. */
const PLAN_FOCUS_CHAT_COMMAND = 'picode.plan.focusChat';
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

/** The editor that shows Markdown rendered; its tabs know their file, so a plan tab can be found again. */
const PREVIEW_EDITOR = 'vscode.markdown.preview.editor';

/**
 * Shows a plan as its own document. In the Agent layout an editor opens next to the chat on its own;
 * the plan is shown rendered, the way it reads best.
 */
export async function openPlanFile(file: string, preserveFocus = false): Promise<void> {
	const uri = vscode.Uri.file(file);
	try {
		await vscode.commands.executeCommand('vscode.openWith', uri, PREVIEW_EDITOR, { preview: false, preserveFocus });
	} catch {
		await vscode.window.showTextDocument(uri, { preview: false, preserveFocus });
	}
}

/*
 * A plan belongs to the session that made it: it shows while that session is in front, goes away
 * when another one is, and comes back when you return to it. Closing its tab yourself ends that.
 */

/** The chat in front, as the chat input reports it. */
let focusedChat: string | undefined;
/** The plan each chat shows in this window. */
const shownPlans = new Map<string, string>();
/** Plan tabs this code is closing, so their close is not taken as the user's. */
const closingByUs = new Set<string>();

function samePath(a: string, b: string): boolean {
	return path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
}

/** The open plan tabs: rendered or as text, for any file a chat has shown. */
function planTabs(): { tab: vscode.Tab; file: string }[] {
	const files = [...shownPlans.values()];
	const found: { tab: vscode.Tab; file: string }[] = [];
	for (const group of vscode.window.tabGroups.all) {
		for (const tab of group.tabs) {
			const input = tab.input;
			const uri = input instanceof vscode.TabInputCustom || input instanceof vscode.TabInputText ? input.uri : undefined;
			const file = uri?.scheme === 'file' ? files.find(candidate => samePath(candidate, uri.fsPath)) : undefined;
			if (file !== undefined) {
				found.push({ tab, file });
			}
		}
	}
	return found;
}

/** Shows a chat's plan and remembers it belongs to that chat. */
export async function showChatPlan(chatKey: string | undefined, file: string, preserveFocus = false): Promise<void> {
	if (chatKey !== undefined) {
		shownPlans.set(chatKey, file);
	}
	await openPlanFile(file, preserveFocus);
}

/** Another chat came to the front: only its own plan stays open. */
async function focusChat(chatKey: string | undefined): Promise<void> {
	if (chatKey === focusedChat) {
		return;
	}
	focusedChat = chatKey;
	const own = chatKey === undefined ? undefined : shownPlans.get(chatKey);
	const others = planTabs().filter(({ file }) => own === undefined || !samePath(file, own));
	if (others.length > 0) {
		others.forEach(({ file }) => closingByUs.add(path.resolve(file).toLowerCase()));
		await vscode.window.tabGroups.close(others.map(({ tab }) => tab), true).then(undefined, () => false);
		others.forEach(({ file }) => closingByUs.delete(path.resolve(file).toLowerCase()));
	}
	if (own !== undefined && fs.existsSync(own) && !planTabs().some(({ file }) => samePath(file, own))) {
		await openPlanFile(own, true);
	}
}

/** The session a row command is about, as the chat knows it (`pi:/<id>`). */
function sessionKeyOf(item: unknown): string | undefined {
	const resource = (item as { resource?: unknown } | undefined)?.resource ?? item;
	return resource instanceof vscode.Uri ? resource.toString() : typeof resource === 'string' ? resource : undefined;
}

/** The session id a row command receives (`pi:/<id>`). */
function sessionIdOf(item: unknown): string | undefined {
	const resource = (item as { resource?: unknown } | undefined)?.resource ?? item;
	const text = resource instanceof vscode.Uri ? resource.toString() : typeof resource === 'string' ? resource : undefined;
	return text?.startsWith('pi:') ? text.split('/').pop() : undefined;
}

export function registerPlanMode(context: vscode.ExtensionContext, distributionRoot: string): vscode.Disposable {
	const plansDir = (): string => plansDirOf(chatAgentDir(distributionRoot), context.globalStorageUri.fsPath);
	stepsDir = plansDir;
	return vscode.Disposable.from(
		vscode.commands.registerCommand(OPEN_STEPS_COMMAND, async () => {
			const file = steps.latest();
			if (file === undefined) {
				void vscode.window.showInformationMessage(vscode.l10n.t('There’s no plan to show yet. It appears here as soon as the agent writes its steps.'));
				return;
			}
			// The step list belongs to the chat in front, so it closes with the same rule as a plan:
			// opening it directly left it on screen after switching to another session.
			await showChatPlan(focusedChat, file);
		}),
		vscode.commands.registerCommand(OPEN_PLAN_COMMAND, (file: unknown) => typeof file === 'string' ? showChatPlan(focusedChat, file) : undefined),
		vscode.commands.registerCommand(PLAN_FOCUS_CHAT_COMMAND, (chatKey: unknown) => focusChat(typeof chatKey === 'string' && chatKey.length > 0 ? chatKey : undefined)),
		// A plan tab you close yourself stays closed when you come back to its session.
		vscode.window.tabGroups.onDidChangeTabs(event => {
			for (const tab of event.closed) {
				const input = tab.input;
				const uri = input instanceof vscode.TabInputCustom || input instanceof vscode.TabInputText ? input.uri : undefined;
				if (uri?.scheme !== 'file' || closingByUs.has(path.resolve(uri.fsPath).toLowerCase())) {
					continue;
				}
				for (const [key, file] of shownPlans) {
					if (samePath(file, uri.fsPath)) {
						shownPlans.delete(key);
					}
				}
			}
		}),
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
			const plan = id === undefined ? undefined : existingPlan(plansDir(), id);
			const lists = id === undefined ? [] : savedSteps(plansDir(), id);
			if (plan === undefined && lists.length === 0) {
				void vscode.window.showInformationMessage(vscode.l10n.t('This session doesn’t have a plan yet. Turn on Plan in the chat to make one.'));
				return;
			}
			if (lists.length === 0 && plan !== undefined) {
				await showChatPlan(sessionKeyOf(item) ?? focusedChat, plan);
				return;
			}
			// Several plans: the one made in Plan mode first, then every step list, newest first.
			const picks: (vscode.QuickPickItem & { file: string })[] = [
				...(plan === undefined ? [] : [{ label: `$(book) ${path.basename(plan, '.md')}`, description: vscode.l10n.t('Plan'), file: plan }]),
				...lists.map(file => ({ label: `$(checklist) ${path.basename(file, '.md').slice(17) || vscode.l10n.t('Steps')}`, description: path.basename(file).slice(0, 16).replace(/-(\d\d)$/, ':$1'), file })),
			];
			const picked = picks.length === 1 ? picks[0] : await vscode.window.showQuickPick(picks, { placeHolder: vscode.l10n.t('Which plan do you want to open?') });
			if (picked !== undefined) {
				await showChatPlan(sessionKeyOf(item) ?? focusedChat, picked.file);
			}
		}),
		onDidChangePlanning(() => {
			void Promise.resolve(vscode.commands.executeCommand(PLAN_CHIP_REFRESH_COMMAND)).catch(() => undefined);
		}),
	);
}
