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

export const PICODE_ARTIFACTS_EDITOR_ID = 'workbench.editor.picodeArtifacts';
export const PICODE_ARTIFACTS_INPUT_ID = 'workbench.input.picodeArtifacts';

/** The one Artifacts page: there is no file behind it. */
export class PicodeArtifactsInput extends EditorInput {
	static readonly ID = PICODE_ARTIFACTS_INPUT_ID;

	readonly resource = URI.from({ scheme: 'picode-artifacts', path: '/' });

	override get typeId(): string {
		return PicodeArtifactsInput.ID;
	}

	override matches(otherInput: EditorInput | IUntypedEditorInput): boolean {
		return super.matches(otherInput) || otherInput instanceof PicodeArtifactsInput;
	}

	override getName(): string {
		return localize('picode.artifacts.title', "Artifacts");
	}

	override getIcon(): ThemeIcon {
		return Codicon.library;
	}

	override async resolve(): Promise<null> {
		return null;
	}
}
