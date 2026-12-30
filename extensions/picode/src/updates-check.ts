/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The rules of PiCode's update check: which of the installed things an npm registry says are
 * behind, what the check stores so its answer survives a restart, what the notification says,
 * and how `pi update` is run.
 *
 * ## Why this module has no `vscode` import
 *
 * The same split `packages-registry.ts` makes: everything here is a rule about versions and
 * time, not about the editor. The network arrives through an injectable `fetchFn` and the
 * process spawn through an injectable `spawn`, so the rules can be exercised by running them
 * — the ordering, the assembly, the snapshot and the argv pi receives — without an editor,
 * a network or a process in the way. `extension.ts` resolves the editor-only parts (which
 * runtime is in force, the profile, the bundled pi CLI, the notification surfaces) and hands
 * them in.
 */

import { execFile } from 'node:child_process';
import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { failureReason } from './failure-details';
import { l10n } from './l10n.ts';
import { npmRunEnv, planNpmRun } from './npm-run';
import { isTestedUpdate } from './tested-versions';

/* ------------------------------------------------------------------ *
 * Versions
 * ------------------------------------------------------------------ */

/** One version, once parsed into the parts the comparator reads. */
interface ParsedVersion {
	/** The numeric core, `x.y.z` as numbers. */
	readonly core: readonly number[];
	/** The prerelease identifiers, when the version carries one; a release has none. Numeric identifiers are kept as numbers, so they order numerically. */
	readonly pre?: readonly (string | number)[];
}

/**
 * One version, parsed — or `undefined` when it says nothing this comparator understands.
 *
 * The `v` some tools write and any build metadata (`+…`) are dropped; the rest must be a
 * dotted run of integers, optionally followed by a `-` prerelease. Anything else — `dev`,
 * a git sha, an empty string — is junk: the caller treats it as incomparable rather than
 * guessing where it sits.
 */
function parseVersion(value: string): ParsedVersion | undefined {
	const trimmed = value.trim().replace(/^[vV]/, '').replace(/\+.*$/, '');
	const dash = trimmed.indexOf('-');
	const coreText = dash === -1 ? trimmed : trimmed.slice(0, dash);
	const core = coreText.split('.').map(Number);
	if (core.length === 0 || core.some(part => !Number.isInteger(part) || part < 0)) {
		return undefined;
	}
	if (dash === -1) {
		return { core };
	}
	const preText = trimmed.slice(dash + 1).split('.');
	if (preText.some(part => part.length === 0)) {
		return undefined;
	}
	// A numeric identifier is kept as its number, so `2` orders before `10` — semver's rule,
	// which a string comparison would get backwards.
	const pre = preText.map(part => /^\d+$/.test(part) ? Number(part) : part);
	return { core, pre };
}

/** The plain order two runs of identifiers have, pairwise numeric, prefix-shorter first. */
function compareIdentifiers(a: readonly (string | number)[], b: readonly (string | number)[]): number {
	const length = Math.max(a.length, b.length);
	for (let index = 0; index < length; index += 1) {
		const left = a[index];
		const right = b[index];
		if (left === right) {
			continue;
		}
		if (left === undefined) {
			return -1;
		}
		if (right === undefined) {
			return 1;
		}
		// A numeric identifier exists only when both sides carry one at this spot; one number
		// and one word order by semver's rule: the number is the lower one.
		if (typeof left === 'number' && typeof right === 'number') {
			return left - right;
		}
		if (typeof left === 'number') {
			return -1;
		}
		if (typeof right === 'number') {
			return 1;
		}
		return left < right ? -1 : 1;
	}
	return 0;
}

/**
 * Whether a version is one the comparator can actually order.
 *
 * `compareVersions` never throws — a version it cannot parse falls back to plain string
 * order so an answer stays deterministic — but a caller that must **decide** (is this package
 * behind?) needs to know when the answer is not a version answer: `dev`, a git sha, an empty
 * string. This is the same parse the comparator does, said as a question.
 */
export function isComparableVersion(value: string): boolean {
	return parseVersion(value) !== undefined;
}

