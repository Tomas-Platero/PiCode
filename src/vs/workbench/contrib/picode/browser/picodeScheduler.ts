/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import './media/picodeScheduler.css';
import { $, addDisposableListener, append, clearNode, EventType, getWindow } from '../../../../base/browser/dom.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { Emitter } from '../../../../base/common/event.js';
import { Disposable, DisposableStore } from '../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { URI } from '../../../../base/common/uri.js';
import { generateUuid } from '../../../../base/common/uuid.js';
import { localize, localize2 } from '../../../../nls.js';
import { Action2, MenuId, registerAction2 } from '../../../../platform/actions/common/actions.js';
import { CommandsRegistry } from '../../../../platform/commands/common/commands.js';
import { IInstantiationService, ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { ILogService } from '../../../../platform/log/common/log.js';
import { INotificationService } from '../../../../platform/notification/common/notification.js';
import { IStorageService, StorageScope, StorageTarget } from '../../../../platform/storage/common/storage.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { IWorkbenchLayoutService } from '../../../services/layout/browser/layoutService.js';
import { ChatViewPaneTarget, IChatWidget, IChatWidgetService } from '../../chat/browser/chat.js';
import { ChatContextKeys } from '../../chat/common/actions/chatContextKeys.js';
import { IChatService } from '../../chat/common/chatService/chatService.js';
import { ChatAgentLocation, ChatModeKind } from '../../chat/common/constants.js';
import { afterRun, dueMessages, type IScheduledMessage, quickTimes, readScheduleRequest, readStoredMessages, type ScheduleTarget } from './picodeScheduleData.js';

/**
 * Messages sent later and automations, for pi's chat (VS Code 1.147's *Send Later* and *Automations*
 * made PiCode's own). A message waits for its time and then goes to its chat — or to a new chat —
 * as if you had typed it; an automation does the same again and again. They are kept on this
 * computer only (a second computer must not send them twice), and a message whose time passed while
 * PiCode was closed goes out once when it opens again.
 */

const STORAGE_KEY = 'picode.scheduledMessages';
const TICK_MS = 30_000;
export const PICODE_SEND_LATER_COMMAND_ID = 'picode.chat.sendLater';
export const PICODE_SCHEDULED_COMMAND_ID = 'picode.chat.scheduled';
/** Used by the connector's `schedule_message` pi tool. */
export const PICODE_SCHEDULE_ADD_COMMAND_ID = 'picode.schedule.add';

const MINUTE = 60_000;
const REPEATS: readonly { readonly ms: number | undefined; readonly label: string }[] = [
	{ ms: undefined, label: localize('picodeSchedNoRepeat', "Just once") },
	{ ms: 60 * MINUTE, label: localize('picodeSchedHourly', "Every hour") },
	{ ms: 24 * 60 * MINUTE, label: localize('picodeSchedDaily', "Every day") },
	{ ms: 7 * 24 * 60 * MINUTE, label: localize('picodeSchedWeekly', "Every week") },
];
const ENDS: readonly { readonly ms: number | undefined; readonly label: string }[] = [
	{ ms: undefined, label: localize('picodeSchedNever', "Keep going") },
	{ ms: 7 * 24 * 60 * MINUTE, label: localize('picodeSchedWeek', "For a week") },
	{ ms: 30 * 24 * 60 * MINUTE, label: localize('picodeSchedMonth', "For a month") },
];

function whenLabel(at: number): string {
	const date = new Date(at);
	const today = new Date();
	const tomorrow = new Date();
	tomorrow.setDate(today.getDate() + 1);
	const time = date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
	if (date.toDateString() === today.toDateString()) {
		return localize('picodeSchedToday', "Today at {0}", time);
	}
	if (date.toDateString() === tomorrow.toDateString()) {
		return localize('picodeSchedTomorrowAt', "Tomorrow at {0}", time);
	}
	return localize('picodeSchedOn', "{0} at {1}", date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }), time);
}

