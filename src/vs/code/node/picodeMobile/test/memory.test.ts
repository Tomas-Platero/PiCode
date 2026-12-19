/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { engramBase, listMemories, memoryOverview, readMemory, type GetJson } from '../memory.js';
import { parseClientMessage } from '../protocol.js';

const row = (id: number, title: string, project: string, updated: string, extra: Record<string, unknown> = {}) => ({ id, title, project, type: 'decision', updated_at: updated, content: `# ${title}\n\n- **why** it matters`, ...extra });

function engine(): { get: GetJson; asked: string[] } {
	const asked: string[] = [];
	const answers: Record<string, unknown> = {
		'/projects': { projects: [{ name: 'small', observation_count: 1 }, { name: 'big', observation_count: 5 }, { name: 'bad', observation_count: -2 }, { name: '', observation_count: 3 }] },
		'/observations?project=big&limit=20': [row(1, 'Old', 'big', '2026-01-01'), row(2, 'New', 'big', '2026-03-01'), { id: 'x', title: 'junk' }, { id: 9, title: '  ' }],
		'/search?q=relay&project=big&limit=20': [row(2, 'New', 'big', '2026-03-01')],
		'/search?q=relay&project=small&limit=20': [row(2, 'New', 'big', '2026-03-01'), row(7, 'Relay notes', 'small', '2026-02-01')],
		'/observations/2': row(2, 'New', 'big', '2026-03-01', { created_at: '2026-02-28', content: 'x'.repeat(25_000) }),
		'/observations/3': 'not a memory',
	};
	return { asked, get: async (path) => { asked.push(path); return answers[path]; } };
}

test('the overview counts the whole store, biggest project first, and skips rows it cannot read', async () => {
	assert.deepEqual(await memoryOverview(engine().get), { state: 'ready', total: 6, projects: [{ name: 'big', memories: 5 }, { name: 'small', memories: 1 }] });
});

test('with the memory engine off the phone is told it is stopped, not that memory is empty', async () => {
	assert.deepEqual(await memoryOverview(async () => undefined), { state: 'stopped' });
	assert.equal(await listMemories(async () => undefined, { project: 'big' }), undefined);
	assert.equal(await listMemories(async () => undefined, { query: 'relay' }), undefined);
	assert.equal(await readMemory(async () => undefined, 1), undefined);
});

test('a project lists newest first and drops rows without an id or title', async () => {
	const items = await listMemories(engine().get, { project: 'big' });
	assert.deepEqual(items?.map((i) => i.id), [2, 1]);
	assert.equal(items?.[0].kind, 'decision');
	assert.equal(items?.[0].preview, 'New why it matters');
});

test('a search without a project looks through the biggest ones and shows each memory once', async () => {
	const { get, asked } = engine();
	const items = await listMemories(get, { query: '  relay  ' });
	assert.deepEqual(items?.map((i) => i.id), [2, 7]);
	assert.ok(asked.includes('/search?q=relay&project=big&limit=20') && asked.includes('/search?q=relay&project=small&limit=20'));
});

test('nothing is listed without a project or a search', async () => {
	assert.deepEqual(await listMemories(engine().get, {}), []);
});

test('a memory opens with its dates and its text, and a very long one is cut', async () => {
	const detail = await readMemory(engine().get, 2);
	assert.equal(detail?.createdAt, '2026-02-28');
	assert.equal(detail?.content.length, 20_000);
	assert.equal(detail?.truncated, true);
	assert.equal(await readMemory(engine().get, 3), undefined);
	assert.equal(await readMemory(engine().get, -1), undefined);
	assert.equal(await readMemory(engine().get, 1.5), undefined);
});

test('the memory engine is only ever asked on this computer, on its own port', () => {
	assert.equal(engramBase({}), 'http://127.0.0.1:7437');
	assert.equal(engramBase({ ENGRAM_PORT: '9000' }), 'http://127.0.0.1:9000');
	assert.equal(engramBase({ ENGRAM_PORT: 'evil.example.com' }), 'http://127.0.0.1:7437');
	assert.equal(engramBase({ ENGRAM_URL: 'http://evil.example.com' }), 'http://127.0.0.1:7437');
});

test('the phone can only read: three questions, checked', () => {
	assert.deepEqual(parseClientMessage({ type: 'get_memory' }), { type: 'get_memory' });
	assert.deepEqual(parseClientMessage({ type: 'list_memories', project: 'big', query: 'x' }), { type: 'list_memories', project: 'big', query: 'x' });
	assert.equal(typeof parseClientMessage({ type: 'list_memories', query: 5 }), 'string');
	assert.equal(typeof parseClientMessage({ type: 'get_memory_item', id: '2' }), 'string');
	assert.equal(typeof parseClientMessage({ type: 'get_memory_item', id: 1.5 }), 'string');
	assert.equal(typeof parseClientMessage({ type: 'delete_memory', id: 1 }), 'string');
});
