/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkFolders, type FolderRules } from './folders.js';

export type MobileWorkspaceKind = 'workspace' | 'project';

/** One workspace (several folders) or project (one folder) as the phone sees it. */
export interface MobileWorkspace {
	readonly id: string;
	readonly name: string;
	readonly kind: MobileWorkspaceKind;
	readonly folders: readonly string[];
	/** Primary folder: a session started here runs with this cwd. */
	readonly cwd: string;
	readonly current: boolean;
}

export interface MobileWorkspacesSnapshot {
	readonly current: string | null;
	readonly workspaces: readonly MobileWorkspace[];
}

export function emptyWorkspaces(): MobileWorkspacesSnapshot {
	return { current: null, workspaces: [] };
}

/** The folders of the workspace/project PiCode has open right now, or undefined when none is known. */
export function currentWorkspaceFolders(snapshot: MobileWorkspacesSnapshot): string[] | undefined {
	const current = snapshot.workspaces.find(workspace => workspace.current);
	return current === undefined ? undefined : [...current.folders];
}

export function workspacesFile(stateDir: string): string {
	return join(stateDir, 'workspaces.json');
}

/** Validate an untrusted snapshot from the window; unsafe or malformed workspaces are dropped, never half-shown. */
export function parseWorkspacesSnapshot(raw: unknown, rules?: FolderRules): MobileWorkspacesSnapshot {
	if (typeof raw !== 'object' || raw === null) {
		return emptyWorkspaces();
	}
	const list = (raw as Record<string, unknown>)['workspaces'];
	if (!Array.isArray(list)) {
		return emptyWorkspaces();
	}
	const workspaces: MobileWorkspace[] = [];
	const seenIds = new Set<string>();
	const seenFolders = new Set<string>();
	let currentId: string | null = null;
	for (const entry of list.slice(0, 50)) {
		if (typeof entry !== 'object' || entry === null) {
			continue;
		}
		const item = entry as Record<string, unknown>;
		const id = typeof item['id'] === 'string' ? item['id'].trim() : '';
		const name = typeof item['name'] === 'string' ? item['name'].trim() : '';
		const kind = item['kind'] === 'workspace' || item['kind'] === 'project' ? item['kind'] : undefined;
		const rawFolders = Array.isArray(item['folders']) ? item['folders'].filter((folder): folder is string => typeof folder === 'string' && folder.length > 0).slice(0, 100) : [];
		if (id.length === 0 || id.length > 1000 || name.length === 0 || name.length > 300 || kind === undefined || rawFolders.length === 0) {
			continue;
		}
		if (seenIds.has(id.toLowerCase())) {
			continue;
		}
		let folders: string[] = rawFolders;
		if (rules !== undefined) {
			const checked = checkFolders(rawFolders, rules);
			if (checked.rejected.length > 0 || checked.accepted.length === 0) {
				continue;
			}
			folders = checked.accepted;
		}
		const folderKey = folders.map(folder => folder.replace(/[\\/]+$/, '').toLowerCase()).join('|');
		if (seenFolders.has(folderKey)) {
			continue;
		}
		const isCurrent = item['current'] === true && currentId === null;
		if (isCurrent) {
			currentId = id;
		}
		seenIds.add(id.toLowerCase());
		seenFolders.add(folderKey);
		// The primary folder is always the session root; extra folders of a workspace ride along as peers.
		workspaces.push({ id, name, kind, folders, cwd: folders[0], current: false });
	}
	return {
		current: currentId,
		workspaces: workspaces.map(workspace => ({ ...workspace, current: workspace.id === currentId })),
	};
}

export function readMobileWorkspaces(stateDir: string, rules?: FolderRules): MobileWorkspacesSnapshot {
	try {
		return parseWorkspacesSnapshot(JSON.parse(readFileSync(workspacesFile(stateDir), 'utf8')), rules);
	} catch {
		return emptyWorkspaces();
	}
}

export function writeMobileWorkspaces(stateDir: string, snapshot: MobileWorkspacesSnapshot): void {
	mkdirSync(stateDir, { recursive: true });
	const tmp = `${workspacesFile(stateDir)}.tmp`;
	writeFileSync(tmp, JSON.stringify(snapshot, null, 2));
	renameSync(tmp, workspacesFile(stateDir));
}

export function sameWorkspaces(a: MobileWorkspacesSnapshot, b: MobileWorkspacesSnapshot): boolean {
	return JSON.stringify(a) === JSON.stringify(b);
}
