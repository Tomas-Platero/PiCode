/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { generatedImageMarkdown, type AgentDeps } from './agent';
import { piResumeRequestHandler, transcriptAfterLostFolderQuestion } from './sessions-resume';
import { defaultBranchNow, githubRepoNow, onSessionGitChanged, readSessionGitStore, rowGitFor } from './session-git';
import { restoreListingCache, serializeListingCache, takeListingCacheChange, areaConversationsReport, areaFamilySlugs, conversationsReport, listProjectSessionFiles, listingForPanel, reuseRows, sessionHeader, replayWithNotice, sessionReplay, type PiToolResult } from './sessions-provider';
import { generatedImagesOf } from './generated-images';
import { filesBlock } from './agent-cards';
import { filesByTurn, readTranscript } from './artifacts';
import { isPhoneOwned, phoneRequestHandler, startPhoneChatSync } from './phone-chat-sync';

/** The generated-image cards of one replayed answer: local files and images inside the results only. */
async function replayedImages(results: readonly PiToolResult[] | undefined): Promise<string> {
	if (results === undefined) {
		return '';
	}
	const previews = await Promise.all(results.map(result => generatedImagesOf(result.toolName, { content: result.content }, { offline: true })));
	return previews.flat().map(({ path }) => generatedImageMarkdown(path)).join('');
}
import { projectSlugsOfWindow, resolveProjectScope, windowSessionScope } from './runtime';
import { coarseMinute, transcriptDigest } from './sessions-digest';
import { changedLines, type CopyLineChange } from './session-worktree';
import { baseSideUri } from './session-actions';

/** How long a copy's changes are trusted before the list reads them again. */
const COPY_CHANGES_TTL_MS = 30_000;
const copyChanges = new Map<string, { readonly at: number; readonly files: readonly CopyLineChange[] }>();
const copyChangesAsked = new Set<string>();

/** A copy's changed files if already read; a stale or missing reading is redone and `onLearned` fires if it changed. */
function copyChangesNow(folder: string, onLearned: () => void): readonly CopyLineChange[] | undefined {
	const known = copyChanges.get(folder);
	if ((known === undefined || Date.now() - known.at > COPY_CHANGES_TTL_MS) && !copyChangesAsked.has(folder)) {
		copyChangesAsked.add(folder);
		void changedLines(folder).then(files => {
			copyChangesAsked.delete(folder);
			copyChanges.set(folder, { at: Date.now(), files });
			if (JSON.stringify(files) !== JSON.stringify(known?.files ?? [])) {
				onLearned();
			}
		}, () => copyChangesAsked.delete(folder));
	}
	return known?.files;
}

/** The +/- the row shows for a session in its own copy: each file it changed, which also opens its diff. */
function rowChangesOf(folder: string, files: readonly CopyLineChange[] | undefined): vscode.ChatSessionChangedFile[] | undefined {
	if (files === undefined || files.length === 0) {
		return undefined;
	}
	return files.map(file => {
		const current = vscode.Uri.file(path.join(folder, file.path));
		return new vscode.ChatSessionChangedFile(
			current,
			file.status === 'added' ? undefined : baseSideUri(folder, file.path, file.baseRef),
			file.status === 'deleted' ? undefined : current,
			file.added,
			file.removed,
		);
	});
}

/** One number for a row's changes, so an unchanged row is the same row to the panel. */
function changesKey(changes: vscode.ChatSessionItem['changes']): string {
	return (changes ?? []).map(change => `${change.uri.toString()}:${change.insertions}:${change.deletions}`).join('|');
}

/**
 * pi's own sessions, in the editor's Sessions panel: the one list.
 *
 * The transcripts pi writes under `<profile>/sessions` are the conversations. This provider
 * lists them as a `pi` group, replays one as history when it is opened, and hands the editor a
 * request handler that appends the next prompt to the same transcript, so the conversation
 * goes on (`sessions-resume.ts`). It fires its change event when the window's folders move and
 * when an import lands a tree of transcripts.
 */

/** The URI scheme pi's transcripts use; the editor derives the chat session type from it. */
export const PI_SESSION_SCHEME = 'pi';

