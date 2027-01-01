/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * PiCode's own windows, menus and cards that open over everything else. A web page open in the
 * browser is painted by the system above the editor, so it only steps aside for what is listed
 * here (`overlayManager.ts`). `picodeOverlays.test.ts` fails when a new one is missing.
 */
export const PICODE_OVERLAYS = {
	dialog: [
		'picode-about-backdrop',
		'picode-agent-startup',
		'picode-appwin',
		'picode-browser-signin',
		'picode-image-viewer',
		'picode-mobile-backdrop',
		'picode-open-link-backdrop',
		'picode-sched',
		'picode-search-backdrop',
		'picode-setup-cover',
		// Over a page it only dims it: as a notification, the page would ask to dismiss it.
		'picode-startup-card',
		'picode-whatsnew-backdrop',
	],
	menu: ['picode-chat-session-menu', 'picode-usage-center'],
} as const;
