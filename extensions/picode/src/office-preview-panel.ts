/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The tab that shows a spreadsheet or a Word document inside PiCode. No scripts run in it; the
 * one thing it can do is ask to open the file in the program the computer uses for it.
 */

import * as vscode from 'vscode';
import { readFile, stat } from 'node:fs/promises';
import { basename, extname } from 'node:path';
import { csvRows, docxHtml, escapeText, MAX_ROWS, tableHtml, xlsxSheets } from './office-preview';

const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const OPEN_OUTSIDE_COMMAND = 'picode.artifacts.openOutside';

const open = new Map<string, vscode.WebviewPanel>();

interface Body {
	readonly kind: 'sheet' | 'doc';
	readonly html: string;
}

function note(text: string): string {
	return `<p class="muted">${escapeText(text)}</p>`;
}

function tableSection(rows: string[][], cut: boolean): string {
	if (rows.length === 0) {
		return note(vscode.l10n.t('This sheet is empty.'));
	}
	return `<div class="scroll">${tableHtml(rows)}</div>${cut ? note(vscode.l10n.t('Only the first {0} rows are shown.', MAX_ROWS)) : ''}`;
}

async function bodyOf(path: string): Promise<Body> {
	const extension = extname(path).toLowerCase();
	const kind = extension === '.docx' ? 'doc' : 'sheet';
	if ((await stat(path)).size > MAX_FILE_BYTES) {
		return { kind, html: note(vscode.l10n.t('This file is too big to show here.')) };
	}
	const bytes = await readFile(path);
	if (extension === '.docx') {
		return { kind, html: docxHtml(bytes) };
	}
	if (extension === '.csv') {
		const rows = csvRows(bytes.toString('utf8'), MAX_ROWS + 1);
		return { kind, html: tableSection(rows.slice(0, MAX_ROWS), rows.length > MAX_ROWS) };
	}
	const sheets = xlsxSheets(bytes);
	return { kind, html: sheets.map(sheet => `${sheets.length > 1 ? `<h2>${escapeText(sheet.name)}</h2>` : ''}${tableSection(sheet.rows, sheet.cut)}`).join('') };
}

function page(path: string, body: Body): string {
	const outside = `command:${OPEN_OUTSIDE_COMMAND}?${encodeURIComponent(JSON.stringify([path]))}`;
	return `<!doctype html>
<html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:;">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
body { padding: 0 24px 48px; font-family: var(--vscode-font-family); font-size: 13px; line-height: 1.55; color: var(--vscode-foreground); }
header { position: sticky; top: 0; display: flex; gap: 16px; align-items: center; justify-content: space-between; padding: 14px 0; margin-bottom: 12px; background: var(--vscode-editor-background); border-bottom: 1px solid var(--vscode-widget-border, rgba(128,128,128,.25)); }
header strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; }
header a { flex: none; padding: 4px 12px; border-radius: 6px; text-decoration: none; color: var(--vscode-button-secondaryForeground); background: var(--vscode-button-secondaryBackground); }
.doc main { max-width: 760px; margin: 0 auto; font-size: 14px; }
.doc img { max-width: 100%; height: auto; }
.scroll { overflow-x: auto; }
table { border-collapse: collapse; margin: 8px 0 16px; }
td { border: 1px solid var(--vscode-widget-border, rgba(128,128,128,.35)); padding: 4px 10px; vertical-align: top; }
.sheet td { white-space: pre-wrap; max-width: 420px; }
.sheet tr:first-child td { font-weight: 600; background: rgba(128,128,128,.12); }
td p { margin: 0; }
h2 { font-size: 15px; margin: 24px 0 4px; }
.muted { color: var(--vscode-descriptionForeground); }
</style></head>
<body class="${body.kind}"><header><strong>${escapeText(basename(path))}</strong><a href="${escapeText(outside)}">${escapeText(vscode.l10n.t('Open in another app'))}</a></header>
<main>${body.html}</main></body></html>`;
}

export async function showOfficePreview(path: string): Promise<void> {
	let panel = open.get(path);
	if (panel === undefined) {
		panel = vscode.window.createWebviewPanel('picode.filePreview', basename(path), vscode.ViewColumn.Active, { enableCommandUris: [OPEN_OUTSIDE_COMMAND], localResourceRoots: [] });
		open.set(path, panel);
		panel.onDidDispose(() => open.delete(path));
	} else {
		panel.reveal();
	}
	// Read again on every open: the file may have been rewritten since.
	const body = await bodyOf(path).catch((): Body => ({ kind: 'doc', html: note(vscode.l10n.t('This file could not be read.')) }));
	panel.webview.html = page(path, body);
}
