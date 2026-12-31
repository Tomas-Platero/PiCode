/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import './media/picodeStartupCard.css';
import { $, addDisposableListener, append, EventType } from '../../../../base/browser/dom.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { Disposable, toDisposable } from '../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { localize, localize2 } from '../../../../nls.js';
import { MenuId, MenuRegistry } from '../../../../platform/actions/common/actions.js';
import { CommandsRegistry, ICommandService } from '../../../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { ContextKeyExpr } from '../../../../platform/contextkey/common/contextkey.js';
import { registerIcon } from '../../../../platform/theme/common/iconRegistry.js';
import { IStatusbarEntry, IStatusbarEntryAccessor, IStatusbarService, StatusbarAlignment } from '../../../services/statusbar/browser/statusbar.js';
import { IsAuxiliaryWindowContext } from '../../../common/contextkeys.js';
import { registerWorkbenchContribution2, WorkbenchPhase, type IWorkbenchContribution } from '../../../common/contributions.js';
import { IWorkbenchLayoutService } from '../../../services/layout/browser/layoutService.js';
import { PICODE_LAYOUT_SETTING } from './picodeLayoutStyle.js';
import { buildPicodeProductLogo } from './picodeProductLogo.js';

/**
 * The startup card: where memory, the PiCode agent and Gentle AI stand while they start.
 *
 * It reads the extension's `picode.startup.status` answer once a second and shows itself only while
 * a part is starting or has failed. When everything is ready it says so for a moment and leaves.
 * It lives in the window itself, so it looks the same in Agent and in Editor.
 */

/** The extension's command (`extensions/picode/src/startup-status.ts`). */
const STARTUP_STATUS_COMMAND = 'picode.startup.status';
const POLL_MS = 1000;
// How long the "Ready" card stays before it leaves, so the person sees it.
const READY_HOLD_MS = 4000;

type PartState = 'off' | 'waiting' | 'starting' | 'ready' | 'failed';
type PartName = 'memory' | 'pi' | 'gentle' | 'mobile';
interface StartupStatus { readonly memory: PartState; readonly pi: PartState; readonly gentle: PartState; readonly mobile: PartState }

const PARTS: readonly PartName[] = ['memory', 'pi', 'gentle', 'mobile'];

/** Remote Mobile's part, answered by the desktop build only (`electron-browser/picodeMobileSync.ts`); anywhere else it is simply off. */
const MOBILE_STATE_COMMAND = 'picode.mobile.startupState';

/** The status bar entry's id, and the icon name the drawn heartbeat answers to (`picodeIcons.ts`). */
const STATUS_ENTRY_ID = 'picode.startupStatus';
const STATUS_ICON = '$(picode-startup)';
/** Clicking the status bar icon opens the card and keeps it until it is closed. */
const SHOW_COMMAND = 'picode.startup.show';

// The Agent layout has no status bar, so there the same heartbeat sits in the title bar, left of the
// layout switch.
MenuRegistry.appendMenuItem(MenuId.LayoutControlMenu, {
	command: {
		id: SHOW_COMMAND,
		title: localize2('picode.startup.title', "PiCode status"),
		icon: registerIcon('picode-startup', Codicon.pulse, localize('picode.startup.icon', "Icon of the PiCode status button.")),
	},
	group: 'navigation',
	order: -2,
	when: ContextKeyExpr.and(ContextKeyExpr.equals(`config.${PICODE_LAYOUT_SETTING}`, 'agent'), IsAuxiliaryWindowContext.negate()),
});

function partLabel(part: PartName): string {
	switch (part) {
		case 'memory': return localize('picode.startup.memory', "Memory");
		case 'pi': return localize('picode.startup.pi', "PiCode agent");
		case 'gentle': return localize('picode.startup.gentle', "Gentle AI");
		case 'mobile': return localize('picode.startup.mobile', "Remote Mobile");
	}
}

function stateText(state: PartState): string {
	switch (state) {
		case 'starting': return localize('picode.startup.starting', "Starting…");
		case 'ready': return localize('picode.startup.ready', "Ready");
		case 'failed': return localize('picode.startup.failed', "Couldn't start");
		case 'waiting': return localize('picode.startup.waiting', "On standby");
		case 'off': return '';
	}
}

