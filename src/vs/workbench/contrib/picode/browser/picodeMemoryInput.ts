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

export const PICODE_MEMORY_EDITOR_ID = 'workbench.editor.picodeMemory';
export const PICODE_MEMORY_INPUT_ID = 'workbench.input.picodeMemory';

/** The one Memory page: there is no file behind it. */
export class PicodeMemoryInput extends EditorInput {
	static readonly ID = PICODE_MEMORY_INPUT_ID;

	readonly resource = URI.from({ scheme: 'picode-memory', path: '/' });

	override get typeId(): string {
		return PicodeMemoryInput.ID;
	}

	override matches(otherInput: EditorInput | IUntypedEditorInput): boolean {
		return super.matches(otherInput) || otherInput instanceof PicodeMemoryInput;
	}

	override getName(): string {
		return localize('picode.overview.memory', "Memory");
	}

	override getIcon(): ThemeIcon {
		return Codicon.database;
	}

	override async resolve(): Promise<null> {
		return null;
	}
}
