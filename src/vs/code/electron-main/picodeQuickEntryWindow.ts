/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { CancellationToken } from '../../base/common/cancellation.js';
import { Schemas } from '../../base/common/network.js';
import { basename } from '../../base/common/resources.js';
import { URI } from '../../base/common/uri.js';
import { localize } from '../../nls.js';
import { IEnvironmentMainService } from '../../platform/environment/electron-main/environmentMainService.js';
import { ILogService } from '../../platform/log/common/log.js';
import { IThemeMainService } from '../../platform/theme/electron-main/themeMainService.js';
import { IQuickEntryMessage } from '../../platform/window/common/picodeQuickEntry.js';
import { ICodeWindow } from '../../platform/window/electron-main/window.js';
import { IWindowsMainService, OpenContext } from '../../platform/windows/electron-main/windows.js';
import { isSingleFolderWorkspaceIdentifier, isWorkspaceIdentifier } from '../../platform/workspace/common/workspace.js';
import { isRecentFolder } from '../../platform/workspaces/common/workspaces.js';
import { IWorkspacesHistoryMainService } from '../../platform/workspaces/electron-main/workspacesHistoryMainService.js';
import { PicodeFloatingWindow, workWindows } from './picodeFloatingWindow.js';

const RECENT_PROJECTS = 6;
/** Longer than anything typed by hand; a paste past this belongs in a file. */
const MAX_TEXT = 200_000;

type Target = { readonly windowId: number } | { readonly folder: URI };

/**
 * The quick entry box: a small window over any program where the person writes a message for
 * PiCode. Enter starts a chat with it and opens PiCode; Ctrl+Enter starts it without opening it.
 */
export class PicodeQuickEntryWindow extends PicodeFloatingWindow {

	/** What each option of the project list stands for. The page only knows the option's number. */
	private targets: Target[] = [];

	constructor(
		windowsMainService: IWindowsMainService,
		environmentMainService: IEnvironmentMainService,
		themeMainService: IThemeMainService,
		private readonly workspacesHistoryMainService: IWorkspacesHistoryMainService,
		logService: ILogService,
	) {
		super({ prefix: 'picode-quick-entry', page: 'index.html', preload: 'preload.cjs', width: 640, minHeight: 112, maxHeight: 420 }, windowsMainService, environmentMainService, themeMainService, logService);
		this.handle('send', (text, target, open) => this.sendMessage(text, target, open === true));
	}

	/** The words and the projects, open ones first. */
	protected async state(): Promise<object> {
		const windows = workWindows(this.windowsMainService);
		const targets: Target[] = windows.map(window => ({ windowId: window.id }));
		const projects = windows.map(window => projectName(window));
		const open = new Set(windows.flatMap(window => isSingleFolderWorkspaceIdentifier(window.openedWorkspace) ? [window.openedWorkspace.uri.toString()] : []));
		let recent = 0;
		for (const entry of (await this.workspacesHistoryMainService.getRecentlyOpened()).workspaces) {
			if (recent < RECENT_PROJECTS && isRecentFolder(entry) && entry.folderUri.scheme === Schemas.file && !open.has(entry.folderUri.toString())) {
				targets.push({ folder: entry.folderUri });
				projects.push(basename(entry.folderUri));
				recent++;
			}
		}
		this.targets = targets;
		return {
			projects,
			openCount: windows.length,
			words: {
				placeholder: localize('picodeQuickEntryPlaceholder', "Write to PiCode"),
				project: localize('picodeQuickEntryProject', "Project"),
				open: localize('picodeQuickEntryOpen', "Open projects"),
				recent: localize('picodeQuickEntryRecent', "Recent projects"),
				send: localize('picodeQuickEntrySend', "Send and open PiCode"),
				sendQuietly: localize('picodeQuickEntrySendQuietly', "Send without opening it"),
				failed: localize('picodeQuickEntryFailed', "The message could not be sent. Try again."),
			},
		};
	}

	/** Whether the message is on its way: the page keeps the text when it is not. */
	private async sendMessage(text: unknown, target: unknown, open: boolean): Promise<boolean> {
		if (typeof text !== 'string' || text.trim() === '' || text.length > MAX_TEXT || typeof target !== 'number') {
			return false;
		}
		try {
			const window = await this.windowFor(this.targets[target]);
			if (!window) {
				return false;
			}
			const message: IQuickEntryMessage = { text };
			window.sendWhenReady('vscode:picodeQuickEntry', CancellationToken.None, message);
			if (open) {
				this.handOver(window);
			} else {
				this.close();
			}
			return true;
		} catch (error) {
			this.logService.error('picode: the quick entry message could not be handed over', error);
			return false;
		}
	}

	private async windowFor(target: Target | undefined): Promise<ICodeWindow | undefined> {
		if (!target) {
			return undefined;
		}
		if ('windowId' in target) {
			return this.windowsMainService.getWindowById(target.windowId);
		}
		return (await this.windowsMainService.open({
			context: OpenContext.API,
			cli: { ...this.environmentMainService.args, _: [], chat: undefined },
			urisToOpen: [{ folderUri: target.folder }],
			forceNewWindow: true,
		})).at(0);
	}
}

function projectName(window: ICodeWindow): string {
	const workspace = window.openedWorkspace;
	if (isSingleFolderWorkspaceIdentifier(workspace)) {
		return basename(workspace.uri);
	}
	if (isWorkspaceIdentifier(workspace)) {
		return basename(workspace.configPath).replace(/\.code-workspace$/, '');
	}
	return localize('picodeQuickEntryNoProject', "No project");
}
