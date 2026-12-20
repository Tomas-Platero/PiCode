/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import './media/picodeUsageLimitsSection.css';
import { $ } from '../../../../base/browser/dom.js';
import * as DOM from '../../../../base/browser/dom.js';
import { Button } from '../../../../base/browser/ui/button/button.js';
import { renderIcon } from '../../../../base/browser/ui/iconLabel/iconLabels.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { Disposable, DisposableMap, DisposableStore } from '../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { URI } from '../../../../base/common/uri.js';
import { localize } from '../../../../nls.js';
import { language } from '../../../../base/common/platform.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IOpenerService } from '../../../../platform/opener/common/opener.js';
import { IStorageService, StorageScope } from '../../../../platform/storage/common/storage.js';
import { defaultButtonStyles } from '../../../../platform/theme/browser/defaultStyles.js';
import { aiCustomizationManagementSectionRegistry, IAICustomizationManagementSectionContribution, IAICustomizationManagementSectionWidget } from '../../chat/browser/aiCustomization/aiCustomizationManagementSectionRegistry.js';
import { AICustomizationManagementSection } from '../../chat/common/aiCustomizationWorkspaceService.js';
import { createServiceLogo } from './picodeServiceLogo.js';
import { skeletonBlock } from './picodeSkeleton.js';
import { addUsageAlert, getUsageAlerts, removeUsageAlert, splitUsageAlerts, toggleUsageAlert, USAGE_ALERTS_STORAGE_KEY } from './picodeUsageAlerts.js';
import { alertsOf, parseAlertPercent } from './picodeUsageAlertsData.js';

/**
 * The Usage limits section of Chat Settings: how much of each plan is left, and when it resets.
 *
 * It reads the same answer as the Status section (`picode.setup.status`, its `subscriptions`) and
 * draws one tile per metered model, grouped by the provider the plan belongs to. A provider with
 * nothing to read draws nothing; with no meter at all, the page says how to get one.
 */

const STATUS_DATA_COMMAND = 'picode.setup.status';
const USAGE_HISTORY_COMMAND = 'picode.usage.history';
const OPEN_PROVIDERS_COMMAND = 'picode.providersModels.open';
const NAN_DASHBOARD = 'https://cloud.nan.builders';
/** The connector caches each network read for a minute; reading it more often costs nothing. */
const REFRESH_MS = 15_000;

interface IWindow {
	readonly label: string;
	readonly usedPercent: number;
	readonly resetAt: number | null;
	readonly used?: number;
	readonly cap?: number;
	readonly unit?: 'tokens' | 'credits';
}

interface IMeter {
	readonly meter?: string;
	readonly provider?: string;
	readonly current?: boolean;
	readonly windows: readonly IWindow[];
	readonly limitReached?: boolean;
	readonly fresh?: boolean;
}

interface IStatusSlice {
	readonly subscription?: IMeter;
	readonly subscriptions?: readonly IMeter[];
}

interface IUsageHistory {
	readonly totals: { readonly totalTokens: number };
	readonly byDay: readonly { readonly day: string; readonly tokens: number }[];
	readonly byProvider: readonly { readonly provider: string; readonly tokens: number }[];
}

type Tone = 'ok' | 'warn' | 'danger';

interface IAlertSlot {
	readonly provider: string;
	readonly meter: string | undefined;
	/** The window's label, as the alerts store it. */
	readonly window: string;
	readonly windowName: string;
	readonly bell: HTMLElement;
	readonly bar: HTMLElement;
	/** Where the window's alerts open, under its bar. */
	readonly panel: HTMLElement;
}

/** One tap to add the alerts most people want. */
const ALERT_PRESETS = [50, 75, 90];

/** The terminal's own thresholds: a warning from 80% and an error from 95%. */
function toneOf(percent: number, limitReached: boolean): Tone {
	return limitReached || percent >= 95 ? 'danger' : percent >= 80 ? 'warn' : 'ok';
}

function clampPercent(value: number): number {
	return Math.max(0, Math.min(100, Math.round(value)));
}

