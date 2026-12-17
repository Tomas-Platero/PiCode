/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** The commands the editor's Review page calls; the git itself is in `review-repo.ts`. */

import * as path from 'node:path';
import * as vscode from 'vscode';
import type { ReviewResult } from './review-git.ts';
import { commitDetail, commitFileDiff, fileDiff, repoAction, repoLog, repoState, type DiffSide, type RepoAction, type RepoFile } from './review-repo.ts';
import { githubRepoOf, defaultBranchOf } from './session-git.ts';

/** Undoes what is not staged in one file. A new file goes to the bin, so it can be taken back. */
async function discard(root: string, file: RepoFile): Promise<ReviewResult> {
	if (!file.untracked) {
		return repoAction(root, { kind: 'discard', paths: [file.path] });
	}
	try {
		await vscode.workspace.fs.delete(vscode.Uri.file(path.join(root, file.path)), { useTrash: true });
		return { ok: true, detail: '' };
	} catch (error) {
		return { ok: false, detail: error instanceof Error ? error.message : String(error) };
	}
}

/** Where to open a pull request for the branch on GitHub; undefined for other hosts. */
async function pullRequestUrl(root: string, branch: string): Promise<string | undefined> {
	const [repo, base] = await Promise.all([githubRepoOf(root), defaultBranchOf(root)]);
	const target = base ?? 'main';
	return repo === undefined || branch === '' || branch === target
		? undefined
		: `https://github.com/${repo}/compare/${encodeURIComponent(target)}...${encodeURIComponent(branch)}?expand=1`;
}

export function registerReviewCommands(): vscode.Disposable {
	return vscode.Disposable.from(
		vscode.commands.registerCommand('picode.review.repo', (folder: unknown) => typeof folder === 'string' ? repoState(folder) : undefined),
		vscode.commands.registerCommand('picode.review.fileDiff', (root: string, file: RepoFile, side: DiffSide) => fileDiff(root, file, side)),
		vscode.commands.registerCommand('picode.review.action', (root: string, action: RepoAction) => repoAction(root, action)),
		vscode.commands.registerCommand('picode.review.discard', discard),
		vscode.commands.registerCommand('picode.review.log', (root: string) => repoLog(root)),
		vscode.commands.registerCommand('picode.review.detail', (root: string, hash: string) => commitDetail(root, hash)),
		vscode.commands.registerCommand('picode.review.commitDiff', (root: string, hash: string, file: string, from?: string) => commitFileDiff(root, hash, file, from)),
		vscode.commands.registerCommand('picode.review.pullRequestUrl', pullRequestUrl),
	);
}
