/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { localize2 } from '../../../../nls.js';
import { Action2, registerAction2 } from '../../../../platform/actions/common/actions.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import type { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { CLOSE_MODAL_EDITOR_COMMAND_ID } from '../../../browser/parts/editor/editorCommands.js';
import { IChatWidgetService } from '../../chat/browser/chat.js';
import { asLearnMessage } from '../common/picodeGoalData.js';

/** Writes `/learn` in the chat in front, ready to send or to say what to learn (docs/APRENDER-SKILLS.md). */
registerAction2(class PicodeLearnSkillAction extends Action2 {
	constructor() {
		super({
			id: 'picode.skills.learn',
			title: localize2('picode.skills.learn', "Learn a Skill from This Chat"),
			category: localize2('picode.category', "PiCode"),
			f1: true,
		});
	}

	async run(accessor: ServicesAccessor): Promise<void> {
		const commandService = accessor.get(ICommandService);
		const chatWidgetService = accessor.get(IChatWidgetService);
		// From the Settings window: it covers the chat.
		await commandService.executeCommand(CLOSE_MODAL_EDITOR_COMMAND_ID);
		const query = asLearnMessage(chatWidgetService.lastFocusedWidget?.getInput() ?? '');
		await commandService.executeCommand('workbench.action.chat.open', { query, isPartialQuery: true });
	}
});