function repeatLabel(ms: number): string {
	return REPEATS.find(repeat => repeat.ms === ms)?.label ?? localize('picodeSchedEveryMinutes', "Every {0} minutes", Math.round(ms / MINUTE));
}

/** `datetime-local` wants local time without a zone. */
function toLocalInput(at: number): string {
	const date = new Date(at - new Date(at).getTimezoneOffset() * MINUTE);
	return date.toISOString().slice(0, 16);
}

class ScheduleStore {
	private readonly _onDidChange = new Emitter<void>();
	readonly onDidChange = this._onDidChange.event;

	constructor(private readonly storageService: IStorageService) { }

	all(): IScheduledMessage[] {
		return readStoredMessages(this.storageService.get(STORAGE_KEY, StorageScope.PROFILE)).sort((a, b) => a.at - b.at);
	}

	save(messages: readonly IScheduledMessage[]): void {
		this.storageService.store(STORAGE_KEY, JSON.stringify(messages), StorageScope.PROFILE, StorageTarget.MACHINE);
		this._onDidChange.fire();
	}

	add(message: IScheduledMessage): void {
		this.save([...this.all(), message]);
	}

	update(id: string, change: (message: IScheduledMessage) => IScheduledMessage | undefined): void {
		const next: IScheduledMessage[] = [];
		for (const message of this.all()) {
			const changed = message.id === id ? change(message) : message;
			if (changed) {
				next.push(changed);
			}
		}
		this.save(next);
	}
}

let store: ScheduleStore | undefined;
function scheduleStore(accessor: ServicesAccessor): ScheduleStore {
	store ??= new ScheduleStore(accessor.get(IStorageService));
	return store;
}

/** Sends one message: to its chat, or to a new chat. False when the chat is busy and it should wait. */
async function deliver(accessor: ServicesAccessor, message: IScheduledMessage): Promise<boolean> {
	const chatService = accessor.get(IChatService);
	const chatWidgetService = accessor.get(IChatWidgetService);
	let resource: URI;
	if (message.target.kind === 'chat') {
		resource = URI.parse(message.target.resource);
		// A chat that is answering finishes first; the message waits its turn.
		if (chatService.getSession(resource)?.requestInProgress.get()) {
			return false;
		}
	} else {
		resource = chatService.startNewLocalSession(ChatAgentLocation.Chat).object.sessionResource;
	}
	const widget = await chatWidgetService.openSession(resource, ChatViewPaneTarget);
	if (!widget) {
		return false;
	}
	if (message.target.kind === 'new') {
		const agentMode = widget.input.currentChatModesObs.get().findModeByName(ChatModeKind.Agent);
		if (agentMode) {
			widget.input.setChatMode(agentMode.id, true, true);
		}
	}
	await widget.acceptInput(message.prompt, { noCommandDetection: true, storeToHistory: false });
	return true;
}

class PicodeSchedulerRunner extends Disposable implements IWorkbenchContribution {
	static readonly ID = 'workbench.contrib.picodeScheduler';
	private running = false;

	constructor(
		@IInstantiationService private readonly instantiationService: IInstantiationService,
		@ILogService private readonly logService: ILogService,
	) {
		super();
		const timer = setInterval(() => void this.tick(), TICK_MS);
		this._register({ dispose: () => clearInterval(timer) });
		// *Send now* and new messages due at once go out without waiting for the next check.
		this._register(this.instantiationService.invokeFunction(scheduleStore).onDidChange(() => void this.tick()));
		void this.tick();
	}

	private async tick(): Promise<void> {
		if (this.running) {
			return;
		}
		this.running = true;
		try {
			const messages = this.instantiationService.invokeFunction(scheduleStore);
			for (const message of dueMessages(messages.all(), Date.now())) {
				const sent = await this.instantiationService.invokeFunction(accessor => deliver(accessor, message)).catch(error => {
					this.logService.warn(`[picode] a scheduled message could not be sent: ${error}`);
					return true; // A message that fails is not retried for ever.
				});
				if (sent) {
					messages.update(message.id, current => afterRun(current, Date.now()));
				}
			}
		} finally {
			this.running = false;
		}
	}
}

