/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { BrowserWindow, ipcMain, screen } from 'electron';
import { existsSync } from 'fs';
import { dirname, join } from 'path';
import { CancellationToken } from '../../base/common/cancellation.js';
import { Disposable, toDisposable } from '../../base/common/lifecycle.js';
import { Schemas } from '../../base/common/network.js';
import { basename } from '../../base/common/resources.js';
import { URI } from '../../base/common/uri.js';
import { getNLSLanguage, localize } from '../../nls.js';
import { IEnvironmentMainService } from '../../platform/environment/electron-main/environmentMainService.js';
import { ILogService } from '../../platform/log/common/log.js';
import { IThemeMainService } from '../../platform/theme/electron-main/themeMainService.js';
import { IQuickEntryMessage } from '../../platform/window/common/picodeQuickEntry.js';
import { ICodeWindow } from '../../platform/window/electron-main/window.js';
import { IWindowsMainService, OpenContext } from '../../platform/windows/electron-main/windows.js';
import { isSingleFolderWorkspaceIdentifier, isWorkspaceIdentifier } from '../../platform/workspace/common/workspace.js';
import { isRecentFolder } from '../../platform/workspaces/common/workspaces.js';
import { IWorkspacesHistoryMainService } from '../../platform/workspaces/electron-main/workspacesHistoryMainService.js';

const CHANNELS = {
	ready: 'picode-quick-entry:ready',
	send: 'picode-quick-entry:send',
	close: 'picode-quick-entry:close',
	resize: 'picode-quick-entry:resize',
	show: 'picode-quick-entry:show',
};

const WIDTH = 640;
const MIN_HEIGHT = 112;
const MAX_HEIGHT = 420;
const RECENT_PROJECTS = 6;
/** Longer than anything typed by hand; a paste past this belongs in a file. */
const MAX_TEXT = 200_000;

type Target = { readonly windowId: number } | { readonly folder: URI };

/**
 * The quick entry box: a small window over any program where the person writes a message for
 * PiCode. Enter starts a chat with it and opens PiCode; Ctrl+Enter starts it without opening it.
 * The page is `resources/quick-entry`, with no Node and no access to anything but these channels.
 */
export class PicodeQuickEntryWindow extends Disposable {

	private window: BrowserWindow | undefined;
	private loaded = false;
	/** What each option of the project list stands for. The page only knows the option's number. */
	private targets: Target[] = [];

	constructor(
		private readonly windowsMainService: IWindowsMainService,
		private readonly environmentMainService: IEnvironmentMainService,
		private readonly themeMainService: IThemeMainService,
		private readonly workspacesHistoryMainService: IWorkspacesHistoryMainService,
		private readonly logService: ILogService,
	) {
		super();
		this.handle(CHANNELS.ready, () => { this.loaded = true; return this.show(); });
		this.handle(CHANNELS.close, () => this.close());
		this.handle(CHANNELS.resize, height => this.resize(height));
		this.handle(CHANNELS.send, (text, target, open) => this.send(text, target, open === true));
		this._register(toDisposable(() => this.window?.destroy()));
	}

	/** Only the box's own page may call. */
	private handle(channel: string, run: (...args: unknown[]) => unknown): void {
		ipcMain.handle(channel, (event, ...args: unknown[]) => {
			if (!this.window || event.sender !== this.window.webContents || event.senderFrame !== event.sender.mainFrame) {
				throw new Error('Not allowed');
			}
			return run(...args);
		});
		this._register(toDisposable(() => ipcMain.removeHandler(channel)));
	}

	toggle(): void {
		if (this.window?.isVisible()) {
			this.close();
		} else {
			void this.show();
		}
	}

	/** Hidden rather than closed: what was being written is still there next time. */
	close(): void {
		this.window?.hide();
	}

	async show(): Promise<void> {
		if (!this.window) {
			this.create();
			return; // the page asks for it once it has loaded
		}
		if (!this.loaded) {
			return;
		}
		const state = await this.state();
		const window = this.window;
		if (!window || window.isDestroyed()) {
			return;
		}
		window.webContents.send(CHANNELS.show, state);
		if (!window.isVisible()) {
			const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
			const width = Math.min(WIDTH, workArea.width);
			window.setBounds({
				width,
				height: window.getBounds().height,
				x: Math.round(workArea.x + (workArea.width - width) / 2),
				y: Math.round(workArea.y + workArea.height * 0.25),
			});
		}
		window.show();
		window.focus();
		window.webContents.focus();
	}

	private create(): void {
		const folder = this.pageFolder();
		if (!folder) {
			this.logService.error('picode: the quick entry page is missing');
			return;
		}
		this.loaded = false;
		const window = this.window = new BrowserWindow({
			width: WIDTH,
			height: MIN_HEIGHT,
			show: false,
			frame: false,
			resizable: false,
			maximizable: false,
			minimizable: false,
			fullscreenable: false,
			skipTaskbar: true,
			alwaysOnTop: true,
			title: 'PiCode',
			backgroundColor: this.themeMainService.getBackgroundColor(),
			webPreferences: {
				// The editor's own session refuses local pages (`protocolMainService.ts`), and this
				// one has no business with the editor's storage either.
				partition: 'picode-quick-entry',
				preload: join(folder, 'preload.cjs'),
				contextIsolation: true,
				nodeIntegration: false,
				sandbox: true,
				spellcheck: false,
			},
		});
		window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
		window.webContents.on('will-navigate', event => event.preventDefault());
		window.on('blur', () => this.close());
		window.on('closed', () => this.forget(window));
		window.webContents.on('render-process-gone', () => window.destroy());
		window.loadFile(join(folder, 'index.html')).catch(error => {
			this.logService.error('picode: the quick entry page did not load', error);
			window.destroy();
		});
	}

	private forget(window: BrowserWindow): void {
		if (this.window === window) {
			this.window = undefined;
			this.loaded = false;
		}
	}

	/** Beside `resources/app` in a build, in the repository when it runs from source. */
	private pageFolder(): string | undefined {
		const appRoot = this.environmentMainService.appRoot;
		return [join(dirname(appRoot), 'quick-entry'), join(appRoot, 'resources', 'quick-entry')]
			.find(folder => existsSync(join(folder, 'index.html')));
	}

	private resize(height: unknown): void {
		if (typeof height === 'number' && Number.isFinite(height) && this.window) {
			const bounds = this.window.getBounds();
			this.window.setBounds({ ...bounds, height: Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.ceil(height))) });
		}
	}

	/** Everything the page shows: colors, words and the projects, open ones first. */
	private async state(): Promise<object> {
		const lastActive = this.windowsMainService.getLastActiveWindow();
		const windows = this.windowsMainService.getWindows()
			.filter(window => !window.isOnboardingSyncWindow && !window.config?.isSessionsWindow && !window.isExtensionDevelopmentHost)
			.sort((a, b) => b.lastFocusTime - a.lastFocusTime);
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
		const colors = this.themeMainService.getWindowSplash(lastActive?.openedWorkspace)?.colorInfo;
		const background = colors?.editorBackground ?? colors?.background ?? this.themeMainService.getBackgroundColor();
		return {
			language: getNLSLanguage() ?? 'en',
			background,
			foreground: colors?.foreground,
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
	private async send(text: unknown, target: unknown, open: boolean): Promise<boolean> {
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
			this.close();
			if (open) {
				window.focus();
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
