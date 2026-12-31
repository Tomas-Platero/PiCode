/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The goal of a chat, over its box: what PiCode is working toward, how far it is, and the buttons
 * to pause, continue and stop it. The connector keeps the goal (`goal-mode.ts`) and runs the
 * refresh command whenever it moves.
 */

import './media/picodeGoalBar.css';
import { $, addDisposableListener, append, clearNode, EventType } from '../../../../base/browser/dom.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { Emitter } from '../../../../base/common/event.js';
import { Disposable, DisposableStore } from '../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { localize } from '../../../../nls.js';
import { CommandsRegistry, ICommandService } from '../../../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { IChatWidget, IChatWidgetService } from '../../chat/browser/chat.js';
import { ChatInputStackSlot, setChatInputStackSlot } from '../../chat/browser/widget/input/chatInputStack.js';
import { goalOf, PicodeGoal, PicodeGoalState } from '../common/picodeGoalData.js';

const GOAL_STATE_COMMAND = 'picode.goal.state';
const GOAL_PAUSE_COMMAND = 'picode.goal.pause';
const GOAL_STOP_COMMAND = 'picode.goal.stop';
const GOAL_REFRESH_COMMAND = 'picode.chat.goalBar.refresh';
/** Sent as a message: the goal needs an answer of its own to go on in. */
const CONTINUE_MESSAGE = '/goal continue';
const GOAL_STEPS_SETTING = 'picode.chat.goalSteps';

/** The chat whose goal moved; none when any may have. */
const onDidChangeGoal = new Emitter<string | undefined>();
CommandsRegistry.registerCommand(GOAL_REFRESH_COMMAND, (_accessor, chatKey: unknown) => {
	onDidChangeGoal.fire(typeof chatKey === 'string' ? chatKey : undefined);
});

function stateIcon(state: PicodeGoalState): ThemeIcon {
	switch (state) {
		case 'running':
		case 'pausing': return ThemeIcon.modify(Codicon.loading, 'spin');
		case 'paused': return Codicon.debugPause;
		case 'limit': return Codicon.watch;
		case 'needsYou': return Codicon.bell;
		case 'stuck': return Codicon.warning;
		case 'done': return Codicon.passFilled;
	}
}

function stateText(goal: PicodeGoal): string {
	switch (goal.state) {
		case 'running': return localize('picodeGoalRunning', "Step {0} of {1}", Math.min(goal.step + 1, goal.limit), goal.limit);
		case 'pausing': return localize('picodeGoalPausing', "Pausing after this step");
		case 'paused': return localize('picodeGoalPaused', "Paused · step {0} of {1}", goal.step, goal.limit);
		case 'limit': return localize('picodeGoalLimit', "Reached {0} steps", goal.limit);
		case 'needsYou': return localize('picodeGoalNeedsYou', "Needs you");
		case 'stuck': return localize('picodeGoalStuck', "Not making progress");
		case 'done': return localize('picodeGoalDone', "Done · steps: {0}", goal.step);
	}
}

function progressWidth(goal: PicodeGoal): string {
	return `${Math.min(100, Math.round(goal.step / goal.limit * 100))}%`;
}

/** One chat's bar. */
class GoalBar extends Disposable {
	private readonly element: HTMLElement;
	private readonly drawn = this._register(new DisposableStore());
	/** What only a step moves: the count and the line under the bar. */
	private moving: { readonly of: string; readonly state: HTMLElement; readonly progress: HTMLElement | undefined } | undefined;
	private sequence = 0;

	constructor(
		private readonly slot: HTMLElement,
		private readonly widget: IChatWidget,
		private readonly commandService: ICommandService,
		private readonly configurationService: IConfigurationService,
	) {
		super();
		this.element = append(slot, $('.picode-goal-bar', { role: 'status' }));
		this._register(widget.onDidChangeViewModel(() => {
			this.draw(undefined);
			void this.read();
		}));
		this._register(onDidChangeGoal.event(key => {
			if (key === undefined || key === this.chatKey()) {
				void this.read();
			}
		}));
		this.draw(undefined);
		void this.read();
	}

	override dispose(): void {
		setChatInputStackSlot(this.slot, ChatInputStackSlot.Empty);
		this.element.remove();
		super.dispose();
	}

	private chatKey(): string | undefined {
		return this.widget.viewModel?.sessionResource.toString();
	}

	private async read(): Promise<void> {
		const sequence = ++this.sequence;
		const key = this.chatKey();
		// The connector is not there yet: it says so itself when a goal appears.
		const state = key === undefined || !CommandsRegistry.getCommand(GOAL_STATE_COMMAND) ? undefined
			: await this.commandService.executeCommand(GOAL_STATE_COMMAND, key).catch(() => undefined);
		if (sequence === this.sequence && !this._store.isDisposed) {
			this.draw(goalOf(state));
		}
	}

