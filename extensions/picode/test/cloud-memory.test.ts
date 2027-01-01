/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** Memory everywhere, between computers that share a cloud that lives in this file. */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { openBundle, packBundle, partsBody } from '../src/cloud-bundle.ts';
import { syncMemoryOnce, type MemoryCloud } from '../src/cloud-memory.ts';

class FakeCloud implements MemoryCloud {
	now = 1_000_000;
	room = Infinity;
	reads = 0;
	failOnRemove = false;
	private next = 0;
	readonly stored = new Map<string, { ref: string; created: number; body: string }[]>();

	async list(resource: string) { return [...this.stored.get(resource) ?? []]; }
	async read(resource: string, ref: string) {
		this.reads++;
		const entry = this.stored.get(resource)?.find(item => item.ref === ref);
		if (!entry) {
			throw Object.assign(new Error('gone'), { status: 404 });
		}
		return entry.body;
	}
	async send(resource: string, body: string) {
		if (body.length > Math.min(this.room, 1_000_000)) {
			throw Object.assign(new Error('no room'), { status: 413 });
		}
		const ref = `r${++this.next}`;
		this.stored.set(resource, [{ ref, created: this.now, body }, ...this.stored.get(resource) ?? []]);
		return ref;
	}
	async remove(resource: string, ref: string) {
		if (this.failOnRemove) {
			throw new Error('offline');
		}
		this.stored.set(resource, (this.stored.get(resource) ?? []).filter(entry => entry.ref !== ref));
	}
}

/** A computer whose memory is a set of notes, merged as the real engine does. */
function computer(cloud: FakeCloud, ...notes: string[]) {
	const memory = new Set(notes);
	const state = new Map<string, string>();
	const logged: string[] = [];
	let exports = 0;
	return {
		memory, logged,
		sync: () => syncMemoryOnce(cloud, {
			export: async () => JSON.stringify({ exported_at: `moment ${++exports}`, observations: [...memory].sort().map(text => ({ sync_id: text })) }).replace('":"moment', '": "moment'),
			import: async content => { for (const { sync_id } of JSON.parse(content).observations) { memory.add(sync_id); } },
		}, { get: key => state.get(key), update: async (key, value) => { state.set(key, value); } }, line => logged.push(line)),
	};
}

/** Does not compress: this many bytes weigh about 1.33 times as much once packed twice in base64. */
const note = (bytes: number) => randomBytes(bytes).toString('base64');

test('a memory of more than 3 MB reaches the other computer whole', async () => {
	const cloud = new FakeCloud();
	const big = note(4_000_000);
	const first = computer(cloud, big, 'a');
	const second = computer(cloud, 'b');
	assert.equal(await first.sync(), 'done');
	assert.ok(cloud.stored.size > 4, 'it went in parts');
	assert.equal(await second.sync(), 'done');
	assert.deepEqual(second.memory, new Set([big, 'a', 'b']));
	assert.equal(await first.sync(), 'done');
	assert.deepEqual(first.memory, second.memory);
});

test('with nothing new, nothing is downloaded or sent again', async () => {
	const cloud = new FakeCloud();
	const one = computer(cloud, 'a');
	await one.sync();
	const before = JSON.stringify([...cloud.stored]);
	cloud.reads = 0;
	assert.equal(await one.sync(), 'done');
	assert.equal(cloud.reads, 0);
	assert.equal(JSON.stringify([...cloud.stored]), before);
});

test('a memory past the limit, or an account without room, is said and changes nothing here', async () => {
	const cloud = new FakeCloud();
	const huge = computer(cloud, note(9_000_000));
	assert.equal(await huge.sync(), 'too-big');
	assert.equal(cloud.stored.size, 0);

	cloud.room = 10;
	const full = computer(cloud, 'a');
	assert.equal(await full.sync(), 'too-big');
	cloud.room = Infinity;
	assert.equal(await full.sync(), 'done', 'it is sent as soon as there is room');
	assert.equal(cloud.stored.size, 1);
});

test('a memory nobody could unpack again is not sent', async () => {
	const cloud = new FakeCloud();
	assert.equal(await computer(cloud, 'x'.repeat(41 * 1024 * 1024)).sync(), 'too-big');
	assert.equal(cloud.stored.size, 0);
});

