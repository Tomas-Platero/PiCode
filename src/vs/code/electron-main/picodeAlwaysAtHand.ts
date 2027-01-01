/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { app, globalShortcut, Menu, nativeImage, Tray } from 'electron';
import { createHash } from 'crypto';
import { dirname, join } from 'path';
import { validatedIpcMain } from '../../base/parts/ipc/electron-main/ipcMain.js';
import { CancellationToken } from '../../base/common/cancellation.js';
import { Disposable, toDisposable } from '../../base/common/lifecycle.js';
import { localize } from '../../nls.js';
import { IConfigurationService } from '../../platform/configuration/common/configuration.js';
import { IEnvironmentMainService } from '../../platform/environment/electron-main/environmentMainService.js';
import { ILifecycleMainService } from '../../platform/lifecycle/electron-main/lifecycleMainService.js';
import { ILogService } from '../../platform/log/common/log.js';
import { IStateService } from '../../platform/state/node/state.js';
import { IThemeMainService } from '../../platform/theme/electron-main/themeMainService.js';
import { GLOBAL_SHORTCUTS, GlobalShortcutName, GlobalShortcutStatus, KEEP_RUNNING_SETTING, START_WITH_WINDOWS_SETTING, wantedShortcut } from '../../platform/window/common/picodeQuickEntry.js';
import { BACKGROUND_ARGUMENT, hiddenWindows, setPicodeKeepsRunning } from '../../platform/window/electron-main/picodeBackground.js';
import { INativeRunActionInWindowRequest } from '../../platform/window/common/window.js';
import { IWindowsMainService } from '../../platform/windows/electron-main/windows.js';
import { IWorkspacesHistoryMainService } from '../../platform/workspaces/electron-main/workspacesHistoryMainService.js';
import { workWindows } from './picodeFloatingWindow.js';
import { PicodeQuickEntryWindow } from './picodeQuickEntryWindow.js';
import { PicodeSearchWindow } from './picodeSearchWindow.js';

/** Set once the person has been told where PiCode goes when its window closes. */
const NOTICE_SHOWN_KEY = 'picode.background.noticeShown';

/** The workbench's search (`picodeAgentSearch.ts`). */
const SEARCH_COMMAND = 'picode.agent.search';

/** How long quitting may take before the hidden windows are shown, in case one is asking something. */
const QUIT_PATIENCE_MS = 3000;

/**
 * PiCode always at hand, on Windows: the icon next to the clock that keeps it running with its
 * window closed, starting with Windows, and the two shortcuts that work from any program, for the
 * quick entry box and for the search. All are settings of this computer; only the shortcuts start on.
 */
export class PicodeAlwaysAtHand extends Disposable {

	private tray: Tray | undefined;
	/** The keys Windows gave us, by what they open. */
	private readonly registered = new Map<GlobalShortcutName, string>();
	private readonly status = new Map<GlobalShortcutName, GlobalShortcutStatus>();
	private readonly quickEntry: PicodeQuickEntryWindow;
	private readonly search: PicodeSearchWindow;

	constructor(
		@IConfigurationService private readonly configurationService: IConfigurationService,
		@IWindowsMainService private readonly windowsMainService: IWindowsMainService,
		@IEnvironmentMainService private readonly environmentMainService: IEnvironmentMainService,
		@ILifecycleMainService private readonly lifecycleMainService: ILifecycleMainService,
		@IStateService private readonly stateService: IStateService,
		@IThemeMainService themeMainService: IThemeMainService,
		@IWorkspacesHistoryMainService workspacesHistoryMainService: IWorkspacesHistoryMainService,
		@ILogService private readonly logService: ILogService,
	) {
		super();
		this.quickEntry = this._register(new PicodeQuickEntryWindow(windowsMainService, environmentMainService, themeMainService, workspacesHistoryMainService, logService));
		this.search = this._register(new PicodeSearchWindow(windowsMainService, environmentMainService, themeMainService, logService));

		this.applyTray();
		this.applyShortcuts();
		this.applyStartWithWindows(false);

		this._register(configurationService.onDidChangeConfiguration(e => {
			if (e.affectsConfiguration(KEEP_RUNNING_SETTING)) {
				this.applyTray();
			}
			if (Object.values(GLOBAL_SHORTCUTS).some(shortcut => e.affectsConfiguration(shortcut.enabledSetting) || e.affectsConfiguration(shortcut.shortcutSetting))) {
				this.applyShortcuts();
			}
			if (e.affectsConfiguration(START_WITH_WINDOWS_SETTING)) {
				this.applyStartWithWindows(true);
			}
		}));

		// The settings page asks after saving, so the answer is about what was just saved.
		validatedIpcMain.handle('vscode:picodeGlobalShortcutStatus', async (_event, name: unknown) => {
			await this.configurationService.reloadConfiguration();
			this.applyShortcuts();
			return this.status.get(name as GlobalShortcutName) ?? 'off';
		});
		this._register(toDisposable(() => validatedIpcMain.removeHandler('vscode:picodeGlobalShortcutStatus')));
		this._register(toDisposable(() => {
			setPicodeKeepsRunning(false);
			this.tray?.destroy();
			[...this.registered.keys()].forEach(name => this.releaseShortcut(name));
		}));
	}

