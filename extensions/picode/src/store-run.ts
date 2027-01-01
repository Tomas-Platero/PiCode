/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** The commands the Store page asks for skills with; the rules are in `store-skills.ts`. */

import * as path from 'node:path';
import * as vscode from 'vscode';
import type { SkillResource } from './customizations';
import type { FoundSkill } from './helper-models';
import { PRODUCT_PACKAGES } from './product-packages';
import { installedStoreSkills, installStoreSkill, readStoreSkill, skillIdParts, StoreSkillError, type InstalledStoreSkill, type StoreFetch, type StoreSkillInfo, type StoreSkillRef } from './store-skills';

export interface StoreHost {
	profileDir(): string;
	/** Why nothing can be written now, when the agent in use is not PiCode's own. */
	refusal(): string | undefined;
	search(query: string): Promise<readonly FoundSkill[]>;
	/** The skills PiCode brings itself. */
	bundled(): readonly string[];
	/** The names of every skill the agent can use now, wherever they come from. */
	taken(): readonly string[];
	/** Every skill the agent finds in a folder: the person's, the projects' and the packages'. */
	skills(): readonly SkillResource[];
	/** Where the open projects keep their own skills. */
	projectSkills(): readonly string[];
	/** The skills changed: the chat reads them again. */
	changed(): void;
	log(line: string): void;
}

interface Outcome<T> {
	readonly value?: T;
	/** A sentence for the person. */
	readonly error?: string;
}

const storeFetch: StoreFetch = url => fetch(url, { signal: AbortSignal.timeout(20_000), headers: { 'User-Agent': 'PiCode' } });

function sentence(error: unknown): string {
	switch (error instanceof StoreSkillError ? error.reason : 'offline') {
		case 'exists': return vscode.l10n.t('You already have a skill with that name.');
		case 'notFound': return vscode.l10n.t('This skill is no longer where it was published.');
		case 'tooBig': return vscode.l10n.t('This skill is too big to install from here.');
		case 'busy': return vscode.l10n.t('GitHub is limiting requests right now. Try again in a while.');
		default: return vscode.l10n.t('PiCode couldn’t download it. Check your connection and try again.');
	}
}

function refOf(raw: unknown): StoreSkillRef {
	const { id, commit } = (raw ?? {}) as Record<string, unknown>;
	return { id: typeof id === 'string' ? id : '', ...(typeof commit === 'string' ? { commit } : {}) };
}

export function registerStore(host: StoreHost): vscode.Disposable[] {
	const skillsDir = () => path.join(host.profileDir(), 'skills');
	const attempt = async <T>(what: string, run: () => Promise<T>): Promise<Outcome<T>> => {
		try {
			return { value: await run() };
		} catch (error) {
			host.log(`store ${what}: ${error instanceof Error ? error.message : String(error)}`);
			return { error: sentence(error) };
		}
	};
	return [
		// What the page cannot see by itself. The packages are the ones that are part of PiCode: they
		// come back if removed, so the page does not offer to.
		vscode.commands.registerCommand('picode.store.state', (): { skills: readonly InstalledStoreSkill[]; found: readonly SkillResource[]; skillsDir: string; projectSkills: readonly string[]; bundled: readonly string[]; ownPackages: readonly string[]; locked: boolean } =>
			({ skills: installedStoreSkills(skillsDir()), found: host.skills(), skillsDir: skillsDir(), projectSkills: host.projectSkills(), bundled: host.bundled(), ownPackages: PRODUCT_PACKAGES.map(pkg => pkg.name), locked: host.refusal() !== undefined })),

		// Only the ones kept on GitHub: skills.sh also lists some that live on a company's own site.
		vscode.commands.registerCommand('picode.store.searchSkills', (query: unknown): Promise<Outcome<readonly FoundSkill[]>> =>
			typeof query === 'string' && query.trim().length > 1 ? attempt('search', async () => (await host.search(query.trim())).filter(skill => skillIdParts(skill.id) !== undefined)) : Promise.resolve({ value: [] })),

		vscode.commands.registerCommand('picode.store.readSkill', (ref: unknown): Promise<Outcome<StoreSkillInfo>> =>
			attempt('read', () => readStoreSkill(refOf(ref), storeFetch))),

		vscode.commands.registerCommand('picode.store.installSkill', async (ref: unknown): Promise<Outcome<InstalledStoreSkill>> => {
			const refusal = host.refusal();
			if (refusal !== undefined) {
				return { error: refusal };
			}
			const outcome = await attempt('install', () => installStoreSkill(refOf(ref), skillsDir(), storeFetch, host.taken()));
			host.changed();
			return outcome;
		}),

		// Only what the Store installed, and to the trash: the person may have edited it since.
		vscode.commands.registerCommand('picode.store.removeSkill', async (id: unknown): Promise<Outcome<true>> => {
			const refusal = host.refusal();
			if (refusal !== undefined) {
				return { error: refusal };
			}
			const skill = installedStoreSkills(skillsDir()).find(known => known.id === id);
			if (skill === undefined) {
				return { value: true };
			}
			try {
				await vscode.workspace.fs.delete(vscode.Uri.file(skill.folder), { recursive: true, useTrash: true });
				host.changed();
				return { value: true };
			} catch (error) {
				host.log(`store remove: ${String(error)}`);
				return { error: vscode.l10n.t('PiCode couldn’t remove that skill. Try again in a moment.') };
			}
		}),
	];
}
