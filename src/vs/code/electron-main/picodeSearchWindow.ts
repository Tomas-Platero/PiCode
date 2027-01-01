/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { existsSync } from 'fs';
import { join } from 'path';
import { pathToFileURL } from 'url';
import { CancellationToken } from '../../base/common/cancellation.js';
import { toDisposable } from '../../base/common/lifecycle.js';
import { validatedIpcMain } from '../../base/parts/ipc/electron-main/ipcMain.js';
import { localize } from '../../nls.js';
import { IEnvironmentMainService } from '../../platform/environment/electron-main/environmentMainService.js';
import { ILogService } from '../../platform/log/common/log.js';
import { IThemeMainService } from '../../platform/theme/electron-main/themeMainService.js';
import { FLOATING_SEARCH_CHANNEL, FLOATING_SEARCH_RESULTS_CHANNEL, FloatingSearchRequest } from '../../platform/window/common/picodeQuickEntry.js';
import { ICodeWindow } from '../../platform/window/electron-main/window.js';
import { IWindowsMainService } from '../../platform/windows/electron-main/windows.js';
import { PicodeFloatingWindow, workWindows } from './picodeFloatingWindow.js';

/** Longer than any search; a paste past this is a mistake. */
const MAX_QUERY = 1000;

/**
 * PiCode's search over any program. The last used PiCode window does the searching, without coming
 * forward (`electron-browser/picodeFloatingSearch.ts`); it does when the person opens a result.
 */
export class PicodeSearchWindow extends PicodeFloatingWindow {

	/** The window that searches while this one is open. */
	private searcher: ICodeWindow | undefined;

	constructor(
		windowsMainService: IWindowsMainService,
		environmentMainService: IEnvironmentMainService,
		themeMainService: IThemeMainService,
		logService: ILogService,
	) {
		super({ prefix: 'picode-search', page: 'search.html', preload: 'search-preload.cjs', width: 740, minHeight: 60, maxHeight: 520 }, windowsMainService, environmentMainService, themeMainService, logService);
		this.handle('search', (query, filter) => {
			if (typeof query === 'string' && typeof filter === 'string') {
				this.ask({ type: 'search', query: query.slice(0, MAX_QUERY), filter });
			}
		});
		this.handle('open', (revision, index) => {
			if (typeof revision === 'number' && typeof index === 'number') {
				this.open(revision, index);
			}
		});
		const onResults = (event: Electron.IpcMainEvent, results: unknown) => {
			if (this.searcher && event.sender.id === this.searcher.win?.webContents.id) {
				this.send('results', results);
			}
		};
		validatedIpcMain.on(FLOATING_SEARCH_RESULTS_CHANNEL, onResults);
		this._register(toDisposable(() => validatedIpcMain.removeListener(FLOATING_SEARCH_RESULTS_CHANNEL, onResults)));
	}

	private ask(request: FloatingSearchRequest): void {
		this.searcher?.sendWhenReady(FLOATING_SEARCH_CHANNEL, CancellationToken.None, request);
	}

	private open(revision: number, index: number): void {
		const window = this.searcher;
		if (!window) {
			return;
		}
		this.searcher = undefined; // hiding must not end the search before its result opens
		this.handOver(window);
		window.sendWhenReady(FLOATING_SEARCH_CHANNEL, CancellationToken.None, { type: 'open', revision, index } satisfies FloatingSearchRequest);
	}

	override close(): void {
		super.close();
		this.ask({ type: 'close' });
		this.searcher = undefined;
	}

	protected async state(): Promise<object> {
		this.searcher = workWindows(this.windowsMainService).at(0);
		const appRoot = this.environmentMainService.appRoot;
		const icons = [join(appRoot, 'out', 'media', 'codicon.ttf'), join(appRoot, 'src', 'vs', 'base', 'browser', 'ui', 'codicons', 'codicon', 'codicon.ttf')].find(file => existsSync(file));
		return {
			icons: icons && pathToFileURL(icons).href,
			words: {
				placeholder: localize('picode.search.placeholder', "Search sessions, files, commands and settings"),
				filter: localize('picode.search.filterHint', "Filter"),
				move: localize('picode.agent.search.moveHint', "Move"),
				open: localize('picode.agent.search.openHint', "Open"),
				close: localize('picode.agent.search.closeHint', "Close"),
			},
		};
	}
}
