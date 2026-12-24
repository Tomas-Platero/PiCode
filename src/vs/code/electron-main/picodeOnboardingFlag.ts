/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ILogService } from '../../platform/log/common/log.js';

/**
 * The one file that says whether PiCode's setup already ran, and what it decided.
 *
 * Kept away from the window and from Electron on purpose: this is the only state the start-up
 * path reads before deciding to do anything, so being able to run it on its own is what makes
 * "a first run shows the setup, every later run does not" something that can be checked rather
 * than assumed.
 *
 * The file lives next to the installation's data — `data/onboarding.json` in a portable install,
 * the user data directory otherwise — so it is **one answer per installation**, shared by every
 * window and every profile on it. That is the intent: the setup is about this copy of PiCode,
 * not about who is using it.
 */

/** The setup's own revision. Bump it to make the setup run again after a change in its flow. */
export const ONBOARDING_VERSION = 1;

/** The file's name, next to the installation's data. */
export const ONBOARDING_FLAG_FILE = 'onboarding.json';

/** What `onboarding.json` holds. */
export interface OnboardingFlag {
	readonly completed: boolean;
	readonly onboardingVersion?: number;
	readonly productVersion?: string;
	/** The setup was left with Skip (or its window closed) before the last step. */
	readonly skipped?: boolean;
	/**
	 * The setup's steps left unfinished, by id (`gentle`, `memory`…): a reopened setup marks them,
	 * and the editor reminds of them until they are done.
	 */
	readonly pending?: readonly string[];
	/** Steps the person opened, so a reopened setup does not show them as never seen. */
	readonly seen?: readonly string[];
	/** Steps left as they came (a preselected value kept), so they still read as such. */
	readonly kept?: readonly string[];
	/** Where a setup closed before its end stood; absent once it was finished. */
	readonly at?: string;
}

/** How far a setup got: what is left, what was seen and kept, and where it stopped. */
export interface SetupProgress {
	readonly pending?: readonly string[];
	readonly seen?: readonly string[];
	readonly kept?: readonly string[];
	readonly at?: string;
}

/** Only the parts of a progress report that are well formed. */
export function cleanProgress(value: unknown): Required<Omit<SetupProgress, 'at'>> & { at?: string } {
	const record = typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};
	const at = typeof record['at'] === 'string' && SETUP_STEP_IDS.includes(record['at']) ? record['at'] : undefined;
	return { pending: cleanPending(record['pending']), seen: cleanPending(record['seen']), kept: cleanPending(record['kept']), ...(at ? { at } : {}) };
}

/** The setup's step ids; anything else in `pending` is ignored. */
export const SETUP_STEP_IDS: readonly string[] = ['layout', 'provider', 'agent', 'gentle', 'memory', 'you', 'packages', 'extensions', 'look', 'mobile'];

/** Only known step ids, each once, in the setup's order. */
export function cleanPending(value: unknown): string[] {
	if (!Array.isArray(value)) {
		return [];
	}
	return SETUP_STEP_IDS.filter(id => value.includes(id));
}

/**
 * The flag as recorded, or `undefined` when nothing was ever recorded.
 *
 * A missing file is a first run. An unreadable one is treated the same way, which is harmless:
 * the worst case is one extra setup that is skipped in a click.
 */
export function readOnboardingFlag(dataDir: string): OnboardingFlag | undefined {
	try {
		const raw: unknown = JSON.parse(readFileSync(join(dataDir, ONBOARDING_FLAG_FILE), 'utf8'));
		if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
			return undefined;
		}
		const value = raw as Record<string, unknown>;
		return {
			completed: value['completed'] === true,
			onboardingVersion: typeof value['onboardingVersion'] === 'number' ? value['onboardingVersion'] : undefined,
			productVersion: typeof value['productVersion'] === 'string' ? value['productVersion'] : undefined,
			...(value['skipped'] === true ? { skipped: true } : {}),
			...(cleanPending(value['pending']).length > 0 ? { pending: cleanPending(value['pending']) } : {}),
			...(cleanPending(value['seen']).length > 0 ? { seen: cleanPending(value['seen']) } : {}),
			...(cleanPending(value['kept']).length > 0 ? { kept: cleanPending(value['kept']) } : {}),
			...(typeof value['at'] === 'string' && SETUP_STEP_IDS.includes(value['at']) ? { at: value['at'] } : {}),
		};
	} catch {
		return undefined;
	}
}

