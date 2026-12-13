/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The project's files in the chat input's `@` list: which folders a chat looks in, what it offers
 * before any letter, and keeping the list in step with what is being typed.
 *
 * The editor asks a completion provider again only while the list still holds something from it. With
 * `@` alone the file provider only had recently opened files to offer; with none open it answered
 * empty and was never asked again, so no file showed up however much was typed.
 */

import { Delayer, raceTimeout } from '../../../../base/common/async.js';
import { KeyCode } from '../../../../base/common/keyCodes.js';
import { DisposableStore } from '../../../../base/common/lifecycle.js';
import { basename, dirname, extUriBiasedIgnorePathCase as extUri, joinPath } from '../../../../base/common/resources.js';
import { URI } from '../../../../base/common/uri.js';
import type { ICodeEditor } from '../../../../editor/browser/editorBrowser.js';
import type { ITextModel } from '../../../../editor/common/model.js';
import { CommandsRegistry, type ICommandService } from '../../../../platform/commands/common/commands.js';
import type { IFileService } from '../../../../platform/files/common/files.js';

/** How many of the project's own files and folders `@` alone shows. */
const MAX_ROOT_ENTRIES = 20;
/** A pause this long without the files being asked for means the list fell behind. */
const CATCH_UP_MS = 150;

/** The connector answers at once unless it is busy starting. */
const WORKTREE_ANSWER_MS = 1000;

/**
 * The folders a chat's files come from: the window's, or the chat's own worktree in place of the
 * project it was made from (`<parent>/.picode-worktrees/<project>/<branch>`).
 */
export function chatFileRoots(folders: readonly URI[], worktree: URI | undefined): URI[] {
	if (worktree === undefined) {
		return [...folders];
	}
	const projectCopies = dirname(worktree);
	const project = joinPath(dirname(dirname(projectCopies)), basename(projectCopies));
	return [worktree, ...folders.filter(folder => !extUri.isEqualOrParent(folder, project) && !extUri.isEqual(folder, worktree))];
}

/** The connector's command that says where a chat works, when it has its own worktree. */
export const WORKTREE_FOLDER_COMMAND = 'picode.session.worktreeFolder';

/** {@link chatFileRoots} for one chat, which the connector knows by its resource. */
export async function rootsOfChat(commandService: ICommandService, chat: URI | undefined, folders: readonly URI[]): Promise<URI[]> {
	let worktree: string | undefined;
	try {
		// Asked only once the connector is up, and never for long: the whole list waits for this.
		if (chat && CommandsRegistry.getCommand(WORKTREE_FOLDER_COMMAND)) {
			worktree = await raceTimeout(commandService.executeCommand<string>(WORKTREE_FOLDER_COMMAND, chat.toString()), WORKTREE_ANSWER_MS);
		}
	} catch {
		// The window's folders are always a good answer.
	}
	return chatFileRoots(folders, worktree ? URI.file(worktree) : undefined);
}

/** What sits at the top of a project: files before folders, hidden ones last. */
export async function rootEntries(fileService: IFileService, root: URI, isExcluded: (name: string) => boolean): Promise<{ resource: URI; isDirectory: boolean }[]> {
	try {
		const { children = [] } = await fileService.resolve(root);
		const hidden = (name: string) => Number(name.startsWith('.'));
		return children
			.filter(child => !isExcluded(child.name))
			.sort((a, b) => hidden(a.name) - hidden(b.name) || Number(a.isDirectory) - Number(b.isDirectory) || a.name.localeCompare(b.name))
			.slice(0, MAX_ROOT_ENTRIES)
			.map(child => ({ resource: child.resource, isDirectory: child.isDirectory }));
	} catch {
		return []; // a folder that is gone has nothing to offer
	}
}

/** The last word each chat input looked files up for. */
const lookedUp = new WeakMap<ITextModel, string>();

export function noteFilesLookedUp(model: ITextModel, word: string): void {
	lookedUp.set(model, word);
}

/** The `@name` or `#name` being written at the cursor, and where it starts. */
export function referenceAtCursor(editor: Pick<ICodeEditor, 'getModel' | 'getPosition'>): { word: string; start: string } | undefined {
	const position = editor.getPosition();
	const line = position && editor.getModel()?.getLineContent(position.lineNumber).slice(0, position.column - 1);
	const word = line && /(?:^|\s)([@#]\S*)$/.exec(line)?.[1];
	return word ? { word, start: `${position.lineNumber}:${position.column - word.length}` } : undefined;
}

/** What keeping the list in step needs from the editor. */
export type IFileListEditor = Pick<ICodeEditor, 'getModel' | 'getPosition' | 'hasTextFocus' | 'onKeyDown' | 'onDidChangeModelContent'>;

/** Asks for the list again when the editor did not. Escape keeps it closed until another `@`. */
export function keepFileListInStep(editor: IFileListEditor, ask: () => void, delay = CATCH_UP_MS): DisposableStore {
	const store = new DisposableStore();
	const pause = store.add(new Delayer<void>(delay));
	let dismissed: string | undefined;
	store.add(editor.onKeyDown(e => {
		if (e.keyCode === KeyCode.Escape) {
			dismissed = referenceAtCursor(editor)?.start;
			pause.cancel();
		}
	}));
	store.add(editor.onDidChangeModelContent(e => {
		// Only typing and Backspace: text put there by history or a paste opens nothing.
		const change = e.changes.length === 1 && !e.isFlush && !e.isUndoing && !e.isRedoing ? e.changes[0] : undefined;
		if (!change || change.text.length > 1 || (change.text === '' && change.rangeLength !== 1)) {
			return;
		}
		if (change.text === '@' || change.text === '#') {
			dismissed = undefined;
		}
		pause.trigger(() => {
			const model = editor.getModel();
			const reference = referenceAtCursor(editor);
			if (!model || !reference || reference.word.length === 1 || !editor.hasTextFocus() || reference.start === dismissed || lookedUp.get(model) === reference.word) {
				return;
			}
			ask();
		}).catch(() => { /* superseded by the next key */ });
	}));
	return store;
}
