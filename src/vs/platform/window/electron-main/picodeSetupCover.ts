/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// Whether the setup is on screen over the editor. Every window loaded while it is stays covered.
let covering = false;

export function setPicodeSetupCovering(value: boolean): void {
	covering = value;
}

export function isPicodeSetupCovering(): boolean {
	return covering;
}