/** The provider as people call it. */
function providerName(id: string | undefined): string {
	switch (id) {
		case 'nan': return 'NaN';
		case 'openai-codex': return 'ChatGPT';
		case 'anthropic': return 'Claude';
		case undefined: return localize('picodeUsageLimitsOtherProvider', "Plan");
		default: return id;
	}
}

/** The window in words, capitalised: "Billing period", "4-hour window". */
function windowName(label: string): string {
	return label.length > 0 ? label[0].toUpperCase() + label.slice(1) : label;
}

/** A day as people say it: "Today", "Yesterday", then "Mon, Dec 1" in the editor's language. */
function dayName(isoDay: string): string {
	const [year, month, day] = isoDay.split('-').map(Number);
	if (!year || !month || !day) {
		return isoDay;
	}
	const date = new Date(year, month - 1, day);
	const today = new Date();
	today.setHours(0, 0, 0, 0);
	const daysAgo = Math.round((today.getTime() - date.getTime()) / 86_400_000);
	if (daysAgo === 0) {
		return localize('picodeUsageToday', "Today");
	}
	if (daysAgo === 1) {
		return localize('picodeUsageYesterday', "Yesterday");
	}
	return date.toLocaleDateString(language, { weekday: 'short', day: 'numeric', month: 'short' });
}

/** Credits as people read them: `2,224.8`, `14,000`. */
function credits(value: number): string {
	return value.toLocaleString(undefined, { maximumFractionDigits: 1 });
}

/** Tokens as people read them: `3.00B`, `299M`, `12k`. */
function tokens(value: number): string {
	if (value >= 1e9) {
		return `${(value / 1e9).toFixed(2)}B`;
	}
	if (value >= 1e6) {
		return `${Math.round(value / 1e6)}M`;
	}
	if (value >= 1e3) {
		return `${Math.round(value / 1e3)}k`;
	}
	return String(Math.round(value));
}

/** How long until a window resets, in the shortest words that are still true: 40m, 2h 33m, 3d 5h. */
function formatResetIn(resetAt: number): string {
	const minutes = Math.max(0, Math.round((resetAt - Date.now()) / 60_000));
	if (minutes < 60) {
		return `${minutes}m`;
	}
	const hours = Math.floor(minutes / 60);
	if (hours < 24) {
		return minutes % 60 > 0 ? `${hours}h ${minutes % 60}m` : `${hours}h`;
	}
	const days = Math.floor(hours / 24);
	return hours % 24 > 0 ? `${days}d ${hours % 24}h` : `${days}d`;
}

export class PicodeUsageLimitsSection extends Disposable implements IAICustomizationManagementSectionWidget {

	private readonly root: HTMLElement;
	private readonly summary: HTMLElement;
	private readonly body: HTMLElement;
	private readonly history: HTMLElement;
	private readonly updatedLabel: HTMLElement;
	private readonly refreshButton: Button;
	private readonly renderDisposables = this._register(new DisposableStore());
	private renderSequence = 0;
	/** What is on screen, so a refresh that changes nothing leaves the page (and its buttons) alone. */
	private fingerprint: string | undefined;
	private readAt: number | undefined;
	private layoutTimer: ReturnType<typeof setTimeout> | undefined;
	private readonly interval: ReturnType<typeof setInterval>;
	/** Each window's bell, bar and alerts, repainted on their own when the alerts change. */
	private readonly alertSlots = new Map<string, IAlertSlot>();
	private readonly alertDisposables = this._register(new DisposableMap<string, DisposableStore>());
	/** The window whose alerts are open, with what is typed so far. */
	private open: { key: string; value: string; error?: string; focus?: boolean } | undefined;

	get element(): HTMLElement {
		return this.root;
	}

