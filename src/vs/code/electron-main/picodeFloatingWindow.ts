/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { BrowserWindow, ipcMain, screen } from 'electron';
import { existsSync } from 'fs';
import { dirname, join } from 'path';
import { Disposable, toDisposable } from '../../base/common/lifecycle.js';
import { getNLSLanguage } from '../../nls.js';
import { IEnvironmentMainService } from '../../platform/environment/electron-main/environmentMainService.js';
import { ILogService } from '../../platform/log/common/log.js';
import { IThemeMainService } from '../../platform/theme/electron-main/themeMainService.js';
import { ICodeWindow } from '../../platform/window/electron-main/window.js';
import { IWindowsMainService } from '../../platform/windows/electron-main/windows.js';

export interface IFloatingWindowOptions {
	/** Its channels are `<prefix>:<call>`. */
	readonly prefix: string;
	/** The page and its preload, in `resources/quick-entry`. */
	readonly page: string;
	readonly preload: string;
	readonly width: number;
	readonly minHeight: number;
	readonly maxHeight: number;
}

/** The windows a person works in, the last used one first. */
export function workWindows(windowsMainService: IWindowsMainService): ICodeWindow[] {
	return windowsMainService.getWindows()
		.filter(window => !window.isOnboardingSyncWindow && !window.config?.isSessionsWindow && !window.isExtensionDevelopmentHost)
		.sort((a, b) => b.lastFocusTime - a.lastFocusTime);
}

/**
 * A small window over any program, opened with a shortcut: quick entry and the search. Its page has
 * no Node and no access to anything but the channels its window handles.
 */
export abstract class PicodeFloatingWindow extends Disposable {

	protected window: BrowserWindow | undefined;
	private loaded = false;
	/** It has the keyboard, so losing it means the person went elsewhere. */
	private hadFocus = false;

	constructor(
		private readonly options: IFloatingWindowOptions,
		protected readonly windowsMainService: IWindowsMainService,
		protected readonly environmentMainService: IEnvironmentMainService,
		private readonly themeMainService: IThemeMainService,
		protected readonly logService: ILogService,
	) {
		super();
		this.handle('ready', () => {
			this.loaded = true;
			// Closed while it was loading: it waits for the next time.
			return this.window?.isVisible() ? this.show() : undefined;
		});
		this.handle('close', () => this.close());
		this.handle('resize', height => this.resize(height));
		this._register(toDisposable(() => this.window?.destroy()));
	}

	/** What the page needs to draw itself, besides its colors and language. */
	protected abstract state(): Promise<object>;

	/** Only the window's own page may call. */
	protected handle(call: string, run: (...args: unknown[]) => unknown): void {
		const channel = `${this.options.prefix}:${call}`;
		ipcMain.handle(channel, (event, ...args: unknown[]) => {
			if (!this.window || event.sender !== this.window.webContents || event.senderFrame !== event.sender.mainFrame) {
				throw new Error('Not allowed');
			}
			return run(...args);
		});
		this._register(toDisposable(() => ipcMain.removeHandler(channel)));
	}

	protected send(call: string, data: unknown): void {
		this.window?.webContents.send(`${this.options.prefix}:${call}`, data);
	}

	toggle(): void {
		if (this.window?.isVisible()) {
			this.close();
		} else {
			void this.show();
		}
	}

	/** Hidden rather than closed: the next time it opens at once. */
	close(): void {
		const window = this.window;
		if (!window?.isVisible()) {
			return;
		}
		this.hadFocus = false;
		if (window.isFocused()) {
			// Hiding alone can leave Windows with the keyboard on a window nobody sees: minimizing
			// hands it back to the program the person was in.
			window.minimize();
		}
		window.hide();
	}

	/** Closes with the keyboard going to one of PiCode's windows, and not back to the program before. */
	protected handOver(window: ICodeWindow): void {
		this.hadFocus = false;
		window.focus(); // while the keyboard is still here: Windows lets its holder pass it on
		this.window?.hide();
	}

	async show(): Promise<void> {
		if (!this.window) {
			this.create();
		}
		if (!this.loaded) {
			// Shown before its page is ready: Windows only gives the keyboard to a program right
			// after its shortcut. The page asks for its content once it has loaded.
			this.bringForward();
			return;
		}
		const state = { ...this.look(), ...await this.state() };
		const window = this.window;
		if (!window || window.isDestroyed()) {
			return;
		}
		this.send('show', state);
		this.bringForward();
	}

	private bringForward(): void {
		const window = this.window;
		if (!window) {
			return;
		}
		if (!window.isVisible()) {
			const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
			const width = Math.min(this.options.width, workArea.width);
			window.setBounds({
				width,
				height: window.getBounds().height,
				x: Math.round(workArea.x + (workArea.width - width) / 2),
				y: Math.round(workArea.y + workArea.height * 0.25),
			});
		}
		if (window.isMinimized()) {
			window.restore();
		}
		window.show();
		this.takeKeyboard(window, 5);
	}

	/** Windows sometimes shows a window without giving it the keyboard at the first try. */
	private takeKeyboard(window: BrowserWindow, tries: number): void {
		if (window.isDestroyed() || !window.isVisible() || this.hadFocus) {
			return;
		}
		window.focus();
		window.webContents.focus();
		if (tries > 1) {
			setTimeout(() => this.takeKeyboard(window, tries - 1), 100);
		}
	}

	private look(): object {
		const colors = this.themeMainService.getWindowSplash(this.windowsMainService.getLastActiveWindow()?.openedWorkspace)?.colorInfo;
		return {
			language: getNLSLanguage() ?? 'en',
			background: colors?.editorBackground ?? colors?.background ?? this.themeMainService.getBackgroundColor(),
			foreground: colors?.foreground,
		};
	}

	private create(): void {
		const folder = this.pageFolder();
		if (!folder) {
			this.logService.error(`picode: the page ${this.options.page} is missing`);
			return;
		}
		this.loaded = false;
		const window = this.window = new BrowserWindow({
			width: this.options.width,
			height: this.options.minHeight,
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
				preload: join(folder, this.options.preload),
				contextIsolation: true,
				nodeIntegration: false,
				sandbox: true,
				spellcheck: false,
			},
		});
		window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
		window.webContents.on('will-navigate', event => event.preventDefault());
		window.on('focus', () => this.hadFocus = true);
		window.on('blur', () => {
			// Windows can report this while the window is still opening.
			if (this.hadFocus) {
				this.close();
			}
		});
		window.on('closed', () => this.forget(window));
		window.webContents.on('render-process-gone', () => window.destroy());
		window.loadFile(join(folder, this.options.page)).catch(error => {
			this.logService.error(`picode: the page ${this.options.page} did not load`, error);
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
			.find(folder => existsSync(join(folder, this.options.page)));
	}

	private resize(height: unknown): void {
		if (typeof height === 'number' && Number.isFinite(height) && this.window) {
			const bounds = this.window.getBounds();
			this.window.setBounds({ ...bounds, height: Math.min(this.options.maxHeight, Math.max(this.options.minHeight, Math.ceil(height))) });
		}
	}
}
