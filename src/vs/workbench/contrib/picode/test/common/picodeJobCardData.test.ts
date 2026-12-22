/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The background job card's data: what a live block names, how the connector's row is read, and
 * when the card is still live.
 */

import assert from 'assert';
import { test } from 'node:test';
import { jobCardElapsed, jobCardIsLive, parseJobCardRef, parseJobCardRow } from '../../common/picodeJobCardData.js';

test('a live job block names its chat and job, and the old finished line is not one', () => {
	assert.deepEqual(parseJobCardRef(JSON.stringify({
		chat: 'pi:/chat-1',
		key: 'C:/tmp/job-1.log',
		label: 'npm update in-range deps',
		command: 'npm update',
		output: 'C:/tmp/job-1.log',
		startedAt: 5_000,
	})), {
		chat: 'pi:/chat-1',
		key: 'C:/tmp/job-1.log',
		label: 'npm update in-range deps',
		command: 'npm update',
		output: 'C:/tmp/job-1.log',
		startedAt: 5_000,
	});
	assert.equal(parseJobCardRef(JSON.stringify({ label: 'UI job', outcome: 'finished', output: 'C:/tmp/job-1.log' })), undefined);
	assert.equal(parseJobCardRef('{"chat":"pi:/c"}'), undefined);
	assert.equal(parseJobCardRef('not json'), undefined);
});

test('a job row is read only when it carries a real outcome', () => {
	assert.deepEqual(parseJobCardRow({
		outcome: 'running',
		label: 'npm update in-range deps',
		command: 'npm update',
		output: 'C:/tmp/job-1.log',
		startedAt: 1_000,
		tail: 'added 12 packages',
	}), {
		outcome: 'running',
		label: 'npm update in-range deps',
		command: 'npm update',
		output: 'C:/tmp/job-1.log',
		startedAt: 1_000,
		tail: 'added 12 packages',
	});
	assert.equal(parseJobCardRow({ outcome: 'done' }), undefined);
	assert.equal(parseJobCardRow(undefined), undefined);
	assert.equal(parseJobCardRow('job'), undefined);
});

test('the elapsed time stops at the end and never goes backwards', () => {
	const running = { outcome: 'running' as const, startedAt: 1_000 };
	assert.equal(jobCardElapsed(running, 5_500), 4_500);
	assert.equal(jobCardElapsed({ ...running, outcome: 'finished', endedAt: 9_000 }, 50_000), 8_000);
	assert.equal(jobCardElapsed({ outcome: 'running' }, 50_000), undefined);
	assert.equal(jobCardElapsed({ outcome: 'finished', startedAt: 2_000, endedAt: 1_000 }, 2_000), 0);
});

test('the card is live while the job runs, or while it waits for its first answer within the grace', () => {
	assert.equal(jobCardIsLive({ outcome: 'running', startedAt: 1 }, 500, 1_000), true);
	assert.equal(jobCardIsLive({ outcome: 'finished', startedAt: 1, endedAt: 2 }, 10, 1_000), false);
	assert.equal(jobCardIsLive(undefined, 500, 1_000), true);
	assert.equal(jobCardIsLive(undefined, 2_000, 1_000), false);
});