	constructor(
		container: HTMLElement,
		@ICommandService private readonly commandService: ICommandService,
		@IOpenerService private readonly openerService: IOpenerService,
		@IStorageService private readonly storageService: IStorageService,
	) {
		super();

		this.root = DOM.append(container, $('.picode-limits'));

		const head = DOM.append(this.root, $('.picode-limits-head'));
		const intro = DOM.append(head, $('.picode-limits-intro'));
		DOM.append(intro, $('h2.picode-set-title')).textContent = localize('picodeUsageLimitsSectionLabel', "Usage limits");
		DOM.append(intro, $('.picode-limits-description')).textContent = localize('picodeUsageLimitsDescription', "How much of each plan you have used, and when it resets.");
		this.updatedLabel = DOM.append(intro, $('.picode-limits-updated'));
		this.refreshButton = this._register(new Button(head, { ...defaultButtonStyles, secondary: true, supportIcons: true, title: localize('picodeUsageLimitsRefreshTitle', "Read the limits again") }));
		this.refreshButton.label = `$(${Codicon.refresh.id}) ${localize('picodeUsageLimitsRefresh', "Refresh")}`;
		this.refreshButton.element.classList.add('picode-limits-btn');
		this._register(this.refreshButton.onDidClick(() => { void this.refresh(true); void this.refreshHistory(); }));

		this.summary = DOM.append(this.root, $('.picode-limits-summary'));
		this.body = DOM.append(this.root, $('.picode-limits-body'));
		this.history = DOM.append(this.root, $('.picode-limits-history'));
		// Cards' places while the first reading is on its way (the first paint replaces them).
		this.body.setAttribute('aria-busy', 'true');
		for (let i = 0; i < 2; i++) {
			skeletonBlock(this.body, '104px').setAttribute('aria-hidden', 'true');
		}

		// Live while the page is open; a hidden page does not read.
		this.interval = setInterval(() => {
			if (this.root.isConnected && this.root.offsetParent !== null) {
				void this.refresh();
			} else {
				this.paintUpdated();
			}
		}, REFRESH_MS);

		// Alerts changed here or in another window: only the alerts blocks repaint.
		this._register(storageService.onDidChangeValue(StorageScope.APPLICATION, USAGE_ALERTS_STORAGE_KEY, this._store)(() => this.paintAllAlerts()));

		void this.refresh();
		void this.refreshHistory();
	}

	private async refreshHistory(): Promise<void> {
		let history: IUsageHistory | undefined;
		try {
			history = await this.commandService.executeCommand<IUsageHistory>(USAGE_HISTORY_COMMAND);
		} catch {
			return;
		}
		DOM.clearNode(this.history);
		const title = DOM.append(this.history, $('h3'));
		title.appendChild(renderIcon(Codicon.graph));
		DOM.append(title, $('span')).textContent = localize('picodeUsageHistoryTitle', "Conversation activity · last 30 days");
		if (!history || !Array.isArray(history.byDay) || !Array.isArray(history.byProvider) || !history.totals || typeof history.totals.totalTokens !== 'number') {
			DOM.append(this.history, $('.picode-limits-empty')).textContent = localize('picodeUsageHistoryUnavailable', "Conversation activity is not available yet.");
			return;
		}
		DOM.append(this.history, $('.picode-limits-history-total')).textContent = localize('picodeUsageHistoryTokens', "{0} tokens", tokens(history.totals.totalTokens));
		if (history.byProvider.length === 0) {
			DOM.append(this.history, $('.picode-limits-empty')).textContent = localize('picodeUsageHistoryEmpty', "No conversation activity in this period.");
			return;
		}
		const providers = DOM.append(this.history, $('.picode-limits-history-list'));
		for (const provider of history.byProvider) {
			const row = DOM.append(providers, $('.picode-limits-history-row'));
			row.appendChild(renderIcon(Codicon.account));
			DOM.append(row, $('span')).textContent = providerName(provider.provider);
			DOM.append(row, $('strong')).textContent = tokens(provider.tokens);
		}
		const days = DOM.append(this.history, $('.picode-limits-history-days'));
		for (const day of [...history.byDay].reverse()) {
			const row = DOM.append(days, $('.picode-limits-history-row'));
			row.appendChild(renderIcon(Codicon.calendar));
			DOM.append(row, $('span')).textContent = dayName(day.day);
			DOM.append(row, $('strong')).textContent = tokens(day.tokens);
		}
	}

