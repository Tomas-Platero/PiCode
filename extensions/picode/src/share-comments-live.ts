/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The comments people leave on shared files, inside PiCode: a notice when a new one arrives, and a
 * list to ask for the fix, put the new version under the same link, or mark it done.
 */

import * as vscode from 'vscode';
import * as path from 'node:path';
import { cloud, explain, PICODE_API } from './cloud-copies';
import { commentsOf, fixPrompt, type ShareComment } from './share-comments';

export const COMMENTS_COMMAND_ID = 'picode.clientComments';
const SEEN_KEY = 'picode.shareComments.seen';
const CHECK_EVERY_MS = 10 * 60_000;

async function readComments(): Promise<ShareComment[]> {
	return commentsOf(await (await cloud(`${PICODE_API}/share/comments`)).json());
}

/** The file on this computer with that name, if PiCode made it. */
async function localFile(name: string): Promise<string | undefined> {
	const listed = await Promise.resolve(vscode.commands.executeCommand('picode.artifacts.list')).catch(() => undefined) as { artifacts?: { name?: string; path?: string; kind?: string; createdAt?: number }[] } | { name?: string; path?: string; kind?: string; createdAt?: number }[] | undefined;
	const artifacts = Array.isArray(listed) ? listed : listed?.artifacts ?? [];
	return artifacts.filter(artifact => artifact.name === name && artifact.kind !== 'link').sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))[0]?.path;
}

async function updateLink(comment: ShareComment): Promise<void> {
	const known = await localFile(comment.fileName);
	const picked = (await vscode.window.showOpenDialog({
		canSelectMany: false,
		defaultUri: known === undefined ? undefined : vscode.Uri.file(known),
		title: vscode.l10n.t('Choose the new version of {0}', comment.fileName),
		openLabel: vscode.l10n.t('Update the link'),
	}))?.[0];
	if (picked === undefined) {
		return;
	}
	if (path.extname(picked.fsPath).toLowerCase() !== path.extname(comment.fileName).toLowerCase()) {
		void vscode.window.showWarningMessage(vscode.l10n.t('The new version has to be the same kind of file as {0}.', comment.fileName));
		return;
	}
	const bytes = await vscode.workspace.fs.readFile(picked);
	await cloud(`${PICODE_API}/share/${comment.shareId}`, { method: 'PUT', body: Buffer.from(bytes), headers: { 'content-type': 'application/octet-stream' } });
	void vscode.window.showInformationMessage(vscode.l10n.t('Done. The same link now shows the new version.'));
}

async function act(comment: ShareComment): Promise<void> {
	const fix = { label: `$(sparkle) ${vscode.l10n.t('Ask PiCode to fix it')}`, id: 'fix' };
	const update = { label: `$(cloud-upload) ${vscode.l10n.t('Put the new version on the same link')}`, id: 'update' };
	const done = { label: `$(check) ${vscode.l10n.t('Mark as done')}`, id: 'done' };
	const picked = await vscode.window.showQuickPick([fix, update, done], { title: comment.fileName, placeHolder: comment.text });
	try {
		if (picked?.id === 'fix') {
			// Left in the box, not sent: the person reads it and decides.
			await vscode.commands.executeCommand('workbench.action.chat.open', { query: fixPrompt(comment, await localFile(comment.fileName)), isPartialQuery: true });
		} else if (picked?.id === 'update') {
			await updateLink(comment);
		} else if (picked?.id === 'done') {
			await cloud(`${PICODE_API}/share/${comment.shareId}/comments/${comment.id}`, { method: 'DELETE' });
		}
	} catch (error) {
		void vscode.window.showWarningMessage(explain(error));
	}
}

async function showComments(): Promise<void> {
	let comments: ShareComment[];
	try {
		comments = await readComments();
	} catch (error) {
		void vscode.window.showWarningMessage(explain(error));
		return;
	}
	if (comments.length === 0) {
		void vscode.window.showInformationMessage(vscode.l10n.t('No comments yet. Share a file from your Library and whoever opens the link can write to you.'));
		return;
	}
	const picked = await vscode.window.showQuickPick(comments.map(comment => ({
		label: `$(comment) ${comment.text.replace(/\s+/g, ' ')}`,
		description: comment.author || vscode.l10n.t('Someone'),
		detail: `${comment.fileName} · ${new Date(comment.createdAt).toLocaleString(vscode.env.language)}`,
		comment,
	})), { title: vscode.l10n.t('Comments on your shared files') });
	if (picked !== undefined) {
		await act(picked.comment);
	}
}

export function startShareComments(state: vscode.Memento): vscode.Disposable {
	/** One notice per new comment. Without an account or Pro the check stays quiet. */
	const check = async (): Promise<void> => {
		const comments = await readComments().catch(() => undefined);
		if (comments === undefined) {
			return;
		}
		const seen = new Set(state.get<string[]>(SEEN_KEY, []));
		const fresh = comments.filter(comment => !seen.has(comment.id));
		await state.update(SEEN_KEY, comments.map(comment => comment.id));
		if (fresh.length === 0) {
			return;
		}
		const show = vscode.l10n.t('See it');
		const message = fresh.length === 1
			? vscode.l10n.t('New comment on {0}', fresh[0].fileName)
			: vscode.l10n.t('{0} new comments on your shared files', fresh.length);
		if (await vscode.window.showInformationMessage(message, show) === show) {
			await showComments();
		}
	};
	const first = setTimeout(() => void check(), 30_000);
	const every = setInterval(() => void check(), CHECK_EVERY_MS);
	return vscode.Disposable.from(
		new vscode.Disposable(() => { clearTimeout(first); clearInterval(every); }),
		vscode.commands.registerCommand(COMMENTS_COMMAND_ID, showComments),
	);
}
