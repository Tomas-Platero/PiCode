/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import '../media/picodeWellbeing.css';
import * as DOM from '../../../../../base/browser/dom.js';
import { renderIcon } from '../../../../../base/browser/ui/iconLabel/iconLabels.js';
import { Codicon } from '../../../../../base/common/codicons.js';
import { language } from '../../../../../base/common/platform.js';
import { ThemeIcon } from '../../../../../base/common/themables.js';
import { localize } from '../../../../../nls.js';
import { ICommandService } from '../../../../../platform/commands/common/commands.js';
import { ConfigurationTarget, IConfigurationService } from '../../../../../platform/configuration/common/configuration.js';
import { aiCustomizationManagementSectionRegistry } from '../../../chat/browser/aiCustomization/aiCustomizationManagementSectionRegistry.js';
import { AICustomizationManagementSection } from '../../../chat/common/aiCustomizationWorkspaceService.js';
import {
	BREAK_AFTER_CHOICES, BREAK_AFTER_SETTING, BREAK_EVERY_CHOICES, BREAK_EVERY_SETTING, busiestHour, clockChoices, formatClock, isQuietTime,
	IWellbeingReport, lateShare, QUIET_DAYS_SETTING, QUIET_END_SETTING, QUIET_START_SETTING, quietHours, splitMinutes, toggleQuietDay,
} from '../picodeWellbeingData.js';
import { PicodeSettingsPage } from './picodeSettingsRows.js';

const $ = DOM.$;
const REPORT_COMMAND = 'picode.wellbeing.report';

/** "1 h 5 min", "45 min", "2 h". */
export function wellbeingDuration(total: number): string {
	const { hours, minutes } = splitMinutes(total);
	if (hours === 0) {
		return localize('picodeWellbeingMinutes', "{0} min", minutes);
	}
	return minutes === 0
		? localize('picodeWellbeingHours', "{0} h", hours)
		: localize('picodeWellbeingHoursMinutes', "{0} h {1} min", hours, minutes);
}

function minutesChoice(minutes: number): string {
	return minutes === 0 ? localize('picodeWellbeingOff', "Off") : wellbeingDuration(minutes);
}

/** Weekday names from the display language, Sunday first: `narrow` for the chips, `long` for screen readers. */
function weekdayNames(style: 'narrow' | 'long'): string[] {
	const format = new Intl.DateTimeFormat(language, { weekday: style });
	// 2026-11-29 is a Sunday.
	return [0, 1, 2, 3, 4, 5, 6].map(day => format.format(new Date(2026, 10, 29 + day)));
}

