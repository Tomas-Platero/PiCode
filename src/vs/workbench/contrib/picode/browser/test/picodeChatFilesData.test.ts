/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The project's files behind `@` in the chat: where they are looked for, what shows before any
 * letter, and the list being asked for again when the editor leaves it behind.
 */

import assert from 'assert';
import { test } from 'node:test';
import { timeout } from '../../../../../base/common/async.js';
import { Emitter } from '../../../../../base/common/event.js';
import { KeyCode } from '../../../../../base/common/keyCodes.js';
import { URI } from '../../../../../base/common/uri.js';
import { CommandsRegistry } from '../../../../../platform/commands/common/commands.js';
import { chatFileRoots, type IFileListEditor, keepFileListInStep, noteFilesLookedUp, referenceAtCursor, rootEntries, rootsOfChat, WORKTREE_FOLDER_COMMAND } from '../picodeChatFilesData.js';

const uris = (...paths: string[]) => paths.map(path => URI.file(path));
const paths = (roots: readonly URI[]) => roots.map(root => root.path);

test('a chat in its own worktree looks there, and every other chat in the open folders', async () => {
	const folders = uris('/work/app', '/work/site');
	const worktree = '/work/.picode-worktrees/app/fix-login';
	assert.deepStrictEqual(paths(chatFileRoots(folders, undefined)), ['/work/app', '/work/site']);
	assert.deepStrictEqual(paths(chatFileRoots(folders, URI.file(worktree))), [worktree, '/work/site']);
	assert.deepStrictEqual(paths(chatFileRoots(uris('/work/app/packages/ui'), URI.file(worktree))), [worktree]);
	assert.deepStrictEqual(paths(chatFileRoots(uris(worktree), URI.file(worktree))), [worktree]);
	assert.deepStrictEqual(chatFileRoots([], undefined), []);

	const chat = URI.parse('pi:/abc');
	const asked: unknown[] = [];
	const answering = (answer: () => unknown) => ({ executeCommand: async (...args: unknown[]) => { asked.push(args); return answer(); } }) as unknown as Parameters<typeof rootsOfChat>[0];
	assert.deepStrictEqual(paths(await rootsOfChat(answering(() => worktree), chat, folders)), ['/work/app', '/work/site']);
	assert.deepStrictEqual(asked, [], 'the list does not wait for the connector to start');
	const command = CommandsRegistry.registerCommand(WORKTREE_FOLDER_COMMAND, () => undefined);
	assert.deepStrictEqual(paths(await rootsOfChat(answering(() => worktree), chat, folders)), [worktree, '/work/site']);
	assert.deepStrictEqual(asked, [['picode.session.worktreeFolder', 'pi:/abc']]);
	assert.deepStrictEqual(paths(await rootsOfChat(answering(() => { throw new Error('failed'); }), chat, folders)), ['/work/app', '/work/site']);
	command.dispose();
});

test('the top of the project: files first, hidden ones last, without what is excluded', async () => {
	const root = URI.file('/work/app');
	const child = (name: string, isDirectory = false) => ({ name, isDirectory, resource: URI.joinPath(root, name) });
	const files = { resolve: async () => ({ children: [child('src', true), child('.env'), child('README.md'), child('node_modules', true), child('NOTES.md')] }) } as unknown as Parameters<typeof rootEntries>[0];
	assert.deepStrictEqual((await rootEntries(files, root, name => name === 'node_modules')).map(entry => entry.resource.path), ['/work/app/NOTES.md', '/work/app/README.md', '/work/app/src', '/work/app/.env']);
	const gone = { resolve: async () => { throw new Error('gone'); } } as unknown as Parameters<typeof rootEntries>[0];
	assert.deepStrictEqual(await rootEntries(gone, root, () => false), []);
});

/** A chat input that only holds one line, with the cursor at its end. */
function input() {
	const changed = new Emitter<unknown>();
	const key = new Emitter<unknown>();
	let text = '';
	const model = { getLineContent: () => text };
	const change = (next: string, typed: string, removed: number) => {
		text = next;
		changed.fire({ changes: [{ text: typed, rangeLength: removed }], isFlush: false, isUndoing: false, isRedoing: false });
	};
	const editor = { getModel: () => model, getPosition: () => ({ lineNumber: 1, column: text.length + 1 }), hasTextFocus: () => true, onKeyDown: key.event, onDidChangeModelContent: changed.event } as unknown as IFileListEditor;
	return {
		editor,
		type: (letters: string) => { for (const letter of letters) { change(text + letter, letter, 0); } },
		paste: (words: string) => change(text + words, words, 0),
		backspace: () => change(text.slice(0, -1), '', 1),
		escape: () => key.fire({ keyCode: KeyCode.Escape }),
		looked: () => noteFilesLookedUp(editor.getModel()!, referenceAtCursor(editor)!.word),
	};
}

test('the files are asked for again when the editor did not, and only then', async () => {
	const chat = input();
	let asked = 0;
	const following = keepFileListInStep(chat.editor, () => { asked++; chat.looked(); }, 1);
	const settle = async () => { await timeout(10); const count = asked; asked = 0; return count; };

	chat.type('see @');
	assert.strictEqual(await settle(), 0, '`@` alone opens the list by itself');
	chat.type('READ');
	assert.strictEqual(await settle(), 1, 'the files were never looked up for these letters');
	chat.type('M');
	chat.looked();
	assert.strictEqual(await settle(), 0, 'the editor asked by itself');
	chat.type('x');
	await settle();
	chat.backspace();
	assert.strictEqual(await settle(), 1, 'a wrong letter taken back brings the files back');

	chat.escape();
	chat.type('E');
	assert.strictEqual(await settle(), 0, 'closed on purpose');
	chat.type(' and @N');
	assert.strictEqual(await settle(), 1, 'another reference starts over');
	chat.paste('OTES.md');
	assert.strictEqual(await settle(), 0, 'a paste opens nothing');
	chat.type(' mail me@');
	chat.type('home');
	assert.strictEqual(await settle(), 0, 'an address is not a reference');

	following.dispose();
	chat.type(' @R');
	assert.strictEqual(await settle(), 0);
});