/**
 * How two versions order: negative when `a` is older, positive when newer, zero when equal.
 *
 * The comparison is semver-shaped — numbers compare as numbers, a release is newer than any
 * of its own prereleases, prerelease identifiers order as semver spells — and it never throws:
 * a version this module cannot parse falls back to plain string order, so the answer stays
 * deterministic for whatever a manifest or a registry happens to say.
 */
export function compareVersions(a: string, b: string): number {
	const left = parseVersion(a);
	const right = parseVersion(b);
	if (left === undefined || right === undefined) {
		const normalizedA = a.trim();
		const normalizedB = b.trim();
		if (normalizedA === normalizedB) {
			return 0;
		}
		return normalizedA < normalizedB ? -1 : 1;
	}
	const core = compareIdentifiers(left.core, right.core);
	if (core !== 0) {
		return core;
	}
	// A release has no prerelease part, which is exactly "higher than any prerelease".
	if (left.pre === undefined && right.pre === undefined) {
		return 0;
	}
	if (left.pre === undefined) {
		return 1;
	}
	if (right.pre === undefined) {
		return -1;
	}
	return compareIdentifiers(left.pre, right.pre);
}

/* ------------------------------------------------------------------ *
 * What can be updated
 * ------------------------------------------------------------------ */

/** The kinds of thing the check watches: the pi runtime, pi's npm packages, and the memory engine. */
export type UpdateKind = 'runtime' | 'package' | 'engine';

/** One candidate the check compared, as the caller gathered it — versions may be missing. */
export interface CandidateTarget {
	readonly kind: UpdateKind;
	/** What the notification and the sentence call it: `pi`, the package's name. */
	readonly name: string;
	readonly installed?: string;
	readonly latest?: string;
}

/** One thing that is behind, with both versions spelled. */
export interface UpdateTarget {
	readonly kind: UpdateKind;
	readonly name: string;
	readonly installed: string;
	readonly latest: string;
}

/**
 * The candidates that are actually behind.
 *
 * A candidate needs **both** versions to speak for it: a missing one (a runtime whose manifest
 * could not be read, a package installed from git with no version to compare) and a junk one
 * (a local build marked `dev`) are tolerated by being left out — the check reports only what it
 * can prove, and a downgrade is not an update. The input's order is kept, so the notification
 * reads the runtime first and the packages last.
 */
export function updatableTargets(candidates: readonly CandidateTarget[]): readonly UpdateTarget[] {
	const targets: UpdateTarget[] = [];
	for (const candidate of candidates) {
		const { kind, name, installed, latest } = candidate;
		if (installed === undefined || latest === undefined) {
			continue;
		}
		if (parseVersion(installed) === undefined || parseVersion(latest) === undefined) {
			continue;
		}
		if (compareVersions(installed, latest) < 0) {
			targets.push({ kind, name, installed, latest });
		}
	}
	return targets;
}

/**
 * The one sentence the notification and the status-bar tooltip carry after
 * `PiCode: updates available — `.
 *
 * Every part says what can be had and what is installed: the runtime as one update,
 * the packages as the product word counts them — because a profile can hold many, and
 * the count is what the sentence needs to stay readable.
 */
export function describeTargets(targets: readonly UpdateTarget[]): string {
	const parts: string[] = [];
	const packages = targets.filter(target => target.kind === 'package');
	for (const target of targets) {
		if (target.kind !== 'package') {
			// The engine's name is internal ("memory engine"): the sentence says it in the reader's language.
			const name = target.kind === 'engine' ? l10n.t('Memory engine') : target.name;
			parts.push(l10n.t('{0}: update to {1} available (now {2})', name, target.latest, target.installed));
		}
	}
	if (packages.length === 1) {
		const [only] = packages;
		parts.push(l10n.t('1 package: {0}, update to {1} available (now {2})', only.name, only.latest, only.installed));
	} else if (packages.length > 1) {
		parts.push(l10n.t('{0} packages have updates available: {1}', packages.length, packages.map(target => target.name).join(', ')));
	}
	return parts.join(', ');
}

