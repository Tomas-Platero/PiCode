/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** Follows every chat input so its `@` list keeps up with what is typed (`picodeChatFilesData.ts`). */

import { Disposable, DisposableMap } from '../../../../base/common/lifecycle.js';
import { Schemas } from '../../../../base/common/network.js';
import { ICodeEditor } from '../../../../editor/browser/editorBrowser.js';
import { ICodeEditorService } from '../../../../editor/browser/services/codeEditorService.js';
import { SuggestController } from '../../../../editor/contrib/suggest/browser/suggestController.js';
import { State } from '../../../../editor/contrib/suggest/browser/suggestModel.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { keepFileListInStep } from './picodeChatFilesData.js';

function askAgain(editor: ICodeEditor): void {
	const suggest = SuggestController.get(editor)?.model;
	suggest?.trigger({ auto: true, retrigger: suggest.state !== State.Idle });
}

class PicodeChatFiles extends Disposable implements IWorkbenchContribution {
	static readonly ID = 'workbench.contrib.picodeChatFiles';

	constructor(@ICodeEditorService codeEditorService: ICodeEditorService) {
		super();
		const chatInputs = this._register(new DisposableMap<ICodeEditor>());
		const watch = (editor: ICodeEditor) => {
			const follow = () => {
				if (editor.getModel()?.uri.scheme !== Schemas.vscodeChatInput) {
					chatInputs.deleteAndDispose(editor);
				} else if (!chatInputs.has(editor)) {
					chatInputs.set(editor, keepFileListInStep(editor, () => askAgain(editor)));
				}
			};
			follow();
			const modelListener = editor.onDidChangeModel(follow);
			const disposeListener = editor.onDidDispose(() => {
				disposeListener.dispose();
				modelListener.dispose();
				chatInputs.deleteAndDispose(editor);
			});
		};
		codeEditorService.listCodeEditors().forEach(watch);
		this._register(codeEditorService.onCodeEditorAdd(watch));
	}
}

registerWorkbenchContribution2(PicodeChatFiles.ID, PicodeChatFiles, WorkbenchPhase.AfterRestored);
