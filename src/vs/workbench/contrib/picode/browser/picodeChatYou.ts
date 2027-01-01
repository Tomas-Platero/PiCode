/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as cssJs from '../../../../base/browser/cssValue.js';
import * as DOM from '../../../../base/browser/dom.js';
import { createStyleSheet } from '../../../../base/browser/domStylesheets.js';
import { Disposable, DisposableStore, MutableDisposable } from '../../../../base/common/lifecycle.js';
import { URI } from '../../../../base/common/uri.js';
import { IStorageService, StorageScope } from '../../../../platform/storage/common/storage.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { PICODE_EMAIL_STORAGE_KEY, PICODE_PICTURE_STORAGE_KEY } from './picodeAccountProvider.js';

const YOU = '.monaco-workbench .interactive-session .interactive-item-container.interactive-request .value[data-picode-you]::before';

/**
 * The person's avatar beside what they wrote: the account's photo, its initial while there is none
 * or it cannot be loaded, and the plain account icon of `picodeChatParts.css` when signed out.
 * One stylesheet for every message, since the rows of the chat are recycled.
 */
class PicodeChatYou extends Disposable implements IWorkbenchContribution {
	static readonly ID = 'workbench.contrib.picodeChatYou';

	private readonly style = createStyleSheet(undefined, undefined, this._store);
	private readonly loading = this._register(new MutableDisposable<DisposableStore>());

	constructor(@IStorageService private readonly storageService: IStorageService) {
		super();
		for (const key of [PICODE_EMAIL_STORAGE_KEY, PICODE_PICTURE_STORAGE_KEY]) {
			this._register(storageService.onDidChangeValue(StorageScope.APPLICATION, key, this._store)(() => this.update()));
		}
		this.update();
	}

	private update(): void {
		const store = this.loading.value = new DisposableStore();
		const initial = this.storageService.get(PICODE_EMAIL_STORAGE_KEY, StorageScope.APPLICATION)?.charAt(0).toUpperCase();
		this.style.textContent = initial
			? `${YOU} { content: ${cssJs.stringValue(initial)} / attr(data-picode-you); background-color: var(--vscode-button-background); color: var(--vscode-button-foreground); font: 600 11px/24px var(--vscode-font-family, sans-serif); }`
			: '';
		const picture = this.storageService.get(PICODE_PICTURE_STORAGE_KEY, StorageScope.APPLICATION);
		if (!initial || !picture) {
			return;
		}
		const image = DOM.$<HTMLImageElement>('img');
		image.referrerPolicy = 'no-referrer';
		store.add(DOM.addDisposableListener(image, DOM.EventType.LOAD, () => {
			this.style.textContent = `${YOU} { content: '' / attr(data-picode-you); background: ${cssJs.asCSSUrl(URI.parse(picture))} center / cover; }`;
		}));
		image.src = picture;
	}
}

registerWorkbenchContribution2(PicodeChatYou.ID, PicodeChatYou, WorkbenchPhase.AfterRestored);
