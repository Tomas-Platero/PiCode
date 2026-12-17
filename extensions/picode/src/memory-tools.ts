/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The Memory page's tools: a backup file, projects written two ways, and what was saved around one
 * memory. The engine's own commands do the work; nothing here edits the store by hand.
 *
 * No `vscode` import, so `node --test` runs this file directly.
 */

import { execFile } from 'node:child_process';
import { l10n } from './l10n.ts';

/** Runs one engine command and answers what it printed, or throws with what it complained about. */
export function runEngram(binary: string, args: readonly string[]): Promise<string> {
	return new Promise((resolve, reject) => {
		execFile(binary, [...args], { encoding: 'utf8', timeout: 120_000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (error, stdout, stderr) => {
			if (error) {
				reject(new Error(engramText(stderr) || error.message));
			} else {
				resolve(engramText(stdout));
			}
		});
	});
}

/** The engine's answer without the "update available" lines it prints over every command. */
export function engramText(output: string): string {
	return output.split(/\r?\n/)
		.filter(line => !/^(Update available:|To update:|\s+go install |\s+or: https?:)/.test(line))
		.join('\n').trim();
}

export interface DuplicateProjects {
	readonly to: string;
	readonly from: readonly string[];
}

/** Project names that differ only in case or separators: the one with most memories stays. */
export function duplicateProjects(projects: readonly { readonly name: string; readonly count: number }[]): DuplicateProjects[] {
	const groups = new Map<string, { name: string; count: number }[]>();
	for (const project of projects) {
		const key = project.name.normalize('NFC').toLowerCase().replace(/[\s._-]+/g, '');
		groups.set(key, [...groups.get(key) ?? [], project]);
	}
	return [...groups.values()].filter(group => group.length > 1).map(group => {
		const [to, ...from] = group.toSorted((a, b) => b.count - a.count || a.name.localeCompare(b.name));
		return { to: to!.name, from: from.map(project => project.name) };
	});
}

function rows(value: unknown): string[] {
	return (Array.isArray(value) ? value : []).flatMap(item => {
		const title = (item as { title?: unknown } | null)?.title;
		return typeof title === 'string' && title.trim().length > 0 ? [`- ${title.trim()}`] : [];
	});
}

/** The engine's timeline of one memory, as the end of its page; empty when nothing is around it. */
export function aroundMarkdown(timeline: unknown): string {
	const body = (timeline ?? {}) as { before?: unknown; after?: unknown };
	const before = rows(body.before);
	const after = rows(body.after);
	if (before.length === 0 && after.length === 0) {
		return '';
	}
	return [
		'', `## ${l10n.t('Around this memory')}`, '',
		...(before.length === 0 ? [] : [`**${l10n.t('Before')}**`, '', ...before, '']),
		...(after.length === 0 ? [] : [`**${l10n.t('After')}**`, '', ...after, '']),
	].join('\n');
}