registerWorkbenchContribution2(PicodeSchedulerRunner.ID, PicodeSchedulerRunner, WorkbenchPhase.AfterRestored);

/** A window over the dimmed workbench: the shell both schedule windows share. */
function modal(accessor: ServicesAccessor, titleText: string, subtitle: string, icon: ThemeIcon): { readonly card: HTMLElement; readonly disposables: DisposableStore; close(): void } {
	const container = accessor.get(IWorkbenchLayoutService).activeContainer;
	const previousFocus = getWindow(container).document.activeElement as HTMLElement | null;
	const disposables = new DisposableStore();
	const close = () => {
		disposables.dispose();
		previousFocus?.focus?.();
	};
	const backdrop = append(container, $('.picode-sched', { role: 'dialog', 'aria-modal': 'true', tabindex: '-1', 'aria-label': titleText }));
	disposables.add({ dispose: () => backdrop.remove() });
	const card = append(backdrop, $('.picode-sched-card'));
	const header = append(card, $('.picode-sched-header'));
	// The badge is its own box: a codicon's own rules (inline-block, 16px) would beat a class on the glyph.
	append(append(header, $('span.picode-sched-header-icon')), $(`span${ThemeIcon.asCSSSelector(icon)}`));
	const titles = append(header, $('.picode-sched-titles'));
	append(titles, $('h3')).textContent = titleText;
	append(titles, $('p')).textContent = subtitle;
	const closeButton = append(header, $(`button.picode-sched-icon-button${ThemeIcon.asCSSSelector(Codicon.close)}`, { type: 'button', title: localize('picodeSchedClose', "Close"), 'aria-label': localize('picodeSchedClose', "Close") }));
	disposables.add(addDisposableListener(closeButton, EventType.CLICK, close));
	disposables.add(addDisposableListener(backdrop, EventType.KEY_DOWN, (e: KeyboardEvent) => {
		if (e.key === 'Escape') {
			e.preventDefault();
			e.stopPropagation();
			close();
		}
	}));
	disposables.add(addDisposableListener(backdrop, EventType.MOUSE_DOWN, e => {
		if (e.target === backdrop) {
			close();
		}
	}));
	setTimeout(() => backdrop.focus());
	return { card, disposables, close };
}

function chipRow(parent: HTMLElement, label: string): HTMLElement {
	const row = append(parent, $('.picode-sched-row'));
	append(row, $('span.picode-sched-label')).textContent = label;
	return append(row, $('.picode-sched-chips'));
}

function chip(parent: HTMLElement, disposables: DisposableStore, text: string, onClick: () => void): HTMLButtonElement {
	const button = append(parent, $('button.picode-sched-chip', { type: 'button' })) as HTMLButtonElement;
	button.textContent = text;
	disposables.add(addDisposableListener(button, EventType.CLICK, onClick));
	return button;
}