test('only the last two memories keep their parts, and uploads under way are left alone', async () => {
	const cloud = new FakeCloud();
	const one = computer(cloud, note(1_500_000));
	for (let round = 0; round < 4; round++) {
		one.memory.add(`note ${round}`);
		await one.sync();
		cloud.now += 1800;
	}
	assert.equal(cloud.stored.get('picodeMemory-1')?.length, 2);

	// However long it has been under way: its computer may have slept in the middle.
	const underWay = await cloud.send('picodeMemory-1', 'another computer, half way');
	for (const last of ['x', 'y', 'z']) {
		cloud.now += 7200;
		one.memory.add(last);
		await one.sync();
	}
	assert.ok(cloud.stored.get('picodeMemory-1')?.some(entry => entry.ref === underWay));
	const list = cloud.stored.get('picodeMemory')![0].body;
	assert.ok(JSON.parse(list).parts.every((part: { resource: string; ref: string }) => cloud.stored.get(part.resource)?.some(entry => entry.ref === part.ref)));
});

test('failing to clear old parts does not undo a memory already sent', async () => {
	const cloud = new FakeCloud();
	const one = computer(cloud, note(1_500_000));
	for (let round = 0; round < 3; round++) {
		one.memory.add(`note ${round}`);
		cloud.failOnRemove = round === 2;
		assert.equal(await one.sync(), 'done');
		cloud.now += 1800;
	}
	assert.equal(one.logged.length, 1);
});

test('a memory with a part missing does not stop the sync for ever', async () => {
	const cloud = new FakeCloud();
	await cloud.send('picodeMemory', partsBody([{ resource: 'picodeMemory-1', ref: 'gone' }]));
	const one = computer(cloud, 'a');
	assert.equal(await one.sync(), 'done');
	const other = computer(cloud);
	await other.sync();
	assert.deepEqual(other.memory, new Set(['a']));
});

test('a memory that shrinks leaves none of its old parts behind', async () => {
	const cloud = new FakeCloud();
	const one = computer(cloud, note(3_000_000));
	await one.sync();
	assert.ok(cloud.stored.has('picodeMemory-4'));
	one.memory.clear();
	one.memory.add(note(1_500_000));
	// Another computer's import would bring it back, so the cloud's copy is taken as unreadable.
	const read = cloud.read.bind(cloud);
	for (let round = 0; round < 3; round++) {
		cloud.now += 1800;
		one.memory.add(`note ${round}`);
		cloud.read = async (resource, ref) => resource === 'picodeMemory' ? read(resource, ref) : Promise.reject(Object.assign(new Error('gone'), { status: 404 }));
		await one.sync();
	}
	assert.equal(cloud.stored.get('picodeMemory-4')?.length, 0);
});

test('what another computer wrote over is sent again, once', async () => {
	const cloud = new FakeCloud();
	const one = computer(cloud, 'a', 'b');
	await one.sync();
	// It never saw ours: both were sending at the same time.
	const other = { export: JSON.stringify({ observations: [{ sync_id: 'a' }] }) };
	cloud.now += 60;
	await cloud.send('picodeMemory', packBundle('memory', other));
	cloud.now += 60;
	await one.sync();
	const latest = () => JSON.stringify(openBundle('memory', cloud.stored.get('picodeMemory')![0].body));
	assert.ok(latest().includes('\\"b\\"'), latest());

	cloud.now += 60;
	await cloud.send('picodeMemory', packBundle('memory', other));
	const count = cloud.stored.get('picodeMemory')!.length;
	await one.sync();
	assert.equal(cloud.stored.get('picodeMemory')!.length, count, 'two computers that never agree do not go on for ever');
});

test('when the cloud cannot be reached, nothing is sent over what it holds', async () => {
	const cloud = new FakeCloud();
	await cloud.send('picodeMemory', packBundle('memory', { export: '{"observations":[{"sync_id":"theirs"}]}' }));
	cloud.read = async () => { throw Object.assign(new Error('offline'), { status: 503 }); };
	await assert.rejects(computer(cloud, 'mine').sync());
	assert.equal(cloud.stored.get('picodeMemory')?.length, 1);
	assert.ok(openBundle('memory', cloud.stored.get('picodeMemory')![0].body));
});
