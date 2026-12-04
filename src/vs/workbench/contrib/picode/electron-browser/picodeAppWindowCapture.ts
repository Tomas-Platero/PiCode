/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import '../browser/media/picodeAppWindowCapture.css';
import { $, addDisposableListener, append, EventType, getWindow } from '../../../../base/browser/dom.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { Disposable, DisposableStore } from '../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { generateUuid } from '../../../../base/common/uuid.js';
import { localize } from '../../../../nls.js';
import { INativeAppWindow, INativeHostService } from '../../../../platform/native/common/native.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { IWorkbenchLayoutService } from '../../../services/layout/browser/layoutService.js';
import { IChatContextPickService } from '../../chat/browser/attachments/chatContextPickService.js';
import type { IChatRequestVariableEntry } from '../../chat/common/attachments/chatVariableEntries.js';

/**
 * PiCode: *Add Context › Screenshot of Another Window* puts a picture of another app's window in the
 * chat — the app being built, a browser, a simulator — so pi sees what you see. The window is chosen
 * from a grid of live previews; once attached, clicking the picture opens it to mark up.
 */
class PicodeAppWindowCapture extends Disposable implements IWorkbenchContribution {
	static readonly ID = 'workbench.contrib.picodeAppWindowCapture';

	constructor(
		@IChatContextPickService contextPickService: IChatContextPickService,
		@INativeHostService private readonly nativeHostService: INativeHostService,
		@IWorkbenchLayoutService private readonly layoutService: IWorkbenchLayoutService,
	) {
		super();
		this._register(contextPickService.registerChatContextItem({
			type: 'valuePick',
			label: localize('picodeAppWindowPick', "Screenshot of Another Window"),
			icon: Codicon.window,
			ordinal: 1,
			isEnabled: widget => !!widget.attachmentCapabilities.supportsImageAttachments,
			asAttachment: () => this.pick(),
		}));
	}

	private async pick(): Promise<IChatRequestVariableEntry | undefined> {
		const windows = await this.nativeHostService.getAppWindows().catch(() => [] as readonly INativeAppWindow[]);
		const chosen = await this.choose(windows);
		if (!chosen) {
			return undefined;
		}
		const picture = await this.nativeHostService.captureAppWindow(chosen.id);
		if (!picture) {
			return undefined;
		}
		return { kind: 'image', id: generateUuid(), name: localize('picodeAppWindowName', "Screenshot of {0}", chosen.name), value: picture.buffer, mimeType: 'image/png', isURL: false };
	}

	/** The grid of windows, over the dimmed workbench; resolves with the one chosen, or nothing. */
	private choose(windows: readonly INativeAppWindow[]): Promise<INativeAppWindow | undefined> {
		return new Promise(resolve => {
			const disposables = new DisposableStore();
			const container = this.layoutService.activeContainer;
			const previousFocus = getWindow(container).document.activeElement as HTMLElement | null;
			const finish = (chosen: INativeAppWindow | undefined) => {
				disposables.dispose();
				previousFocus?.focus?.();
				resolve(chosen);
			};
			const backdrop = append(container, $('.picode-appwin', { role: 'dialog', 'aria-modal': 'true', tabindex: '-1' }));
			disposables.add({ dispose: () => backdrop.remove() });
			const card = append(backdrop, $('.picode-appwin-card'));
			const header = append(card, $('.picode-appwin-header'));
			append(header, $(`span.picode-appwin-header-icon${ThemeIcon.asCSSSelector(Codicon.window)}`));
			const titles = append(header, $('.picode-appwin-titles'));
			const title = append(titles, $('h3'));
			title.textContent = localize('picodeAppWindowTitle', "Attach a window");
			backdrop.setAttribute('aria-label', title.textContent);
			append(titles, $('p')).textContent = localize('picodeAppWindowSubtitle', "Pick the app you want PiCode to see. You can mark the picture up before sending.");
			const close = append(header, $(`button.picode-appwin-close${ThemeIcon.asCSSSelector(Codicon.close)}`, { type: 'button', title: localize('picodeAppWindowClose', "Close"), 'aria-label': localize('picodeAppWindowClose', "Close") }));
			disposables.add(addDisposableListener(close, EventType.CLICK, () => finish(undefined)));

			const grid = append(card, $('.picode-appwin-grid', { role: 'listbox' }));
			if (windows.length === 0) {
				append(grid, $('p.picode-appwin-empty')).textContent = localize('picodeAppWindowEmpty', "No other windows are open right now. Open the app you want to show, then try again.");
			}
			windows.forEach((window, index) => {
				const tile = append(grid, $('button.picode-appwin-tile', { type: 'button', role: 'option', title: window.name })) as HTMLButtonElement;
				const preview = append(tile, $('.picode-appwin-preview'));
				const image = append(preview, $('img', { alt: '' })) as HTMLImageElement;
				image.src = window.thumbnail;
				const label = append(tile, $('.picode-appwin-label'));
				if (window.icon) {
					(append(label, $('img.picode-appwin-app-icon', { alt: '' })) as HTMLImageElement).src = window.icon;
				}
				append(label, $('span')).textContent = window.name;
				disposables.add(addDisposableListener(tile, EventType.CLICK, () => finish(window)));
				if (index === 0) {
					setTimeout(() => tile.focus());
				}
			});
			disposables.add(addDisposableListener(backdrop, EventType.KEY_DOWN, (e: KeyboardEvent) => {
				if (e.key === 'Escape') {
					e.preventDefault();
					e.stopPropagation();
					finish(undefined);
				}
			}));
			disposables.add(addDisposableListener(backdrop, EventType.MOUSE_DOWN, e => {
				if (e.target === backdrop) {
					finish(undefined);
				}
			}));
			if (windows.length === 0) {
				backdrop.focus();
			}
		});
	}
}

registerWorkbenchContribution2(PicodeAppWindowCapture.ID, PicodeAppWindowCapture, WorkbenchPhase.AfterRestored);