/* ------------------------------------------------------------------ *
 * The snapshot globalState carries across restarts
 * ------------------------------------------------------------------ */

/**
 * Where one check's answer is stored in the editor, so it survives a restart.
 *
 * It lives here, beside the shape it holds, and not in `extension.ts` where it is written: the status
 * panel reads the same answer, and two spellings of the key would be one too many.
 */
// Old snapshots may contain upstream versions that were never compatibility-tested.
export const UPDATES_STATE_KEY = 'picode.updates.testedCheck';

/** What the editor stores after one check: when it ran, and what it found. */
export interface UpdatesSnapshot {
	readonly checkedAt: number;
	readonly targets: readonly UpdateTarget[];
}

/** The kinds that may appear in a stored target, as a set the reader checks against. */
const SNAPSHOT_KINDS: readonly UpdateKind[] = ['runtime', 'package', 'engine'];

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The stored value as a snapshot, or `undefined` when it says nothing this module understands.
 *
 * Everything globalState hands back is untrusted — an old build wrote it, a hand edited it —
 * so every field is checked before it is believed, and anything else reads as "no snapshot":
 * the next check will rebuild the truth anyway.
 */
export function parseSnapshot(value: unknown): UpdatesSnapshot | undefined {
	if (!isRecord(value) || typeof value['checkedAt'] !== 'number' || !Array.isArray(value['targets'])) {
		return undefined;
	}
	const targets: UpdateTarget[] = [];
	for (const raw of value['targets']) {
		if (!isRecord(raw)) {
			return undefined;
		}
		const { kind, name, installed, latest } = raw as Record<string, unknown>;
		if (!SNAPSHOT_KINDS.includes(kind as UpdateKind) || typeof name !== 'string' || typeof installed !== 'string' || typeof latest !== 'string') {
			return undefined;
		}
		targets.push({ kind: kind as UpdateKind, name, installed, latest });
	}
	return { checkedAt: value['checkedAt'], targets };
}

/* ------------------------------------------------------------------ *
 * The npm latest lookup
 * ------------------------------------------------------------------ */

/** The one fetch the lookup needs, as narrow as it can be — the shape `packages-registry.ts` uses. */
export type FetchFn = (url: string, init?: { signal?: AbortSignal }) => Promise<{ ok: boolean; status?: number; json: () => Promise<unknown> }>;

/** npm's registry; the `/latest` endpoint answers one package's newest version. */
const REGISTRY_LATEST_URL = 'https://registry.npmjs.org/';

/** The URL one package's latest lookup asks, scoped names encoded the way npm reads them. */
export function npmLatestUrl(name: string): string {
	return `${REGISTRY_LATEST_URL}${encodeURIComponent(name)}/latest`;
}

/** A lookup that never answers must not hold the check open: the request is cut at eight seconds. */
const LATEST_TIMEOUT_MS = 8_000;

/** What a lookup needs beside the name; everything is optional and defaults to the real thing. */
export interface LatestDependencies {
	/** The network. Defaults to the runtime's own `fetch`. */
	readonly fetchFn?: FetchFn;
	/** Where problems are said once; the check answers "no update" for that package either way. */
	readonly log?: (line: string) => void;
}

/**
 * The newest version npm knows for one package, or `undefined` when npm says nothing usable.
 *
 * Every failure — a network error, a non-OK status, a body without a version string — is
 * `undefined`, said out loud once through `log`, and never an update claim: a package the
 * registry could not be asked about is one the check stays silent on.
 */
export async function fetchNpmLatest(name: string, deps: LatestDependencies = {}): Promise<string | undefined> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), LATEST_TIMEOUT_MS);
	try {
		const fetchFn: FetchFn = deps.fetchFn ?? ((url, init) => fetch(url, init));
		const response = await fetchFn(npmLatestUrl(name), { signal: controller.signal });
		if (!response.ok) {
			deps.log?.(`updates: npm answered ${response.status} for ${name}`);
			return undefined;
		}
		const payload: unknown = await response.json();
		const version = isRecord(payload) ? payload['version'] : undefined;
		if (typeof version !== 'string' || version.length === 0) {
			deps.log?.(`updates: npm's answer for ${name} carries no version`);
			return undefined;
		}
		return version;
	} catch (error) {
		deps.log?.(`updates: the lookup for ${name} failed (${error instanceof Error ? error.message : String(error)})`);
		return undefined;
	} finally {
		clearTimeout(timer);
	}
}

