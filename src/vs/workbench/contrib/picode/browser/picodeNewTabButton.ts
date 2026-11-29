/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Codicon } from '../../../../base/common/codicons.js';
import { localize, localize2 } from '../../../../nls.js';
import { Action2, MenuId, MenuRegistry, registerAction2 } from '../../../../platform/actions/common/actions.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { ContextKeyExpr } from '../../../../platform/contextkey/common/contextkey.js';
import { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';

/**
 * PiCode: a **+** in the editor's tab bar to open a new tab of the kind you want — a text file, a
 * Markdown document, an integrated browser tab or a chat — like VS Code 1.148's new-tab button.
 * It is a split button: **+** repeats the last kind you chose and the arrow lists them all.
 * `picode.editor.newTabButton` hides it.
 */
export const PICODE_NEW_TAB_SETTING = 'picode.editor.newTabButton';

const PicodeNewTabMenu = new MenuId('PicodeNewTabMenu');

MenuRegistry.appendMenuItem(MenuId.EditorTitle, {
	submenu: PicodeNewTabMenu,
	title: localize('picodeNewTab', "New Tab"),
	icon: Codicon.add,
	group: 'navigation',
	order: -1000,
	isSplitButton: { togglePrimaryAction: true },
	when: ContextKeyExpr.equals(`config.${PICODE_NEW_TAB_SETTING}`, true),
});

const kinds = [
	{ id: 'picode.newTab.textFile', title: localize2('picodeNewTabText', "New Text File"), icon: Codicon.newFile, command: 'workbench.action.files.newUntitledFile', args: [] as unknown[] },
	{ id: 'picode.newTab.markdown', title: localize2('picodeNewTabMarkdown', "New Markdown Document"), icon: Codicon.markdown, command: 'workbench.action.files.newUntitledFile', args: [{ languageId: 'markdown' }] },
	{ id: 'picode.newTab.browser', title: localize2('picodeNewTabBrowser', "New Browser Tab"), icon: Codicon.globe, command: 'workbench.action.browser.newTab', args: [] },
	{ id: 'picode.newTab.chat', title: localize2('picodeNewTabChat', "New Chat in a Tab"), icon: Codicon.commentDiscussion, command: 'workbench.action.openChat', args: [] },
];

kinds.forEach((kind, order) => {
	registerAction2(class extends Action2 {
		constructor() {
			super({
				id: kind.id,
				title: kind.title,
				icon: kind.icon,
				f1: false,
				menu: { id: PicodeNewTabMenu, group: 'navigation', order },
			});
		}

		async run(accessor: ServicesAccessor): Promise<void> {
			await accessor.get(ICommandService).executeCommand(kind.command, ...kind.args);
		}
	});
});
