/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { IConfigurationService } from '../../platform/configuration/common/configuration.js';

/**
 * Activity bar icons that open a page instead of their side bar view. The bar belongs to the
 * workbench and the pages to PiCode's contribution, so the contribution writes the list and the bar
 * reads it.
 */
export interface IPicodeActivityPage {
	readonly commandId: string;
	/** Whether the icon opens the page right now (the Editor layout only). */
	applies(configurationService: IConfigurationService): boolean;
}

export const picodeActivityPages = new Map<string, IPicodeActivityPage>();
