/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Disposable, MutableDisposable } from '../../../../base/common/lifecycle.js';
import { localize } from '../../../../nls.js';
import { CommandsRegistry, ICommandService } from '../../../../platform/commands/common/commands.js';
import { INotificationService, Severity } from '../../../../platform/notification/common/notification.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { IEditorService } from '../../../services/editor/common/editorService.js';
import { IExtensionService } from '../../../services/extensions/common/extensions.js';
import { CustomEditorInput } from '../../customEditor/browser/customEditorInput.js';
import { NotebookEditorInput } from '../../notebook/common/notebookEditorInput.js';

/** Run when the projects of the window changed and its extensions could not restart for it. */
export const PICODE_EXTENSIONS_KEPT_COMMAND = 'picode.extensions.kept';

/**
 * Changing the projects never asks before restarting the extensions: what is in use keeps them as they
 * are. Work of a chat or a debug session ends by itself, and its extensions follow the change of
 * folders. An open notebook or a file in an extension's own editor can hold them for days, so that is
 * said once, with the button to restart them.
 */
class PicodeExtensionsKept extends Disposable implements IWorkbenchContribution {

	static readonly ID = 'workbench.contrib.picodeExtensionsKept';

	private readonly notice = this._register(new MutableDisposable());

	constructor(
		@IEditorService editorService: IEditorService,
		@INotificationService notificationService: INotificationService,
		@ICommandService commandService: ICommandService,
		@IExtensionService extensionService: IExtensionService,
	) {
		super();
		this._register(CommandsRegistry.registerCommand(PICODE_EXTENSIONS_KEPT_COMMAND, () => {
			if (!editorService.editors.some(editor => editor instanceof NotebookEditorInput || editor instanceof CustomEditorInput)) {
				return;
			}
			const shown = notificationService.prompt(
				Severity.Info,
				localize('picode.extensionsKept', "Your extensions are still running as before because one of them has a file open. Some may not see the change to your projects until they restart."),
				[{
					label: localize('picode.extensionsKept.restart', "Restart extensions"),
					run: () => commandService.executeCommand('workbench.action.restartExtensionHost'),
				}],
				// The Agent layout has no bell to find it again, so it stays until it is answered.
				{ sticky: true },
			);
			this.notice.value = { dispose: () => shown.close() };
		}));
		// Restarted some other way: there is nothing left to do.
		this._register(extensionService.onDidChangeExtensionsStatus(() => {
			if (this.notice.value !== undefined && Object.values(extensionService.getExtensionsStatus()).every(status => !status.activationStarted)) {
				this.notice.clear();
			}
		}));
	}
}

registerWorkbenchContribution2(PicodeExtensionsKept.ID, PicodeExtensionsKept, WorkbenchPhase.AfterRestored);
