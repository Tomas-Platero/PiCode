/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/**
 * The window that asks before PiCode opens a website it does not trust yet. It replaces the
 * system dialog of VS Code's link protection: the site's logo and name first, the full link
 * underneath, a box to always trust that site, and Open, Copy link and Cancel.
 */

import './media/picodeOpenLink.css';
import { $, addDisposableListener, append, EventType } from '../../../../base/browser/dom.js';
import { StandardKeyboardEvent } from '../../../../base/browser/keyboardEvent.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { KeyCode } from '../../../../base/common/keyCodes.js';
import { DisposableStore } from '../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { localize } from '../../../../nls.js';
import { createServiceLogo } from './picodeServiceLogo.js';

export type PicodeOpenLinkAnswer = 'open' | 'copy' | 'cancel';

export interface IPicodeOpenLinkResult {
	readonly answer: PicodeOpenLinkAnswer;
	/** True when the person ticked "Always open links from …". */
	readonly trustSite: boolean;
}

export interface IPicodeOpenLink {
	/** Where the window goes: the workbench's active container. */
	readonly container: HTMLElement;
	/** The site, as the link's host (`accounts.google.com`). */
	readonly host: string;
	/** The whole link, shown in small type and as the tooltip. */
	readonly link: string;
}

export function showPicodeOpenLink(options: IPicodeOpenLink): Promise<IPicodeOpenLinkResult> {
	return new Promise(resolve => {
		const disposables = new DisposableStore();
		const previousFocus = options.container.ownerDocument.activeElement as HTMLElement | null;
		let trustSite = false;
		const finish = (answer: PicodeOpenLinkAnswer) => {
			disposables.dispose();
			previousFocus?.focus?.();
			resolve({ answer, trustSite: answer === 'open' && trustSite });
		};

		const backdrop = append(options.container, $('.picode-open-link-backdrop'));
		disposables.add({ dispose: () => backdrop.remove() });
		const title = localize('picodeOpenLink.title', "Open this website?");
		const card = append(backdrop, $('.picode-open-link', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title }));

		const head = append(card, $('.picode-open-link-head'));
		const logo = append(head, $('.picode-open-link-logo'));
		logo.appendChild(createServiceLogo(options.host, `https://${options.host}`));
		append(logo, $(`span.picode-open-link-badge${ThemeIcon.asCSSSelector(Codicon.linkExternal)}`));
		const heading = append(head, $('.picode-open-link-heading'));
		append(heading, $('.picode-open-link-title')).textContent = title;
		append(heading, $('.picode-open-link-host')).textContent = options.host;

		const linkBox = append(card, $('.picode-open-link-url', { title: options.link }));
		append(linkBox, $(`span.picode-open-link-url-icon${ThemeIcon.asCSSSelector(Codicon.globe)}`));
		append(linkBox, $('span.picode-open-link-url-text')).textContent = options.link;

		append(card, $('.picode-open-link-note')).textContent = localize('picodeOpenLink.note', "It opens in your browser. PiCode asks first for sites it doesn't know yet.");

		const trust = append(card, $('label.picode-open-link-trust'));
		const checkbox = append(trust, $<HTMLInputElement>('input', { type: 'checkbox' }));
		append(trust, $('span')).textContent = localize('picodeOpenLink.trust', "Always open links from {0}", options.host);
		disposables.add(addDisposableListener(checkbox, EventType.CHANGE, () => { trustSite = checkbox.checked; }));

		const footer = append(card, $('.picode-open-link-footer'));
		const copy = append(footer, $<HTMLButtonElement>('button.picode-open-link-button.ghost', { type: 'button' }));
		append(copy, $(`span${ThemeIcon.asCSSSelector(Codicon.copy)}`));
		append(copy, $('span')).textContent = localize('picodeOpenLink.copy', "Copy link");
		append(footer, $('span.picode-open-link-spacer'));
		const cancel = append(footer, $<HTMLButtonElement>('button.picode-open-link-button.secondary', { type: 'button' }));
		cancel.textContent = localize('picodeOpenLink.cancel', "Cancel");
		const open = append(footer, $<HTMLButtonElement>('button.picode-open-link-button.primary', { type: 'button' }));
		append(open, $('span')).textContent = localize('picodeOpenLink.open', "Open");
		append(open, $(`span${ThemeIcon.asCSSSelector(Codicon.arrowRight)}`));

		disposables.add(addDisposableListener(open, EventType.CLICK, () => finish('open')));
		disposables.add(addDisposableListener(copy, EventType.CLICK, () => finish('copy')));
		disposables.add(addDisposableListener(cancel, EventType.CLICK, () => finish('cancel')));
		disposables.add(addDisposableListener(backdrop, EventType.MOUSE_DOWN, event => {
			if (event.target === backdrop) {
				finish('cancel');
			}
		}));
		disposables.add(addDisposableListener(card, EventType.KEY_DOWN, event => {
			const key = new StandardKeyboardEvent(event);
			if (key.keyCode === KeyCode.Escape) {
				finish('cancel');
			} else if (key.keyCode === KeyCode.Enter && event.target !== copy && event.target !== cancel && event.target !== checkbox) {
				finish('open');
			} else if (key.keyCode === KeyCode.Tab) {
				// Keep the focus inside the window.
				const stops = [checkbox, copy, cancel, open];
				const at = stops.indexOf(event.target as HTMLInputElement & HTMLButtonElement);
				const next = stops[(at + (key.shiftKey ? stops.length - 1 : 1)) % stops.length];
				next.focus();
			} else {
				return;
			}
			event.preventDefault();
			event.stopPropagation();
		}));

		open.focus();
	});
}