	private draw(goal: PicodeGoal | undefined): void {
		const of = goal === undefined ? '' : JSON.stringify([this.chatKey(), goal.state, goal.text]);
		if (goal !== undefined && this.moving?.of === of) {
			// A step ends every few seconds: a button drawn again under the pointer would lose its click.
			this.moving.state.textContent = stateText(goal);
			this.moving.progress?.style.setProperty('width', progressWidth(goal));
			return;
		}
		this.moving = undefined;
		// A pause or a stop changes the buttons: the one with the focus must not lose it.
		const focused = this.element.contains(this.element.ownerDocument.activeElement) ? (this.element.ownerDocument.activeElement as HTMLElement).dataset['action'] : undefined;
		this.drawn.clear();
		clearNode(this.element);
		this.element.style.display = goal === undefined ? 'none' : '';
		setChatInputStackSlot(this.slot, goal === undefined ? ChatInputStackSlot.Empty : ChatInputStackSlot.Docked);
		if (goal === undefined) {
			return;
		}
		this.element.dataset['state'] = goal.state;
		append(this.element, $(`span.picode-goal-icon${ThemeIcon.asCSSSelector(Codicon.target)}`));
		append(this.element, $('span.picode-goal-label')).textContent = localize('picodeGoalLabel', "Goal");
		const text = append(this.element, $('span.picode-goal-text'));
		text.textContent = goal.text;
		text.title = goal.text;
		const state = append(this.element, $('span.picode-goal-state'));
		append(state, $(`span${ThemeIcon.asCSSSelector(stateIcon(goal.state))}`));
		const stateLabel = append(state, $('span'));
		stateLabel.textContent = stateText(goal);

		const key = this.chatKey();
		if (goal.state === 'running') {
			this.button('pause', Codicon.debugPause, localize('picodeGoalPause', "Pause"), localize('picodeGoalPauseHint', "PiCode finishes this step and waits."), () => this.commandService.executeCommand(GOAL_PAUSE_COMMAND, key));
		} else if (goal.state !== 'pausing' && goal.state !== 'done') {
			const hint = goal.state === 'limit'
				? localize('picodeGoalMoreHint', "Give it {0} more steps.", this.configurationService.getValue<number>(GOAL_STEPS_SETTING))
				: localize('picodeGoalContinueHint', "Carry on from here.");
			this.button('continue', Codicon.debugContinue, localize('picodeGoalContinue', "Continue"), hint, () => this.widget.acceptInput(CONTINUE_MESSAGE, { noCommandDetection: true, storeToHistory: false }), true);
		}
		if (goal.state === 'done') {
			this.button('stop', Codicon.close, undefined, localize('picodeGoalDismiss', "Dismiss"), () => this.commandService.executeCommand(GOAL_STOP_COMMAND, key));
		} else {
			this.button('stop', Codicon.debugStop, localize('picodeGoalStop', "Stop"), localize('picodeGoalStopHint', "End the goal. What's already done stays."), () => this.commandService.executeCommand(GOAL_STOP_COMMAND, key));
		}
		let progress: HTMLElement | undefined;
		if (goal.state !== 'done') {
			const track = append(this.element, $('span.picode-goal-progress', { 'aria-hidden': 'true' }));
			progress = append(track, $('span'));
			progress.style.width = progressWidth(goal);
		}
		this.moving = { of, state: stateLabel, progress };
		if (focused !== undefined) {
			(this.element.querySelector<HTMLElement>(`[data-action="${focused}"]`) ?? this.element.querySelector<HTMLElement>('button'))?.focus();
		}
	}

	private button(action: string, icon: ThemeIcon, label: string | undefined, hint: string, run: () => unknown, primary = false): void {
		const button = append(this.element, $<HTMLButtonElement>('button.picode-goal-button'));
		button.type = 'button';
		button.dataset['action'] = action;
		button.classList.toggle('primary', primary);
		button.title = hint;
		button.setAttribute('aria-label', label === undefined ? hint : `${label}. ${hint}`);
		append(button, $(`span${ThemeIcon.asCSSSelector(icon)}`));
		if (label !== undefined) {
			append(button, $('span.picode-goal-button-label')).textContent = label;
		}
		this.drawn.add(addDisposableListener(button, EventType.CLICK, () => { void run(); }));
	}
}

/** Keeps one bar per chat. */
class PicodeGoalBarContribution extends Disposable {
	static readonly ID = 'workbench.contrib.picodeGoalBar';

	private readonly bars = new Map<IChatWidget, GoalBar>();

	constructor(
		@IChatWidgetService chatWidgetService: IChatWidgetService,
		@ICommandService private readonly commandService: ICommandService,
		@IConfigurationService private readonly configurationService: IConfigurationService,
	) {
		super();
		chatWidgetService.getAllWidgets().forEach(widget => this.attach(widget));
		this._register(chatWidgetService.onDidAddWidget(widget => this.attach(widget)));
		this._register(chatWidgetService.onDidChangeWidgetVisibility(widget => this.attach(widget)));
		this._register(chatWidgetService.onDidRemoveWidget(widget => {
			this.bars.get(widget)?.dispose();
			this.bars.delete(widget);
		}));
	}

	private attach(widget: IChatWidget): void {
		const slot = widget.inputPart.chatGoalBannerContainer;
		if (slot !== undefined && !this.bars.has(widget)) {
			this.bars.set(widget, new GoalBar(slot, widget, this.commandService, this.configurationService));
		}
	}

	override dispose(): void {
		this.bars.forEach(bar => bar.dispose());
		this.bars.clear();
		super.dispose();
	}
}

registerWorkbenchContribution2(PicodeGoalBarContribution.ID, PicodeGoalBarContribution, WorkbenchPhase.AfterRestored);