	layout(_dimension: DOM.Dimension): void {
		if (this.layoutTimer !== undefined) {
			clearTimeout(this.layoutTimer);
		}
		this.layoutTimer = setTimeout(() => {
			this.layoutTimer = undefined;
			void this.refresh();
		}, 250);
	}

	override dispose(): void {
		clearInterval(this.interval);
		if (this.layoutTimer !== undefined) {
			clearTimeout(this.layoutTimer);
		}
		super.dispose();
	}

	private async refresh(manual = false): Promise<void> {
		const sequence = ++this.renderSequence;
		if (manual) {
			this.refreshButton.enabled = false;
			this.root.classList.add('busy');
		}
		let data: IStatusSlice | undefined;
		try {
			data = await this.commandService.executeCommand<IStatusSlice>(STATUS_DATA_COMMAND);
		} catch {
			// The connector is not answering yet; keep what is on screen.
		} finally {
			if (manual) {
				this.refreshButton.enabled = true;
				this.root.classList.remove('busy');
			}
		}
		if (sequence !== this.renderSequence && !manual) {
			return;
		}
		if (data === undefined) {
			if (this.fingerprint === undefined) {
				DOM.clearNode(this.body);
		this.body.removeAttribute('aria-busy');
				DOM.append(this.body, $('.picode-limits-empty')).textContent = localize('picodeUsageLimitsUnavailable', "Your limits are not available yet. They will appear in a moment.");
			}
			return;
		}
		this.readAt = Date.now();
		const meters = data.subscriptions ?? (data.subscription === undefined ? [] : [data.subscription]);
		const fingerprint = JSON.stringify(meters);
		if (fingerprint !== this.fingerprint) {
			this.fingerprint = fingerprint;
			this.render(meters);
		} else {
			// Same numbers; only the "resets in" countdowns move.
			this.paintCountdowns();
		}
		this.paintUpdated();
	}

	private paintUpdated(): void {
		if (this.readAt === undefined) {
			this.updatedLabel.textContent = '';
			return;
		}
		const seconds = Math.round((Date.now() - this.readAt) / 1000);
		this.updatedLabel.textContent = seconds < 60
			? localize('picodeUsageLimitsUpdatedNow', "Updated just now")
			: localize('picodeUsageLimitsUpdatedAgo', "Updated {0} min ago", Math.floor(seconds / 60));
	}

	private paintCountdowns(): void {
		for (const element of this.body.querySelectorAll<HTMLElement>('[data-reset-at]')) {
			element.textContent = localize('picodeUsageLimitsResetsIn', "Resets in {0}", formatResetIn(Number(element.dataset.resetAt)));
		}
	}

	private render(meters: readonly IMeter[]): void {
		this.renderDisposables.clear();
		this.alertDisposables.clearAndDisposeAll();
		this.alertSlots.clear();
		DOM.clearNode(this.summary);
		DOM.clearNode(this.body);
		this.body.removeAttribute('aria-busy');

		const metered = meters.filter(meter => meter.windows.length > 0);
		if (metered.length === 0) {
			this.renderEmpty();
			return;
		}

		// The summary: how many plans are fine, close, and out — the answer before the detail.
		const tones = metered.map(meter => toneOf(Math.max(...meter.windows.map(window => clampPercent(window.usedPercent))), meter.limitReached === true));
		const counts = { ok: tones.filter(t => t === 'ok').length, warn: tones.filter(t => t === 'warn').length, danger: tones.filter(t => t === 'danger').length };
		this.addStat(Codicon.pass, counts.ok, localize('picodeUsageLimitsStatOk', "with room"), 'ok');
		this.addStat(Codicon.warning, counts.warn, localize('picodeUsageLimitsStatWarn', "near the limit"), 'warn');
		this.addStat(Codicon.error, counts.danger, localize('picodeUsageLimitsStatDanger', "at the limit"), 'danger');

		// One group per provider, in the order the connector gave (the provider in use first).
		const groups = new Map<string, IMeter[]>();
		for (const meter of metered) {
			const key = meter.provider ?? '';
			groups.set(key, [...(groups.get(key) ?? []), meter]);
		}
		for (const [provider, group] of groups) {
			this.renderGroup(provider.length > 0 ? provider : undefined, group);
		}
	}

