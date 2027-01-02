/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import './media/picodeAgentStatusPill.css';
import { $, addDisposableListener, append, clearNode, EventType, hide, show } from '../../../../base/browser/dom.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { Emitter } from '../../../../base/common/event.js';
import { Disposable, DisposableStore, MutableDisposable, toDisposable } from '../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { CommandsRegistry } from '../../../../platform/commands/common/commands.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { IStorageService } from '../../../../platform/storage/common/storage.js';
import { localize } from '../../../../nls.js';
import { ChatInputStackSlot, setChatInputStackSlot } from '../../chat/browser/widget/input/chatInputStack.js';
import type { IChatWidget } from '../../chat/browser/chat.js';
import { IChatWidgetService } from '../../chat/browser/chat.js';
import { URI } from '../../../../base/common/uri.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { IExtensionService } from '../../../services/extensions/common/extensions.js';
import { agentStatusOf, statusOfChat, trayOf, type PillStatus, type Tray, type TrayBoard, type TrayRow } from './picodeAgentStatusData.js';
import { JOB_OUTPUT_COMMAND } from '../common/picodeJobCardData.js';
import { revealStatusSection } from './picodeStatusSections.js';

/**
 * The tray above the chat input, as PiCode owns it: the work going on right now, where the owner is
 * looking. Its first line is the turn in flight and the queued requests with a Cancel for them. Under
 * it, one line counts the plan, the agents and the background commands, and opens to a row for each.
 * Nothing at all when there is no work.
 *
 * The connector **pushes** the turn's facts (`picode.picodeAgentStatusChanged`); the board
 * (`picode.tasks.data`) is read on each push, and every few seconds only while it shows work.
 */

/** The internal command the connector calls with its status. */
const PUSH_COMMAND_ID = 'picode.picodeAgentStatusChanged';

/** Where tasks and agents show: on, above the chat input; off, in the Status panel. */
export const TASKS_ABOVE_CHAT_SETTING = 'picode.chat.tasksAboveChat';

export function tasksAboveChat(configurationService: IConfigurationService): boolean {
	return configurationService.getValue<boolean>(TASKS_ABOVE_CHAT_SETTING) === true;
}

/** The connector's command that returns without running every turn waiting for its slot. */
const CANCEL_QUEUED_COMMAND = 'picode.cancelQueuedTurns';

/** How often the board is read again while it shows work: agents push nothing of their own. */
const TICK_MS = 3_000;

const TASKS_DATA_COMMAND = 'picode.tasks.data';
const TASKS_TRANSCRIPT_COMMAND = 'picode.tasks.openTranscript';
const OPEN_PLAN_STEPS_COMMAND = 'picode.plan.openSteps';

/** Opens the tray's rows (the chat's agents card asks for it). */
export const EXPAND_TRAY_COMMAND = 'picode.tray.expand';

/** The status the last push carried, as one shared answer for every chat's pill. */
let latestStatus: PillStatus | undefined;
const onStatusChanged = new Emitter<PillStatus | undefined>();

/** The last status the connector pushed, for other surfaces (the Agent layout's status panel). */
export function picodeAgentStatus(): PillStatus | undefined {
	return latestStatus;
}

export const onDidChangePicodeAgentStatus = onStatusChanged.event;

/** Whether the rows are open: one answer for every chat, kept while the window lives. */
let expanded = false;
const onExpandedChanged = new Emitter<void>();

CommandsRegistry.registerCommand(EXPAND_TRAY_COMMAND, () => {
	expanded = true;
	onExpandedChanged.fire();
});

CommandsRegistry.registerCommand(PUSH_COMMAND_ID, (_accessor, raw: unknown) => {
	const status = agentStatusOf(raw);
	const changed = JSON.stringify(status) !== JSON.stringify(latestStatus);
	latestStatus = status;
	if (changed) {
		onStatusChanged.fire(status);
	}
});

/**
 * A restart of the extensions nobody asked for (adding a project, an update) would lose the
 * commands and agents a chat left running: it waits for them as it waits for an answer.
 */
class PicodeBackgroundWorkKeeper extends Disposable implements IWorkbenchContribution {

	static readonly ID = 'workbench.contrib.picodeBackgroundWorkKeeper';

