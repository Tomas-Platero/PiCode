/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from 'vscode';
import { escapeHtml } from './agent-transcript';

/**
 * A long-running job's output as a panel of its own, kept up to date while it runs.
 *
 * The panel reads the source every few hundred milliseconds, swaps only the text and the state pill
 * in place (keeping what the owner scrolled to), and follows the bottom while the output grows.
 * Asking again for the same key shows the panel that is already open.
 */

export type LiveOutputState = 'running' | 'finished' | 'failed' | 'stopped';

export interface LiveOutputSnapshot {
	readonly text: string;
	readonly state: LiveOutputState;
}

export interface LiveOutputOptions {
	/** Opens one panel per key. */
	readonly key: string;
	readonly title: string;
	/** What the output is now and how it stands. */
	readonly source: () => Promise<LiveOutputSnapshot>;
}

const open = new Map<string, vscode.WebviewPanel>();
const POLL_MS = 700;

export function showLiveOutput(options: LiveOutputOptions): void {
	const existing = open.get(options.key);
	if (existing !== undefined) {
		existing.reveal(undefined, true);
		return;
	}
	const panel = vscode.window.createWebviewPanel(
		'picode.liveOutput',
		options.title,
		{ viewColumn: vscode.ViewColumn.Active, preserveFocus: false },
		{ enableScripts: true, retainContextWhenHidden: true },
	);
	open.set(options.key, panel);
	const nonce = Math.random().toString(36).slice(2) + Date.now().toString(36);
	panel.webview.html = shell(nonce, panel.webview.cspSource, options.title);

	let timer: ReturnType<typeof setInterval> | undefined;
	let reading = false;
	let disposed = false;
	const read = async (): Promise<void> => {
		if (reading || disposed) {
			return;
		}
		reading = true;
		try {
			const next = await options.source();
			if (disposed) {
				return;
			}
			await panel.webview.postMessage({
				text: next.text,
				state: next.state,
				label: stateLabel(next.state),
				running: next.state === 'running',
			});
			if (next.state !== 'running' && timer !== undefined) {
				clearInterval(timer);
				timer = undefined;
			}
		} catch {
			// The panel is a window onto the output; a failed read leaves what was drawn.
		} finally {
			reading = false;
		}
	};
	const messages = panel.webview.onDidReceiveMessage((message: unknown) => {
		if ((message as { ready?: unknown } | null)?.ready === true) {
			void read();
			if (timer === undefined) {
				timer = setInterval(() => void read(), POLL_MS);
			}
		}
	});
	panel.onDidDispose(() => {
		disposed = true;
		if (timer !== undefined) {
			clearInterval(timer);
		}
		messages.dispose();
		open.delete(options.key);
	});
}

function stateLabel(state: LiveOutputState): string {
	switch (state) {
		case 'running': return vscode.l10n.t('Running');
		case 'failed': return vscode.l10n.t('Failed');
		case 'stopped': return vscode.l10n.t('Stopped');
		default: return vscode.l10n.t('Done');
	}
}

function shell(nonce: string, cspSource: string, title: string): string {
	return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}' ${escapeHtml(cspSource)}; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style nonce="${nonce}">
body { font-family: var(--vscode-font-family); color: var(--vscode-foreground); background: var(--vscode-editor-background); margin: 0; padding: 22px 26px 40px; }
.page { max-width: 1000px; margin: 0 auto; }
header { display: flex; align-items: center; gap: 10px; margin-bottom: 14px; }
.what { font-size: 18px; font-weight: 600; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pill { flex: none; padding: 2px 10px; border-radius: 999px; font-size: 12px; background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); }
.pill[data-state="running"] { background: color-mix(in srgb, var(--vscode-progressBar-background, #0e70c0) 22%, transparent); color: var(--vscode-foreground); }
.pill[data-state="finished"] { background: var(--vscode-testing-iconPassed, #3fb950); color: #fff; }
.pill[data-state="failed"] { background: var(--vscode-testing-iconFailed, #f85149); color: #fff; }
.pill.hidden { display: none; }
pre { margin: 0; padding: 12px 14px; background: var(--vscode-textCodeBlock-background); border: 1px solid var(--vscode-widget-border, var(--vscode-panel-border)); border-radius: 8px; font-family: var(--vscode-editor-font-family); font-size: 12px; line-height: 1.5; white-space: pre-wrap; word-break: break-word; }
</style></head>
<body><div class="page"><header><div class="what">${escapeHtml(title)}</div><span class="pill hidden" id="state"></span></header><pre id="output"></pre></div>
<script nonce="${nonce}">
const vscode = acquireVsCodeApi();
const output = document.getElementById('output');
const state = document.getElementById('state');
let follow = true;
window.addEventListener('scroll', () => {
	follow = window.innerHeight + window.scrollY >= document.body.scrollHeight - 40;
});
window.addEventListener('message', (event) => {
	const data = event.data;
	if (typeof data.text === 'string') {
		if (output.textContent !== data.text) {
			output.textContent = data.text;
			if (follow) {
				window.scrollTo(0, document.body.scrollHeight);
			}
		}
	}
	if (typeof data.label === 'string') {
		state.textContent = data.label;
		state.dataset.state = data.state;
		state.classList.remove('hidden');
	}
});
vscode.postMessage({ ready: true });
</script></body></html>`;
}