aiCustomizationManagementSectionRegistry.register({
	id: AICustomizationManagementSection.Wellbeing,
	label: localize('picodeWellbeingLabel', "Wellbeing"),
	icon: Codicon.heart,
	description: localize('picodeWellbeingDesc', "Breaks, quiet time and a look back at how you work with PiCode."),
	keywords: ['break', 'reminder', 'quiet hours', 'report', 'focus', 'rest', 'time'],
	supportsHarness: () => true,
	create: (instantiationService, container) => instantiationService.invokeFunction(accessor => {
		const configurationService = accessor.get(IConfigurationService);
		const commandService = accessor.get(ICommandService);
		const page = instantiationService.createInstance(PicodeSettingsPage, container,
			localize('picodeWellbeingLabel', "Wellbeing"),
			localize('picodeWellbeingLead', "Little habits that help you do your best work with PiCode, and rest well too. Everything here stays on this computer."));
		const save = (key: string, value: unknown) => configurationService.updateValue(key, value, ConfigurationTarget.USER);

		// ---- Time and focus ----
		page.group(localize('picodeWellbeingTimeFocus', "Time and focus"));
		page.selectRow<number>({
			key: BREAK_AFTER_SETTING,
			icon: Codicon.coffee,
			name: localize('picodeWellbeingBreaks', "Break reminders"),
			description: localize('picodeWellbeingBreaksDesc', "A friendly nudge to step away after a while with PiCode. Snooze it or change it whenever you like."),
			keywords: 'break pause rest',
			choices: BREAK_AFTER_CHOICES.map(value => ({ value, label: minutesChoice(value) })),
		});
		page.selectRow<number>({
			key: BREAK_EVERY_SETTING,
			icon: Codicon.history,
			name: localize('picodeWellbeingBreaksEvery', "Then remind me every"),
			description: localize('picodeWellbeingBreaksEveryDesc', "If you keep going after the first reminder."),
			choices: BREAK_EVERY_CHOICES.map(value => ({ value, label: wellbeingDuration(value) })),
		});
		// The interval means nothing while reminders are off, so it fades until they are on.
		const anchor = page.block('picode-wb-anchor');
		const everyRow = anchor.previousElementSibling as HTMLElement | null;
		anchor.remove();
		const paintEvery = () => everyRow?.classList.toggle('picode-wb-dim', !configurationService.getValue<number>(BREAK_AFTER_SETTING));
		paintEvery();
		page.onSettingChange(BREAK_AFTER_SETTING, paintEvery);

		// Quiet hours: a row with its state, then the days and the time range under it.
		const quietControl = page.row({
			icon: Codicon.bellSlash,
			name: localize('picodeWellbeingQuiet', "Quiet hours"),
			description: localize('picodeWellbeingQuietDesc', "Pick the times you'd rather step away. If you message PiCode then, PiCode gives you a gentle reminder. It never stops you."),
			keywords: 'quiet night sleep weekend days hours',
		});
		const quietTag = DOM.append(quietControl, $('span.picode-set-tag'));
		const quietBox = page.block('picode-wb-quiet');
		const daysBox = DOM.append(quietBox, $('.picode-wb-days'));
		daysBox.setAttribute('role', 'group');
		daysBox.setAttribute('aria-label', localize('picodeWellbeingQuietDays', "Days with quiet hours"));
		const narrow = weekdayNames('narrow');
		const long = weekdayNames('long');
		const dayButtons = narrow.map((label, day) => {
			const button = DOM.append(daysBox, $('button.picode-wb-day')) as HTMLButtonElement;
			button.type = 'button';
			button.textContent = label;
			button.title = long[day];
			button.setAttribute('aria-label', long[day]);
			page.register(DOM.addDisposableListener(button, DOM.EventType.CLICK, () => {
				const current = quietHours(configurationService.getValue(QUIET_DAYS_SETTING), undefined, undefined).days;
				void save(QUIET_DAYS_SETTING, toggleQuietDay(current, day));
			}));
			return button;
		});
		const range = DOM.append(quietBox, $('.picode-wb-range'));
		const clockSelect = (key: string, label: string) => {
			const field = DOM.append(range, $('label.picode-wb-field'));
			DOM.append(field, $('span.picode-wb-field-label')).textContent = label;
			const wrap = DOM.append(field, $('.picode-set-select-wrap'));
			const select = DOM.append(wrap, $('select.picode-set-select')) as HTMLSelectElement;
			wrap.appendChild(renderIcon(Codicon.chevronDown));
			for (const value of clockChoices()) {
				const option = DOM.append(select, $('option')) as HTMLOptionElement;
				option.value = value;
				option.textContent = value;
			}
			page.register(DOM.addDisposableListener(select, DOM.EventType.CHANGE, () => void save(key, select.value)));
			return select;
		};
		const startSelect = clockSelect(QUIET_START_SETTING, localize('picodeWellbeingFrom', "From"));
		DOM.append(range, $('span.picode-wb-range-arrow')).appendChild(renderIcon(Codicon.arrowRight));
		const endSelect = clockSelect(QUIET_END_SETTING, localize('picodeWellbeingTo', "To"));
		const paintQuiet = () => {
			const quiet = quietHours(configurationService.getValue(QUIET_DAYS_SETTING), configurationService.getValue(QUIET_START_SETTING), configurationService.getValue(QUIET_END_SETTING));
			dayButtons.forEach((button, day) => {
				const on = quiet.days.includes(day);
				button.classList.toggle('on', on);
				button.setAttribute('aria-pressed', String(on));
			});
			const setClock = (select: HTMLSelectElement, minutes: number) => {
				const value = formatClock(minutes);
				if (![...select.options].some(option => option.value === value)) {
					// A time typed in the settings file that is not on the half hour still shows.
					const option = DOM.append(select, $('option')) as HTMLOptionElement;
					option.value = value;
					option.textContent = value;
				}
				select.value = value;
			};
			setClock(startSelect, quiet.start);
			setClock(endSelect, quiet.end);
			range.classList.toggle('picode-wb-dim', quiet.days.length === 0);
			const off = quiet.days.length === 0;
			const now = !off && isQuietTime(new Date(), quiet);
			quietTag.textContent = off
				? localize('picodeWellbeingQuietOff', "Off")
				: now ? localize('picodeWellbeingQuietNow', "Quiet now") : localize('picodeWellbeingQuietOn', "On");
			quietTag.classList.toggle('ok', !off);
		};
		paintQuiet();
		for (const key of [QUIET_DAYS_SETTING, QUIET_START_SETTING, QUIET_END_SETTING]) {
			page.onSettingChange(key, paintQuiet);
		}

		// ---- Reflection ----
		page.group(localize('picodeWellbeingReflection', "Reflection"));
		let report: ReportView | undefined;
		const viewButton = page.buttonRow(
			{
				icon: Codicon.graph,
				name: localize('picodeWellbeingReport', "Your report"),
				description: localize('picodeWellbeingReportDesc', "Look back at what you used PiCode for and how you worked together. It's made on this computer from your conversations."),
				keywords: 'report summary stats reflection',
			},
			localize('picodeWellbeingView', "View"),
			() => {
				if (report) {
					report.toggle();
				} else {
					report = new ReportView(reportBox, page, commandService, () => quietBox.scrollIntoView({ behavior: 'smooth', block: 'center' }));
				}
				viewButton.querySelector('span:last-child')!.textContent = report.open ? localize('picodeWellbeingHide', "Hide") : localize('picodeWellbeingView', "View");
			},
		);
		const reportBox = page.block('picode-wb-report');
		return page;
	}),
});

