/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Settings › Wellbeing, run on its own: a break reminder comes after the chosen stretch of chat
 * use, then at the chosen interval, a snooze puts it off, and ten quiet minutes start a fresh
 * stretch. Quiet hours match the chosen days, also overnight. The report reads in hours and minutes.
 */

import assert from 'assert';
import { test } from 'node:test';
import {
	applyBreakSettings, BREAK_GAP_MS, breakSettings, busiestHour, clockChoices, formatClock, isBreakDue, isQuietTime, lateShare,
	markReminded, parseClock, quietHours, quietStretchStart, recordActivity, snoozeBreak, splitMinutes, streakMinutes, toggleQuietDay,
} from '../picodeWellbeingData.js';

const MIN = 60_000;
const T0 = new Date(2026, 11, 1, 9, 0).getTime();

test('a reminder is due after the chosen stretch, then at the chosen interval', () => {
	const settings = breakSettings(60, 30);
	let state = recordActivity({}, T0, settings);
	assert.strictEqual(state.nextReminderAt, T0 + 60 * MIN);
	// Steady use, one activity every four minutes.
	for (let t = T0; t < T0 + 60 * MIN; t += 4 * MIN) {
		state = recordActivity(state, t, settings);
		assert.strictEqual(isBreakDue(state, t), false);
	}
	state = recordActivity(state, T0 + 60 * MIN, settings);
	assert.strictEqual(isBreakDue(state, T0 + 60 * MIN), true);
	assert.strictEqual(streakMinutes(state, T0 + 60 * MIN), 60);
	state = markReminded(state, T0 + 60 * MIN, settings);
	assert.strictEqual(isBreakDue(state, T0 + 61 * MIN), false);
	assert.strictEqual(state.nextReminderAt, T0 + 90 * MIN);
});

test('ten quiet minutes are a break: the next activity starts a fresh stretch', () => {
	const settings = breakSettings(30, 15);
	let state = recordActivity({}, T0, settings);
	state = recordActivity(state, T0 + 25 * MIN, settings);
	assert.strictEqual(isBreakDue(state, T0 + 25 * MIN + BREAK_GAP_MS), false, 'no reminder once a break has started');
	state = recordActivity(state, T0 + 25 * MIN + BREAK_GAP_MS, settings);
	assert.strictEqual(state.streakStart, T0 + 25 * MIN + BREAK_GAP_MS);
	assert.strictEqual(state.nextReminderAt, T0 + 55 * MIN + BREAK_GAP_MS);
});

test('snooze puts the reminder off; off means no reminder; a new choice applies to the current stretch', () => {
	const on = breakSettings(30, 15);
	let state = recordActivity({}, T0, on);
	state = snoozeBreak(state, T0 + 30 * MIN);
	assert.strictEqual(state.nextReminderAt, T0 + 45 * MIN);

	const off = breakSettings(0, 15);
	assert.strictEqual(recordActivity({}, T0, off).nextReminderAt, undefined);
	assert.strictEqual(applyBreakSettings(state, off).nextReminderAt, undefined);
	assert.strictEqual(applyBreakSettings(state, breakSettings(90, 15)).nextReminderAt, T0 + 90 * MIN);
	assert.deepStrictEqual(breakSettings('soon', -3), { after: 0, every: 30 }, 'unexpected values fall back');
});

test('quiet hours match the chosen days, and an overnight stretch belongs to the day it starts', () => {
	// Monday to Friday, 22:00 to 07:00. 2026-12-04 is a Friday.
	const quiet = quietHours([1, 2, 3, 4, 5], '22:00', '07:00');
	assert.strictEqual(isQuietTime(new Date(2026, 11, 4, 23, 30), quiet), true, 'Friday night');
	assert.strictEqual(isQuietTime(new Date(2026, 11, 5, 6, 59), quiet), true, 'early Saturday, still Friday\'s night');
	assert.strictEqual(isQuietTime(new Date(2026, 11, 5, 7, 0), quiet), false, 'the stretch ends at 07:00');
	assert.strictEqual(isQuietTime(new Date(2026, 11, 5, 23, 0), quiet), false, 'Saturday has none');
	assert.strictEqual(isQuietTime(new Date(2026, 11, 7, 3, 0), quiet), false, 'early Monday: Sunday has none');
	assert.strictEqual(isQuietTime(new Date(2026, 11, 7, 12, 0), quiet), false, 'daytime');
	assert.strictEqual(quietStretchStart(new Date(2026, 11, 5, 2, 0), quiet), new Date(2026, 11, 4, 22, 0).getTime());

	// A daytime stretch, and no days at all.
	const lunch = quietHours([0, 6], '13:00', '14:30');
	assert.strictEqual(isQuietTime(new Date(2026, 11, 6, 14, 0), lunch), true);
	assert.strictEqual(isQuietTime(new Date(2026, 11, 6, 14, 30), lunch), false);
	assert.strictEqual(isQuietTime(new Date(2026, 11, 4, 13, 30), lunch), false);
	assert.strictEqual(isQuietTime(new Date(2026, 11, 4, 23, 0), quietHours([], '22:00', '07:00')), false);
});

test('clock values read and write, and the day list stays clean', () => {
	assert.strictEqual(parseClock('7:05'), 425);
	assert.strictEqual(parseClock('24:00'), undefined);
	assert.strictEqual(parseClock(3), undefined);
	assert.strictEqual(formatClock(425), '07:05');
	assert.strictEqual(clockChoices().length, 48);
	assert.deepStrictEqual(quietHours([5, 1, 1, 9, 'x'], 'late', undefined), { days: [1, 5], start: 22 * 60, end: 8 * 60 });
	assert.deepStrictEqual(toggleQuietDay([1, 5], 3), [1, 3, 5]);
	assert.deepStrictEqual(toggleQuietDay([1, 3, 5], 3), [1, 5]);
});

test('the report reads in hours and minutes, with its busiest and late hours', () => {
	assert.deepStrictEqual(splitMinutes(125), { hours: 2, minutes: 5 });
	const byHour = new Array<number>(24).fill(0);
	byHour[10] = 60;
	byHour[23] = 20;
	byHour[1] = 20;
	assert.strictEqual(lateShare(byHour), 40);
	assert.strictEqual(busiestHour(byHour), 10);
	assert.strictEqual(busiestHour(new Array<number>(24).fill(0)), undefined);
	assert.strictEqual(lateShare([]), 0);
});
