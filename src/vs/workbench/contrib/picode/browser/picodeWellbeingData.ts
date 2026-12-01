/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The rules behind Settings › Wellbeing, kept apart from the window so they can be tested on their
 * own: when a break reminder is due, whether now falls in the quiet hours, and how a report's
 * minutes read. The window only feeds them the clock and what pi is doing.
 */

export const BREAK_AFTER_SETTING = 'picode.wellbeing.breakReminders.after';
export const BREAK_EVERY_SETTING = 'picode.wellbeing.breakReminders.every';
export const QUIET_DAYS_SETTING = 'picode.wellbeing.quietHours.days';
export const QUIET_START_SETTING = 'picode.wellbeing.quietHours.start';
export const QUIET_END_SETTING = 'picode.wellbeing.quietHours.end';

/** The choices the page offers, in minutes; 0 turns break reminders off. */
export const BREAK_AFTER_CHOICES: readonly number[] = [0, 30, 45, 60, 90, 120];
export const BREAK_EVERY_CHOICES: readonly number[] = [10, 15, 30, 45, 60];
export const SNOOZE_MINUTES = 15;

/** This long without any chat activity is a break: the next activity starts a fresh stretch. */
export const BREAK_GAP_MS = 10 * 60_000;

const MINUTE = 60_000;

// ---- Break reminders --------------------------------------------------------------------------

export interface IBreakSettings {
	/** Minutes of continuous chat use before the first reminder; 0 is off. */
	readonly after: number;
	/** Minutes between reminders once the first one was shown. */
	readonly every: number;
}

/** Reads the two settings, falling back to off and to half an hour for anything unexpected. */
export function breakSettings(after: unknown, every: unknown): IBreakSettings {
	const minutes = (value: unknown, fallback: number) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.round(value) : fallback;
	return { after: minutes(after, 0), every: Math.max(1, minutes(every, 30)) };
}

/** A stretch of chat use: when it began, the last activity in it, and when the next reminder is due. */
export interface IBreakState {
	readonly streakStart?: number;
	readonly lastActivity?: number;
	readonly nextReminderAt?: number;
}

/**
 * Something happened in the chat at `now` (a message sent, pi still at work). A pause of
 * {@link BREAK_GAP_MS} or more since the last activity counts as a break and starts a new stretch.
 */
export function recordActivity(state: IBreakState, now: number, settings: IBreakSettings): IBreakState {
	if (state.lastActivity === undefined || state.streakStart === undefined || now - state.lastActivity >= BREAK_GAP_MS) {
		return { streakStart: now, lastActivity: now, nextReminderAt: settings.after > 0 ? now + settings.after * MINUTE : undefined };
	}
	return { ...state, lastActivity: now };
}

/** The settings changed: the stretch keeps its start, and the first reminder follows the new choice. */
export function applyBreakSettings(state: IBreakState, settings: IBreakSettings): IBreakState {
	if (state.streakStart === undefined) {
		return state;
	}
	return { ...state, nextReminderAt: settings.after > 0 ? state.streakStart + settings.after * MINUTE : undefined };
}

/** A reminder is due when one is set, its time has come and the stretch has not ended in a break. */
export function isBreakDue(state: IBreakState, now: number): boolean {
	return state.nextReminderAt !== undefined && state.lastActivity !== undefined
		&& now >= state.nextReminderAt && now - state.lastActivity < BREAK_GAP_MS;
}

/** A reminder was shown: the next one comes after the chosen interval. */
export function markReminded(state: IBreakState, now: number, settings: IBreakSettings): IBreakState {
	return { ...state, nextReminderAt: settings.after > 0 ? now + settings.every * MINUTE : undefined };
}

/** Snooze: the reminder comes back after `minutes`, whatever the interval is. */
export function snoozeBreak(state: IBreakState, now: number, minutes = SNOOZE_MINUTES): IBreakState {
	return { ...state, nextReminderAt: now + minutes * MINUTE };
}

/** Whole minutes the current stretch has lasted. */
export function streakMinutes(state: IBreakState, now: number): number {
	return state.streakStart === undefined ? 0 : Math.max(0, Math.floor((now - state.streakStart) / MINUTE));
}

// ---- Quiet hours ------------------------------------------------------------------------------

export interface IQuietHours {
	/** The days that have quiet hours, 0 for Sunday to 6 for Saturday. None means off. */
	readonly days: readonly number[];
	/** Minutes since midnight. A start later than the end runs overnight. */
	readonly start: number;
	readonly end: number;
}

