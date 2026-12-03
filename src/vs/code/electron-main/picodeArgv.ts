/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// argv.json edits that stay valid whatever the file already holds. Upstream appends the
// crash reporter settings by cutting the last two characters and adding a comma, which only
// works while the last thing in the object is the commented-out default. The first run writes
// "locale" before that happens, so the comma landed inside the comment and the file broke.

import { parse, parseTree, ParseError } from '../../base/common/json.js';

/** Adds `lines` (property lines, without the closing brace) after the last real property. */
export function appendArgvProperties(text: string, lines: readonly string[]): string {
	const tree = parseTree(text);
	const lastProperty = tree?.type === 'object' ? tree.children?.at(-1) : undefined;
	if (lastProperty) {
		const end = lastProperty.offset + lastProperty.length;
		return text.slice(0, end) + ',\n' + lines.join('\n') + text.slice(end);
	}
	const close = text.lastIndexOf('}');
	if (close < 0) {
		return text;
	}
	return text.slice(0, close).replace(/\s*$/, '') + '\n' + lines.join('\n') + '\n' + text.slice(close);
}

/** Repairs the file an earlier PiCode broke: "locale" written without its trailing comma. */
export function repairArgvLocaleComma(text: string): string | undefined {
	const errors: ParseError[] = [];
	parse(text, errors, { allowTrailingComma: true, disallowComments: false });
	if (!errors.length) {
		return undefined;
	}
	const repaired = text.replace(/("locale"\s*:\s*"[^"\n]*")(?=(?:\s|\/\/[^\n]*)*")/, '$1,');
	if (repaired === text) {
		return undefined;
	}
	const after: ParseError[] = [];
	parse(repaired, after, { allowTrailingComma: true, disallowComments: false });
	return after.length ? undefined : repaired;
}
