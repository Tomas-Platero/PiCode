/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/**
 * The time machine, run on its own against real folders in the temporary directory.
 */

import assert from 'assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { TimeMachine, type TimeMachineOptions } from '../src/turn-snapshots.ts';

/** Stands in for ripgrep: every file under the root, minus what `.gitignore` names line by line. */
async function listFiles(root: string): Promise<string[]> {
	const ignoreFile = path.join(root, '.gitignore');
	const ignored = fs.existsSync(ignoreFile) ? fs.readFileSync(ignoreFile, 'utf8').split('\n').filter(Boolean) : [];
	const files: string[] = [];
	const walk = (relative: string): void => {
		for (const entry of fs.readdirSync(path.join(root, relative), { withFileTypes: true })) {
			const child = relative ? `${relative}/${entry.name}` : entry.name;
			if (ignored.includes(child)) {
				continue;
			}
			if (entry.isDirectory()) {
				walk(child);
			} else {
				files.push(child);
			}
		}
	};
	walk('');
	return files;
}

function setup(options: Partial<TimeMachineOptions> = {}) {
	const base = fs.mkdtempSync(path.join(os.tmpdir(), 'picode-tm-'));
	const root = path.join(base, 'project');
	const store = path.join(base, 'store');
	fs.mkdirSync(root);
	const write = (name: string, content: string | Buffer) => {
		const file = path.join(root, name);
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(file, content);
	};
	const read = (name: string) => fs.existsSync(path.join(root, name)) ? fs.readFileSync(path.join(root, name), 'utf8') : undefined;
	const remove = (name: string) => fs.rmSync(path.join(root, name), { recursive: true, force: true });
	const machine = new TimeMachine({ storeDir: store, listFiles, ...options });
	return { base, root, store, machine, write, read, remove };
}

async function runTurn(machine: TimeMachine, root: string, label: string, work: () => void, end: Parameters<NonNullable<Awaited<ReturnType<TimeMachine['begin']>>>['end']>[0] = {}) {
	const turn = await machine.begin(root, label);
	assert.ok(turn);
	work();
	return turn.end(end);
}

test('brings back files a command deleted, changed and created', async () => {
	const { root, machine, write, read, remove } = setup();
	write('src/a.txt', 'a');
	write('src/b.txt', 'b');

	const record = await runTurn(machine, root, 'tidy up', () => {
		remove('src/a.txt');
		write('src/b.txt', 'b changed');
		write('new.txt', 'new');
	});
	assert.ok(record);
	assert.strictEqual(record.changes.length, 3);
	const deleted = record.changes.find(change => change.path === 'src/a.txt');
	assert.strictEqual((await machine.content(deleted!.before!))?.toString(), 'a');
	assert.strictEqual(await machine.content('../../escape'), undefined);

	const result = await machine.undo(record.id);
	assert.deepStrictEqual({ restored: result.restored, removed: result.removed, kept: result.kept }, { restored: 2, removed: 1, kept: [] });
	assert.deepStrictEqual([read('src/a.txt'), read('src/b.txt'), read('new.txt')], ['a', 'b', undefined]);
});

test('brings back a whole deleted folder and binary files byte for byte', async () => {
	const { root, machine, write, remove } = setup();
	const bytes = Buffer.from([0, 255, 1, 254, 0, 13, 10]);
	write('assets/icons/logo.bin', bytes);

	const record = await runTurn(machine, root, 'clean', () => remove('assets'));
	assert.ok(record);
	await machine.undo(record.id);

	assert.deepStrictEqual(fs.readFileSync(path.join(root, 'assets/icons/logo.bin')), bytes);
});

test('a turn that changes nothing is not recorded', async () => {
	const { root, machine, write } = setup();
	write('a.txt', 'a');
	assert.strictEqual(await runTurn(machine, root, 'just a question', () => { }), undefined);
	assert.deepStrictEqual(await machine.turns(root), []);
});

test('the history survives a restart', async () => {
	const { root, store, machine, write, read, remove } = setup();
	write('a.txt', 'a');
	const record = await runTurn(machine, root, 'delete it', () => remove('a.txt'));
	assert.ok(record);

	const reopened = new TimeMachine({ storeDir: store, listFiles });
	const history = await reopened.turns(root);
	assert.deepStrictEqual(history.map(turn => turn.label), ['delete it']);
	await reopened.undo(history[0].id);
	assert.strictEqual(read('a.txt'), 'a');
});

