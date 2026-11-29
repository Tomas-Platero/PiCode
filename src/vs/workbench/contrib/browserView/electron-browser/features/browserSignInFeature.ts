/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import '../media/browserSignIn.css';
import { $, addDisposableListener, append, EventType } from '../../../../../base/browser/dom.js';
import { Codicon } from '../../../../../base/common/codicons.js';
import { DisposableStore, MutableDisposable } from '../../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../../base/common/themables.js';
import { localize } from '../../../../../nls.js';
import { IBrowserViewAuthRequestEvent } from '../../../../../platform/browserView/common/browserView.js';
import { IBrowserViewModel } from '../../common/browserView.js';
import { BrowserEditor, BrowserEditorContribution } from '../browserEditor.js';

/**
 * PiCode: signing in to a site that asks for a user name and password (HTTP Basic), as a card over
 * the paused page. What is typed goes only to the site that asked, through the browser view; it is
 * never stored or shown anywhere else. A second site asking while the card is up waits its turn.
 */
class BrowserSignInContribution extends BrowserEditorContribution {

	private _container: HTMLElement | undefined;
	private _model: IBrowserViewModel | undefined;
	private readonly _queue: IBrowserViewAuthRequestEvent[] = [];
	private readonly _card = this._register(new MutableDisposable<DisposableStore>());

	constructor(editor: BrowserEditor) {
		super(editor);
	}

	override onContainerCreated(container: HTMLElement): void {
		this._container = container;
	}

	protected override onModelAttached(model: IBrowserViewModel, store: DisposableStore): void {
		this._model = model;
		store.add(model.onDidRequestAuth(request => {
			this._queue.push(request);
			if (!this._card.value) {
				this._showNext();
			}
		}));
	}

	override onModelDetached(): void {
		// Sign-ins nobody answered are cancelled, so the site does not wait for ever.
		for (const request of this._queue.splice(0)) {
			void this._model?.answerAuth(request.requestId, null);
		}
		this._card.clear();
		this._model = undefined;
	}

	private _showNext(): void {
		const request = this._queue.shift();
		const container = this._container;
		const model = this._model;
		if (!request || !container || !model) {
			return;
		}
		const store = new DisposableStore();
		this._card.value = store;

		const backdrop = append(container, $('.picode-browser-signin', { role: 'dialog', 'aria-modal': 'true' }));
		store.add({ dispose: () => backdrop.remove() });
		const card = append(backdrop, $('form.picode-browser-signin-card'));
		const head = append(card, $('.picode-browser-signin-head'));
		append(head, $(`span.picode-browser-signin-icon${ThemeIcon.asCSSSelector(Codicon.lock)}`));
		const titles = append(head, $('.picode-browser-signin-titles'));
		const title = append(titles, $('h3.picode-browser-signin-title'));
		title.textContent = localize('picodeBrowserSignInTitle', "Sign in to {0}", request.host);
		backdrop.setAttribute('aria-label', title.textContent);
		append(titles, $('p.picode-browser-signin-detail')).textContent = request.realm
			? localize('picodeBrowserSignInRealm', "The site asks for your details to open “{0}”.", request.realm)
			: localize('picodeBrowserSignInNoRealm', "The site asks for your user name and password.");

		const field = (label: string, type: string, autocomplete: string): HTMLInputElement => {
			const wrap = append(card, $('label.picode-browser-signin-field'));
			append(wrap, $('span')).textContent = label;
			return append(wrap, $('input', { type, autocomplete, spellcheck: 'false' })) as HTMLInputElement;
		};
		const username = field(localize('picodeBrowserSignInUser', "User name"), 'text', 'username');
		const password = field(localize('picodeBrowserSignInPassword', "Password"), 'password', 'current-password');
		append(card, $('p.picode-browser-signin-note')).textContent = localize('picodeBrowserSignInNote', "Only this site receives what you type. PiCode does not keep it.");

		const actions = append(card, $('.picode-browser-signin-actions'));
		const cancel = append(actions, $('button.picode-browser-signin-button', { type: 'button' }));
		cancel.textContent = localize('picodeBrowserSignInCancel', "Cancel");
		const submit = append(actions, $('button.picode-browser-signin-button.primary', { type: 'submit' }));
		submit.textContent = localize('picodeBrowserSignInSubmit', "Sign in");

		let answered = false;
		const answer = (credentials: { username: string; password: string } | null) => {
			if (answered) {
				return;
			}
			answered = true;
			void model.answerAuth(request.requestId, credentials);
			this._card.clear();
			this._showNext();
		};
		// Closing the editor or switching pages without answering cancels the sign-in.
		store.add({ dispose: () => { if (!answered) { answered = true; void model.answerAuth(request.requestId, null); } } });
		store.add(addDisposableListener(card, EventType.SUBMIT, e => {
			e.preventDefault();
			answer({ username: username.value, password: password.value });
		}));
		store.add(addDisposableListener(cancel, EventType.CLICK, () => answer(null)));
		store.add(addDisposableListener(backdrop, EventType.KEY_DOWN, (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				e.preventDefault();
				e.stopPropagation();
				answer(null);
			}
		}));
		username.focus();
	}
}

BrowserEditor.registerContribution(BrowserSignInContribution);