	constructor(@IExtensionService extensionService: IExtensionService) {
		super();
		this._register(extensionService.onWillStop(e => {
			// A restart the person asks for names it in its question; one nobody asked for just waits.
			e.veto((latestStatus?.jobs.length ?? 0) > 0 || (latestStatus?.agents ?? 0) > 0, localize('picodeBackgroundWorkHolds', "A chat has agents or commands running, and they would stop."));
		}));
	}
}

registerWorkbenchContribution2(PicodeBackgroundWorkKeeper.ID, PicodeBackgroundWorkKeeper, WorkbenchPhase.AfterRestored);

/** One chat's pill: the element in that chat's input stack, and what it draws. */
class PicodeAgentStatusPill extends Disposable {

	private readonly element: HTMLElement;
	private readonly turnRow: HTMLElement;
	private readonly trayElement: HTMLElement;
	/** The next reading of the board, set only while it shows work. */
	private readonly tick = this._register(new MutableDisposable());
	private readonly drawn = this._register(new DisposableStore());
	private board: TrayBoard | undefined;
	private reading = false;

	constructor(
		container: HTMLElement,
		private readonly commandService: ICommandService,
		/** The chat this tray sits in: it shows that chat's work only. */
		private readonly chat: () => string | undefined,
		private readonly configurationService: IConfigurationService,
	) {
		super();

		this.element = append(container, $('div.picode-agent-status-pill'));
		this.turnRow = append(this.element, $('div.picode-agent-status-turn'));
		this.trayElement = append(this.element, $('div.picode-tray'));

		this._register(configurationService.onDidChangeConfiguration(e => {
			if (e.affectsConfiguration(TASKS_ABOVE_CHAT_SETTING)) {
				this.render();
				void this.refresh();
			}
		}));
		this._register(onStatusChanged.event(() => { this.render(); void this.refresh(); }));
		this._register(onExpandedChanged.event(() => this.render()));
		this.render();
		// A chat drawn while work already runs (the other layout's) must not wait for the next change.
		void this.refresh();
	}

	/** The widget now shows another chat: the old one's work goes at once. */
	switchedChat(): void {
		this.board = undefined;
		this.render();
		void this.refresh();
	}

	override dispose(): void {
		setChatInputStackSlot(this.element.parentElement, ChatInputStackSlot.Empty);
		clearNode(this.element);
		this.element.remove();
		super.dispose();
	}

	private async refresh(): Promise<void> {
		// In Status the tray is not drawn, so there is nothing to read for it.
		if (!tasksAboveChat(this.configurationService)) {
			return;
		}
		// Never wake a connector that has pushed nothing and shows nothing.
		if (this.reading || !CommandsRegistry.getCommand(TASKS_DATA_COMMAND)) {
			return;
		}
		this.reading = true;
		try {
			const chat = this.chat();
			const board = chat === undefined ? undefined : await this.commandService.executeCommand<TrayBoard>(TASKS_DATA_COMMAND, chat);
			// The chat may have been switched while the answer was on its way.
			this.board = chat === this.chat() ? board : undefined;
		} catch {
			this.board = undefined;
		} finally {
			this.reading = false;
		}
		if (!this._store.isDisposed) {
			this.render();
		}
	}

	private render(): void {
		this.drawn.clear();
		const status = statusOfChat(latestStatus, this.chat());
		this.tick.clear();
		clearNode(this.turnRow);
		clearNode(this.trayElement);
		hide(this.turnRow);
		hide(this.trayElement);
		// Tasks and agents live in Status unless the person asked for them above the chat box.
		if (!tasksAboveChat(this.configurationService)) {
			setChatInputStackSlot(this.element.parentElement, ChatInputStackSlot.Empty);
			hide(this.element);
			return;
		}
		const tray = trayOf(this.board, status?.running === true);
		if (tray !== undefined) {
			const handle = setTimeout(() => void this.refresh(), TICK_MS);
			this.tick.value = toDisposable(() => clearTimeout(handle));
		}
		if (status !== undefined) {
			this.renderTurnRow(status);
		}
		if (tray !== undefined) {
			this.renderTray(tray);
		}

		if (status === undefined && tray === undefined) {
			setChatInputStackSlot(this.element.parentElement, ChatInputStackSlot.Empty);
			hide(this.element);
			return;
		}
		show(this.element);
		// Standalone, not Docked: docking it would square the input's top corners under it.
		setChatInputStackSlot(this.element.parentElement, ChatInputStackSlot.Standalone);
	}