/**
 * Records that the setup is done.
 *
 * Best effort by design: a read-only install still opens its editor, and a setup that could not
 * write one small file has not failed at anything the owner asked for.
 */
export function writeOnboardingFlag(dataDir: string, productVersion: string | undefined, logService?: ILogService, skipped = false, progress: readonly string[] | SetupProgress = []): void {
	try {
		mkdirSync(dataDir, { recursive: true });
		const { pending: steps, seen, kept, at } = cleanProgress(Array.isArray(progress) ? { pending: progress } : progress);
		const flag: OnboardingFlag = {
			completed: true, onboardingVersion: ONBOARDING_VERSION, productVersion,
			...(skipped ? { skipped: true } : {}),
			...(steps.length > 0 ? { pending: steps } : {}),
			...(seen.length > 0 ? { seen } : {}),
			...(kept.length > 0 ? { kept } : {}),
			...(at ? { at } : {}),
		};
		writeFileSync(join(dataDir, ONBOARDING_FLAG_FILE), `${JSON.stringify(flag, undefined, '\t')}\n`);
	} catch (error) {
		logService?.warn('[picode-onboarding] the setup could not record that it is done', error);
	}
}

/**
 * Whether leaving the setup early counts as skipping it.
 *
 * Only a setup that ran on its own can be skipped. One opened from the editor (Setup, Import) over a
 * finished setup is just closed: it must not bring back the "two steps left" reminder.
 */
export function leavingIsSkip(mode: string, earlier: OnboardingFlag | undefined): boolean {
	return (mode !== 'setup' && mode !== 'import') || earlier?.completed !== true || earlier.skipped === true;
}

/**
 * Whether this computer already holds work of its own: conversations, edited files, shortcuts or
 * snippets. The setup's own choices do not count. When it does, a cloud restore asks which side to
 * keep instead of letting the cloud win.
 */
export function hasOwnContent(userDataDir: string, agentProfile: string | undefined): boolean {
	const filled = (path: string): boolean => {
		try { return readdirSync(path).length > 0; } catch { return false; }
	};
	const user = join(userDataDir, 'User');
	return (agentProfile !== undefined && filled(join(agentProfile, 'sessions')))
		|| filled(join(user, 'History'))
		|| filled(join(user, 'snippets'))
		|| existsSync(join(user, 'keybindings.json'));
}

/** The major version of the product, which is what decides an upgrade-run. */
export function majorVersion(version: string | undefined): string {
	return typeof version === 'string' ? (version.split('.')[0] ?? '') : '';
}

/**
 * Why the setup should run now, or `undefined` when it should not.
 *
 * - No flag at all → first run.
 * - Flag with a different `onboardingVersion` → the flow itself changed, so it runs again and
 *   preselects what is already configured.
 * - Flag from a different **major** version → the upgrade run: same page, nothing overwritten.
 * - Anything else → nothing happens: no window is created and no process is spawned.
 */
export function onboardingReason(flag: OnboardingFlag | undefined, productVersion: string | undefined): 'first-run' | 'update' | undefined {
	if (flag === undefined || flag.completed !== true) {
		return 'first-run';
	}
	if (flag.onboardingVersion !== ONBOARDING_VERSION) {
		return 'update';
	}
	if (majorVersion(flag.productVersion) !== majorVersion(productVersion)) {
		return 'update';
	}
	return undefined;
}

/**
 * The setup's language for this computer, from the system's own list (`es-ES`, `zh-Hant-TW`…), or
 * `en`. The same rule the setup page applies (`initialLanguage` in `onboarding.js`).
 */
export function setupLanguageFor(systemLanguages: readonly string[], known: readonly string[]): string {
	for (const raw of systemLanguages) {
		const parts = raw.toLowerCase().split('-');
		const region = parts.find((part, index) => index > 0 && part.length === 2);
		const script = parts.find((part, index) => index > 0 && part.length === 4);
		const candidates = [region && `${parts[0]}-${region}`, script === 'hant' ? 'zh-tw' : script === 'hans' ? 'zh-cn' : undefined, parts[0]];
		const match = candidates.find(code => code === 'en' || (code !== undefined && known.includes(code)));
		if (match) {
			return match;
		}
	}
	return 'en';
}

/** The languages the setup is translated to, besides English. */
export const SETUP_LANGUAGES: readonly string[] = ['cs', 'de', 'es', 'fr', 'it', 'ja', 'ko', 'pl', 'pt-br', 'ru', 'tr', 'zh-cn', 'zh-tw'];