/** The pieces the registration needs that the caller owns. */
export interface PiSessionsOptions {
	/** The chat participant the content provider registers under (the connector's own). */
	readonly participant: vscode.ChatParticipant;
	/** Where pi lives and where its logs go: a continuation runs pi in this window. */
	readonly deps: AgentDeps;
	/** The profile whose `sessions/` folder is listed, read at each listing. */
	readonly profileDir: () => string;
	/** Where the listing's cache is kept between starts: the editor's own storage, never the profile of an external pi. */
	readonly listingCacheFile: string;
	/** Tells the chat which transcript an opened saved conversation (`pi:/<id>`) writes. */
	readonly bindTranscript?: (resource: vscode.Uri, transcript: string) => void;
	/** The conversations busy with agents or work of their own, by session id, with the line to show. */
	readonly busy?: () => ReadonlyMap<string, string>;
}

/** How long the listing settles before its cache is saved. */
const LISTING_CACHE_SAVE_DELAY_MS = 2_000;

export function registerPiSessionsProvider(options: PiSessionsOptions): { fireChanged(): void } & vscode.Disposable {
	const changed = new vscode.EventEmitter<void>();
	try {
		restoreListingCache(fs.readFileSync(options.listingCacheFile, 'utf8'));
	} catch {
		// No cache yet: the first listing reads the transcripts and writes one.
	}
	let saving: ReturnType<typeof setTimeout> | undefined;
	/** Saves in the background; written aside first, so two windows or a crash never leave half a file. */
	const saveListingCacheSoon = (): void => {
		if (saving !== undefined || !takeListingCacheChange()) {
			return;
		}
		saving = setTimeout(() => {
			saving = undefined;
			const aside = `${options.listingCacheFile}.${process.pid}`;
			void fs.promises.mkdir(path.dirname(options.listingCacheFile), { recursive: true })
				.then(() => fs.promises.writeFile(aside, serializeListingCache()))
				.then(() => fs.promises.rename(aside, options.listingCacheFile))
				.catch(() => fs.promises.rm(aside, { force: true }).catch(() => undefined));
		}, LISTING_CACHE_SAVE_DELAY_MS);
	};
	// The last listing the panel accepted. A cancelled or unpublishable refresh returns it, not
	// `[]`: the extension-host bridge diffs by reference and removes every item absent from the
	// returned array, so an empty answer would clear the panel until the next good one.
	let lastItems: vscode.ChatSessionItem[] | undefined = undefined;
	let lastLoggedCount = -1;
	const sessionsDir = (): string => path.join(options.profileDir(), 'sessions');

	const provider: vscode.ChatSessionItemProvider & vscode.ChatSessionContentProvider = {
		onDidChangeChatSessionItems: changed.event,
		onDidCommitChatSessionItem: new vscode.EventEmitter<{ original: vscode.ChatSessionItem; modified: vscode.ChatSessionItem }>().event,
		provideChatSessionItems(token: vscode.CancellationToken): vscode.ProviderResult<vscode.ChatSessionItem[]> {
			if (token.isCancellationRequested) {
				return lastItems ?? [];
			}
			// The window's own conversations, and only those. In a workspace the listing asks for
			// every identity the workspace ever filed under, because the area's identity moves
			// whenever its folder list does; in a folder window the project's own slug is the answer.
			const folders = vscode.workspace.workspaceFolders;
			const scope = windowSessionScope();
			const report = scope.mode === 'workspace' && scope.slugs[0] !== undefined
				? areaConversationsReport(sessionsDir(), scope.slugs[0])
				: conversationsReport(sessionsDir(), scope.slugs);
			saveListingCacheSoon();
			const gitRecords = readSessionGitStore(options.profileDir());
			const busy = options.busy?.() ?? new Map<string, string>();
			const built: vscode.ChatSessionItem[] = report.files.map(file => {
				const record = gitRecords[file.id];
				const git = record === undefined ? undefined : rowGitFor(record, defaultBranchNow(record.cwd, () => changed.fire()));
				// A session in its own copy shows what it changed there, like the other agents' rows.
				const changes = record?.worktree && fs.existsSync(record.cwd) ? rowChangesOf(record.cwd, copyChangesNow(record.cwd, () => changed.fire())) : undefined;
				// The folder this conversation belongs to, so the panel can tell projects apart: the
				// transcript's own header names it, and the session store is the fallback.
				const workingDirectoryPath = file.cwd ?? (record === undefined || record.cwd.length === 0 ? undefined : record.cwd);
				return {
					resource: vscode.Uri.from({ scheme: PI_SESSION_SCHEME, path: `/${file.id}` }),
					// The name the owner gave it, else its first prompt.
					label: record?.title ?? file.label,
					iconPath: vscode.ThemeIcon.File,
					// A transcript is only ever appended to, so its mtime is both the created and the
					// last-activity marker; without one the panel dates every row 1970. Rounded to the
					// minute, the grain the panel shows, so a row that only grew is the same row to it.
					timing: { created: coarseMinute(file.mtime), lastRequestEnded: coarseMinute(file.mtime) },
					// The branch the conversation worked on, when it is not the default one (`session-git.ts`).
					...(changes === undefined ? {} : { changes }),
					// A conversation whose agents are still working says so, with the list's own spinner.
					...(busy.has(file.id) ? { status: vscode.ChatSessionStatus.InProgress, description: busy.get(file.id) } : {}),
					...((git === undefined && workingDirectoryPath === undefined) ? {} : { ...(git === undefined ? {} : { badge: git.badge }), metadata: {
						...(workingDirectoryPath === undefined ? {} : { workingDirectoryPath }),
						...(git === undefined ? {} : { picodeGit: { branches: git.branches, repo: githubRepoNow(record!.cwd, () => changed.fire()), ...(record!.worktree ? { worktree: true } : {}) } }),
					} }),
				};
			});
			// Rows nobody touched come back as the objects the panel already has, so the list does
			// not republish and blink on every refresh.
			const reusable = reuseRows(
				lastItems ?? [],
				built,
				row => row.resource.toString(),
				(before, after) => before.label === after.label
					&& before.status === after.status
					&& before.description === after.description
					&& before.badge === after.badge
					&& changesKey(before.changes) === changesKey(after.changes)
					&& JSON.stringify(before.metadata) === JSON.stringify(after.metadata)
					&& before.timing?.created === after.timing?.created
					&& before.timing?.lastRequestEnded === after.timing?.lastRequestEnded,
			);
			// A listing that came back short because a directory refused to be read is no answer;
			// publishing it is what emptied the panel while the profile was being written.
			lastItems = listingForPanel(reusable, lastItems, folders !== undefined && report.complete);
			if (lastItems.length !== lastLoggedCount) {
				lastLoggedCount = lastItems.length;
				options.deps.log(`sessions: ${lastItems.length} conversation${lastItems.length === 1 ? '' : 's'} listed${report.complete ? '' : ' (the folder could not be read completely)'}`);
			}
			return lastItems;
		},
		async provideChatSessionContent(resource: vscode.Uri, token: vscode.CancellationToken): Promise<vscode.ChatSession> {
			const empty: vscode.ChatSession = { history: [], requestHandler: undefined };
			if (token.isCancellationRequested) {
				return empty;
			}
			const id = resource.path.split('/').pop();
			// Every transcript of the open projects, the area's whole family included: a row the
			// panel lists has to resolve when it is clicked, whatever identity it was written under.
			const areaSlug = resolveProjectScope().area?.slug;
			const lookupSlugs = [
				...projectSlugsOfWindow(),
				...(areaSlug === undefined ? [] : areaFamilySlugs(sessionsDir(), areaSlug)),
			];
			const file = listProjectSessionFiles(sessionsDir(), lookupSlugs).find(entry => entry.id === id);
			if (file === undefined) {
				return empty;
			}
			let text = '';
			try {
				text = fs.readFileSync(file.file, 'utf8');
			} catch {
				return empty;
			}
			const history: Array<vscode.ChatRequestTurn2 | vscode.ChatResponseTurn2> = [];
			// A conversation the phone's own pi process is writing is live: it follows it from here on.
			const phoneOwned = await isPhoneOwned(file.file);
			// One still busy with work of its own has not been cut off.
			const received = vscode.l10n.t('A message from another chat');
			const replay = phoneOwned || options.busy?.().has(id!) ? sessionReplay(text, received) : replayWithNotice(text, vscode.l10n.t('⏹️ This answer was cut off before it finished. Send another message to carry on.'), received);
			const files = filesByTurn(readTranscript(text));
			for (const turn of replay) {
				if (turn.role === 'user') {
					history.push(new vscode.ChatRequestTurn2(turn.text, undefined, [], PI_SESSION_SCHEME, [], undefined, undefined, undefined, undefined));
				} else {
					// The images the turn's tools made come back too, with the same card as the live
					// answer: without them a reopened chat only names the file it saved. The model's
					// thinking rides first, shown again as its collapsible reasoning.
					const images = await replayedImages(turn.toolResults);
					// And the files it made, once: two answers to one message share a number.
					const made = (turn.answers ?? []).flatMap(number => {
						const found = files.get(number) ?? [];
						files.delete(number);
						return found;
					});
					const markdown = turn.text + images + filesBlock(made);
					if (markdown.length === 0 && turn.thinking === undefined) {
						continue;
					}
					const parts = [
						...(turn.thinking === undefined ? [] : [new vscode.ChatResponseThinkingProgressPart(turn.thinking)]),
						new vscode.ChatResponseMarkdownPart(new vscode.MarkdownString(markdown)),
					];
					history.push(new vscode.ChatResponseTurn2(parts, {}, PI_SESSION_SCHEME));
				}
			}
			// A conversation whose folder is gone asks first: carry on here, or copy it into the open
			// folder. Backing out leaves it readable but closed to new prompts.
			const transcript = await transcriptAfterLostFolderQuestion(file.file, sessionHeader(text)?.['cwd'], options.deps);
			if (transcript === undefined) {
				return { history, requestHandler: undefined };
			}
			// The next prompt appends to this same transcript: the conversation goes on. The editor
			// sends that prompt to the connector's chat, not to `requestHandler`, so the chat is told
			// which transcript this row writes before it answers.
			options.bindTranscript?.(resource, transcript);
			if (phoneOwned) {
				startPhoneChatSync(file.file, resource.toString(), options.deps.log, token, sessionReplay(text).length);
			}
			return {
				history,
				requestHandler: phoneOwned
					? phoneRequestHandler(file.file, resource.toString(), options.deps.log)
					: piResumeRequestHandler(transcript, options.deps),
			};
		},
	};

	// A conversation that starts writes a new transcript into the folder: the panel is told when a
	// transcript is added or removed, a moment after the writes settle, so a new conversation is in
	// the list without anyone pressing refresh. A transcript that only grows does not tell it
	// anything (`sessions-digest.ts`): pi appends after every message, and a repaint per message
	// is what made the list blink while an answer streamed.
	let settle: ReturnType<typeof setTimeout> | undefined;
	let watcher: fs.FSWatcher | undefined;
	try {
		fs.mkdirSync(sessionsDir(), { recursive: true });
		let known = transcriptDigest(sessionsDir());
		watcher = fs.watch(sessionsDir(), { recursive: true }, () => {
			if (settle !== undefined) {
				clearTimeout(settle);
			}
			settle = setTimeout(() => {
				const now = transcriptDigest(sessionsDir());
				if (now !== known) {
					known = now;
					changed.fire();
				}
			}, 800);
		});
		watcher.on('error', () => { /* a folder that vanished is listed again when the window is */ });
	} catch (error) {
		options.deps.log(`sessions: the transcripts folder could not be watched (${error instanceof Error ? error.message : String(error)})`);
	}
	const registration = vscode.chat.registerChatSessionItemProvider(PI_SESSION_SCHEME, provider);
	// The listing is filtered by the folders this window has open, so a window whose folders
	// arrive after the first ask is asked again.
	const folders = vscode.workspace.onDidChangeWorkspaceFolders(() => changed.fire());
	// A turn that moved the conversation to another branch repaints its row.
	const branches = onSessionGitChanged(() => changed.fire());
	const contentRegistration = vscode.chat.registerChatSessionContentProvider(PI_SESSION_SCHEME, provider, options.participant);
	return {
		fireChanged: () => changed.fire(),
		dispose: () => {
			if (settle !== undefined) {
				clearTimeout(settle);
			}
			if (saving !== undefined) {
				clearTimeout(saving);
			}
			watcher?.close();
			folders.dispose();
			branches.dispose();
			contentRegistration.dispose();
			registration.dispose();
			changed.dispose();
		},
	};
}
