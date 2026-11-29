/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Messages sent later and automations, run on their own: when one is due, what happens after it
 * runs (gone, or its next time), missed runs while PiCode was closed, the quick times offered, and
 * what pi may ask for when it schedules a message.
 */

import assert from 'assert';
import { test } from 'node:test';
import { afterRun, dueMessages, MIN_REPEAT_MS, quickTimes, readScheduleRequest, readStoredMessages, type IScheduledMessage } from '../picodeScheduleData.js';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const base: IScheduledMessage = { id: 'a', prompt: 'Check the build', at: 1_000_000, target: { kind: 'new' }, createdAt: 0 };

test('a message is due once its time has come, and paused automations never are', () => {
	assert.deepStrictEqual(dueMessages([base], base.at - 1).map(m => m.id), []);
	assert.deepStrictEqual(dueMessages([base], base.at).map(m => m.id), ['a']);
	assert.deepStrictEqual(dueMessages([{ ...base, paused: true }], base.at + 1), []);
});

test('a one-time message is gone after it runs', () => {
	assert.strictEqual(afterRun(base, base.at + 5), undefined);
});

test('an automation moves to its next time, skipping the runs it missed', () => {
	const daily = { ...base, repeatMs: DAY };
	assert.strictEqual(afterRun(daily, base.at + 10)?.at, base.at + DAY);
	// Closed for three days: it runs once now and goes on from the next slot, not three times.
	assert.strictEqual(afterRun(daily, base.at + 3 * DAY + 10)?.at, base.at + 4 * DAY);
});

test('an automation stops after its end', () => {
	const weekOnly = { ...base, repeatMs: DAY, endsAt: base.at + DAY + 1 };
	assert.strictEqual(afterRun(weekOnly, base.at)?.at, base.at + DAY);
	assert.strictEqual(afterRun({ ...weekOnly, at: base.at + DAY }, base.at + DAY), undefined);
});

test('the quick times are in ten minutes, in an hour and tomorrow at nine', () => {
	const now = new Date(2026, 10, 28, 17, 42).getTime();
	const [ten, hour, tomorrow] = quickTimes(now);
	assert.strictEqual(ten.at, now + 10 * MIN);
	assert.strictEqual(hour.at, now + HOUR);
	assert.strictEqual(new Date(tomorrow.at).getDate(), 29);
	assert.strictEqual(new Date(tomorrow.at).getHours(), 9);
	assert.strictEqual(new Date(tomorrow.at).getMinutes(), 0);
});

test('what pi asks for is checked: a message, a time in the future, a sensible repeat', () => {
	const now = 1_000_000;
	assert.deepStrictEqual(readScheduleRequest({ message: ' Check the build ', inMinutes: 10 }, now), { prompt: 'Check the build', at: now + 10 * MIN });
	assert.deepStrictEqual(readScheduleRequest({ message: 'Daily report', inMinutes: 1, repeatEveryMinutes: 1440, newChat: true }, now), { prompt: 'Daily report', at: now + MIN, repeatMs: DAY, newChat: true });
	assert.strictEqual(typeof readScheduleRequest({ message: '', inMinutes: 5 }, now), 'string');
	assert.strictEqual(typeof readScheduleRequest({ message: 'x' }, now), 'string', 'a time is needed');
	assert.strictEqual(typeof readScheduleRequest({ message: 'x', inMinutes: -3 }, now), 'string');
	assert.strictEqual(typeof readScheduleRequest({ message: 'x', inMinutes: 5, repeatEveryMinutes: 1 }, now), 'string', `repeats are at least ${MIN_REPEAT_MS / MIN} minutes apart`);
	const at = new Date(now + 2 * HOUR).toISOString();
	assert.deepStrictEqual(readScheduleRequest({ message: 'x', at }, now), { prompt: 'x', at: now + 2 * HOUR });
});

test('stored messages that are not well formed are dropped', () => {
	assert.deepStrictEqual(readStoredMessages('not json'), []);
	assert.deepStrictEqual(readStoredMessages(JSON.stringify([base, { id: 3 }, null])), [base]);
});
