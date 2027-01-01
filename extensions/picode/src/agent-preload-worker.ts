/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License. See License.txt
 *--------------------------------------------------------------------------------------------*/

/**
 * The process apart that loads pi's extensions first (see `agent-preload.ts`).
 * Message in: what to load. Message out: the extensions found, or an empty list on a failure.
 */

import { preloadExtensions, type PreloadRequest } from './agent-preload';

process.on('message', (request: PreloadRequest) => {
	preloadExtensions(request).catch(() => []).then(paths => process.send?.(paths, () => process.exit(0)));
});
// The window closed: nobody is left to hear the answer.
process.on('disconnect', () => process.exit(0));