	//#region Next to the clock

	private applyTray(): void {
		const enabled = this.configurationService.getValue<boolean>(KEEP_RUNNING_SETTING) === true;
		if (enabled && !this.tray) {
			try {
				this.tray = new Tray(nativeImage.createFromPath(join(this.environmentMainService.appRoot, 'resources', 'win32', 'code.ico')));
				this.tray.setToolTip('PiCode');
				this.tray.on('click', () => this.showWindows());
				this.tray.on('balloon-click', () => this.showWindows());
				this.updateTrayMenu();
			} catch (error) {
				// Without its icon there would be no way back to a hidden window.
				this.tray = undefined;
				this.logService.error('picode: the icon next to the clock could not be shown', error);
				this.showHidden();
			}
		} else if (!enabled && this.tray) {
			this.tray.destroy();
			this.tray = undefined;
			this.showHidden();
		}
		setPicodeKeepsRunning(this.tray !== undefined);
		this.watchFirstHide();
	}

	private updateTrayMenu(): void {
		const shortcutItem = (name: GlobalShortcutName, label: string, click: () => void) => this.registered.has(name) ? [{
			label,
			accelerator: this.registered.get(name),
			// The shortcut is already registered with Windows; here it is only shown.
			registerAccelerator: false,
			click
		}] : [];
		this.tray?.setContextMenu(Menu.buildFromTemplate([
			{ label: localize('picodeTrayOpen', "Open PiCode"), click: () => this.showWindows() },
			...shortcutItem('quickEntry', localize('picodeTrayQuickEntry', "Quick entry"), () => void this.quickEntry.show()),
			...shortcutItem('search', localize('picodeTraySearch', "Search"), () => void this.search.show()),
			{ type: 'separator' as const },
			{ label: localize('picodeTrayQuit', "Quit PiCode"), click: () => this.quit() },
		]));
	}

	/** Shows what is hidden; with everything on screen already, brings the last used window forward. */
	private showWindows(): void {
		if (!this.showHidden()) {
			this.windowsMainService.getLastActiveWindow()?.focus();
		}
	}

	private showHidden(): boolean {
		const hidden = hiddenWindows(this.windowsMainService.getWindows().filter(window => !window.isOnboardingSyncWindow));
		hidden.forEach(window => window.focus());
		return hidden.length > 0;
	}

	private quit(): void {
		// A window that is still working asks before it closes; hidden, nobody would see the question.
		const timer = setTimeout(() => this.showHidden(), QUIT_PATIENCE_MS);
		this.lifecycleMainService.quit().then(vetoed => {
			clearTimeout(timer);
			if (vetoed) {
				this.showHidden();
			}
		}, error => this.logService.error('picode: quitting from the icon next to the clock failed', error));
	}