interface RowRefs {
	readonly row: HTMLElement;
	readonly icon: HTMLElement;
	readonly state: HTMLElement;
}

class PicodeStartupCardContribution extends Disposable implements IWorkbenchContribution {

	static readonly ID = 'workbench.contrib.picodeStartupCard';

	private card: HTMLElement | undefined;
	private readonly rows = new Map<PartName, RowRefs>();
	private finishTimer: ReturnType<typeof setTimeout> | undefined;
	private finishing = false;
	private dismissed = false;
	private reading = false;
	private statusEntry: IStatusbarEntryAccessor | undefined;
	private statusTooltip = '';
	private lastStatus: StartupStatus | undefined;
	private openedByUser = false;

	constructor(
		@ICommandService private readonly commandService: ICommandService,
		@IWorkbenchLayoutService private readonly layoutService: IWorkbenchLayoutService,
		@IStatusbarService private readonly statusbarService: IStatusbarService,
		@IConfigurationService private readonly configurationService: IConfigurationService,
	) {
		super();
		const timer = setInterval(() => void this.read(), POLL_MS);
		this._register(toDisposable(() => clearInterval(timer)));
		this._register(toDisposable(() => this.clearFinishTimer()));
		this._register(CommandsRegistry.registerCommand(SHOW_COMMAND, () => this.showOnDemand()));
		void this.read();
	}

	private async read(): Promise<void> {
		if (this.reading) {
			return;
		}
		this.reading = true;
		try {
			const status = await this.commandService.executeCommand<Omit<StartupStatus, 'mobile'>>(STARTUP_STATUS_COMMAND);
			if (status !== undefined) {
				const mobile = await this.commandService.executeCommand<PartState>(MOBILE_STATE_COMMAND).then(state => state ?? 'off', () => 'off' as const);
				this.apply({ ...status, mobile });
			}
		} catch {
			// The extension may not be ready yet; the next second asks again.
		} finally {
			this.reading = false;
		}
	}

	private apply(status: StartupStatus): void {
		this.updateStatusEntry(status);
		this.lastStatus = status;
		const states = PARTS.map(part => status[part]);
		const busy = states.includes('starting');
		const failed = states.includes('failed');

		if (!busy && !failed) {
			// Nothing is loading. A card on screen says it is ready, then leaves.
			this.dismissed = false;
			if (this.card !== undefined && !this.card.hidden && !this.finishing && !this.openedByUser) {
				this.finish(status);
			} else if (this.openedByUser) {
				this.card?.classList.remove('is-starting', 'is-failed');
				this.renderRows(status);
			}
			return;
		}

		this.clearFinishTimer();
		this.finishing = false;
		if (this.dismissed) {
			return;
		}
		const card = this.ensureCard();
		this.place(card);
		card.hidden = false;
		card.classList.toggle('is-starting', busy);
		card.classList.toggle('is-failed', !busy && failed);
		card.classList.remove('is-ready');
		this.renderRows(status);
	}

	// The PiCode icon in the status bar, always there, just left of the notifications bell. Its tooltip
	// says where each part stands; it changes only when that text does.
	private updateStatusEntry(status: StartupStatus): void {
		const tooltip = PARTS
			.filter(part => status[part] !== 'off')
			.map(part => `${partLabel(part)}: ${stateText(status[part])}`)
			.join(' · ');
		if (tooltip === this.statusTooltip) {
			return;
		}
		this.statusTooltip = tooltip;
		const entry: IStatusbarEntry = {
			name: localize('picode.startup.entry', "PiCode startup"),
			text: STATUS_ICON,
			ariaLabel: tooltip,
			tooltip,
			command: SHOW_COMMAND,
		};
		if (this.statusEntry === undefined) {
			// Priority 0 sits just left of the notifications bell, which has the lowest one.
			this.statusEntry = this._register(this.statusbarService.addEntry(entry, STATUS_ENTRY_ID, StatusbarAlignment.RIGHT, 0));
		} else {
			this.statusEntry.update(entry);
		}
	}