	private renderTray(tray: Tray): void {
		const parts: string[] = [];
		if (tray.plan) {
			parts.push(localize('picode.tray.plan', "Plan {0} of {1}", tray.plan.done, tray.plan.total));
		}
		if (tray.chats > 0) {
			parts.push(localize('picode.tray.chats', "{0} chats answering", tray.chats));
		}
		if (tray.agents > 0) {
			parts.push(tray.agents === 1 ? localize('picode.tray.oneAgent', "1 agent") : localize('picode.tray.agents', "{0} agents", tray.agents));
		}
		if (tray.jobs > 0) {
			parts.push(tray.jobs === 1 ? localize('picode.tray.oneCommand', "1 command") : localize('picode.tray.commands', "{0} commands", tray.jobs));
		}

		const header = append(this.trayElement, $('div.picode-tray-row.picode-tray-header'));
		header.setAttribute('aria-expanded', String(expanded));
		append(header, $(`span.picode-tray-icon.picode-agent-status-spin${ThemeIcon.asCSSSelector(Codicon.loading)}`));
		append(header, $('span.picode-tray-title')).textContent = parts.join(' · ');
		append(header, $(`span.picode-tray-chevron${ThemeIcon.asCSSSelector(expanded ? Codicon.chevronDown : Codicon.chevronUp)}`));
		this.clickable(header, () => { expanded = !expanded; this.render(); });
		show(this.trayElement);
		if (!expanded) {
			return;
		}

		if (tray.plan) {
			const row = this.row(Codicon.checklist, tray.plan.step, localize('picode.tray.planSteps', "{0} of {1}", tray.plan.done, tray.plan.total));
			row.title = localize('picode.tray.openPlan', "Read the whole plan");
			this.clickable(row, () => void this.commandService.executeCommand(OPEN_PLAN_STEPS_COMMAND));
		}
		for (const task of tray.rows) {
			this.taskRow(task);
		}
	}

	private taskRow(task: TrayRow): void {
		const icon = task.state === 'failed' ? Codicon.warning
			: task.kind === 'job' ? Codicon.terminal
				: task.state === 'waiting' ? Codicon.bell
					: task.state === 'queued' ? Codicon.clock
						: Codicon.loading;
		const row = this.row(icon, task.title, [task.activity, task.time].filter(part => part.length > 0).join(' · '));
		row.classList.add(`state-${task.state}`);
		row.title = [task.title, task.activity, task.tooltip].filter((part, index, all) => part && all.indexOf(part) === index).join('\n');
		if (task.agentId !== undefined) {
			const agentId = task.agentId;
			this.clickable(row, () => void this.commandService.executeCommand(TASKS_TRANSCRIPT_COMMAND, agentId));
		} else if (task.outputFile !== undefined) {
			const file = task.outputFile;
			const title = task.title;
			this.clickable(row, () => {
				// The connector opens its live output panel; without that command the log still opens as a file.
				void Promise.resolve(this.commandService.executeCommand(JOB_OUTPUT_COMMAND, file, title))
					.then(undefined, () => this.commandService.executeCommand('vscode.open', URI.file(file)));
			});
		}
	}

	private row(icon: ThemeIcon, title: string, detail: string): HTMLElement {
		const row = append(this.trayElement, $('div.picode-tray-row'));
		const mark = append(row, $(`span.picode-tray-icon${ThemeIcon.asCSSSelector(icon)}`));
		if (icon.id === Codicon.loading.id) {
			mark.classList.add('picode-agent-status-spin');
		}
		append(row, $('span.picode-tray-title')).textContent = title;
		append(row, $('span.picode-tray-detail')).textContent = detail;
		return row;
	}

	private clickable(element: HTMLElement, action: () => void): void {
		element.classList.add('clickable');
		element.tabIndex = 0;
		element.setAttribute('role', 'button');
		this.drawn.add(addDisposableListener(element, EventType.CLICK, action));
		this.drawn.add(addDisposableListener(element, EventType.KEY_DOWN, event => {
			if (event.key === 'Enter' || event.key === ' ') {
				event.preventDefault();
				action();
			}
		}));
	}

