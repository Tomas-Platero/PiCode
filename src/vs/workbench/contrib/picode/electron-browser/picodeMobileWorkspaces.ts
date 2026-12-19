/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { onUnexpectedError } from '../../../../base/common/errors.js';
import { Disposable, toDisposable } from '../../../../base/common/lifecycle.js';
import { basename } from '../../../../base/common/resources.js';
import { IWorkspaceContextService } from '../../../../platform/workspace/common/workspace.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { setMobileWorkspaces } from './picodeMobileIpc.js';

export interface MobileWorkspaceEntry {
	readonly id: string;
	readonly name: string;
	readonly kind: 'workspace' | 'project';
	readonly folders: readonly string[];
	readonly cwd: string;
	readonly current: boolean;
}

export interface MobileWorkspacesSnapshot {
	readonly current: string | null;
	readonly workspaces: readonly MobileWorkspaceEntry[];
}

const stripWorkspaceExtension = (name: string) => name.replace(/\.code-workspace$/i, '') || name;

/**
 * Only what PiCode has open right now: several folders are a workspace, one folder is a project.
 * Older recently-opened folders are not offered; the phone mirrors the Projects column of this window.
 */
export function collectMobileWorkspaces(workspaceService: IWorkspaceContextService): MobileWorkspacesSnapshot {
	const current = workspaceService.getWorkspace();
	const folders = current.folders.map(folder => folder.uri.fsPath).filter(path => path.length > 0);
	if (folders.length === 0) {
		return { current: null, workspaces: [] };
	}
	const configuration = current.configuration;
	const kind: MobileWorkspaceEntry['kind'] = configuration !== undefined || folders.length > 1 ? 'workspace' : 'project';
	const configName = configuration !== undefined ? basename(configuration) : '';
	// Untitled workspaces live in a generated workspace.json; name those after their folders instead.
	const workspaceName = configName !== '' && !/^workspace\.json$/i.test(configName) ? stripWorkspaceExtension(configName) : '';
	const name = kind === 'workspace'
		? (workspaceName || current.folders.map(folder => folder.name).filter(Boolean).join(' + ') || 'Workspace')
		: (current.folders[0].name || basename(current.folders[0].uri) || folders[0]);
	const id = configuration !== undefined ? `ws:${configuration.fsPath}` : `dir:${folders[0]}`;
	return {
		current: id,
		workspaces: [{ id, name, kind, folders, cwd: folders[0], current: true }],
	};
}

/** Keeps the phone bridge's workspace snapshot in step with the folders open in this window. */
export class PicodeMobileWorkspaces extends Disposable implements IWorkbenchContribution {
	static readonly ID = 'workbench.contrib.picodeMobileWorkspaces';

	constructor(@IWorkspaceContextService private readonly workspaceService: IWorkspaceContextService) {
		super();
		let timer: ReturnType<typeof setTimeout> | undefined;
		const refresh = () => {
			if (timer !== undefined) {
				clearTimeout(timer);
			}
			timer = setTimeout(() => {
				timer = undefined;
				Promise.resolve(collectMobileWorkspaces(this.workspaceService))
					.then(snapshot => setMobileWorkspaces(snapshot))
					.catch(onUnexpectedError);
			}, 150);
		};
		this._register(workspaceService.onDidChangeWorkspaceFolders(refresh));
		this._register(workspaceService.onDidChangeWorkbenchState(refresh));
		this._register(toDisposable(() => { if (timer !== undefined) { clearTimeout(timer); } }));
		refresh();
	}
}

registerWorkbenchContribution2(PicodeMobileWorkspaces.ID, PicodeMobileWorkspaces, WorkbenchPhase.AfterRestored);