	private finish(status: StartupStatus): void {
		if (this.card === undefined) {
			return;
		}
		this.finishing = true;
		this.card.classList.remove('is-starting', 'is-failed');
		this.card.classList.add('is-ready');
		this.renderRows(status);
		this.finishTimer = setTimeout(() => {
			this.finishTimer = undefined;
			this.finishing = false;
			if (this.card !== undefined) {
				this.card.hidden = true;
			}
		}, READY_HOLD_MS);
	}

	private clearFinishTimer(): void {
		if (this.finishTimer !== undefined) {
			clearTimeout(this.finishTimer);
			this.finishTimer = undefined;
		}
	}

	private ensureCard(): HTMLElement {
		if (this.card !== undefined) {
			return this.card;
		}
		const card = append(this.layoutService.mainContainer, $('.picode-startup-card', { role: 'status', 'aria-live': 'polite' }));
		card.hidden = true;
		const head = append(card, $('.picode-startup-card-head'));

		const mascot = append(head, $('.picode-startup-card-mascot'));
		// The same animated PiCode mark the chat greets with.
		mascot.appendChild(buildPicodeProductLogo({ animated: true }));

		append(head, $('.picode-startup-card-title')).textContent = localize('picode.startup.title', "PiCode status");

		const close = append(head, $(`button.picode-startup-card-close${ThemeIcon.asCSSSelector(Codicon.close)}`, {
			type: 'button',
			title: localize('picode.startup.close', "Close"),
			'aria-label': localize('picode.startup.close', "Close"),
		}));
		this._register(addDisposableListener(close, EventType.CLICK, () => this.dismiss()));

		const rowsHost = append(card, $('.picode-startup-card-rows'));
		for (const part of PARTS) {
			const row = append(rowsHost, $(`.picode-startup-card-row.is-${part}`));
			const icon = append(row, $('span.picode-startup-card-icon'));
			append(row, $('span.picode-startup-card-name')).textContent = partLabel(part);
			const state = append(row, $('span.picode-startup-card-state'));
			this.rows.set(part, { row, icon, state });
		}

		this.card = card;
		return card;
	}

	private renderRows(status: StartupStatus): void {
		for (const part of PARTS) {
			const refs = this.rows.get(part);
			const state = status[part];
			if (refs === undefined) {
				continue;
			}
			// A part nobody has used yet is no news: it only shows when the person opens the card.
			refs.row.hidden = state === 'off' || state === 'waiting' && !this.openedByUser;
			refs.row.className = `picode-startup-card-row is-${part} is-${state}`;
			refs.state.textContent = stateText(state);
			refs.icon.className = 'picode-startup-card-icon';
			const icon = iconFor(state);
			refs.icon.replaceChildren();
			append(refs.icon, $(`span${ThemeIcon.asCSSSelector(icon)}`));
		}
	}

	// The status bar icon: show the card with where everything stands, and keep it until closed.
	private showOnDemand(): void {
		this.dismissed = false;
		this.openedByUser = true;
		this.clearFinishTimer();
		this.finishing = false;
		const card = this.ensureCard();
		this.place(card);
		card.hidden = false;
		card.classList.remove('is-starting', 'is-failed', 'is-ready');
		if (this.lastStatus !== undefined) {
			this.renderRows(this.lastStatus);
		}
	}

	// Next to its robot: under the title bar in Agent, over the status bar in Editor.
	private place(card: HTMLElement): void {
		card.classList.toggle('is-top', this.configurationService.getValue(PICODE_LAYOUT_SETTING) === 'agent');
	}

	private dismiss(): void {
		this.dismissed = true;
		this.openedByUser = false;
		this.clearFinishTimer();
		this.finishing = false;
		if (this.card !== undefined) {
			this.card.hidden = true;
		}
	}
}

function iconFor(state: PartState): ThemeIcon {
	switch (state) {
		case 'starting': return ThemeIcon.modify(Codicon.loading, 'spin');
		case 'ready': return Codicon.check;
		case 'failed': return Codicon.warning;
		default: return Codicon.circleOutline;
	}
}

registerWorkbenchContribution2(PicodeStartupCardContribution.ID, PicodeStartupCardContribution, WorkbenchPhase.AfterRestored);
