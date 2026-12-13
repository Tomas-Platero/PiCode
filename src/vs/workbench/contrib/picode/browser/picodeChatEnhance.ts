/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * "Enhance": a ✨ next to Send turns a rough draft into a clear message for the agent. It shows only
 * once something is written, can be hidden in Settings (the shortcut stays), never sends anything,
 * and Ctrl+Z brings the draft back. The rewrite itself runs in the connector
 * (`extensions/picode/src/prompt-enhance.ts`), on the chat's model and with the chat's context.
 */

import { Codicon } from '../../../../base/common/codicons.js';
import { KeyCode, KeyMod } from '../../../../base/common/keyCodes.js';
import { URI } from '../../../../base/common/uri.js';
import { localize, localize2 } from '../../../../nls.js';
import { Action2, MenuId, registerAction2 } from '../../../../platform/actions/common/actions.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { ContextKeyExpr, IContextKeyService, RawContextKey } from '../../../../platform/contextkey/common/contextkey.js';
import { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { KeybindingWeight } from '../../../../platform/keybinding/common/keybindingsRegistry.js';
import { INotificationService } from '../../../../platform/notification/common/notification.js';
import { registerIcon } from '../../../../platform/theme/common/iconRegistry.js';
import { IChatWidget, IChatWidgetService } from '../../chat/browser/chat.js';
import { ChatContextKeys } from '../../chat/common/actions/chatContextKeys.js';
import { ChatAgentLocation } from '../../chat/common/constants.js';
import { ChatRequestDynamicVariablePart } from '../../chat/common/requestParser/chatParserTypes.js';

/** The setting that shows the ✨ button; the shortcut works either way. */
export const PICODE_ENHANCE_BUTTON_SETTING = 'picode.chat.enhanceButton';
const ENHANCE_ACTION_ID = 'picode.chat.enhanceDraft';
const STOP_ACTION_ID = 'picode.chat.enhanceDraftStop';
/** The connector's commands (`prompt-enhance.ts`). */
const CONNECTOR_ENHANCE = 'picode.chat.enhance';
const CONNECTOR_CANCEL = 'picode.chat.enhanceCancel';

/** True while a draft is being improved: the ✨ keeps turning and twinkling, and a click stops it. */
const enhancingKey = new RawContextKey<boolean>('picodeChatEnhancing', false);

/**
 * Its own icon ids, so the button gets its own drawn scenes (`picodeIcons.ts`, `enhance` and
 * `enhanceWorking`) instead of the sparkle every other ✨ shares.
 */
const ENHANCE_ICON = registerIcon('picode-enhance', Codicon.sparkle, localize('picodeEnhanceIcon', "Icon of the Improve button of the chat."));
const ENHANCE_WORKING_ICON = registerIcon('picode-enhance-working', Codicon.sparkleFilled, localize('picodeEnhanceWorkingIcon', "Icon of the Improve button while it is improving the message."));

/** The chat whose draft is being improved, so Stop reaches the right one. */
let running: string | undefined;

function chatKeyOf(widget: IChatWidget): string | undefined {
	return widget.viewModel?.model.sessionResource.toString();
}

async function enhance(accessor: ServicesAccessor): Promise<void> {
	const widget = accessor.get(IChatWidgetService).lastFocusedWidget;
	const commandService = accessor.get(ICommandService);
	const notificationService = accessor.get(INotificationService);
	const enhancing = enhancingKey.bindTo(accessor.get(IContextKeyService));
	const draft = widget?.getInput() ?? '';
	const chatKey = widget === undefined ? undefined : chatKeyOf(widget);
	if (widget === undefined || chatKey === undefined || draft.trim().length === 0 || running !== undefined) {
		return;
	}
	// Files picked from the `@` list read as their bare name, so the connector is told which they are.
	const files = widget.parsedInput.parts.flatMap(part => part instanceof ChatRequestDynamicVariablePart && part.isFile && URI.isUri(part.data) ? [part.data.fsPath] : []);
	const metadata = widget.input.selectedLanguageModel.get()?.metadata;
	running = chatKey;
	enhancing.set(true);
	let improved: string | undefined;
	try {
		improved = await commandService.executeCommand<string | undefined>(CONNECTOR_ENHANCE, chatKey, draft, metadata === undefined ? undefined : { vendor: metadata.vendor, id: metadata.id }, files);
	} finally {
		running = undefined;
		enhancing.set(false);
	}
	if (typeof improved !== 'string' || improved.trim().length === 0) {
		return;
	}
	if (widget.getInput() !== draft) {
		// The person kept typing: their words win, the suggestion is not forced over them.
		notificationService.info(localize('picodeEnhanceChanged', "You changed your message while PiCode was improving it, so it was left as you wrote it."));
		return;
	}
	// An edit, not `setInput`: it keeps the undo history, so Ctrl+Z brings the draft back.
	const editor = widget.inputEditor;
	const model = editor.getModel();
	if (model === null) {
		widget.setInput(improved);
	} else {
		editor.pushUndoStop();
		editor.executeEdits('picode.enhance', [{ range: model.getFullModelRange(), text: improved }]);
		editor.pushUndoStop();
		editor.setPosition(model.getFullModelRange().getEndPosition());
	}
	widget.focusInput();
}

registerAction2(class PicodeEnhanceDraftAction extends Action2 {
	constructor() {
		super({
			id: ENHANCE_ACTION_ID,
			title: localize2('picodeEnhanceAction', "Improve This Message"),
			category: localize2('picode.category', "PiCode"),
			icon: ENHANCE_ICON,
			f1: true,
			precondition: ContextKeyExpr.and(ChatContextKeys.inputHasText, enhancingKey.negate()),
			keybinding: {
				primary: KeyMod.CtrlCmd | KeyMod.Alt | KeyCode.KeyE,
				when: ContextKeyExpr.and(ChatContextKeys.inChatInput, ChatContextKeys.location.isEqualTo(ChatAgentLocation.Chat)),
				weight: KeybindingWeight.WorkbenchContrib,
			},
			menu: {
				id: MenuId.ChatExecute,
				group: 'navigation',
				order: 2,
				// Only once there is something to improve, and only if the person keeps the button.
				when: ContextKeyExpr.and(
					ChatContextKeys.location.isEqualTo(ChatAgentLocation.Chat),
					ChatContextKeys.inputHasText,
					enhancingKey.negate(),
					ContextKeyExpr.equals(`config.${PICODE_ENHANCE_BUTTON_SETTING}`, true),
				),
			},
		});
	}

	run(accessor: ServicesAccessor): Promise<void> {
		return enhance(accessor);
	}
});

registerAction2(class PicodeEnhanceDraftStopAction extends Action2 {
	constructor() {
		super({
			id: STOP_ACTION_ID,
			title: localize2('picodeEnhanceStopAction', "Stop Improving the Message"),
			category: localize2('picode.category', "PiCode"),
			icon: ENHANCE_WORKING_ICON,
			precondition: enhancingKey,
			keybinding: {
				primary: KeyCode.Escape,
				when: ContextKeyExpr.and(enhancingKey, ChatContextKeys.inChatInput),
				weight: KeybindingWeight.WorkbenchContrib + 1,
			},
			menu: {
				id: MenuId.ChatExecute,
				group: 'navigation',
				order: 2,
				when: ContextKeyExpr.and(ChatContextKeys.location.isEqualTo(ChatAgentLocation.Chat), enhancingKey),
			},
		});
	}

	run(accessor: ServicesAccessor): Promise<unknown> | undefined {
		return running === undefined ? undefined : accessor.get(ICommandService).executeCommand(CONNECTOR_CANCEL, running);
	}
});
