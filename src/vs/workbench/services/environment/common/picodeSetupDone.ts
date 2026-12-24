/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { DeferredPromise } from '../../../../base/common/async.js';

const done = new DeferredPromise<void>();

/**
 * Resolves when the setup on top of this window is finished, at once when there is none. Whatever
 * would talk to the person, or write what the setup is writing, waits for it.
 */
export function whenPicodeSetupDone(environment: { readonly picodeSetupCover?: boolean }): Promise<void> {
	return environment.picodeSetupCover ? done.p : Promise.resolve();
}

export function completePicodeSetup(): void {
	void done.complete();
}