/** The report under the Reflection row: a period switch, figures, and where the time went. */
class ReportView {
	open = true;
	private days = 7;
	private loading = 0;
	private readonly body: HTMLElement;

	constructor(
		private readonly box: HTMLElement,
		private readonly page: PicodeSettingsPage,
		private readonly commandService: ICommandService,
		private readonly showQuietHours: () => void,
	) {
		box.classList.add('open');
		const head = DOM.append(box, $('.picode-wb-report-head'));
		DOM.append(head, $('span.picode-wb-report-title')).textContent = localize('picodeWellbeingReportPeriod', "Your time with PiCode");
		const switcher = DOM.append(head, $('.picode-wb-period'));
		switcher.setAttribute('role', 'radiogroup');
		const periods: readonly [number, string][] = [
			[7, localize('picodeWellbeingWeek', "Last 7 days")],
			[30, localize('picodeWellbeingMonth', "Last 30 days")],
		];
		const buttons = periods.map(([days, label]) => {
			const button = DOM.append(switcher, $('button.picode-wb-period-option')) as HTMLButtonElement;
			button.type = 'button';
			button.textContent = label;
			button.setAttribute('role', 'radio');
			page.register(DOM.addDisposableListener(button, DOM.EventType.CLICK, () => {
				this.days = days;
				buttons.forEach((b, i) => b.setAttribute('aria-checked', String(periods[i][0] === days)));
				void this.load();
			}));
			button.setAttribute('aria-checked', String(days === this.days));
			return button;
		});
		this.body = DOM.append(box, $('.picode-wb-report-body'));
		void this.load();
	}

	toggle(): void {
		this.open = !this.open;
		this.box.classList.toggle('open', this.open);
		if (this.open) {
			void this.load();
		}
	}