/** The *Send later* window: what to send, when, how often, and where. */
function showComposer(accessor: ServicesAccessor, options: { readonly prompt?: string; readonly widget?: IChatWidget; readonly automation?: boolean }): void {
	const messages = scheduleStore(accessor);
	const notificationService = accessor.get(INotificationService);
	const instantiationService = accessor.get(IInstantiationService);
	const widget = options.widget;
	const chatResource = widget?.viewModel?.sessionResource;
	const { card, disposables, close } = modal(accessor,
		options.automation ? localize('picodeSchedNewAutomation', "New automation") : localize('picodeSchedSendLater', "Send later"),
		options.automation
			? localize('picodeSchedAutomationSubtitle', "PiCode takes care of this for you on a schedule, for as long as PiCode is open.")
			: localize('picodeSchedSendLaterSubtitle', "Write it now and PiCode will pick it up at the time you choose, just as if you had sent it then."),
		options.automation ? Codicon.sync : Codicon.clock);

	const text = append(card, $('textarea.picode-sched-text', { rows: '4', placeholder: localize('picodeSchedPlaceholder', "What should PiCode do? For example: check whether the build passed and tell me what failed") })) as HTMLTextAreaElement;
	text.value = options.prompt ?? '';

	let at = quickTimes(Date.now())[0].at;
	const when = chipRow(card, localize('picodeSchedWhen', "When"));
	const quick = quickTimes(Date.now());
	const quickLabels = { tenMinutes: localize('picodeSchedIn10', "In 10 minutes"), hour: localize('picodeSchedIn1h', "In an hour"), tomorrow: localize('picodeSchedTomorrow9', "Tomorrow at 9:00") };
	const chips: HTMLButtonElement[] = [];
	const picker = append(when, $('input.picode-sched-datetime', { type: 'datetime-local' })) as HTMLInputElement;
	const select = (value: number, active?: HTMLButtonElement) => {
		at = value;
		picker.value = toLocalInput(value);
		chips.forEach(button => button.classList.toggle('active', button === active));
	};
	for (const option of quick) {
		const button = chip(when, disposables, quickLabels[option.id], () => select(option.at, button));
		chips.push(button);
		when.insertBefore(button, picker);
	}
	select(quick[0].at, chips[0]);
	disposables.add(addDisposableListener(picker, EventType.CHANGE, () => {
		const parsed = new Date(picker.value).getTime();
		if (!Number.isNaN(parsed)) {
			select(parsed);
		}
	}));

	let repeatMs: number | undefined = options.automation ? REPEATS[2].ms : undefined;
	let endsMs: number | undefined;
	const repeat = chipRow(card, localize('picodeSchedRepeat', "Repeat"));
	const repeatChips = REPEATS.map(option => chip(repeat, disposables, option.label, () => {
		repeatMs = option.ms;
		repeatChips.forEach((button, index) => button.classList.toggle('active', REPEATS[index].ms === repeatMs));
		endsRow.classList.toggle('hidden', repeatMs === undefined);
	}));
	repeatChips.forEach((button, index) => button.classList.toggle('active', REPEATS[index].ms === repeatMs));
	const endsChips = chipRow(card, localize('picodeSchedEnds', "Ends"));
	const endsRow = endsChips.parentElement!;
	const endButtons = ENDS.map(option => chip(endsChips, disposables, option.label, () => {
		endsMs = option.ms;
		endButtons.forEach((button, index) => button.classList.toggle('active', ENDS[index].ms === endsMs));
	}));
	endButtons[0].classList.add('active');
	endsRow.classList.toggle('hidden', repeatMs === undefined);

	let target: ScheduleTarget = chatResource && !options.automation ? { kind: 'chat', resource: chatResource.toString(), label: widget?.viewModel?.model.title } : { kind: 'new' };
	const where = chipRow(card, localize('picodeSchedWhere', "Send to"));
	let thisChat: HTMLButtonElement | undefined;
	const showTarget = () => {
		thisChat?.classList.toggle('active', target.kind === 'chat');
		newChat.classList.toggle('active', target.kind === 'new');
	};
	if (chatResource) {
		thisChat = chip(where, disposables, localize('picodeSchedThisChat', "This chat"), () => {
			target = { kind: 'chat', resource: chatResource.toString(), label: widget?.viewModel?.model.title };
			showTarget();
		});
	}
	const newChat = chip(where, disposables, localize('picodeSchedNewChat', "A fresh chat each time"), () => {
		target = { kind: 'new' };
		showTarget();
	});
	showTarget();

	const footer = append(card, $('.picode-sched-footer'));
	const manage = append(footer, $('button.picode-sched-link', { type: 'button' }));
	manage.textContent = localize('picodeSchedSeeAll', "See what's scheduled");
	disposables.add(addDisposableListener(manage, EventType.CLICK, () => {
		close();
		void getWindow(card).setTimeout(() => openList(), 0);
	}));
	const save = append(footer, $('button.picode-sched-primary', { type: 'button' }));
	save.textContent = options.automation ? localize('picodeSchedCreate', "Create automation") : localize('picodeSchedSchedule', "Schedule");
	const openList = () => instantiationService.invokeFunction(showList);
	disposables.add(addDisposableListener(save, EventType.CLICK, () => {
		const prompt = text.value.trim();
		if (!prompt) {
			text.focus();
			return;
		}
		if (at <= Date.now()) {
			picker.focus();
			return;
		}
		messages.add({
			id: generateUuid(), prompt, at, target, createdAt: Date.now(),
			...(repeatMs ? { repeatMs } : {}),
			...(repeatMs && endsMs ? { endsAt: at + endsMs } : {}),
		});
		if (widget && options.prompt && !options.automation) {
			widget.setInput('');
		}
		close();
		notificationService.info(repeatMs
			? localize('picodeSchedSavedAutomation', "All set! PiCode starts {0}.", whenLabel(at).toLowerCase())
			: localize('picodeSchedSaved', "All set! PiCode will get it {0}.", whenLabel(at).toLowerCase()));
	}));
	setTimeout(() => (options.prompt ? save : text).focus());
}

