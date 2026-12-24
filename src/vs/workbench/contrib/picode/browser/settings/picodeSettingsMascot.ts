/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Puts PiCode's robot in front of each Settings page's title, with that page's own scene.
 *
 * The pages draw their titles in many ways (their own classes, inside a header with buttons, a
 * list title shared by Skills and Packages), so this does not touch each page: it finds the
 * visible `h2` of the content, puts it (and the line under it) in a row with the mascot, and
 * swaps the scene when the same title is reused by another page. A page that draws itself again
 * is caught by a mutation observer.
 */

import '../media/picodeSettingsMascot.css';
import { $ } from '../../../../../base/browser/dom.js';
import { Disposable, toDisposable } from '../../../../../base/common/lifecycle.js';
import { buildPicodeMascot, type PicodeMascotPose } from '../picodeMascot.js';

const POSES: Readonly<Record<string, PicodeMascotPose>> = {
	general: 'general',
	themes: 'themes',
	editorPreferences: 'editor',
	files: 'files',
	chatAgent: 'chat',
	terminal: 'terminal',
	memory: 'thinking',
	updates: 'updates',
	accessibility: 'accessibility',
	keyboard: 'keyboard',
	wellbeing: 'wellbeing',
	import: 'import',
	mobile: 'phone',
	account: 'account',
	cloudSync: 'cloud',
	connections: 'connections',
	privacy: 'privacy',
	status: 'status',
	personalInstructions: 'instructions',
	providersModels: 'models',
	agents: 'agents',
	gentle: 'gentle',
	skills: 'skills',
	mcpServers: 'servers',
	plugins: 'packages',
	tools: 'tools',
	usageLimits: 'limits',
};

/** The scene of a Settings page, or nothing for pages without one (All settings). */
export function picodeSettingsPose(section: string | undefined): PicodeMascotPose | undefined {
	return section === undefined ? undefined : POSES[section];
}

export class PicodeSettingsMascot extends Disposable {

	private section: string | undefined;
	private pending = false;

	constructor(private readonly content: HTMLElement) {
		super();
		const observer = new MutationObserver(() => this.schedule());
		observer.observe(content, { childList: true, subtree: true });
		this._register(toDisposable(() => observer.disconnect()));
	}

	/** The page now on screen; called whenever the Settings window changes page. */
	show(section: string | undefined): void {
		this.section = section;
		this.apply();
	}

	private schedule(): void {
		if (this.pending) {
			return;
		}
		this.pending = true;
		const window = this.content.ownerDocument.defaultView;
		window?.requestAnimationFrame(() => {
			this.pending = false;
			this.apply();
		});
	}

	private apply(): void {
		const pose = picodeSettingsPose(this.section);
		if (!pose) {
			return;
		}
		const title = [...this.content.querySelectorAll('h2')].find(heading => heading.offsetParent !== null && !heading.closest('.picode-set-mascot-skip'));
		if (!title) {
			return;
		}
		const existing = title.closest('.picode-set-head');
		if (existing) {
			const mascot = existing.querySelector(':scope > .picode-mascot');
			if (mascot && !mascot.classList.contains(pose)) {
				mascot.replaceWith(buildPicodeMascot(pose));
			}
			return;
		}
		const parent = title.parentElement;
		if (!parent) {
			return;
		}
		const lead = title.nextElementSibling instanceof HTMLParagraphElement ? title.nextElementSibling : undefined;
		const head = $('.picode-set-head');
		parent.insertBefore(head, title);
		head.appendChild(buildPicodeMascot(pose));
		const text = head.appendChild($('.picode-set-head-text'));
		text.appendChild(title);
		if (lead) {
			text.appendChild(lead);
		}
	}
}
