/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Lets the process exit even if this timer or interval is still pending. The editor's typings
 * replace Node's timer type with an opaque handle, so `unref` is not visible to the compiler.
 */
export function unref(timer: unknown): void {
	(timer as { unref?: () => void }).unref?.();
}
