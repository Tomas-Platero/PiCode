/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// Puts PiCode's drawn icons (`picodeIcons.ts`) in place of the matching codicons (and PiCode's own view-tab icons) of the title bar,
// the view tabs and the side columns, so that they too play their own scene under the pointer.
// The codicon element stays (its classes, its tooltip, its click): it only gains the drawing as a
// child and hides its glyph. When the action swaps its icon (a side bar shown or hidden), the
// drawing follows.

import { getWindows, onDidRegisterWindow } from '../../../../base/browser/dom.js';
import { Event } from '../../../../base/common/event.js';
import { CodeWindow } from '../../../../base/browser/window.js';
import { Disposable, DisposableStore, toDisposable } from '../../../../base/common/lifecycle.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { paintPicodeIconGradient, PICODE_DRAWN_CODICONS, renderPicodeIcon } from './picodeIcons.js';

/** The parts of the window whose icons are drawn, plus every chat and PiCode's own pages (Memory, Artifacts, Extensions). The rest of the editor area and the panels' contents are left alone. */
const PARTS = '.part.statusbar, .part.titlebar, .part.activitybar, .part.auxiliarybar, .part.sidebar, .part.panel > .composite.title, .interactive-session, .picode-memory, .picode-artifacts, .picode-extensions';

const DRAWN_CLASS = 'picode-drawn';
const CODICON_PREFIX = 'codicon-';

/**
 * The view tabs PiCode paints from its own SVGs (`picodeActivityBarIcons.ts`) are not codicons:
 * they are `uri-icon` labels whose class names the view, painted through a CSS mask in the colour
 * the composite bar writes as their background.
 */
const URI_ICON_VIEWS: Readonly<Record<string, string>> = {
	'explorer': 'explorer',
	'search': 'search',
	'scm': 'sourceControl',
	'debug': 'debug',
	'extensions': 'extensions',
};
const URI_ICON_PATTERN = /^activity-workbench-view-([a-z]+)-[0-9a-f]+$/;
/** The gear at the foot of the sessions column (and of the activity bar), also a masked label. */
const MANAGE_PATTERN = /^activity-manage-[0-9a-f]+$/;
const ICONS_SELECTOR = '.codicon, .uri-icon';

/** The CSS variable a drawn uri-icon reads its colour from (the bar's colour for that tab). */
const INK_VARIABLE = '--picode-ink';

/** The drawing an icon element should carry, if any. */
function drawingFor(element: Element): string | undefined {
	for (const name of element.classList) {
		if (name.startsWith(CODICON_PREFIX)) {
			const key = PICODE_DRAWN_CODICONS[name.slice(CODICON_PREFIX.length)];
			if (key) {
				// "New session" at the top of the sessions column gets its own scene.
				return key === 'add' && element.closest('.picode-sessions-row') ? 'newSession' : key;
			}
		}
		if (MANAGE_PATTERN.test(name) && element.classList.contains('uri-icon')) {
			return 'gear';
		}
		const view = URI_ICON_PATTERN.exec(name)?.[1];
		if (view && URI_ICON_VIEWS[view] && element.classList.contains('uri-icon')) {
			return URI_ICON_VIEWS[view];
		}
	}
	return undefined;
}

/**
 * A drawn uri-icon keeps the bar's colour for the drawing and drops the masked background. The
 * bar writes that colour again whenever the tab changes state, so it is picked up each time.
 */
function syncInk(element: HTMLElement): void {
	const style = element.style;
	if (style.getPropertyPriority('background-color') !== 'important') {
		if (style.backgroundColor) {
			style.setProperty(INK_VARIABLE, style.backgroundColor);
		}
		style.setProperty('background-color', 'transparent', 'important');
	}
	if (style.getPropertyPriority('mask') !== 'important') {
		style.setProperty('mask', 'none', 'important');
		style.setProperty('-webkit-mask', 'none', 'important');
	}
}

function dropInk(element: HTMLElement): void {
	const style = element.style;
	style.removeProperty(INK_VARIABLE);
	if (style.getPropertyPriority('background-color') === 'important') {
		style.removeProperty('background-color');
	}
	style.removeProperty('mask');
	style.removeProperty('-webkit-mask');
}

