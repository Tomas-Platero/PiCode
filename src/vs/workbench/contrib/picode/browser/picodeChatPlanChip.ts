/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The Plan toggle in the chat input, beside the effort level. On, the chat explores without changing
 * anything and ends with a plan that opens as its own document next to the chat (the connector's
 * `plan-mode.ts`). It lights up while the chat in front is planning, and goes out when the plan is
 * approved.
 */

import './media/picodePlanChip.css';
import { $, addDisposableListener, append, EventType } from '../../../../base/browser/dom.js';
import { BaseActionViewItem } from '../../../../base/browser/ui/actionbar/actionViewItems.js';
import { IAction } from '../../../../base/common/actions.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { Emitter } from '../../../../base/common/event.js';
import { Disposable } from '../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { localize, localize2 } from '../../../../nls.js';
import { IActionViewItemService } from '../../../../platform/actions/browser/actionViewItemService.js';
import { Action2, MenuId, registerAction2 } from '../../../../platform/actions/common/actions.js';
import { CommandsRegistry, ICommandService } from '../../../../platform/commands/common/commands.js';
import { ContextKeyExpr } from '../../../../platform/contextkey/common/contextkey.js';
import { IInstantiationService, ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { IChatWidget, IChatWidgetService } from '../../chat/browser/chat.js';
import { ChatContextKeys } from '../../chat/common/actions/chatContextKeys.js';
import { ChatAgentLocation } from '../../chat/common/constants.js';

const PLAN_CHIP_COMMAND = 'picode.chat.planChip';
/** Run by the connector when a chat's plan mode changes (the toggle, `/plan`, or an approved plan). */
const PLAN_CHIP_REFRESH_COMMAND = 'picode.chat.planChip.refresh';

/** Whether the chat in front is planning, as the connector keeps it. */
class PlanChipModel extends Disposable {
	private readonly _onDidChange = this._register(new Emitter<void>());
	readonly onDidChange = this._onDidChange.event;
	on = false;
	private sequence = 0;
	private lastKey: string | undefined;

	constructor(
		private readonly commandService: ICommandService,
		private readonly chatWidgetService: IChatWidgetService,
	) {
		super();
		this._register(chatWidgetService.onDidChangeFocusedWidget(() => void this.read()));
		this._register(chatWidgetService.onDidChangeFocusedSession(() => void this.read()));
		// A session opened in the same chat swaps its content without moving the focus.
		const watch = (widget: IChatWidget) => this._register(widget.onDidChangeViewModel(() => void this.read()));
		chatWidgetService.getAllWidgets().forEach(watch);
		this._register(chatWidgetService.onDidAddWidget(watch));
		void this.read();
	}

	focusedChatKey(): string | undefined {
		return this.chatWidgetService.lastFocusedWidget?.viewModel?.model.sessionResource.toString();
	}

	async read(): Promise<void> {
		const sequence = ++this.sequence;
		const key = this.focusedChatKey();
		if (key !== this.lastKey) {
			this.lastKey = key;
			// Each session shows its own plan only: the connector closes the others' and brings this one back.
			void this.commandService.executeCommand('picode.plan.focusChat', key).catch(() => undefined);
		}
		const state = key === undefined ? undefined : await this.commandService.executeCommand<{ on: boolean }>('picode.plan.state', key).catch(() => undefined);
		if (sequence !== this.sequence) {
			return;
		}
		const on = state?.on === true;
		if (on !== this.on) {
			this.on = on;
			this._onDidChange.fire();
		}
	}
}

class PlanChipActionViewItem extends BaseActionViewItem {
	private chip: HTMLElement | undefined;

	constructor(action: IAction, private readonly model: PlanChipModel) {
		super(undefined, action);
		this._register(model.onDidChange(() => this.paint()));
	}

	override render(container: HTMLElement): void {
		super.render(container);
		container.classList.add('picode-plan-chip-item');
		this.chip = append(container, $('a.action-label.picode-plan-chip', { role: 'switch', tabIndex: 0 }));
		this._register(addDisposableListener(this.chip, EventType.KEY_DOWN, (e: KeyboardEvent) => {
			if (e.key === 'Enter' || e.key === ' ') {
				e.preventDefault();
				this.onClick();
			}
		}));
		this.paint();
	}

	override onClick(): void {
		const key = this.model.focusedChatKey();
		if (key !== undefined) {
			void (async () => {
				await this.actionRunner.run(this.action, key);
				await this.model.read();
			})();
		}
	}

	private paint(): void {
		const chip = this.chip;
		if (!chip) {
			return;
		}
		const on = this.model.on;
		chip.classList.toggle('on', on);
		chip.setAttribute('aria-checked', String(on));
		chip.replaceChildren();
		append(chip, $(`span${ThemeIcon.asCSSSelector(Codicon.checklist)}`));
		append(chip, $('span.picode-plan-chip-label')).textContent = localize('picode.planChip.label', "Plan");
		chip.title = on
			? localize('picode.planChip.onHint', "Plan mode is on: PiCode looks around without changing anything, then shows you a plan to approve. Click to turn it off.")
			: localize('picode.planChip.offHint', "Plan first: PiCode looks around without changing anything, then shows you a plan to approve before it starts.");
	}
}

registerAction2(class PlanChipAction extends Action2 {
	constructor() {
		super({
			id: PLAN_CHIP_COMMAND,
			title: localize2('picode.planChip.title', "Toggle Plan Mode"),
			icon: Codicon.checklist,
			f1: false,
			menu: {
				id: MenuId.ChatInput,
				// Right after the effort level, before the agent profile (3.55).
				order: 3.52,
				group: 'navigation',
				when: ContextKeyExpr.and(
					ChatContextKeys.enabled,
					ChatContextKeys.location.isEqualTo(ChatAgentLocation.Chat),
					ChatContextKeys.inQuickChat.negate()),
			},
		});
	}

	async run(accessor: ServicesAccessor, chatKey?: unknown): Promise<void> {
		const key = typeof chatKey === 'string' ? chatKey : accessor.get(IChatWidgetService).lastFocusedWidget?.viewModel?.model.sessionResource.toString();
		if (key !== undefined) {
			await accessor.get(ICommandService).executeCommand('picode.plan.toggle', key);
		}
	}
});

class PicodePlanChipContribution extends Disposable implements IWorkbenchContribution {
	static readonly ID = 'workbench.contrib.picodePlanChip';

	constructor(
		@ICommandService commandService: ICommandService,
		@IChatWidgetService chatWidgetService: IChatWidgetService,
		@IActionViewItemService actionViewItemService: IActionViewItemService,
		@IInstantiationService instantiationService: IInstantiationService,
	) {
		super();
		const model = this._register(new PlanChipModel(commandService, chatWidgetService));
		this._register(CommandsRegistry.registerCommand(PLAN_CHIP_REFRESH_COMMAND, () => model.read()));
		this._register(actionViewItemService.register(MenuId.ChatInput, PLAN_CHIP_COMMAND, action => instantiationService.createInstance(PlanChipActionViewItem, action, model)));
	}
}

registerWorkbenchContribution2(PicodePlanChipContribution.ID, PicodePlanChipContribution, WorkbenchPhase.AfterRestored);
