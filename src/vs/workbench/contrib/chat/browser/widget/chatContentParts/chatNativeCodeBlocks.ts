/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { IDisposable } from '../../../../../../base/common/lifecycle.js';

/**
 * PiCode: fenced code blocks the chat draws itself instead of showing as code, by language
 * (` ```picode-visual `). The renderer gets the block's text and whether the answer is still
 * arriving, and returns the element to show. Registered by PiCode's own contributions, so the chat
 * does not depend on them.
 */
export interface INativeCodeBlockRenderer {
	render(text: string, complete: boolean): { readonly element: HTMLElement } & IDisposable;
}

const renderers = new Map<string, INativeCodeBlockRenderer>();

export function registerNativeCodeBlockRenderer(languageId: string, renderer: INativeCodeBlockRenderer): IDisposable {
	renderers.set(languageId, renderer);
	return { dispose: () => renderers.delete(languageId) };
}

export function nativeCodeBlockRenderer(languageId: string | undefined): INativeCodeBlockRenderer | undefined {
	return languageId ? renderers.get(languageId) : undefined;
}