function sync(element: Element): void {
	const key = drawingFor(element);
	// The gear at the foot of the sessions column already drops its mask and keeps its own hover tint.
	const isUri = element.classList.contains('uri-icon') && !element.closest('.picode-sessions-footer');
	const current = element.querySelector(':scope > .picode-icon');
	if (current?.getAttribute('data-picode-icon') === key) {
		// A list row that is drawn again rewrites the icon's class names: the drawing stays, but the
		// class that hides the glyph is gone, so both would show. Put it back (only when missing, as
		// every class write wakes the observer again).
		if (key && !element.classList.contains(DRAWN_CLASS)) {
			element.classList.add(DRAWN_CLASS);
		}
		if (key && isUri) {
			syncInk(element as HTMLElement);
		}
		return;
	}
	current?.remove();
	if (!key) {
		element.classList.remove(DRAWN_CLASS);
		if (isUri) {
			dropInk(element as HTMLElement);
		}
		return;
	}
	const icon = renderPicodeIcon(key);
	if (icon) {
		if (element.closest('.part.activitybar')) {
			paintPicodeIconGradient(icon);
		}
		element.classList.add(DRAWN_CLASS);
		element.appendChild(icon);
		if (isUri) {
			syncInk(element as HTMLElement);
		}
	}
}

function syncTree(root: Element): void {
	if (root.matches(ICONS_SELECTOR) || root.querySelector(':scope > .picode-icon')) {
		sync(root);
	}
	for (const element of root.querySelectorAll(ICONS_SELECTOR)) {
		sync(element);
	}
}

class PicodeIconSwapContribution extends Disposable implements IWorkbenchContribution {
	static readonly ID = 'workbench.contrib.picodeIconSwap';

	private readonly watchedWindows = new WeakSet<CodeWindow>();

	constructor() {
		super();
		this._register(Event.runAndSubscribe(onDidRegisterWindow, () => {
			for (const { window, disposables } of getWindows()) {
				if (!this.watchedWindows.has(window)) {
					this.watchedWindows.add(window);
					disposables.add(this.watch(window));
				}
			}
		}, undefined));
	}

	private watch(window: CodeWindow): DisposableStore {
		const store = new DisposableStore();
		const pending = new Set<Element>();
		let frame: number | undefined;
		const flush = () => {
			frame = undefined;
			for (const element of pending) {
				if (element.isConnected) {
					syncTree(element);
				}
			}
			pending.clear();
		};
		const observer = new MutationObserver(records => {
			for (const record of records) {
				if (record.type === 'attributes') {
					const target = record.target as Element;
					// A reused list row can drop every icon class at once (a folder row now showing a
					// file): it still carries the old drawing, which has to go.
					if (target.matches(ICONS_SELECTOR) || target.classList.contains(DRAWN_CLASS) || target.querySelector(':scope > .picode-icon')) {
						pending.add(target);
					}
				} else {
					for (const node of record.addedNodes) {
						if (node.nodeType === 1 && !(node as Element).classList.contains('picode-icon')) {
							pending.add(node as Element);
						}
					}
				}
			}
			if (pending.size && frame === undefined) {
				frame = window.requestAnimationFrame(flush);
			}
		});
		store.add(toDisposable(() => {
			observer.disconnect();
			if (frame !== undefined) {
				window.cancelAnimationFrame(frame);
			}
		}));

		// The parts are built once the workbench lays itself out; watch each as it appears.
		const watched = new WeakSet<Element>();
		const attach = () => {
			for (const part of window.document.querySelectorAll(PARTS)) {
				if (!watched.has(part)) {
					watched.add(part);
					syncTree(part);
					observer.observe(part, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style'] });
				}
			}
		};
		attach();
		const timer = window.setInterval(attach, 2000);
		store.add(toDisposable(() => window.clearInterval(timer)));
		return store;
	}
}

registerWorkbenchContribution2(PicodeIconSwapContribution.ID, PicodeIconSwapContribution, WorkbenchPhase.AfterRestored);
