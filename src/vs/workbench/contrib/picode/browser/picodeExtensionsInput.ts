/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { ThemeIcon } from '../../../../base/common/themables.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { URI } from '../../../../base/common/uri.js';
import { localize } from '../../../../nls.js';
import { IUntypedEditorInput } from '../../../common/editor.js';
import { EditorInput } from '../../../common/editor/editorInput.js';

export const PICODE_EXTENSIONS_EDITOR_ID = 'workbench.editor.picodeExtensions';
export const PICODE_EXTENSIONS_INPUT_ID = 'workbench.input.picodeExtensions';

/** The one Extensions page: there is no file behind it. */
export class PicodeExtensionsInput extends EditorInput {
	static readonly ID = PICODE_EXTENSIONS_INPUT_ID;

	readonly resource = URI.from({ scheme: 'picode-extensions', path: '/' });

	override get typeId(): string {
		return PicodeExtensionsInput.ID;
	}

	override matches(otherInput: EditorInput | IUntypedEditorInput): boolean {
		return super.matches(otherInput) || otherInput instanceof PicodeExtensionsInput;
	}

	override getName(): string {
		return localize('picode.extensions.title', "Extensions");
	}

	override getIcon(): ThemeIcon {
		return Codicon.extensions;
	}

	override async resolve(): Promise<null> {
		return null;
	}
}