	private async load(): Promise<void> {
		const ticket = ++this.loading;
		DOM.clearNode(this.body);
		const wait = DOM.append(this.body, $('.picode-wb-report-wait'));
		wait.appendChild(renderIcon(ThemeIcon.modify(Codicon.loading, 'spin')));
		DOM.append(wait, $('span')).textContent = localize('picodeWellbeingReading', "Looking back at your conversations…");
		let report: IWellbeingReport | undefined;
		try {
			report = await this.commandService.executeCommand<IWellbeingReport>(REPORT_COMMAND, this.days);
		} catch {
			report = undefined;
		}
		if (ticket !== this.loading) {
			return;
		}
		DOM.clearNode(this.body);
		if (!report) {
			this.note(Codicon.info, localize('picodeWellbeingUnavailable', "Your report isn't available right now. It appears once PiCode's agent is running."));
			return;
		}
		if (report.sessions === 0) {
			this.note(Codicon.sparkle, localize('picodeWellbeingEmpty', "Nothing to look back on yet. Your report fills in as you chat with PiCode."));
			return;
		}
		this.render(report);
	}

	private note(icon: ThemeIcon, text: string): void {
		const note = DOM.append(this.body, $('.picode-wb-report-note'));
		note.appendChild(renderIcon(icon));
		DOM.append(note, $('span')).textContent = text;
	}

	private render(report: IWellbeingReport): void {
		const tiles = DOM.append(this.body, $('.picode-wb-tiles'));
		const tile = (icon: ThemeIcon, value: string, label: string) => {
			const el = DOM.append(tiles, $('.picode-wb-tile'));
			el.appendChild(renderIcon(icon));
			DOM.append(el, $('.picode-wb-tile-value')).textContent = value;
			DOM.append(el, $('.picode-wb-tile-label')).textContent = label;
		};
		tile(Codicon.commentDiscussion, String(report.sessions), localize('picodeWellbeingConversations', "Conversations"));
		tile(Codicon.watch, wellbeingDuration(report.activeMinutes), localize('picodeWellbeingActiveTime', "Time together"));
		tile(Codicon.send, String(report.messages), localize('picodeWellbeingMessages', "Messages you sent"));
		tile(Codicon.calendar, localize('picodeWellbeingDaysOf', "{0} of {1}", report.activeDays, report.days), localize('picodeWellbeingActiveDays', "Days with PiCode"));

		// Day by day.
		const days = this.section(Codicon.pulse, localize('picodeWellbeingDayByDay', "Day by day"));
		const chart = DOM.append(days, $('.picode-wb-days-chart'));
		chart.classList.toggle('dense', report.byDay.length > 14);
		const peak = Math.max(1, ...report.byDay.map(day => day.minutes));
		const dayFormat = new Intl.DateTimeFormat(language, report.byDay.length > 14 ? { day: 'numeric' } : { weekday: 'short' });
		const fullFormat = new Intl.DateTimeFormat(language, { weekday: 'long', day: 'numeric', month: 'long' });
		report.byDay.forEach((day, index) => {
			const [y, m, d] = day.day.split('-').map(Number);
			const date = new Date(y, m - 1, d);
			const column = DOM.append(chart, $('.picode-wb-day-column'));
			column.title = `${fullFormat.format(date)} · ${wellbeingDuration(day.minutes)}`;
			const bar = DOM.append(DOM.append(column, $('.picode-wb-day-track')), $('.picode-wb-day-bar'));
			bar.style.setProperty('--picode-wb-fill', `${Math.round(day.minutes / peak * 100)}%`);
			bar.style.setProperty('--picode-wb-delay', `${index * 18}ms`);
			bar.classList.toggle('empty', day.minutes === 0);
			const label = DOM.append(column, $('.picode-wb-day-label'));
			label.textContent = report.byDay.length <= 14 || index % 5 === 0 || index === report.byDay.length - 1 ? dayFormat.format(date) : '';
		});

		// When in the day.
		const hours = this.section(Codicon.clock, localize('picodeWellbeingWhen', "When you work"));
		const strip = DOM.append(hours, $('.picode-wb-hours'));
		const hourPeak = Math.max(1, ...report.byHour);
		report.byHour.forEach((minutes, hour) => {
			const cell = DOM.append(strip, $('.picode-wb-hour'));
			cell.style.setProperty('--picode-wb-heat', String(minutes / hourPeak));
			cell.title = `${formatClock(hour * 60)} · ${wellbeingDuration(minutes)}`;
		});
		const scale = DOM.append(hours, $('.picode-wb-hours-scale'));
		for (const hour of [0, 6, 12, 18, 24]) {
			DOM.append(scale, $('span')).textContent = formatClock(hour * 60);
		}
		const busiest = busiestHour(report.byHour);
		const late = lateShare(report.byHour);
		const summary = DOM.append(hours, $('.picode-wb-hours-summary'));
		if (busiest !== undefined) {
			summary.textContent = late > 0
				? localize('picodeWellbeingBusiestLate', "You're most active around {0}. {1}% of your time with PiCode was late at night.", formatClock(busiest * 60), late)
				: localize('picodeWellbeingBusiest', "You're most active around {0}.", formatClock(busiest * 60));
		}
		if (late >= 20) {
			const tip = DOM.append(hours, $('.picode-wb-tip'));
			tip.appendChild(renderIcon(Codicon.lightbulb));
			DOM.append(tip, $('span')).textContent = localize('picodeWellbeingLateTip', "Lots of late nights lately. Quiet hours can help you wind down when the day is done.");
			this.page.button(tip, localize('picodeWellbeingSetQuiet', "Set quiet hours"), () => this.showQuietHours());
		}

		// Where the time went.
		const lists = DOM.append(this.body, $('.picode-wb-lists'));
		this.barList(lists, Codicon.folder, localize('picodeWellbeingProjects', "Projects"),
			report.projects.map(p => ({ label: p.name, value: p.minutes, detail: wellbeingDuration(p.minutes) })));
		this.barList(lists, Codicon.hubot, localize('picodeWellbeingModels', "Models"),
			report.models.map(m => ({ label: m.name, value: m.answers, detail: m.answers === 1 ? localize('picodeWellbeingAnswer', "1 answer") : localize('picodeWellbeingAnswers', "{0} answers", m.answers) })));
		this.barList(lists, Codicon.comment, localize('picodeWellbeingTopics', "What you worked on"),
			report.topics.map(t => ({ label: t.name, value: t.minutes, detail: wellbeingDuration(t.minutes) })));

		const privacy = DOM.append(this.body, $('.picode-wb-privacy'));
		privacy.appendChild(renderIcon(Codicon.lock));
		DOM.append(privacy, $('span')).textContent = localize('picodeWellbeingPrivate', "Only you can see this. It's worked out on this computer and never sent anywhere.");
	}