	private addStat(icon: ThemeIcon, count: number, label: string, tone: Tone): void {
		const stat = DOM.append(this.summary, $(`.picode-limits-stat.${tone}`));
		stat.classList.toggle('zero', count === 0);
		DOM.append(stat, $('span.picode-limits-stat-icon')).appendChild(renderIcon(icon));
		DOM.append(stat, $('span.picode-limits-stat-count')).textContent = String(count);
		DOM.append(stat, $('span.picode-limits-stat-label')).textContent = label;
	}

	private renderEmpty(): void {
		const empty = DOM.append(this.body, $('.picode-limits-none'));
		DOM.append(empty, $('.picode-limits-none-icon')).appendChild(renderIcon(Codicon.graph));
		DOM.append(empty, $('.picode-limits-none-title')).textContent = localize('picodeUsageLimitsNoneTitle', "No plan limits to show");
		DOM.append(empty, $('.picode-limits-none-text')).textContent = localize('picodeUsageLimitsNoneText', "Sign in to a provider with a plan, such as NaN, ChatGPT or Claude, and its limits appear here.");
		const button = this.renderDisposables.add(new Button(empty, { ...defaultButtonStyles, supportIcons: true }));
		button.label = `$(${Codicon.plug.id}) ${localize('picodeUsageLimitsOpenProviders', "Open providers")}`;
		button.element.classList.add('picode-limits-btn');
		this.renderDisposables.add(button.onDidClick(() => void this.commandService.executeCommand(OPEN_PROVIDERS_COMMAND, 'providers')));
	}

	private renderGroup(provider: string | undefined, meters: readonly IMeter[]): void {
		const section = DOM.append(this.body, $('.picode-limits-group'));
		const head = DOM.append(section, $('.picode-limits-group-head'));
		if (provider !== undefined) {
			head.appendChild(createServiceLogo(provider, provider === 'nan' ? NAN_DASHBOARD : undefined));
		} else {
			DOM.append(head, $('span.picode-limits-group-icon')).appendChild(renderIcon(Codicon.creditCard));
		}
		DOM.append(head, $('span.picode-limits-group-name')).textContent = providerName(provider);
		DOM.append(head, $('span.picode-limits-group-count')).textContent = meters.length === 1
			? localize('picodeUsageLimitsOneModel', "1 model")
			: localize('picodeUsageLimitsModels', "{0} models", meters.length);
		if (meters.some(meter => meter.fresh === false)) {
			const stale = DOM.append(head, $('span.picode-limits-stale'));
			stale.appendChild(renderIcon(Codicon.history));
			DOM.append(stale, $('span')).textContent = localize('picodeUsageLimitsStale', "Last known reading");
		}
		DOM.append(head, $('span.grow'));
		if (provider === 'nan') {
			const link = DOM.append(head, $('a.picode-limits-link', { href: NAN_DASHBOARD, role: 'button', tabindex: '0' }));
			link.appendChild(renderIcon(Codicon.linkExternal));
			DOM.append(link, $('span')).textContent = localize('picodeUsageLimitsDashboard', "Open dashboard");
			const open = (event: Event) => {
				event.preventDefault();
				void this.openerService.open(URI.parse(NAN_DASHBOARD), { openExternal: true });
			};
			this.renderDisposables.add(DOM.addDisposableListener(link, DOM.EventType.CLICK, open));
			this.renderDisposables.add(DOM.addDisposableListener(link, DOM.EventType.KEY_DOWN, (event: KeyboardEvent) => {
				if (event.key === 'Enter' || event.key === ' ') {
					open(event);
				}
			}));
		}

		const grid = DOM.append(section, $('.picode-limits-grid'));
		for (const meter of meters) {
			this.renderTile(grid, meter);
		}
	}

