/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import './media/picodeChatAgentCards.css';
import { $, addDisposableListener, append, clearNode, EventType, getActiveWindow } from '../../../../base/browser/dom.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { Emitter } from '../../../../base/common/event.js';
import { Disposable, DisposableStore, toDisposable } from '../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { URI } from '../../../../base/common/uri.js';
import { localize } from '../../../../nls.js';
import { CommandsRegistry, ICommandService } from '../../../../platform/commands/common/commands.js';
import { IOpenerService } from '../../../../platform/opener/common/opener.js';
import { registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { EXPAND_TRAY_COMMAND } from './picodeAgentStatusPill.js';
import { registerNativeCodeBlockRenderer } from '../../chat/browser/widget/chatContentParts/chatNativeCodeBlocks.js';

/**
 * The chat's cards for work pi hands off, drawn from the blocks the connector writes into the answer
 * (`agent-cards.ts`):
 *
 * - ` ```picode-agents `: one card for the agents an answer launched, a row per agent with what it is
 *   doing now and for how long. The block only says which chat and from when; the rows are read live
 *   from the connector, which keeps them once every agent has finished.
 * - ` ```picode-job `: one quiet line for a background job that ended.
 * - ` ```picode-steps `: the steps of a turn pi ran on its own, folded into one line that opens.
 */

const AGENTS_LANGUAGE = 'picode-agents';
const JOB_LANGUAGE = 'picode-job';
const STEPS_LANGUAGE = 'picode-steps';

/** The connector's command that answers a card's rows. */
const CARD_ROWS_COMMAND = 'picode.agents.cardRows';
/** Opens one agent's own transcript. */
const TASKS_TRANSCRIPT_COMMAND = 'picode.tasks.openTranscript';

/** How long a card with no agents yet says they are starting, before it gives up and hides. */
const STARTING_GRACE_MS = 60_000;

interface IAgentCardRow {
	readonly id: string;
	readonly title: string;
	readonly role: string;
	readonly state: 'queued' | 'running' | 'waiting' | 'done' | 'failed' | 'stopped';
	readonly activity: string;
	readonly startedAt?: number;
	readonly endedAt?: number;
}

/** Fired by the connector whenever the agents move: every card reads its rows again. */
const onDidChangeAgents = new Emitter<void>();
CommandsRegistry.registerCommand('picode.agents.cardsChanged', () => onDidChangeAgents.fire());

function isActive(row: IAgentCardRow): boolean {
	return row.state === 'running' || row.state === 'queued' || row.state === 'waiting';
}

/** How long, in the fewest words that are still true. */
function duration(ms: number): string {
	const seconds = Math.max(0, Math.round(ms / 1000));
	if (seconds < 60) {
		return localize('picodeAgentCardSeconds', "{0} s", seconds);
	}
	const minutes = Math.floor(seconds / 60);
	if (minutes < 60) {
		return localize('picodeAgentCardMinutes', "{0} min", minutes);
	}
	return localize('picodeAgentCardHours', "{0} h {1} min", Math.floor(minutes / 60), minutes % 60);
}

function stateIcon(state: IAgentCardRow['state']): ThemeIcon {
	switch (state) {
		case 'running': return ThemeIcon.modify(Codicon.loading, 'spin');
		case 'queued': return Codicon.clock;
		case 'waiting': return Codicon.bell;
		case 'done': return Codicon.check;
		case 'failed': return Codicon.error;
		case 'stopped': return Codicon.debugStop;
	}
}

function stateLabel(state: IAgentCardRow['state']): string {
	switch (state) {
		case 'running': return localize('picodeAgentCardRunning', "Running");
		case 'queued': return localize('picodeAgentCardQueued', "Waiting to start");
		case 'waiting': return localize('picodeAgentCardWaiting', "Waiting for you");
		case 'done': return localize('picodeAgentCardDone', "Finished");
		case 'failed': return localize('picodeAgentCardFailed', "Failed");
		case 'stopped': return localize('picodeAgentCardStopped', "Stopped");
	}
}

/** The card's title: how many agents, and whether they are still at it. */
function cardTitle(rows: readonly IAgentCardRow[]): string {
	const active = rows.filter(isActive).length;
	if (active > 0) {
		return rows.length === 1
			? localize('picodeAgentCardOneWorking', "1 agent working")
			: localize('picodeAgentCardManyWorking', "{0} agents working", rows.length);
	}
	return rows.length === 1
		? localize('picodeAgentCardOneFinished', "1 agent finished")
		: localize('picodeAgentCardManyFinished', "{0} agents finished", rows.length);
}

/** The line under the title: how many finished and how many are running, and for how long. */
function cardSubtitle(rows: readonly IAgentCardRow[], now: number): string {
	const parts: string[] = [];
	const finished = rows.filter(row => !isActive(row)).length;
	const active = rows.length - finished;
	const failed = rows.filter(row => row.state === 'failed').length;
	if (finished > 0 && active > 0) {
		parts.push(localize('picodeAgentCardFinishedCount', "{0} finished", finished));
	}
	if (active > 0) {
		parts.push(localize('picodeAgentCardRunningCount', "{0} running", active));
	}
	if (failed > 0) {
		parts.push(localize('picodeAgentCardFailedCount', "{0} failed", failed));
	}
	const starts = rows.map(row => row.startedAt).filter((at): at is number => at !== undefined);
	if (starts.length > 0) {
		const ends = rows.map(row => row.endedAt ?? now);
		parts.push(duration(Math.max(...ends) - Math.min(...starts)));
	}
	return parts.join(' · ');
}

function readRef(text: string): { chat: string; since: number } | undefined {
	try {
		const data = JSON.parse(text) as { chat?: unknown; since?: unknown };
		return typeof data.chat === 'string' && typeof data.since === 'number' ? { chat: data.chat, since: data.since } : undefined;
	} catch {
		return undefined;
	}
}

function renderAgentsCard(text: string, complete: boolean, commandService: ICommandService): { element: HTMLElement; dispose(): void } {
	const store = new DisposableStore();
	const element = $('.picode-agents-card', { role: 'group' });
	const ref = complete ? readRef(text) : undefined;
	store.add({ dispose: () => element.remove() });
	if (ref === undefined) {
		element.classList.add('hidden');
		return { element, dispose: () => store.dispose() };
	}

	let rows: readonly IAgentCardRow[] = [];
	let disposed = false;
	const header = append(element, $('.picode-agents-card-header'));
	const list = append(element, $('.picode-agents-card-list', { role: 'list' }));
	const openTray = () => { void commandService.executeCommand(EXPAND_TRAY_COMMAND); };

	// What one drawing listens to, dropped by the next one.
	const drawn = store.add(new DisposableStore());
	const draw = () => {
		const now = Date.now();
		drawn.clear();
		clearNode(header);
		clearNode(list);
		const starting = rows.length === 0;
		element.classList.toggle('hidden', starting && now - ref.since > STARTING_GRACE_MS);
		element.classList.toggle('active', starting || rows.some(isActive));

		const icon = append(header, $(`span.picode-agents-card-icon${ThemeIcon.asCSSSelector(Codicon.organization)}`));
		icon.setAttribute('aria-hidden', 'true');
		const titles = append(header, $('.picode-agents-card-titles'));
		append(titles, $('.picode-agents-card-title')).textContent = starting ? localize('picodeAgentCardStarting', "Starting agents…") : cardTitle(rows);
		if (!starting) {
			append(titles, $('.picode-agents-card-subtitle')).textContent = cardSubtitle(rows, now);
		}
		if (starting || rows.some(isActive)) {
			const link = append(header, $('a.picode-agents-card-open', { role: 'button', tabIndex: 0 }));
			append(link, $('span')).textContent = localize('picodeAgentCardShowBelow', "Follow below");
			append(link, $(`span${ThemeIcon.asCSSSelector(Codicon.arrowDown)}`));
			drawn.add(addDisposableListener(link, EventType.CLICK, openTray));
		}

		for (const row of rows) {
			const item = append(list, $('.picode-agents-card-row', { role: 'listitem', tabIndex: 0 }));
			item.dataset.state = row.state;
			item.title = `${row.title} — ${stateLabel(row.state)}`;
			// The badge stays still; only the icon inside it turns, so a running agent does not spin its whole square.
			const badge = append(item, $('span.picode-agents-card-state'));
			badge.setAttribute('aria-label', stateLabel(row.state));
			append(badge, $(`span${ThemeIcon.asCSSSelector(stateIcon(row.state))}`)).setAttribute('aria-hidden', 'true');
			const body = append(item, $('.picode-agents-card-body'));
			const name = append(body, $('.picode-agents-card-name'));
			append(name, $('span.picode-agents-card-task')).textContent = row.title;
			if (row.role.length > 0 && row.role !== row.title) {
				append(name, $('span.picode-agents-card-role')).textContent = row.role;
			}
			append(body, $('.picode-agents-card-activity')).textContent = row.activity;
			const time = append(item, $('span.picode-agents-card-time'));
			if (row.startedAt !== undefined) {
				time.textContent = duration((row.endedAt ?? now) - row.startedAt);
			}
			drawn.add(addDisposableListener(item, EventType.CLICK, () => void commandService.executeCommand(TASKS_TRANSCRIPT_COMMAND, row.id)));
		}
	};

	const read = async () => {
		const answer = await commandService.executeCommand<readonly IAgentCardRow[]>(CARD_ROWS_COMMAND, ref.chat, ref.since).catch(() => undefined);
		if (disposed) {
			return;
		}
		rows = Array.isArray(answer) ? answer : [];
		draw();
	};

	// Agents move often; a burst of pushes reads the rows once.
	let pending: ReturnType<typeof setTimeout> | undefined;
	store.add(onDidChangeAgents.event(() => {
		if (pending === undefined) {
			pending = setTimeout(() => { pending = undefined; void read(); }, 250);
		}
	}));
	// The clocks move every second, but only while something is still going.
	const tick = getActiveWindow().setInterval(() => {
		if (rows.length === 0 || rows.some(isActive)) {
			draw();
		}
	}, 1000);
	store.add(toDisposable(() => {
		disposed = true;
		getActiveWindow().clearInterval(tick);
		if (pending !== undefined) {
			clearTimeout(pending);
		}
	}));

	draw();
	void read();
	return { element, dispose: () => store.dispose() };
}

function renderJobLine(text: string, complete: boolean, openerService: IOpenerService): { element: HTMLElement; dispose(): void } {
	const store = new DisposableStore();
	const element = $('.picode-job-line');
	store.add({ dispose: () => element.remove() });
	let job: { label?: unknown; outcome?: unknown; output?: unknown } | undefined;
	try {
		job = complete ? JSON.parse(text) : undefined;
	} catch {
		job = undefined;
	}
	if (job === undefined || typeof job.label !== 'string') {
		element.classList.add('hidden');
		return { element, dispose: () => store.dispose() };
	}
	const outcome = job.outcome === 'failed' || job.outcome === 'stopped' || job.outcome === 'running' ? job.outcome : 'finished';
	element.dataset.outcome = outcome;
	append(element, $(`span.picode-job-line-icon${ThemeIcon.asCSSSelector(Codicon.terminal)}`)).setAttribute('aria-hidden', 'true');
	append(element, $('span.picode-job-line-label')).textContent = job.label;
	append(element, $('span.picode-job-line-pill')).textContent = outcome === 'failed'
		? localize('picodeJobFailed', "Failed")
		: outcome === 'stopped' ? localize('picodeJobStopped', "Stopped")
			: outcome === 'running' ? localize('picodeJobUpdate', "Update")
				: localize('picodeJobDone', "Done");
	if (typeof job.output === 'string' && job.output.length > 0) {
		const output = job.output;
		const link = append(element, $('a.picode-job-line-output', { role: 'button', tabIndex: 0 }));
		link.textContent = localize('picodeJobShowOutput', "Show output");
		store.add(addDisposableListener(link, EventType.CLICK, () => { void openerService.open(URI.file(output)); }));
	}
	return { element, dispose: () => store.dispose() };
}

function renderSteps(text: string, complete: boolean): { element: HTMLElement; dispose(): void } {
	const store = new DisposableStore();
	const element = $('.picode-steps');
	store.add({ dispose: () => element.remove() });
	let steps: string[] = [];
	try {
		const data = complete ? JSON.parse(text) as { steps?: unknown } : undefined;
		steps = Array.isArray(data?.steps) ? data.steps.filter((step): step is string => typeof step === 'string') : [];
	} catch {
		steps = [];
	}
	if (steps.length === 0) {
		element.classList.add('hidden');
		return { element, dispose: () => store.dispose() };
	}
	const toggle = append(element, $('button.picode-steps-toggle', { type: 'button', 'aria-expanded': 'false' }));
	const chevron = append(toggle, $(`span${ThemeIcon.asCSSSelector(Codicon.chevronRight)}`));
	append(toggle, $('span')).textContent = steps.length === 1
		? localize('picodeStepsOne', "Finished in 1 step")
		: localize('picodeStepsMany', "Finished in {0} steps", steps.length);
	const list = append(element, $('ul.picode-steps-list.hidden'));
	for (const step of steps) {
		append(list, $('li')).textContent = step;
	}
	store.add(addDisposableListener(toggle, EventType.CLICK, () => {
		const open = list.classList.toggle('hidden') === false;
		toggle.setAttribute('aria-expanded', String(open));
		chevron.className = ThemeIcon.asClassName(open ? Codicon.chevronDown : Codicon.chevronRight);
	}));
	return { element, dispose: () => store.dispose() };
}

class PicodeChatAgentCardsContribution extends Disposable {
	static readonly ID = 'picode.chatAgentCards';

	constructor(
		@ICommandService commandService: ICommandService,
		@IOpenerService openerService: IOpenerService,
	) {
		super();
		this._register(registerNativeCodeBlockRenderer(AGENTS_LANGUAGE, { render: (text, complete) => renderAgentsCard(text, complete, commandService) }));
		this._register(registerNativeCodeBlockRenderer(JOB_LANGUAGE, { render: (text, complete) => renderJobLine(text, complete, openerService) }));
		this._register(registerNativeCodeBlockRenderer(STEPS_LANGUAGE, { render: (text, complete) => renderSteps(text, complete) }));
	}
}

registerWorkbenchContribution2(PicodeChatAgentCardsContribution.ID, PicodeChatAgentCardsContribution, WorkbenchPhase.BlockStartup);
