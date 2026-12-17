/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { extUriIgnorePathCase } from '../../../../base/common/resources.js';
import { URI } from '../../../../base/common/uri.js';
import { IWorkspaceFolder } from '../../../../platform/workspace/common/workspace.js';
import { IAgentSession } from '../../chat/browser/agentSessions/agentSessionsModel.js';

/**
 * The folder a conversation's provider reports it worked in, as the disk writes it. pi's own
 * transcripts carry their header's folder; sessions from other providers may name a repository or
 * a worktree instead. Nothing is guessed when the provider says nothing.
 */
export function sessionProjectPath(session: IAgentSession): string | undefined {
	const metadata = session.metadata;
	return typeof metadata?.workingDirectoryPath === 'string' ? metadata.workingDirectoryPath
		: typeof metadata?.repositoryPath === 'string' ? metadata.repositoryPath
			: typeof metadata?.worktreePath === 'string' ? metadata.worktreePath
				: undefined;
}

/** Whether the provider marks this conversation as one that worked in a worktree copy. */
function isWorktreeSession(session: IAgentSession): boolean {
	const metadata = session.metadata;
	if (typeof metadata?.worktreePath === 'string') {
		return true;
	}
	const git = metadata?.picodeGit;
	return typeof git === 'object' && git !== null && (git as { worktree?: unknown }).worktree === true;
}

/**
 * Which project a conversation belongs to, when its provider says so: the folder the row reports
 * working in, snapped to the workspace folder that holds it.
 *
 * pi's own transcripts publish no folder unless their header names one, so they answer `undefined`
 * here and stay in the list whatever project is picked — a conversation is never hidden by a guess.
 */
export function projectOfSession(session: IAgentSession, folders: readonly IWorkspaceFolder[]): string | undefined {
	const raw = sessionProjectPath(session);
	if (!raw) {
		return undefined;
	}
	const candidate = URI.file(raw);
	let best: { uri: string; length: number } | undefined;
	// Paths are compared the way the disk writes them: `C:\Proj` and `c:\proj` are the same folder.
	for (const folder of folders) {
		if (extUriIgnorePathCase.isEqualOrParent(candidate, folder.uri) && (best === undefined || folder.uri.path.length > best.length)) {
			best = { uri: folder.uri.toString(), length: folder.uri.path.length };
		}
	}
	return best?.uri;
}

/**
 * Whether a conversation belongs to the open workspace: either its provider places it in one of
 * the workspace folders, or it cannot be placed anywhere (no folder of its own), or it is a
 * worktree copy that lives beside the repository. Only a conversation the provider positively
 * places in another project is left out — the same honest rule the sessions column follows.
 */
export function sessionBelongsToWorkspace(session: IAgentSession, folders: readonly IWorkspaceFolder[]): boolean {
	if (projectOfSession(session, folders) !== undefined) {
		return true;
	}
	if (sessionProjectPath(session) === undefined) {
		return true;
	}
	return isWorktreeSession(session);
}
