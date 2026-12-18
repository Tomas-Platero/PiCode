/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { fileURLToPath } from 'node:url';
import type { PiLaunchSpec } from '../piProcess.js';

const fakePi = fileURLToPath(new URL('./fakePi.ts', import.meta.url));
// The same loader the other pure tests use, so the fake can import `./x.js` and find `x.ts`.
const loader = new URL('../../../../../../build/ts-resolve-loader.mjs', import.meta.url).href;

/** How tests start the stand-in for `pi --mode rpc`. */
export function fakePiSpec(extraArgs: string[] = []): PiLaunchSpec {
	return { command: process.execPath, args: ['--experimental-strip-types', '--import', loader, fakePi, ...extraArgs] };
}