/** The list of messages waiting and automations, with what can be done to each. */
function showList(accessor: ServicesAccessor): void {
	const messages = scheduleStore(accessor);
	const instantiationService = accessor.get(IInstantiationService);
	const { card, disposables, close } = modal(accessor,
		localize('picodeSchedListTitle', "Scheduled messages"),
		localize('picodeSchedListSubtitle', "Everything PiCode has waiting for later, and what it does for you on its own. They run while PiCode is open on this computer."),
		Codicon.clock);
	const list = append(card, $('.picode-sched-list'));
	const render = () => {
		clearNode(list);
		const all = messages.all();
		const sections: [string, IScheduledMessage[]][] = [
			[localize('picodeSchedWaiting', "Waiting"), all.filter(message => !message.repeatMs)],
			[localize('picodeSchedAutomations', "Automations"), all.filter(message => !!message.repeatMs)],
		];
		for (const [title, items] of sections) {
			append(list, $('.picode-sched-section')).textContent = `${title} · ${items.length}`;
			if (items.length === 0) {
				append(list, $('.picode-sched-empty')).textContent = localize('picodeSchedNothing', "Nothing scheduled yet.");
			}
			for (const message of items) {
				const row = append(list, $('.picode-sched-item'));
				row.classList.toggle('paused', !!message.paused);
				append(row, $(`span.picode-sched-item-icon${ThemeIcon.asCSSSelector(message.repeatMs ? Codicon.sync : Codicon.clock)}`));
				const body = append(row, $('.picode-sched-item-body'));
				append(body, $('.picode-sched-item-text')).textContent = message.prompt;
				const detail = [
					message.paused ? localize('picodeSchedPaused', "Paused") : whenLabel(message.at),
					...(message.repeatMs ? [repeatLabel(message.repeatMs)] : []),
					message.target.kind === 'new' ? localize('picodeSchedInNewChat', "In a new chat") : (message.target.label || localize('picodeSchedInChat', "In its chat")),
				];
				append(body, $('.picode-sched-item-detail')).textContent = detail.join(' · ');
				const actions = append(row, $('.picode-sched-item-actions'));
				const action = (icon: ThemeIcon, label: string, run: () => void) => {
					const button = append(actions, $(`button.picode-sched-icon-button${ThemeIcon.asCSSSelector(icon)}`, { type: 'button', title: label, 'aria-label': label }));
					disposables.add(addDisposableListener(button, EventType.CLICK, run));
				};
				action(Codicon.send, localize('picodeSchedSendNow', "Send now"), () => {
					messages.update(message.id, current => ({ ...current, at: Date.now(), paused: false }));
					close();
				});
				if (message.repeatMs) {
					action(message.paused ? Codicon.debugStart : Codicon.debugPause, message.paused ? localize('picodeSchedResume', "Resume") : localize('picodeSchedPause', "Pause"), () => {
						messages.update(message.id, current => ({ ...current, paused: !current.paused, at: current.paused && current.at < Date.now() ? afterRun(current, Date.now())?.at ?? current.at : current.at }));
					});
				}
				action(Codicon.trash, localize('picodeSchedDelete', "Delete"), () => messages.update(message.id, () => undefined));
			}
		}
	};
	render();
	disposables.add(messages.onDidChange(render));
	const footer = append(card, $('.picode-sched-footer'));
	const create = append(footer, $('button.picode-sched-primary', { type: 'button' }));
	create.textContent = localize('picodeSchedNewAutomationButton', "New automation");
	disposables.add(addDisposableListener(create, EventType.CLICK, () => {
		close();
		instantiationService.invokeFunction(accessor => showComposer(accessor, { automation: true }));
	}));
}