/* ------------------------------------------------------------------ *
 * The update run
 * ------------------------------------------------------------------ */

/** One process run: whether it exited cleanly, and what pi said on its error stream. */
export interface SpawnOutcome {
	readonly ok: boolean;
	readonly stderr: string;
}

/** The options a spawn needs; the test's fake reads them, the real one hands them to `execFile`. */
export interface SpawnOptions {
	readonly env: NodeJS.ProcessEnv;
	readonly windowsHide: boolean;
	readonly timeoutMs: number;
	/** Run through the shell, which is how the npm shim fallback runs (`npm.cmd`). */
	readonly shell?: boolean;
}

/** The process run, injectable so a test can observe what would have been executed. */
export type SpawnFn = (file: string, args: readonly string[], options: SpawnOptions) => Promise<SpawnOutcome>;

/** What an update run needs beside the target, resolved by the caller (`extension.ts`). */
export interface UpdateRunContext {
	/** Exact release admitted by the tested-versions feed. */
	readonly version: string;
	readonly installedVersions: Readonly<Record<string, string | null | undefined>>;
	readonly testedVersions: unknown;
	/** The exact list of everything that version brings (`fetchAgentList`); without it nothing is installed. */
	readonly agentList: string | undefined;
	/** The pi CLI's entry, already checked for existence by the caller. */
	readonly cliEntry: string;
	/** The directory holding the runtime's `node_modules` — what npm reinstalls into. */
	readonly runtimeDir: string;
	/** The profile in force — handed to pi as `PI_CODING_AGENT_DIR`. */
	readonly profileDir: string;
	/** npm's CLI script, resolved by the caller (`extension.ts`). `undefined` plans the npm shim through a quoted shell. */
	readonly npmCli?: string;
	/** The process run. Defaults to `execFile` with an args array. */
	readonly spawn?: SpawnFn;
}

/** The npm package the runtime is installed from, and the one npm reinstalls when updating it. */
export const PI_RUNTIME_PACKAGE = '@earendil-works/pi-coding-agent';

/** How long each half of the update may run — the runtime and then every package, so a generous leash. */
export const UPDATE_TIMEOUT_MS = 300_000;

/**
 * The npm lockfile a version of the agent is installed from, checked: that version and nothing else at
 * the top, and every package inside it from npm with its sum. `undefined` when anything is off.
 */
export function agentManifest(list: string | undefined, version: string): string | undefined {
	try {
		const lock = JSON.parse(list ?? '') as { lockfileVersion?: unknown; packages?: Record<string, { dependencies?: Record<string, unknown>; version?: unknown; resolved?: unknown; integrity?: unknown }> };
		const { '': root, ...inner } = lock.packages ?? {};
		const wanted = JSON.stringify({ [PI_RUNTIME_PACKAGE]: version });
		const complete = Object.entries(inner).every(([path, entry]) => /^(?:(?:^|\/)node_modules\/(?:@[\w.-]+\/)?[\w.-]+)+$/.test(path) && !/(?:^|\/)\.{1,2}(?:\/|$)/.test(path)
			&& typeof entry.resolved === 'string' && entry.resolved.startsWith('https://registry.npmjs.org/')
			&& typeof entry.integrity === 'string' && entry.integrity.startsWith('sha512-'));
		if (lock.lockfileVersion !== 3 || JSON.stringify(root?.dependencies) !== wanted || inner[`node_modules/${PI_RUNTIME_PACKAGE}`]?.version !== version || !complete) {
			return undefined;
		}
		return `${JSON.stringify({ name: 'picode-agent', dependencies: root!.dependencies }, undefined, 2)}\n`;
	} catch {
		return undefined;
	}
}

