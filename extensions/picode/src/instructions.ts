/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * "Your instructions": the text the owner writes once and every chat keeps in mind.
 *
 * It is pi's own `APPEND_SYSTEM.md` in PiCode's profile, so pi appends it to its default prompt
 * instead of replacing it. pi on its own reads **one** file — the project's `.pi/APPEND_SYSTEM.md`
 * shadows the profile's — so the chat hands pi both, personal first (`appendSystemSources`), and a
 * repository's file no longer erases the owner's text without a word (docs/INSTRUCCIONES.md).
 *
 * Pure (no `vscode`): the settings page's commands live in `instructions-ui.ts`.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';

export const INSTRUCTIONS_FILE = 'APPEND_SYSTEM.md';

/** What the settings page shows. */
export interface InstructionsState {
	/** The saved text; empty when there are none yet. */
	readonly text: string;
	/** False when the chat runs the agent installed on the computer: its own instructions apply and PiCode never writes there. */
	readonly editable: boolean;
	/** The open folder's own instructions; absent without a folder. */
	readonly project?: {
		readonly hasAgentsMd: boolean;
		/** The folder carries its own `.pi/APPEND_SYSTEM.md`, which is added after the owner's text. */
		readonly addsOwn: boolean;
	};
}

function personalFile(profileDir: string): string {
	return path.join(profileDir, INSTRUCTIONS_FILE);
}

function projectFile(cwd: string): string {
	return path.join(cwd, '.pi', INSTRUCTIONS_FILE);
}

function readText(file: string): string {
	try {
		return fs.readFileSync(file, 'utf8');
	} catch {
		return '';
	}
}

/**
 * The instructions as the page sees them. `profileDir` is the chat's agent directory:
 * `undefined` when the agent installed on the computer answers, whose files PiCode never reads.
 */
export function instructionsState(profileDir: string | undefined, cwd: string | undefined): InstructionsState {
	return {
		text: profileDir === undefined ? '' : readText(personalFile(profileDir)),
		editable: profileDir !== undefined,
		...(cwd === undefined ? {} : {
			project: {
				hasAgentsMd: fs.existsSync(path.join(cwd, 'AGENTS.md')),
				addsOwn: fs.existsSync(projectFile(cwd)),
			},
		}),
	};
}

/**
 * Saves the owner's text. An empty text removes the file, so nothing is added to the prompt.
 * The write goes through a temporary file, so a crash never leaves half a text behind.
 */
export function writeInstructions(profileDir: string | undefined, text: unknown): InstructionsState {
	if (profileDir === undefined) {
		throw new Error('The agent installed on the computer keeps its own instructions.');
	}
	if (typeof text !== 'string') {
		throw new Error('Instructions must be text.');
	}
	const file = personalFile(profileDir);
	if (text.trim() === '') {
		fs.rmSync(file, { force: true });
	} else {
		fs.mkdirSync(profileDir, { recursive: true });
		const temporary = `${file}.${process.pid}.tmp`;
		fs.writeFileSync(temporary, text, 'utf8');
		fs.renameSync(temporary, file);
	}
	return instructionsState(profileDir, undefined);
}

/**
 * The files pi appends to its prompt for a chat in `cwd`: the owner's, then the project's.
 * Only those that exist, so an empty list leaves pi's prompt as it was.
 */
export function appendSystemSources(profileDir: string, cwd: string): string[] {
	return [personalFile(profileDir), projectFile(cwd)].filter(file => fs.existsSync(file));
}

/** Where the owner's file lives, for "Open as file". */
export function instructionsFileOf(profileDir: string): string {
	return personalFile(profileDir);
}

/** The written lines of a text, trimmed, without the blank ones. */
function linesOf(text: string): string[] {
	return text.split(/\r?\n/).map(line => line.trim()).filter(line => line !== '');
}

/**
 * Brings another profile's instructions into the owner's (Import): the owner's text stays as it is
 * and first, and only the lines it does not have yet are added after it.
 */
export function mergeInstructions(mine: string, theirs: string): { text: string; added: number; skipped: number } {
	const have = new Set(linesOf(mine));
	const fresh: string[] = [];
	let skipped = 0;
	for (const line of linesOf(theirs)) {
		if (have.has(line)) {
			skipped += 1;
		} else {
			have.add(line);
			fresh.push(line);
		}
	}
	if (fresh.length === 0) {
		return { text: mine, added: 0, skipped };
	}
	const base = mine.replace(/\s+$/, '');
	return { text: `${base === '' ? '' : `${base}\n`}${fresh.join('\n')}\n`, added: fresh.length, skipped };
}
