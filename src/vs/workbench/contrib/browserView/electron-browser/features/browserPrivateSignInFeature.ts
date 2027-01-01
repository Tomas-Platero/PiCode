/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import '../media/browserPrivateSignIn.css';
import { $, addDisposableListener, append, EventType } from '../../../../../base/browser/dom.js';
import { DeferredPromise } from '../../../../../base/common/async.js';
import { Codicon } from '../../../../../base/common/codicons.js';
import { DisposableStore } from '../../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../../base/common/themables.js';
import { localize } from '../../../../../nls.js';
import { websiteName, websiteOrigin } from '../../../../../platform/browserView/common/browserSignedInSites.js';
import { CommandsRegistry } from '../../../../../platform/commands/common/commands.js';
import { IContextKey, IContextKeyService } from '../../../../../platform/contextkey/common/contextkey.js';
import { IEditorGroupsService } from '../../../../services/editor/common/editorGroupsService.js';
import { IEditorService } from '../../../../services/editor/common/editorService.js';
import { IHostService } from '../../../../services/host/browser/host.js';
import { BrowserViewSharingState, IBrowserViewModel, IBrowserViewWorkbenchService } from '../../common/browserView.js';
import { BrowserEditor, BrowserEditorContribution, BrowserWidgetLocation, CONTEXT_BROWSER_IS_PRIVATE, IBrowserEditorWidget } from '../browserEditor.js';

/** How a private sign-in ended: the person pressed Done, or closed it without saying so. */
type PrivateSignInOutcome = 'done' | 'closed';

/** The sign-in going on in this window. There is one at a time in the whole of PiCode. */
let pending: DeferredPromise<PrivateSignInOutcome> | undefined;

/** Sites on this computer are reached without leaving it, so plain HTTP is no risk there. */
function isUnprotected(url: string): boolean {
	const parsed = URL.parse(url);
	return parsed?.protocol === 'http:' && !/^(?:localhost|.*\.localhost|127(?:\.\d+){3}|\[::1\])$/.test(parsed.hostname);
}

/**
 * PiCode: the bar over a private sign-in tab. It names the website the tab is really on, says that
 * PiCode cannot see the page, and gives the browser back when the person is done.
 */
class BrowserPrivateSignInBar extends BrowserEditorContribution {

	private readonly _element = $('.picode-private-signin', { role: 'status' });
	private readonly _title: HTMLElement;
	private readonly _detail: HTMLElement;
	private readonly _isPrivate: IContextKey<boolean>;

	constructor(editor: BrowserEditor, @IContextKeyService contextKeyService: IContextKeyService) {
		super(editor);
		this._isPrivate = CONTEXT_BROWSER_IS_PRIVATE.bindTo(contextKeyService);
		this._element.hidden = true;

		append(this._element, $(`span.picode-private-signin-icon${ThemeIcon.asCSSSelector(Codicon.lock)}`));
		const text = append(this._element, $('.picode-private-signin-text'));
		this._title = append(text, $('strong'));
		this._detail = append(text, $('span'));
		this._button(localize('picodePrivateSignInCancel', "Cancel"), false, 'closed');
		this._button(localize('picodePrivateSignInDone', "Done"), true, 'done');
	}

	override get widgets(): readonly IBrowserEditorWidget[] {
		// Under the address bar, which is 0.
		return [{ location: BrowserWidgetLocation.Toolbar, element: this._element, order: 1 }];
	}

	private _button(label: string, primary: boolean, outcome: PrivateSignInOutcome): void {
		const button = append(this._element, $('button.picode-private-signin-button', { type: 'button' }));
		button.classList.toggle('primary', primary);
		button.textContent = label;
		this._register(addDisposableListener(button, EventType.CLICK, () => void pending?.complete(outcome)));
	}

	protected override onModelAttached(model: IBrowserViewModel, store: DisposableStore): void {
		this._isPrivate.set(model.isPrivate);
		this._element.hidden = !model.isPrivate;
		if (!model.isPrivate) {
			return;
		}
		const update = () => {
			const unprotected = isUnprotected(model.url);
			this._element.classList.toggle('warning', unprotected);
			this._title.textContent = websiteOrigin(model.url) === undefined
				? localize('picodePrivateSignInTab', "Private sign-in")
				: localize('picodePrivateSignInTitle', "Signing in to {0}", websiteName(model.url));
			this._detail.textContent = unprotected
				? localize('picodePrivateSignInUnprotected', "This page has no secure connection: others on your network could read your password.")
				: localize('picodePrivateSignInDetail', "PiCode can't see this page. Press Done when you're in.");
		};
		update();
		store.add(model.onDidNavigate(update));
		// The first page can arrive before the listener above does.
		store.add(model.onDidChangeLoadingState(update));
	}

	override onModelDetached(): void {
		this._isPrivate.set(false);
		this._element.hidden = true;
	}
}

BrowserEditor.registerContribution(BrowserPrivateSignInBar);

/**
 * The website a page is on right now, for the question in the chat: read from the page itself, so
 * the agent cannot name one and open another. Only pages the agent already has.
 */
CommandsRegistry.registerCommand('_picode.browser.signInTarget', (accessor, pageId: unknown): { origin: string; name: string } | undefined => {
	const service = accessor.get(IBrowserViewWorkbenchService);
	const model = typeof pageId === 'string' ? service.getKnownBrowserViews().get(pageId)?.model : undefined;
	const origin = model?.sharingState === BrowserViewSharingState.Shared ? websiteOrigin(model.url) : undefined;
	return origin === undefined || pending !== undefined ? undefined : { origin, name: websiteName(origin) };
});

/** Whether this window has the person's cursor at this very moment: an answer from a phone opens nothing here. */
CommandsRegistry.registerCommand('_picode.browser.isInFront', accessor => accessor.get(IHostService).hasFocus);

/** Opens the private tab and waits for the person. `unavailable` when it could not open. */
CommandsRegistry.registerCommand('_picode.browser.privateSignIn', async (accessor, pageId: unknown, origin: unknown): Promise<PrivateSignInOutcome | 'unavailable'> => {
	const service = accessor.get(IBrowserViewWorkbenchService);
	const editorService = accessor.get(IEditorService);
	const groupsService = accessor.get(IEditorGroupsService);
	const source = typeof pageId === 'string' ? service.getKnownBrowserViews().get(pageId) : undefined;
	if (!service.privateSignIn || !source || typeof origin !== 'string' || pending) {
		return 'unavailable';
	}

	const current = pending = new DeferredPromise<PrivateSignInOutcome>();
	const store = new DisposableStore();
	let opened = false;
	try {
		const id = await service.privateSignIn.beginPrivateSignIn(source.id, origin);
		opened = id !== undefined;
		const input = id === undefined ? undefined : service.getKnownBrowserViews().get(id);
		if (!input) {
			return 'unavailable';
		}
		store.add(input.onWillDispose(() => void current.complete('closed')));
		const group = groupsService.groups.find(candidate => candidate.contains(source));
		await editorService.openEditor(input, { pinned: true }, group ?? await service.getPreferredGroup());
		return await current.p;
	} finally {
		store.dispose();
		pending = undefined;
		if (opened) {
			await service.privateSignIn.endPrivateSignIn();
		}
	}
});

/** The chat was stopped while waiting: the private tab closes with it. */
CommandsRegistry.registerCommand('_picode.browser.cancelPrivateSignIn', () => void pending?.complete('closed'));