registerAction2(class PicodeSendLaterAction extends Action2 {
	constructor() {
		super({
			id: PICODE_SEND_LATER_COMMAND_ID,
			title: localize2('picodeSchedSendLaterAction', "Send Later"),
			category: localize2('picode.category', "PiCode"),
			icon: Codicon.clock,
			f1: true,
			menu: {
				id: MenuId.ChatExecute,
				group: 'navigation',
				order: 3,
				// Always there, so it can be found: with a message it schedules it, empty it opens the list.
				when: ChatContextKeys.location.isEqualTo(ChatAgentLocation.Chat),
			},
		});
	}

	run(accessor: ServicesAccessor): void {
		const widget = accessor.get(IChatWidgetService).lastFocusedWidget;
		const prompt = widget?.getInput();
		if (!prompt?.trim()) {
			showList(accessor);
			return;
		}
		showComposer(accessor, { prompt, widget });
	}
});

registerAction2(class PicodeScheduledAction extends Action2 {
	constructor() {
		super({
			id: PICODE_SCHEDULED_COMMAND_ID,
			title: localize2('picodeSchedListAction', "Scheduled Messages and Automations"),
			category: localize2('picode.category', "PiCode"),
			icon: Codicon.clock,
			f1: true,
		});
	}

	run(accessor: ServicesAccessor): void {
		showList(accessor);
	}
});

/** pi's `schedule_message` tool (the connector) lands here; the answer is what pi tells the person. */
CommandsRegistry.registerCommand(PICODE_SCHEDULE_ADD_COMMAND_ID, (accessor, raw: unknown, sessionResource: unknown): string => {
	const request = readScheduleRequest(raw, Date.now());
	if (typeof request === 'string') {
		return `Not scheduled: ${request}`;
	}
	const target: ScheduleTarget = !request.newChat && typeof sessionResource === 'string' ? { kind: 'chat', resource: sessionResource } : { kind: 'new' };
	scheduleStore(accessor).add({ id: generateUuid(), prompt: request.prompt, at: request.at, target, createdAt: Date.now(), ...(request.repeatMs ? { repeatMs: request.repeatMs } : {}) });
	const when = new Date(request.at).toString();
	return request.repeatMs
		? `Scheduled as an automation: first run ${when}, then every ${Math.round(request.repeatMs / MINUTE)} minutes, ${target.kind === 'new' ? 'each time in a new chat' : 'in this chat'}. It runs while PiCode is open; the person can see and stop it in Scheduled Messages.`
		: `Scheduled for ${when}, ${target.kind === 'new' ? 'in a new chat' : 'in this chat'}. It runs while PiCode is open; the person can see and cancel it in Scheduled Messages.`;
});