test('undo leaves alone what the person changed afterwards', async () => {
	const { root, machine, write, read } = setup();
	write('a.txt', 'a');
	write('b.txt', 'b');
	const record = await runTurn(machine, root, 'edit both', () => { write('a.txt', 'a2'); write('b.txt', 'b2'); });
	assert.ok(record);
	write('a.txt', 'my own work');

	const result = await machine.undo(record.id);

	assert.deepStrictEqual(result.kept, [path.join(root, 'a.txt')]);
	assert.deepStrictEqual([read('a.txt'), read('b.txt')], ['my own work', 'b']);
});

test('goes back to before an older turn, undoing the later ones too', async () => {
	const { root, machine, write, read } = setup();
	write('a.txt', 'one');
	const first = await runTurn(machine, root, 'first', () => write('a.txt', 'two'));
	await runTurn(machine, root, 'second', () => { write('a.txt', 'three'); write('c.txt', 'c'); });
	assert.ok(first);

	assert.strictEqual((await machine.preview(first.id)).length, 2);
	await machine.rewind(first.id);

	assert.deepStrictEqual([read('a.txt'), read('c.txt')], ['one', undefined]);
	assert.deepStrictEqual(await machine.turns(root), []);
});

test('going back keeps an edit the person made between two turns', async () => {
	const { root, machine, write, read } = setup();
	write('a.txt', 'one');
	const first = await runTurn(machine, root, 'first', () => write('a.txt', 'two'));
	write('a.txt', 'mine');
	await runTurn(machine, root, 'second', () => write('a.txt', 'three'));
	assert.ok(first);

	await machine.rewind(first.id);

	assert.strictEqual(read('a.txt'), 'mine');
});

test('a file the person saved during the turn is not part of it', async () => {
	const { root, machine, write, read } = setup();
	write('a.txt', 'a');
	write('mine.txt', 'draft');

	const record = await runTurn(machine, root, 'edit a', () => { write('a.txt', 'a2'); write('mine.txt', 'typed by me'); }, { savedByPerson: [path.join(root, 'mine.txt')] });
	assert.ok(record);
	await machine.undo(record.id);

	assert.deepStrictEqual([read('a.txt'), read('mine.txt')], ['a', 'typed by me']);
});

test('two chats at once: each turn only keeps the files its own tools wrote', async () => {
	const { root, machine, write } = setup();
	write('a.txt', 'a');
	write('b.txt', 'b');
	const one = await machine.begin(root, 'one');
	const two = await machine.begin(root, 'two');
	assert.ok(one && two);
	write('a.txt', 'a2');
	write('b.txt', 'b2');

	const first = await one.end({ writtenByTools: [path.join(root, 'a.txt')] });
	const second = await two.end({ writtenByTools: [path.join(root, 'b.txt')] });

	assert.deepStrictEqual(first?.changes.map(change => change.path), ['a.txt']);
	assert.deepStrictEqual(second?.changes.map(change => change.path), ['b.txt']);
});

test('a file that stops being ignored is never deleted by undo', async () => {
	const { root, machine, write, read } = setup();
	write('.gitignore', 'secret.env\n');
	write('secret.env', 'KEY=1');

	const record = await runTurn(machine, root, 'edit gitignore', () => write('.gitignore', ''));
	assert.ok(record);
	await machine.undo(record.id);

	assert.strictEqual(read('secret.env'), 'KEY=1');
});

test('a file too big to copy is left out, and never reported as deleted', async () => {
	const { root, machine, write, read } = setup({ maxFileBytes: 10 });
	write('grows.txt', 'small');
	write('a.txt', 'a');

	const record = await runTurn(machine, root, 'grow', () => { write('grows.txt', 'x'.repeat(100)); write('a.txt', 'a2'); });

	assert.deepStrictEqual(record?.changes.map(change => change.path), ['a.txt']);
	assert.strictEqual(read('grows.txt')?.length, 100);
});

test('a project with too many files is not copied at all', async () => {
	const { root, machine, write } = setup({ maxFiles: 1 });
	write('a.txt', 'a');
	write('b.txt', 'b');
	assert.strictEqual(await machine.begin(root, 'huge'), undefined);
});

test('old turns are dropped and their copies deleted', async () => {
	const { root, store, machine, write } = setup({ maxTurns: 2 });
	write('a.txt', 'v0');
	for (const version of ['v1', 'v2', 'v3']) {
		await runTurn(machine, root, version, () => write('a.txt', version));
	}

	assert.deepStrictEqual((await machine.turns(root)).map(turn => turn.label), ['v3', 'v2']);
	const copies = fs.readdirSync(path.join(store, 'objects'), { recursive: true }).filter(name => String(name).endsWith('.gz'));
	assert.strictEqual(copies.length, 3);
});