/** `"22:30"` as minutes since midnight, or `undefined` when it is not a time. */
export function parseClock(value: unknown): number | undefined {
	const match = typeof value === 'string' ? /^(\d{1,2}):(\d{2})$/.exec(value.trim()) : null;
	if (!match) {
		return undefined;
	}
	const hours = Number(match[1]);
	const minutes = Number(match[2]);
	return hours < 24 && minutes < 60 ? hours * 60 + minutes : undefined;
}

/** Minutes since midnight as `"07:05"`. */
export function formatClock(minutes: number): string {
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`;
}

/** The clock choices of the page: every half hour. */
export function clockChoices(): string[] {
	const choices: string[] = [];
	for (let minutes = 0; minutes < 24 * 60; minutes += 30) {
		choices.push(formatClock(minutes));
	}
	return choices;
}

export function quietHours(days: unknown, start: unknown, end: unknown): IQuietHours {
	const list = Array.isArray(days) ? days.filter((d): d is number => typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6) : [];
	return { days: [...new Set(list)].sort(), start: parseClock(start) ?? 22 * 60, end: parseClock(end) ?? 8 * 60 };
}

/** Adds or removes a day, keeping the list sorted. */
export function toggleQuietDay(days: readonly number[], day: number): number[] {
	return days.includes(day) ? days.filter(d => d !== day) : [...days, day].sort();
}

/**
 * The quiet stretch `date` falls in, as the moment it began, or `undefined` outside quiet hours.
 * An overnight stretch belongs to the day it starts: Friday 22:00–08:00 covers Saturday's early
 * morning even when Saturday has no quiet hours of its own.
 */
export function quietStretchStart(date: Date, quiet: IQuietHours): number | undefined {
	if (quiet.days.length === 0 || quiet.start === quiet.end) {
		return undefined;
	}
	const minutes = date.getHours() * 60 + date.getMinutes();
	const at = (dayOffset: number) => {
		const start = new Date(date);
		start.setDate(start.getDate() + dayOffset);
		start.setHours(Math.floor(quiet.start / 60), quiet.start % 60, 0, 0);
		return start.getTime();
	};
	const today = date.getDay();
	if (quiet.start < quiet.end) {
		return quiet.days.includes(today) && minutes >= quiet.start && minutes < quiet.end ? at(0) : undefined;
	}
	if (quiet.days.includes(today) && minutes >= quiet.start) {
		return at(0);
	}
	const yesterday = (today + 6) % 7;
	if (quiet.days.includes(yesterday) && minutes < quiet.end) {
		return at(-1);
	}
	return undefined;
}

export function isQuietTime(date: Date, quiet: IQuietHours): boolean {
	return quietStretchStart(date, quiet) !== undefined;
}

// ---- Report -----------------------------------------------------------------------------------

/** What the connector's `picode.wellbeing.report` returns (`extensions/picode/src/wellbeing-report.ts`). */
export interface IWellbeingReport {
	readonly days: number;
	readonly sessions: number;
	readonly activeMinutes: number;
	readonly messages: number;
	readonly activeDays: number;
	readonly byDay: readonly { readonly day: string; readonly minutes: number }[];
	readonly byHour: readonly number[];
	readonly models: readonly { readonly name: string; readonly answers: number }[];
	readonly projects: readonly { readonly name: string; readonly minutes: number; readonly sessions: number }[];
	readonly topics: readonly { readonly name: string; readonly minutes: number }[];
}

/** Hours and minutes from minutes: `{ hours: 1, minutes: 5 }`. */
export function splitMinutes(total: number): { readonly hours: number; readonly minutes: number } {
	const whole = Math.max(0, Math.round(total));
	return { hours: Math.floor(whole / 60), minutes: whole % 60 };
}

/** The share of active time spent late (22:00 to 06:00), as a whole percentage. */
export function lateShare(byHour: readonly number[]): number {
	const total = byHour.reduce((sum, value) => sum + value, 0);
	if (total === 0) {
		return 0;
	}
	const late = byHour.reduce((sum, value, hour) => hour >= 22 || hour < 6 ? sum + value : sum, 0);
	return Math.round(late / total * 100);
}

/** The hour of the day with the most active time, or `undefined` with none. */
export function busiestHour(byHour: readonly number[]): number | undefined {
	let best: number | undefined;
	byHour.forEach((value, hour) => {
		if (value > 0 && (best === undefined || value > byHour[best])) {
			best = hour;
		}
	});
	return best;
}