	/** Says once where PiCode went, the first time its window closes and it carries on. */
	private watchFirstHide(): void {
		if (!this.tray || this.watchingFirstHide || this.stateService.getItem<boolean>(NOTICE_SHOWN_KEY)) {
			return;
		}
		this.watchingFirstHide = true;
		const onHide = () => {
			if (!this.tray || this.stateService.getItem<boolean>(NOTICE_SHOWN_KEY)) {
				return;
			}
			this.stateService.setItem(NOTICE_SHOWN_KEY, true);
			this.tray.displayBalloon({
				iconType: 'none',
				title: localize('picodeTrayNoticeTitle', "PiCode is still running"),
				content: localize('picodeTrayNotice', "Its icon is next to the clock. Click it to open PiCode, or right-click it to quit."),
			});
		};
		const watch = (win: Electron.BrowserWindow | null) => win?.on('hide', onHide);
		this.windowsMainService.getWindows().forEach(window => watch(window.win));
		this._register(this.windowsMainService.onDidOpenWindow(window => watch(window.win)));
	}

	private watchingFirstHide = false;

	//#endregion

	//#region Starting with Windows

	/** `changed`: the person just moved the switch, so it wins over what Windows had. */
	private applyStartWithWindows(changed: boolean): void {
		if (!this.environmentMainService.isBuilt) {
			return;
		}
		// Each copy of PiCode has its own entry; the installed one's is removed by its uninstaller.
		const name = process.env['VSCODE_PORTABLE']
			? `PiCode (${createHash('sha256').update(dirname(process.execPath).toLowerCase()).digest('hex').slice(0, 8)})`
			: 'PiCode';
		const entry = { path: process.execPath, args: [BACKGROUND_ARGUMENT], name };
		try {
			const enabled = this.configurationService.getValue<boolean>(START_WITH_WINDOWS_SETTING) === true;
			const present = app.getLoginItemSettings({ path: entry.path, args: entry.args }).launchItems.some(item => item.name === name);
			// Written again only when it is missing: Windows has its own switch for it in Task Manager.
			if (enabled ? changed || !present : present) {
				app.setLoginItemSettings({ ...entry, openAtLogin: enabled });
			}
		} catch (error) {
			this.logService.error('picode: starting with Windows could not be changed', error);
		}
	}

	//#endregion

	//#region Shortcuts from any program

	private applyShortcuts(): void {
		const wanted = (name: GlobalShortcutName) => wantedShortcut(GLOBAL_SHORTCUTS[name], setting => this.configurationService.getValue(setting));
		const names = Object.keys(GLOBAL_SHORTCUTS) as GlobalShortcutName[];
		// Let go first, so one can take the keys the other has just left.
		for (const name of names) {
			if (this.registered.get(name) !== wanted(name)) {
				this.releaseShortcut(name);
			}
		}
		for (const name of names) {
			const keys = wanted(name);
			if (keys && !this.registered.has(name) && this.registerShortcut(keys, name === 'quickEntry' ? () => this.quickEntry.toggle() : () => this.toggleSearch())) {
				this.registered.set(name, keys);
			}
			this.status.set(name, !keys ? 'off' : this.registered.has(name) ? 'ready' : 'taken');
		}
		if (this.status.get('quickEntry') === 'off') {
			this.quickEntry.close();
		}
		if (this.status.get('search') === 'off') {
			this.search.close();
		}
		this.updateTrayMenu();
	}

	private registerShortcut(keys: string, run: () => void): boolean {
		try {
			return !globalShortcut.isRegistered(keys) && globalShortcut.register(keys, run);
		} catch (error) {
			this.logService.warn(`picode: "${keys}" is not a shortcut Windows understands`, error);
			return false;
		}
	}

	private releaseShortcut(name: GlobalShortcutName): void {
		const keys = this.registered.get(name);
		if (keys) {
			globalShortcut.unregister(keys);
			this.registered.delete(name);
		}
	}

	/** In PiCode, its own search; in any other program, the box over it, and PiCode stays where it was. */
	private toggleSearch(): void {
		// A minimized window can still count as focused when no other program took its place.
		const focused = workWindows(this.windowsMainService).find(window => window.win?.isFocused() && !window.win.isMinimized());
		if (!focused) {
			this.search.toggle();
			return;
		}
		const request: INativeRunActionInWindowRequest = { id: SEARCH_COMMAND, from: 'systemWideKeybinding' };
		focused.sendWhenReady('vscode:runAction', CancellationToken.None, request);
	}

	//#endregion
}
