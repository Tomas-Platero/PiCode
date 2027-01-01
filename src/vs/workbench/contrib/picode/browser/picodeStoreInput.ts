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

export const PICODE_STORE_EDITOR_ID = 'workbench.editor.picodeExtensions';
export const PICODE_STORE_INPUT_ID = 'workbench.input.picodeExtensions';

/** The one Store page: there is no file behind it. Its ids are those of the Extensions page it replaced. */
export class PicodeStoreInput extends EditorInput {
	static readonly ID = PICODE_STORE_INPUT_ID;

	readonly resource = URI.from({ scheme: 'picode-extensions', path: '/' });

	override get typeId(): string {
		return PicodeStoreInput.ID;
	}

	override matches(otherInput: EditorInput | IUntypedEditorInput): boolean {
		return super.matches(otherInput) || otherInput instanceof PicodeStoreInput;
	}

	override getName(): string {
		return localize('picode.store.title', "Store");
	}

	override getIcon(): ThemeIcon {
		return Codicon.extensions;
	}

	override async resolve(): Promise<null> {
		return null;
	}
}
