/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// Running next to the clock with no window on screen. PiCode's windows are never closed for that,
// only hidden: their chats, background tasks and scheduled messages live in them.

/** The argument Windows starts PiCode with when the person signs in. */
export const BACKGROUND_ARGUMENT = '--picode-background';

let keepsRunning = false;
let startingHidden = false;

/** Whether there is an icon next to the clock to come back from, so closing the last window hides it. */
export function setPicodeKeepsRunning(value: boolean): void {
	keepsRunning = value;
}

export function closingHidesWindow(state: { readonly windowCount: number; readonly quitRequested: boolean; readonly crashed: boolean }): boolean {
	return keepsRunning && state.windowCount === 1 && !state.quitRequested && !state.crashed;
}

/** While true, new windows are created without showing and nothing brings them to the front. */
export function setPicodeStartingHidden(value: boolean): void {
	startingHidden = value;
}

export function isPicodeStartingHidden(): boolean {
	return startingHidden;
}

/** Whether PiCode was started with nothing to open: no arguments, or only the one from the sign-in. */
export function isPlainStart(argv: readonly string[]): boolean {
	return argv.slice(1).every(argument => argument === BACKGROUND_ARGUMENT);
}

interface IHideable {
	readonly win: { isVisible(): boolean; isMinimized(): boolean; isDestroyed(): boolean } | null;
}

/** The windows that wait next to the clock. */
export function hiddenWindows<T extends IHideable>(windows: readonly T[]): T[] {
	return windows.filter(({ win }) => win && !win.isDestroyed() && !win.isVisible() && !win.isMinimized());
}
