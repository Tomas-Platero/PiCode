/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** The answer without the cards PiCode draws in it: what is copied is what was written, not their data. */
export function withoutDrawnCards(text: string): string {
	return text.replace(/\n*```picode-(?:agents|job|cmd|steps|files)\n[\s\S]*?\n```\n*/g, '\n\n').trim();
}