	/** The turn's line: what it is doing now, and the queued requests with their way out. */
	private renderTurnRow(status: Pick<PillStatus, 'running' | 'activity' | 'queued'>): void {
		if (!status.running && status.queued === 0) {
			return;
		}

		const runningLine = status.running
			? (status.activity ?? localize('picodeAgentStatusWorking', "Working"))
			: undefined;
		if (runningLine !== undefined) {
			const icon = append(this.turnRow, $('div.picode-agent-status-icon'));
			icon.classList.add(...ThemeIcon.asClassNameArray(Codicon.loading), 'picode-agent-status-spin');
			append(this.turnRow, $('span.picode-agent-status-activity')).textContent = runningLine;
		}
		if (status.queued > 0) {
			append(this.turnRow, $('span.picode-agent-status-queued')).textContent =
				localize('picodeAgentStatusQueued', "{0} waiting", status.queued);
			const cancelButton = append(this.turnRow, $('a.picode-agent-status-cancel'));
			cancelButton.textContent = localize('picodeAgentStatusCancelQueued', "Cancel queued");
			cancelButton.title = localize('picodeAgentStatusCancelQueuedTooltip',
				"Every message waiting for its turn returns without running. The message being answered now is not touched.");
			this._registerOnClick(cancelButton, () => { void this.commandService.executeCommand(CANCEL_QUEUED_COMMAND, this.chat()); });
		}
		show(this.turnRow);
	}

	/** Clicks on the turn line's own elements, freed with the next drawing. */
	private _registerOnClick(element: HTMLElement, action: () => void): void {
		element.classList.add('picode-agent-status-action');
		element.tabIndex = 0;
		element.setAttribute('role', 'button');
		this.drawn.add(addDisposableListener(element, EventType.CLICK, action));
	}
}

/** Keeps one pill per chat widget, created when a widget arrives and dropped when it leaves. */
export class PicodeAgentStatusPillContribution extends Disposable {

	static readonly ID = 'picode.agentStatusPill';

	private readonly pills = new Map<IChatWidget, PicodeAgentStatusPill>();

	constructor(
		@IChatWidgetService private readonly chatWidgetService: IChatWidgetService,
		@ICommandService private readonly commandService: ICommandService,
		@IConfigurationService private readonly configurationService: IConfigurationService,
		@IStorageService private readonly storageService: IStorageService,
	) {
		super();

		// Turning the switch off brings the Tasks section back, so the work does not vanish from
		// Status because it had been hidden there once.
		this._register(this.configurationService.onDidChangeConfiguration(e => {
			if (e.affectsConfiguration(TASKS_ABOVE_CHAT_SETTING) && !tasksAboveChat(this.configurationService)) {
				revealStatusSection(this.storageService, 'tasks');
			}
		}));

		// The chat restored with the window is there before this runs, and announces nothing.
		this.chatWidgetService.getAllWidgets().forEach(widget => this.attach(widget));
		this._register(this.chatWidgetService.onDidAddWidget(widget => this.attach(widget)));
		this._register(this.chatWidgetService.onDidChangeWidgetVisibility(widget => this.attach(widget)));
		this._register(this.chatWidgetService.onDidRemoveWidget(widget => {
			this.pills.get(widget)?.dispose();
			this.pills.delete(widget);
		}));
	}

	private attach(widget: IChatWidget): void {
		if (this.pills.has(widget)) {
			return;
		}
		const container = widget.inputPart.picodeBackgroundPillContainer;
		if (container === undefined) {
			return;
		}
		const pill = this._register(new PicodeAgentStatusPill(container, this.commandService, () => widget.viewModel?.sessionResource.toString(), this.configurationService));
		this.pills.set(widget, pill);
		this._register(widget.onDidChangeViewModel(() => pill.switchedChat()));
	}

	override dispose(): void {
		for (const pill of this.pills.values()) {
			pill.dispose();
		}
		this.pills.clear();
		super.dispose();
	}
}

registerWorkbenchContribution2(PicodeAgentStatusPillContribution.ID, PicodeAgentStatusPillContribution, WorkbenchPhase.AfterRestored);
