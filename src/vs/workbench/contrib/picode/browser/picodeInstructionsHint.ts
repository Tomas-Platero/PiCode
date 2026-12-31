/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The empty chat's pointer to Settings › Your agent › Your instructions (docs/INSTRUCCIONES.md): shown
 * while the owner has no instructions yet, gone once they write some or close it with its ✕.
 */

import { Codicon } from '../../../../base/common/codicons.js';
import { localize } from '../../../../nls.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { IStorageService, StorageScope, StorageTarget } from '../../../../platform/storage/common/storage.js';
import { instructionsHintVisible } from './picodeInstructionsData.js';
import type { IChatViewWelcomeHint } from '../../chat/browser/viewsWelcome/chatViewWelcomeController.js';

const DISMISSED_KEY = 'picode.instructions.hintDismissed';
const STATE_COMMAND = 'picode.instructions.state';
const OPEN_COMMAND = 'picode.instructions.open';

export function picodeInstructionsHint(accessor: ServicesAccessor): IChatViewWelcomeHint {
	const commandService = accessor.get(ICommandService);
	const storageService = accessor.get(IStorageService);
	const dismissed = storageService.getBoolean(DISMISSED_KEY, StorageScope.APPLICATION, false);
	return {
		icon: Codicon.sparkle,
		label: localize('picodeInstructionsHint', "Tell PiCode how you like to work"),
		dismissLabel: localize('picodeInstructionsHintDismiss', "Don't show this again"),
		visible: dismissed
			? Promise.resolve(false)
			: commandService.executeCommand<{ text: string; editable: boolean }>(STATE_COMMAND).then(state => instructionsHintVisible(false, state), () => false),
		run: () => void commandService.executeCommand(OPEN_COMMAND),
		dismiss: () => storageService.store(DISMISSED_KEY, true, StorageScope.APPLICATION, StorageTarget.USER),
	};
}
