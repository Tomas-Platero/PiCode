/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Pulse and savings inside the editor: the page, the question before switching AI mid-conversation,
 * and the counting of answers and undos that feeds the page.
 */

import * as vscode from 'vscode';
import * as fsp from 'node:fs/promises';
import * as path from 'node:path';
import { cacheSavings, PulseBook, switchCost, type ModelPulse, type Savings } from './pulse';
import { parseTranscript } from './wellbeing-report';
import { escapeText } from './office-preview';

export const PULSE_COMMAND_ID = 'picode.pulse';
const STORAGE_KEY = 'picode.pulse';
const QUIET_KEY = 'picode.pulse.noSwitchWarning';
const PERIOD_MS = 30 * 86_400_000;
/** With fewer answers than this, a percentage says nothing about an AI. */
const ENOUGH_ANSWERS = 5;

let book: PulseBook | undefined;
let state: vscode.Memento | undefined;

export function recordAnswer(model: string, id: string): void {
	book?.answered(model, id, Date.now());
}

export function recordUndone(ids: readonly string[]): void {
	book?.undone(ids);
}

/**
 * Asks before a switch of AI that would make the new one read a long conversation from scratch.
 * `false` means the person would rather not send.
 */
export async function confirmModelSwitch(entries: readonly unknown[], next: string): Promise<boolean> {
	const tokens = switchCost(entries, next, Date.now());
	if (tokens === undefined || state?.get<boolean>(QUIET_KEY) === true) {
		return true;
	}
	const go = vscode.l10n.t('Switch anyway');
	const quiet = vscode.l10n.t('Don’t ask again');
	const answer = await vscode.window.showWarningMessage(
		vscode.l10n.t('Switch AI in the middle of this conversation?'),
		{ modal: true, detail: vscode.l10n.t('The new one has to read everything again, about {0} tokens, so this message will cost more. Staying with the same AI is cheaper.', tokens.toLocaleString(vscode.env.language)) },
		go,
		quiet,
	);
	if (answer === quiet) {
		await state?.update(QUIET_KEY, true);
	}
	return answer !== undefined;
}

async function readSavings(sessionsDir: string, since: number): Promise<Savings> {
	const transcripts: unknown[][] = [];
	for (const project of await fsp.readdir(sessionsDir).catch(() => [])) {
		const folder = path.join(sessionsDir, project);
		for (const file of await fsp.readdir(folder).catch(() => [])) {
			const full = path.join(folder, file);
			if (file.endsWith('.jsonl') && (await fsp.stat(full).then(stat => stat.mtimeMs, () => 0)) >= since) {
				transcripts.push(parseTranscript(await fsp.readFile(full, 'utf8').catch(() => '')));
			}
		}
	}
	return cacheSavings(transcripts, since);
}

function modelRow(pulse: ModelPulse): string {
	const kept = Math.round((1 - pulse.undone / pulse.answers) * 100);
	const detail = pulse.answers < ENOUGH_ANSWERS
		? vscode.l10n.t('Too soon to say · {0} answers', pulse.answers)
		: vscode.l10n.t('You kept {0}% · {1} answers', kept, pulse.answers);
	return `<li><div class="row"><strong>${escapeText(pulse.model.slice(pulse.model.indexOf('/') + 1))}</strong><span class="muted">${escapeText(detail)}</span></div><div class="bar"><i style="width:${pulse.answers < ENOUGH_ANSWERS ? 0 : kept}%"></i></div></li>`;
}

function page(savings: Savings, models: readonly ModelPulse[]): string {
	const money = new Intl.NumberFormat(vscode.env.language, { style: 'currency', currency: 'USD' }).format(savings.money);
	const reused = vscode.l10n.t('{0} tokens reused instead of paid again', savings.tokens.toLocaleString(vscode.env.language));
	const saved = savings.tokens === 0
		? `<p class="muted">${escapeText(vscode.l10n.t('Nothing saved yet. It adds up as you chat.'))}</p>`
		: `${savings.money >= 0.01 ? `<p class="big">≈ ${escapeText(money)}</p>` : ''}<p class="muted">${escapeText(reused)}</p>`;
	const pulse = models.length === 0
		? `<p class="muted">${escapeText(vscode.l10n.t('Nothing to compare yet. Once PiCode has changed some files, you will see here which AI you keep the most work from.'))}</p>`
		: `<ul>${models.map(modelRow).join('')}</ul>`;
	return `<!doctype html>
<html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';">
<style>
body { font-family: var(--vscode-font-family); color: var(--vscode-foreground); padding: 24px; }
main { max-width: 560px; margin: 0 auto; }
section { border: 1px solid var(--vscode-widget-border, rgba(128,128,128,.25)); border-radius: 12px; padding: 18px 20px; margin-bottom: 16px; }
h2 { font-size: 14px; margin: 0 0 12px; }
.big { font-size: 34px; font-weight: 600; margin: 0; color: var(--vscode-charts-green); }
.muted { color: var(--vscode-descriptionForeground); }
ul { list-style: none; padding: 0; margin: 0; }
li { margin-bottom: 14px; }
.row { display: flex; justify-content: space-between; gap: 12px; margin-bottom: 6px; }
.bar { height: 6px; border-radius: 3px; background: rgba(128,128,128,.2); overflow: hidden; }
.bar i { display: block; height: 100%; background: var(--vscode-charts-blue); }
</style></head><body><main>
<section><h2>💰 ${escapeText(vscode.l10n.t('Saved in the last 30 days'))}</h2>${saved}</section>
<section><h2>📊 ${escapeText(vscode.l10n.t('Which AI works best for you'))}</h2>${pulse}</section>
</main></body></html>`;
}

let panel: vscode.WebviewPanel | undefined;

async function showPulse(sessionsDir: () => string): Promise<void> {
	if (panel === undefined) {
		panel = vscode.window.createWebviewPanel('picode.pulse', vscode.l10n.t('Pulse and savings'), vscode.ViewColumn.Active, { localResourceRoots: [] });
		panel.onDidDispose(() => panel = undefined);
	} else {
		panel.reveal();
	}
	const since = Date.now() - PERIOD_MS;
	const savings = await readSavings(sessionsDir(), since);
	if (panel !== undefined) {
		panel.webview.html = page(savings, book?.models(since) ?? []);
	}
}

export function startPulse(memento: vscode.Memento, sessionsDir: () => string): vscode.Disposable {
	state = memento;
	book = new PulseBook({ load: () => memento.get(STORAGE_KEY), save: value => void memento.update(STORAGE_KEY, value) });
	return vscode.commands.registerCommand(PULSE_COMMAND_ID, () => showPulse(sessionsDir));
}