	private paintAllAlerts(): void {
		for (const key of this.alertSlots.keys()) {
			this.paintAlerts(key);
		}
	}

	/**
	 * One window's alerts, like alarms on a phone: as many as wanted, each switched on or off, or
	 * removed. The bell beside the window says which are on, the marks on its bar say where they
	 * go off, and the bell opens the list to change them. Only one window's list is open at a time.
	 */
	private paintAlerts(key: string): void {
		const slot = this.alertSlots.get(key);
		if (slot === undefined) {
			return;
		}
		const store = new DisposableStore();
		this.alertDisposables.set(key, store);
		const alerts = alertsOf(getUsageAlerts(this.storageService), slot.provider, slot.meter, slot.window);
		const enabled = alerts.filter(alert => alert.enabled);
		const open = this.open?.key === key ? this.open : undefined;
		const onClick = (element: HTMLElement, run: () => void) => store.add(DOM.addDisposableListener(element, DOM.EventType.CLICK, (event: MouseEvent) => {
			event.preventDefault();
			run();
		}));

		// The marks on the bar: where each alert sits.
		slot.bar.querySelectorAll('.picode-limits-bar-mark').forEach(mark => mark.remove());
		for (const alert of alerts) {
			const mark = DOM.append(slot.bar, $('span.picode-limits-bar-mark'));
			mark.classList.toggle('off', !alert.enabled);
			mark.style.left = `${alert.percent}%`;
		}

		// The bell: which alerts are on, and the way in.
		const bell = slot.bell;
		DOM.clearNode(bell);
		bell.classList.toggle('set', enabled.length > 0);
		bell.classList.toggle('open', open !== undefined);
		bell.setAttribute('aria-expanded', String(open !== undefined));
		bell.appendChild(renderIcon(enabled.length > 0 ? Codicon.bellDot : Codicon.bell));
		if (enabled.length > 0) {
			DOM.append(bell, $('span')).textContent = enabled.map(alert => `${alert.percent}%`).join(' · ');
		}
		bell.title = alerts.length === 0
			? localize('picodeUsageAlertsAddTitle', "Get an alert when this window reaches a percentage")
			: localize('picodeUsageAlertsEditTitle', "Change the alerts of this window");
		bell.setAttribute('aria-label', bell.title);

		const panel = slot.panel;
		DOM.clearNode(panel);
		panel.classList.toggle('open', open !== undefined);
		if (open === undefined) {
			return;
		}
		const close = () => {
			this.open = undefined;
			this.paintAlerts(key);
		};

		DOM.append(panel, $('.picode-limits-alerts-lead')).textContent = localize('picodeUsageAlertsLead', "Notify me when this window reaches");
		if (alerts.length > 0) {
			const list = DOM.append(panel, $('.picode-limits-alerts-list'));
			for (const alert of alerts) {
				const chip = DOM.append(list, $('.picode-limits-alert'));
				chip.classList.toggle('off', !alert.enabled);
				const toggle = DOM.append(chip, $('button.picode-limits-alert-toggle', { type: 'button', role: 'switch', 'aria-checked': String(alert.enabled) }));
				DOM.append(toggle, $('span.picode-limits-alert-percent')).textContent = `${alert.percent}%`;
				DOM.append(toggle, $('span.picode-limits-alert-switch'));
				toggle.title = alert.enabled
					? localize('picodeUsageAlertsTurnOff', "On. Click to switch off")
					: localize('picodeUsageAlertsTurnOn', "Off. Click to switch on");
				toggle.setAttribute('aria-label', localize('picodeUsageAlertsAria', "Alert at {0}%", alert.percent));
				onClick(toggle, () => toggleUsageAlert(this.storageService, alert.id));
				const remove = DOM.append(chip, $('button.picode-limits-alert-remove', { type: 'button' }));
				remove.appendChild(renderIcon(Codicon.close));
				remove.title = localize('picodeUsageAlertsRemove', "Remove alert");
				remove.setAttribute('aria-label', remove.title);
				onClick(remove, () => removeUsageAlert(this.storageService, alert.id));
			}
		}

		// The usual percentages one tap away, and any other typed in.
		const row = DOM.append(panel, $('.picode-limits-alert-form'));
		const tryAdd = (percent: number | undefined, value: string) => {
			if (percent === undefined) {
				this.open = { key, value, error: localize('picodeUsageAlertsInvalid', "Type a whole number from 1 to 100.") };
			} else if (!addUsageAlert(this.storageService, slot.provider, slot.meter, slot.window, percent)) {
				this.open = { key, value, error: localize('picodeUsageAlertsDuplicate', "There is already an alert at {0}%.", percent) };
			} else {
				this.open = { key, value: '' };
			}
			this.paintAlerts(key);
		};
		for (const preset of ALERT_PRESETS.filter(preset => !alerts.some(alert => alert.percent === preset))) {
			const button = DOM.append(row, $('button.picode-limits-alert-preset', { type: 'button' }));
			button.appendChild(renderIcon(Codicon.add));
			DOM.append(button, $('span')).textContent = `${preset}%`;
			button.title = localize('picodeUsageAlertsAria', "Alert at {0}%", preset);
			onClick(button, () => tryAdd(preset, ''));
		}
		const field = DOM.append(row, $('.picode-limits-alert-field'));
		const input = DOM.append(field, $<HTMLInputElement>('input', { type: 'number', min: '1', max: '100', step: '1', placeholder: localize('picodeUsageAlertsOther', "Other") }));
		input.value = open.value;
		input.setAttribute('aria-label', localize('picodeUsageAlertsPercent', "Percentage used"));
		DOM.append(field, $('span')).textContent = '%';
		const save = DOM.append(row, $('button.picode-limits-alert-save', { type: 'button' }));
		save.textContent = localize('picodeUsageAlertsSave', "Add");
		onClick(save, () => tryAdd(parseAlertPercent(input.value), input.value));
		DOM.append(row, $('span.grow'));
		const done = DOM.append(row, $('button.picode-limits-alert-done', { type: 'button' }));
		done.textContent = localize('picodeUsageAlertsDone', "Done");
		onClick(done, close);
		if (open.error !== undefined) {
			DOM.append(panel, $('.picode-limits-alert-error')).textContent = open.error;
		}
		store.add(DOM.addDisposableListener(input, DOM.EventType.INPUT, () => {
			this.open = { key, value: input.value };
		}));
		store.add(DOM.addDisposableListener(input, DOM.EventType.KEY_DOWN, (event: KeyboardEvent) => {
			if (event.key === 'Enter') {
				event.preventDefault();
				tryAdd(parseAlertPercent(input.value), input.value);
			} else if (event.key === 'Escape') {
				event.preventDefault();
				event.stopPropagation();
				close();
			}
		}));
		if (open.focus === true) {
			this.open = { key, value: open.value };
			input.focus();
		}
	}

