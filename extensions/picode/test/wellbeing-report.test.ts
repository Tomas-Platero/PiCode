/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The Wellbeing report is built from pi's transcripts: conversations with a message of yours in
 * the period, active time without the long pauses, the models that answered, the folders worked
 * in and the titles pi gave its conversations. Delegations to other agents are not yours, and
 * nothing outside the period counts.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildWellbeingReport, IDLE_GAP_MS, localDay, parseTranscript, periodStart, readWellbeingReport, type WellbeingFs } from '../src/wellbeing-report.ts';

// Local times, so the tests hold in any time zone.
const NOW = new Date(2026, 11, 1, 18, 0).getTime();
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).toISOString();
const MIN = 60_000;

const user = (time: string) => ({ type: 'message', timestamp: time, message: { role: 'user', content: [] } });
const answer = (time: string, model?: string) => ({ type: 'message', timestamp: time, message: { role: 'assistant', content: [], ...(model ? { model } : {}) } });
const header = (cwd: string, extra: Record<string, unknown> = {}) => ({ type: 'session', timestamp: at(1, 9), cwd, ...extra });

test('active time counts the gaps between entries and leaves the long pauses out', () => {
	const report = buildWellbeingReport([{
		entries: [
			header('D:\\work\\Shop'),
			{ type: 'model_change', timestamp: at(1, 10), provider: 'omni', modelId: 'deepseek/deepseek-v4-flash' },
			user(at(1, 10, 0)),
			answer(at(1, 10, 4)),
			user(at(1, 10, 6)),
			answer(at(1, 10, 9)),
			// An hour away: not counted.
			user(at(1, 11, 9)),
			answer(at(1, 11, 10)),
		],
	}], NOW, 7);
	assert.equal(report.activeMinutes, 10);
	assert.equal(report.messages, 3);
	assert.equal(report.sessions, 1);
	assert.equal(report.byHour[10], 9);
	assert.equal(report.byHour[11], 1);
	assert.equal(IDLE_GAP_MS, 5 * MIN);
});

test('models, projects and topics are ranked, and the model on the answer wins over the last switch', () => {
	const report = buildWellbeingReport([
		{
			entries: [
				header('/home/ana/Shop'),
				{ type: 'model_change', timestamp: at(1, 10), modelId: 'openai/gpt-6.2' },
				{ type: 'session_info', timestamp: at(1, 10), name: 'Fix the checkout' },
				user(at(1, 10, 0)), answer(at(1, 10, 5)), answer(at(1, 10, 9), 'claude-opus-5-5'),
			],
		},
		{
			entries: [
				header('/home/ana/Blog'),
				{ type: 'model_change', timestamp: at(1, 12), modelId: 'openai/gpt-6.2' },
				{ type: 'session_info', timestamp: at(1, 12), name: 'Write a post' },
				user(at(1, 12, 0)), answer(at(1, 12, 2)),
			],
		},
	], NOW, 7);
	assert.deepEqual(report.models, [{ name: 'gpt-6.2', answers: 2 }, { name: 'claude-opus-5-5', answers: 1 }]);
	assert.deepEqual(report.projects, [{ name: 'Shop', minutes: 9, sessions: 1 }, { name: 'Blog', minutes: 2, sessions: 1 }]);
	assert.deepEqual(report.topics, [{ name: 'Fix the checkout', minutes: 9 }, { name: 'Write a post', minutes: 2 }]);
});

test('delegations, conversations without a message of yours and anything before the period are left out', () => {
	const report = buildWellbeingReport([
		{ entries: [header('/w/A', { parentSession: 'x' }), user(at(1, 10)), answer(at(1, 10, 3))] },
		{ entries: [header('/w/B'), answer(at(1, 10)), answer(at(1, 10, 3))] },
		{ entries: [header('/w/C'), user(at(20, 10)), answer(at(20, 10, 3))].map(e => ({ ...e, timestamp: new Date(2026, 9, 20, 10).toISOString() })) },
	], NOW, 7);
	assert.equal(report.sessions, 0);
	assert.equal(report.activeMinutes, 0);
	assert.deepEqual(report.projects, []);
});

test('the period has one day per day, oldest first, ending today', () => {
	const nov28 = (minute: number) => new Date(2026, 10, 28, 9, minute).toISOString();
	const report = buildWellbeingReport([{ entries: [header('/w/A'), user(nov28(0)), answer(nov28(4)), user(at(1, 9)), answer(at(1, 9, 2))] }], NOW, 7);
	assert.equal(report.byDay.length, 7);
	assert.equal(report.byDay[0].day, '2026-11-25');
	assert.equal(report.byDay[6].day, localDay(NOW));
	assert.equal(report.byDay.find(d => d.day === '2026-11-28')?.minutes, 4);
	assert.equal(report.activeDays, 2);
	assert.equal(periodStart(NOW, 1), new Date(2026, 11, 1).getTime());
});

test('a broken line is skipped, and only transcripts changed in the period are opened', async () => {
	assert.equal(parseTranscript('{"type":"a"}\n{not json\n\n{"type":"b"}').length, 2);
	const opened: string[] = [];
	const io: WellbeingFs = {
		readdir: async dir => dir.endsWith('sessions') ? ['--w-A--'] : ['new.jsonl', 'old.jsonl', 'notes.txt'],
		mtime: async file => file.endsWith('old.jsonl') ? new Date(2026, 0, 1).getTime() : NOW,
		readFile: async file => {
			opened.push(file.split(/[\\/]/).pop()!);
			return [header('/w/A'), user(at(1, 10)), answer(at(1, 10, 2))].map(e => JSON.stringify(e)).join('\n');
		},
	};
	const report = await readWellbeingReport('/profile/sessions', 7, NOW, io);
	assert.deepEqual(opened, ['new.jsonl']);
	assert.equal(report.sessions, 1);
	assert.equal(report.activeMinutes, 2);
});