/**
 * One update of everything pi owns, run now.
 *
 * It installs from the list that was tested (`updates/stable/agent`), the same one the release was
 * built with, so both ways of getting a version leave the same files.
 *
 * The runtime is updated with npm — not `pi update --self`. pi refuses to self-update a bundled
 *    install: it is not under a global npm root, and on Windows pi will not infer a custom
 *    prefix, so it answers with the `Location of pi executable: …` line instead of updating.
 *    PiCode installed the runtime with npm at build time, so it updates it the same way.
 *
 *    The run is planned by `npm-run.ts`: node over npm's own CLI script, a real arguments
 *    array, no shell. This is the spawn a side-by-side build's spaced install folder broke —
 *    the shell concatenated `--prefix <runtimeDir>` on its spaces and npm read a prefix that
 *    does not exist plus two junk arguments (`-`, `experimental2\resources\pi-runtime`). With
 *    no shell there is nothing to split on; the fallback's quoting keeps the same guarantee
 *    when npm's CLI script cannot be found.
 * Packages are handled separately so a bulk update cannot bypass the tested-versions list.
 * The run has a five-minute leash and a failure ends in one sentence the notification
 * can show as-is, carrying the last meaningful line of the command's stderr.
 */
export async function runPiUpdate(context: UpdateRunContext): Promise<{ ok: boolean; message: string }> {
	if (!isTestedUpdate(context.testedVersions, 'pi', context.installedVersions, context.version)) {
		return { ok: false, message: l10n.t('PiCode could not update its agent.') };
	}
	const manifest = agentManifest(context.agentList, context.version);
	if (manifest === undefined) {
		return { ok: false, message: l10n.t('PiCode could not update its agent.') };
	}
	const writeList = async (): Promise<void> => {
		await writeFile(join(context.runtimeDir, 'package-lock.json'), context.agentList!);
		await writeFile(join(context.runtimeDir, 'package.json'), manifest);
		await rm(join(context.runtimeDir, 'node_modules', '.package-lock.json'), { force: true });
	};
	const failed = (outcome: SpawnOutcome, plain: string, withReason: (reason: string) => string): { ok: boolean; message: string } => {
		const reason = failureReason(outcome.stderr);
		return { ok: false, message: reason === undefined ? plain : withReason(reason) };
	};
	const run = async (spawn: SpawnFn): Promise<{ ok: boolean; message: string }> => {
		const npmPlan = planNpmRun([
			'install',
			'--prefix', context.runtimeDir,
			'--no-audit', '--no-fund',
		], { npmCli: context.npmCli });
		await writeList();
		const runtime = await spawn(npmPlan.file, npmPlan.args, {
			env: npmRunEnv(npmPlan, { ...process.env, PI_CODING_AGENT_DIR: context.profileDir }),
			windowsHide: true,
			timeoutMs: UPDATE_TIMEOUT_MS,
			shell: npmPlan.shell,
		});
		if (!runtime.ok) {
			return failed(runtime, l10n.t('PiCode could not update its agent.'), reason => l10n.t('PiCode could not update its agent: {0}', reason));
		}
		// npm rewrites these files its own way: they go back to the bytes every copy of PiCode carries.
		await writeList();
		return { ok: true, message: l10n.t('PiCode updated.') };
	};
	const spawn: SpawnFn = context.spawn ?? defaultSpawn;
	try {
		return await run(spawn);
	} catch (error) {
		return { ok: false, message: l10n.t('PiCode could not be updated ({0}).', error instanceof Error ? error.message : String(error)) };
	}
}

/** The real spawn: `execFile` with an **args array only**, so nothing pi is handed is a shell string. */
function defaultSpawn(file: string, args: readonly string[], options: SpawnOptions): Promise<SpawnOutcome> {
	return new Promise(resolve => {
		execFile(file, args, {
			env: options.env,
			windowsHide: options.windowsHide,
			timeout: options.timeoutMs,
			shell: options.shell === true,
		}, (error, _stdout, stderr) => {
			resolve({
				ok: error === null,
				stderr: typeof stderr === 'string' && stderr.length > 0 ? stderr : (error?.message ?? ''),
			});
		});
	});
}