	private renderTile(grid: HTMLElement, meter: IMeter): void {
		const peak = Math.max(...meter.windows.map(window => clampPercent(window.usedPercent)));
		const tone = toneOf(peak, meter.limitReached === true);
		const tile = DOM.append(grid, $(`.picode-limits-tile.${tone}`));
		tile.classList.toggle('current', meter.current === true);

		const head = DOM.append(tile, $('.picode-limits-tile-head'));
		const name = DOM.append(head, $('span.picode-limits-tile-name'));
		name.textContent = meter.meter && meter.meter.length > 0 ? meter.meter : providerName(meter.provider);
		name.title = name.textContent;
		if (meter.current === true) {
			const badge = DOM.append(head, $('span.picode-limits-badge.current'));
			badge.appendChild(renderIcon(Codicon.circleFilled));
			DOM.append(badge, $('span')).textContent = localize('picodeUsageLimitsInUse', "In use");
		}
		if (meter.limitReached === true) {
			DOM.append(head, $('span.picode-limits-badge.danger')).textContent = localize('picodeUsageLimitsReached', "Limit reached");
		}

		// Alerts saved for the whole model become one per window, so each window shows its own.
		if (meter.provider !== undefined) {
			splitUsageAlerts(this.storageService, meter.provider, meter.meter, meter.windows.map(window => window.label));
		}
		for (const window of meter.windows) {
			const percent = clampPercent(window.usedPercent);
			const windowTone = toneOf(percent, meter.limitReached === true && percent >= 100);
			const row = DOM.append(tile, $(`.picode-limits-window.${windowTone}`));

			const top = DOM.append(row, $('.picode-limits-window-top'));
			const label = DOM.append(top, $('span.picode-limits-window-label'));
			label.appendChild(renderIcon(window.label.startsWith('billing') ? Codicon.calendar : Codicon.clock));
			DOM.append(label, $('span')).textContent = windowName(window.label);
			const bell = meter.provider === undefined ? undefined : DOM.append(top, $('button.picode-limits-window-bell', { type: 'button' }));
			const value = DOM.append(top, $('span.picode-limits-window-value'));
			DOM.append(value, $('strong')).textContent = `${percent}%`;
			DOM.append(value, $('span')).textContent = localize('picodeUsageLimitsUsed', "used");

			const bar = DOM.append(row, $('.picode-limits-bar'));
			bar.setAttribute('role', 'progressbar');
			bar.setAttribute('aria-valuemin', '0');
			bar.setAttribute('aria-valuemax', '100');
			bar.setAttribute('aria-valuenow', String(percent));
			bar.setAttribute('aria-label', `${name.textContent} · ${windowName(window.label)}`);
			DOM.append(bar, $('.picode-limits-bar-fill')).style.width = `${percent}%`;

			const foot = DOM.append(row, $('.picode-limits-window-foot'));
			const left = DOM.append(foot, $('span'));
			if (window.used !== undefined && window.cap !== undefined && window.cap > 0) {
				left.textContent = window.unit === 'credits'
					? localize('picodeUsageLimitsCredits', "{0} of {1} credits", credits(window.used), credits(window.cap))
					: localize('picodeUsageLimitsTokens', "{0} of {1} tokens", tokens(window.used), tokens(window.cap));
			} else {
				left.textContent = localize('picodeUsageLimitsLeft', "{0}% left", 100 - percent);
			}
			if (window.resetAt !== null) {
				const reset = DOM.append(foot, $('span.picode-limits-reset'));
				reset.dataset.resetAt = String(window.resetAt);
				reset.textContent = localize('picodeUsageLimitsResetsIn', "Resets in {0}", formatResetIn(window.resetAt));
				reset.title = new Date(window.resetAt).toLocaleString();
			}

			if (meter.provider !== undefined && bell !== undefined) {
				const key = `${meter.provider}\u0000${meter.meter ?? ''}\u0000${window.label}`;
				const panel = DOM.append(row, $('.picode-limits-alerts'));
				this.alertSlots.set(key, { provider: meter.provider, meter: meter.meter, window: window.label, windowName: windowName(window.label), bell, bar, panel });
				this.renderDisposables.add(DOM.addDisposableListener(bell, DOM.EventType.CLICK, (event: MouseEvent) => {
					event.preventDefault();
					this.open = this.open?.key === key ? undefined : { key, value: '', focus: true };
					this.paintAllAlerts();
				}));
				this.paintAlerts(key);
			}
		}
	}
}

const contribution: IAICustomizationManagementSectionContribution = {
	id: AICustomizationManagementSection.UsageLimits,
	label: localize('picodeUsageLimitsSectionLabel', "Usage limits"),
	icon: Codicon.graph,
	description: localize('picodeUsageLimitsSectionDescription', "How much of each plan you have used, and when it resets."),
	supportsHarness: () => true,
	create: (instantiationService, container) => instantiationService.createInstance(PicodeUsageLimitsSection, container),
};
aiCustomizationManagementSectionRegistry.register(contribution);
