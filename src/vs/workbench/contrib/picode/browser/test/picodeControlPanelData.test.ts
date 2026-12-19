/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * How the control panel decides the robot's mood and says its numbers.
 */

import assert from 'assert';
import { test } from 'node:test';
import { filterRows, sortRows, type IPanelRow, formatBytes, formatTokens, moodOf, planWindowOf, pushHistory, resetsIn, ringDash, shares, sparklinePoints, type IPanelProcess, type IPanelStatus } from '../picodeControlPanelData.js';

const proc = (kind: IPanelProcess['kind'], pid = 1): IPanelProcess => ({ pid, kind, label: kind, cpu: 1, memory: 1, stoppable: true });
const NOW = 1_000_000_000_000;
const plan = (percent: number, resetAt: number | null = NOW + 80 * 60_000): IPanelStatus => ({ subscriptions: [{ meter: 'm', current: true, windows: [{ label: '5 hours', usedPercent: percent, resetAt }] }] });

test('the robot rests when nothing runs, works when something does', () => {
	assert.strictEqual(moodOf(undefined, [], NOW).kind, 'resting');
	assert.deepStrictEqual(moodOf(undefined, [proc('editor'), proc('terminal')], NOW), { kind: 'resting', running: 1 });
	assert.deepStrictEqual(moodOf(undefined, [proc('editor'), proc('agent'), proc('memory')], NOW), { kind: 'busy', running: 2 });
});

test('a nearly full plan alarms the robot and says when it resets', () => {
	assert.deepStrictEqual(moodOf(plan(82), [proc('agent')], NOW), { kind: 'alert', running: 1, percent: 82, resets: '1 h 20 min' });
	assert.strictEqual(moodOf(plan(79), [proc('agent')], NOW).kind, 'busy');
});

test('the tightest window of the plan in use leads', () => {
	const status: IPanelStatus = { subscriptions: [
		{ meter: 'other', windows: [{ label: 'weekly', usedPercent: 99, resetAt: null }] },
		{ meter: 'mine', current: true, windows: [{ label: '5 hours', usedPercent: 40, resetAt: null }, { label: 'weekly', usedPercent: 70, resetAt: null }] },
	] };
	assert.deepStrictEqual(planWindowOf(status), { label: 'weekly', percent: 70, resetAt: null });
	assert.strictEqual(planWindowOf({}), undefined);
});

test('times and sizes are said the short way', () => {
	assert.strictEqual(resetsIn(NOW + 30_000, NOW), 'under a minute');
	assert.strictEqual(resetsIn(NOW + 45 * 60_000, NOW), '45 min');
	assert.strictEqual(resetsIn(NOW + 3 * 3600_000, NOW), '3 h');
	assert.strictEqual(resetsIn(NOW + 3 * 86_400_000, NOW), '3 days');
	assert.strictEqual(formatBytes(310 * 1024 * 1024), '310 MB');
	assert.strictEqual(formatBytes(1.5 * 1024 ** 3), '1.5 GB');
	assert.strictEqual(formatTokens(950), '950');
	assert.strictEqual(formatTokens(12_345), '12K');
	assert.strictEqual(formatTokens(1_400_000), '1.40M');
});

test('chart helpers: line, ring, shares and history', () => {
	assert.strictEqual(sparklinePoints([5], 100, 20), '');
	assert.strictEqual(sparklinePoints([0, 10], 100, 20), '0.0,20.0 100.0,0.0');
	assert.strictEqual(sparklinePoints([0, 5], 100, 20, 10), '0.0,20.0 100.0,10.0');
	const half = ringDash(50, 10);
	assert.ok(Math.abs(half.dash * 2 - half.circumference) < 1e-9);
	assert.ok(Math.abs(ringDash(250, 10).dash - ringDash(100, 10).circumference) < 1e-9);
	assert.deepStrictEqual(shares([1, 1, 2]), [25, 25, 50]);
	assert.deepStrictEqual(shares([0, 0]), [0, 0]);
	const history = [1, 2, 3];
	for (let i = 0; i < 100; i++) { pushHistory(history, i); }
	assert.strictEqual(history.length, 60);
	assert.strictEqual(history.at(-1), 99);
});

const R = (name: string, over: Partial<IPanelRow> = {}): IPanelRow => ({ key: name, kind: 'agent', name, type: 'Agent', ...over });

test('rows are filtered by group and by what is typed', () => {
	const rows = [R('Window', { pid: 1, kind: 'editor', type: 'Editor' }), R('Supabase', { kind: 'mcp', type: 'Tool' }), R('pi-web-access', { kind: 'plugin', type: 'Plugin', detail: '0.49.0' }), R('Git', { kind: 'extension', type: 'Extension' })];
	assert.deepStrictEqual(filterRows(rows, 'all', '').length, 4);
	assert.deepStrictEqual(filterRows(rows, 'running', '').map(r => r.name), ['Window']);
	assert.deepStrictEqual(filterRows(rows, 'tools', '').map(r => r.name), ['Supabase']);
	assert.deepStrictEqual(filterRows(rows, 'all', ' 0.49 ').map(r => r.name), ['pi-web-access']);
	assert.deepStrictEqual(filterRows(rows, 'plugins', 'zzz'), []);
});

test('rows sort either way and rows without the number always go last', () => {
	const rows = [R('b', { memory: 5 }), R('a', { memory: 9 }), R('none'), R('c', { memory: 1 })];
	assert.deepStrictEqual(sortRows(rows, 'memory', 'desc').map(r => r.name), ['a', 'b', 'c', 'none']);
	assert.deepStrictEqual(sortRows(rows, 'memory', 'asc').map(r => r.name), ['c', 'b', 'a', 'none']);
	assert.deepStrictEqual(sortRows(rows, 'name', 'desc').map(r => r.name), ['none', 'c', 'b', 'a']);
});
