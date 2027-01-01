/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Emitter } from '../../base/common/event.js';
import { IConfigurationService } from '../../platform/configuration/common/configuration.js';

/**
 * Activity bar icons that open a page instead of their side bar view. The bar belongs to the
 * workbench and the pages to PiCode's contribution, so the contribution writes the list and the bar
 * reads it.
 */
export interface IPicodeActivityPage {
	readonly commandId: string;
	/** Whether the icon opens the page right now (most of them in the Editor layout only). */
	applies(configurationService: IConfigurationService): boolean;
	/** The icon's name, when the page is not called like the view it stands for. */
	label?(): string;
	/** Whether this editor is the icon's page. Absent for a page that is a floating window. */
	shows?(editor: object): boolean;
}

export const picodeActivityPages = new Map<string, IPicodeActivityPage>();

/** The page on screen that an icon stands for: the bar marks that icon, and a second click closes it. */
export interface IPicodeShownActivityPage {
	readonly id: string;
	close(): void;
}

const shownEmitter = new Emitter<void>();
export const onDidChangePicodeShownActivityPage = shownEmitter.event;
export let picodeShownActivityPage: IPicodeShownActivityPage | undefined;

export function setPicodeShownActivityPage(page: IPicodeShownActivityPage | undefined): void {
	if (picodeShownActivityPage?.id !== page?.id) {
		picodeShownActivityPage = page;
		shownEmitter.fire();
	}
}

/** While PiCode's debug page is on screen it shows the code and the call stack itself. */
export const picodeDebugPageShown = () => picodeShownActivityPage?.id === 'workbench.view.debug';
