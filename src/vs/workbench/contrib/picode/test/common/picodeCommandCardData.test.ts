/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The live shell command card's data: what its block names, how the row is read, its clock and the
 * plain output it draws.
 */

import assert from 'assert';
import { test } from 'node:test';
import { commandCardElapsed, commandCardIsLive, parseCommandCardRef, parseCommandCardRow, plainCommandOutput } from '../../common/picodeCommandCardData.js';

test('a command block names its chat, call and command', () => {
	assert.deepEqual(parseCommandCardRef(JSON.stringify({
		chat: 'pi:/chat-1',
		id: 'call-7',
		command: 'npm test',
		startedAt: 1_000,
	})), {
		chat: 'pi:/chat-1',
		id: 'call-7',
		command: 'npm test',
		startedAt: 1_000,
	});
	assert.equal(parseCommandCardRef(JSON.stringify({ label: 'UI job', outcome: 'finished' })), undefined);
	assert.equal(parseCommandCardRef('not json'), undefined);
});

test('a command row is read only with a real outcome', () => {
	assert.deepEqual(parseCommandCardRow({
		outcome: 'running',
		command: 'npm test',
		output: 'running 3 tests\n',
		startedAt: 1_000,
	}), {
		outcome: 'running',
		command: 'npm test',
		output: 'running 3 tests\n',
		startedAt: 1_000,
	});
	assert.equal(parseCommandCardRow({ outcome: 'done' }), undefined);
	assert.equal(parseCommandCardRow(undefined), undefined);
});

test('the clock stops at the end and never goes backwards', () => {
	const running = { outcome: 'running' as const, startedAt: 1_000 };
	assert.equal(commandCardElapsed(running, 2_500), 1_500);
	assert.equal(commandCardElapsed({ ...running, outcome: 'finished', endedAt: 4_000 }, 50_000), 3_000);
	assert.equal(commandCardElapsed({ outcome: 'running' }, 50_000), undefined);
	assert.equal(commandCardElapsed({ outcome: 'finished', startedAt: 2_000, endedAt: 1_000 }, 2_000), 0);
});

test('the card is live while the command runs, or shortly after it started', () => {
	assert.equal(commandCardIsLive({ outcome: 'running', startedAt: 1 }, 500, 1_000), true);
	assert.equal(commandCardIsLive({ outcome: 'finished', startedAt: 1, endedAt: 2 }, 10, 1_000), false);
	assert.equal(commandCardIsLive(undefined, 500, 1_000), true);
	assert.equal(commandCardIsLive(undefined, 2_000, 1_000), false);
});

test('the output drops terminal colours and turns carriage returns into line breaks', () => {
	assert.equal(plainCommandOutput('\u001b[32mok\u001b[39m\r\nfail\r'), 'ok\nfail\n');
});