	private section(icon: ThemeIcon, title: string): HTMLElement {
		const section = DOM.append(this.body, $('.picode-wb-section'));
		const heading = DOM.append(section, $('.picode-wb-section-title'));
		heading.appendChild(renderIcon(icon));
		DOM.append(heading, $('span')).textContent = title;
		return section;
	}

	private barList(parent: HTMLElement, icon: ThemeIcon, title: string, items: readonly { label: string; value: number; detail: string }[]): void {
		if (items.length === 0) {
			return;
		}
		const card = DOM.append(parent, $('.picode-wb-card'));
		const heading = DOM.append(card, $('.picode-wb-section-title'));
		heading.appendChild(renderIcon(icon));
		DOM.append(heading, $('span')).textContent = title;
		const peak = Math.max(1, ...items.map(item => item.value));
		items.forEach((item, index) => {
			const row = DOM.append(card, $('.picode-wb-bar-row'));
			row.title = `${item.label} · ${item.detail}`;
			const text = DOM.append(row, $('.picode-wb-bar-text'));
			DOM.append(text, $('span.picode-wb-bar-label')).textContent = item.label;
			DOM.append(text, $('span.picode-wb-bar-detail')).textContent = item.detail;
			const fill = DOM.append(DOM.append(row, $('.picode-wb-bar-track')), $('.picode-wb-bar-fill'));
			fill.style.setProperty('--picode-wb-fill', `${Math.max(4, Math.round(item.value / peak * 100))}%`);
			fill.style.setProperty('--picode-wb-delay', `${index * 40}ms`);
		});
	}
}
