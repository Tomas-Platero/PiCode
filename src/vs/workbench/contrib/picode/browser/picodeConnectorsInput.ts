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

export const PICODE_CONNECTORS_EDITOR_ID = 'workbench.editor.picodeConnectors';
export const PICODE_CONNECTORS_INPUT_ID = 'workbench.input.picodeConnectors';

/** The one Connectors page: there is no file behind it. */
export class PicodeConnectorsInput extends EditorInput {
	static readonly ID = PICODE_CONNECTORS_INPUT_ID;

	readonly resource = URI.from({ scheme: 'picode-connectors', path: '/' });

	override get typeId(): string {
		return PicodeConnectorsInput.ID;
	}

	override matches(otherInput: EditorInput | IUntypedEditorInput): boolean {
		return super.matches(otherInput) || otherInput instanceof PicodeConnectorsInput;
	}

	override getName(): string {
		return localize('picode.connectors.title', "Connectors");
	}

	override getIcon(): ThemeIcon {
		return Codicon.plug;
	}

	override async resolve(): Promise<null> {
		return null;
	}
}
