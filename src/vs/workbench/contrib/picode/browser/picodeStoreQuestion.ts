/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * What PiCode asks before installing or removing a piece, in a window of its own: the piece's picture,
 * who makes it and what it will be able to do. The system's plain box could only show lines of text.
 */

import './media/picodeStoreQuestion.css';
import { $, append, clearNode } from '../../../../base/browser/dom.js';
import { Dialog } from '../../../../base/browser/ui/dialog/dialog.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { localize } from '../../../../nls.js';
import { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { IKeybindingService } from '../../../../platform/keybinding/common/keybinding.js';
import { ILayoutService } from '../../../../platform/layout/browser/layoutService.js';
import { createWorkbenchDialogOptions } from '../../../browser/parts/dialogs/dialog.js';
import { IHostService } from '../../../services/host/browser/host.js';
import { createServiceLogo } from './picodeServiceLogo.js';
import { NEED_ICONS, needLabel, StoreKind, storeKey, StoreNeed } from './picodeStoreData.js';
import { letterHue } from './picodeStoreGallery.js';
import type { IStoreItem } from './picodeStoreSources.js';

const KIND_ICONS: Readonly<Record<StoreKind, ThemeIcon>> = {
	app: Codicon.plug, skill: Codicon.mortarBoard, agent: Codicon.package, extension: Codicon.extensions, theme: Codicon.symbolColor,
};

function drawIcon(parent: HTMLElement, icon: ThemeIcon): void {
	append(parent, $(`span${ThemeIcon.asCSSSelector(icon)}`, { 'aria-hidden': 'true' }));
}

/** What a picture needs to know of a piece. */
export type StorePicture = Pick<IStoreItem, 'kind' | 'id' | 'title' | 'pick' | 'extension'>;

/** The piece's own logo when it has one; if not, a sign of what it is on its colour. */
export function drawStorePicture(parent: HTMLElement, item: StorePicture, size = ''): void {
	const host = append(parent, $(`span.picode-store-icon${size}`, { 'aria-hidden': 'true', 'data-picture': `${storeKey(item.kind, item.id)}${size}` }));
	const sign = () => {
		clearNode(host);
		host.classList.remove('logo');
		host.style.setProperty('--picode-store-sign', item.pick?.color ?? `hsl(${letterHue(item.id)} 45% 36%)`);
		if (item.pick?.palette) {
			const [, side, first] = item.pick.palette;
			host.style.background = `linear-gradient(90deg, ${side} 34%, ${first} 34%)`;
		} else if (item.kind === 'extension' && !item.pick) {
			host.textContent = item.title.trim().charAt(0).toUpperCase();
		} else {
			drawIcon(host, item.pick?.icon ? ThemeIcon.fromId(item.pick.icon) : KIND_ICONS[item.kind]);
		}
	};
	if (item.kind === 'app') {
		host.classList.add('logo');
		host.appendChild(createServiceLogo(item.id)).removeAttribute('title');
		return;
	}
	sign();
	const extension = item.extension;
	if (extension?.iconUrl && !item.pick?.palette) {
		const image = $('img', { alt: '', draggable: 'false' }) as HTMLImageElement;
		let fallback = extension.iconUrlFallback;
		// The picture moves to later drawings, so what it listens to lives as long as it does.
		image.onload = () => {
			clearNode(host);
			host.style.background = '';
			host.classList.add('logo');
			host.appendChild(image);
		};
		image.onerror = () => {
			if (fallback) {
				image.src = fallback;
				fallback = undefined;
			}
		};
		image.src = extension.iconUrl;
	}
}

export function drawStoreNeed(parent: HTMLElement, need: StoreNeed): void {
	const row = append(parent, $('.picode-store-need'));
	drawIcon(row, ThemeIcon.fromId(NEED_ICONS[need]));
	append(row, $('span')).textContent = needLabel(need);
}

export interface IStoreQuestion {
	readonly item: StorePicture;
	readonly title: string;
	/** Under the title, with the mark of what nobody has reviewed. */
	readonly warning?: string;
	readonly needs?: readonly StoreNeed[];
	/** How many programs it brings. */
	readonly programs?: number;
	readonly button: string;
}

/** Whether the person said yes. */
export async function askAboutPiece(accessor: ServicesAccessor, question: IStoreQuestion): Promise<boolean> {
	const layoutService = accessor.get(ILayoutService);
	const dialog = new Dialog(layoutService.activeContainer, question.title, [question.button, localize('picode.store.cancel', "Cancel")], createWorkbenchDialogOptions({
		type: 'none',
		cancelId: 1,
		extraClasses: ['picode-store-question'],
		renderBody: body => {
			drawStorePicture(body, question.item, '.asked');
			if (question.warning) {
				const warning = append(body, $('.warning'));
				drawIcon(warning, Codicon.warning);
				append(warning, $('span')).textContent = question.warning;
			}
			if (question.needs?.length || question.programs) {
				const card = append(body, $('.card'));
				append(card, $('.heading')).textContent = localize('picode.store.needs', "What it can do");
				question.needs?.forEach(need => drawStoreNeed(card, need));
				if (question.programs) {
					const row = append(card, $('.picode-store-need'));
					drawIcon(row, Codicon.package);
					append(row, $('span')).textContent = question.programs === 1 ? localize('picode.store.oneProgram', "It brings 1 program of its own.") : localize('picode.store.programs', "It brings {0} programs of its own.", question.programs);
				}
			}
		},
	}, accessor.get(IKeybindingService), layoutService, accessor.get(IHostService)));
	try {
		return (await dialog.show()).button === 0;
	} finally {
		dialog.dispose();
	}
}
