/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved. Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/**
 * The code review switch, read and written through Gentle AI's own program (`review mode`), so the
 * settings page and the chat's `/gentle:rdd` always agree. Gentle keeps two sources: one for every
 * project and one per project; "any off wins", so a project can only turn reviews off, never on.
 */

import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import * as path from 'node:path';

export const REVIEW_MODE_COMMAND = 'picode.review.mode';
export const REVIEW_MODE_SET_COMMAND = 'picode.review.setMode';

export interface ReviewModeState {
	/** The bundled Gentle AI program was found: without it there is nothing to switch. */
	readonly available: boolean;
	/** Reviews are on for every project (nobody turned them off machine-wide). */
	readonly everywhere: boolean;
	/** The open project, when it is a git repository Gentle can keep an exception for. */
	readonly project?: { readonly name: string; readonly on: boolean };
}

export type ReviewModeChange = { readonly scope: 'everywhere' | 'project'; readonly on: boolean };

/** What one `review mode` status answers, reduced to its two sources. */
export function parseReviewModeStatus(stdout: string): { readonly global: string; readonly clone: string } | undefined {
	try {
		const value = JSON.parse(stdout) as { status?: { global?: unknown; clone_local?: unknown } };
		const status = value.status;
		if (typeof status !== 'object' || status === null) {
			return undefined;
		}
		return { global: typeof status.global === 'string' ? status.global : '', clone: typeof status.clone_local === 'string' ? status.clone_local : '' };
	} catch {
		return undefined;
	}
}

/** The bundled program, beside pi's runtime, at the version the product pins. */
export function reviewBinary(runtimeRoot: string): string | undefined {
	const distribution = path.resolve(runtimeRoot, '..', 'gentle-ai');
	try {
		const pin = JSON.parse(readFileSync(path.join(distribution, 'pin.json'), 'utf8')) as { gentleAiVersion?: unknown };
		if (typeof pin.gentleAiVersion !== 'string') {
			return undefined;
		}
		const binary = path.join(distribution, `v${pin.gentleAiVersion}`, process.platform === 'win32' ? 'gentle-ai.exe' : 'gentle-ai');
		return existsSync(binary) ? binary : undefined;
	} catch {
		return undefined;
	}
}

/** The same isolation the chat's review uses: Gentle's state lives in PiCode's profile, never in the home folder. */
export function reviewEnv(profile: string, base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
	const env = Object.fromEntries(Object.entries(base).filter(([name]) => !name.toUpperCase().startsWith('GENTLE_AI_')));
	return {
		...env,
		GENTLE_AI_HOME: path.join(profile, 'gentle-review'),
		GENTLE_AI_PI_CONFIG_DIR: path.join(profile, 'gentle-ai'),
		GENTLE_PI_CONFIG_HOME: path.join(profile, 'gentle-ai'),
		GENTLE_AI_NO_SELF_UPDATE: '1',
		GENTLE_AI_TELEMETRY: '0',
		PI_CODING_AGENT_DIR: profile,
	};
}

function run(binary: string, args: readonly string[], profile: string): Promise<{ ok: boolean; stdout: string }> {
	return new Promise(resolve => {
		execFile(binary, [...args], { env: reviewEnv(profile), windowsHide: true, timeout: 15_000 }, (error, stdout) => {
			resolve({ ok: error === null, stdout: String(stdout ?? '') });
		});
	});
}

export async function readReviewMode(runtimeRoot: string, profile: string, folder: string | undefined): Promise<ReviewModeState> {
	const binary = reviewBinary(runtimeRoot);
	if (binary === undefined) {
		return { available: false, everywhere: false };
	}
	const global = parseReviewModeStatus((await run(binary, ['review', 'mode', 'status', '--global-only', '--json'], profile)).stdout);
	const everywhere = global?.global !== 'off';
	if (folder === undefined) {
		return { available: true, everywhere };
	}
	// A folder that is not a git repository has no per-project source: the row is not shown.
	const both = await run(binary, ['review', 'mode', 'status', '--cwd', folder, '--json'], profile);
	const status = both.ok ? parseReviewModeStatus(both.stdout) : undefined;
	return status === undefined
		? { available: true, everywhere }
		: { available: true, everywhere, project: { name: path.basename(folder), on: status.clone !== 'off' } };
}

export async function changeReviewMode(runtimeRoot: string, profile: string, folder: string | undefined, change: ReviewModeChange): Promise<boolean> {
	const binary = reviewBinary(runtimeRoot);
	if (binary === undefined || (change.scope === 'project' && folder === undefined)) {
		return false;
	}
	const verb = change.on ? 'enable' : 'disable';
	const args = change.scope === 'everywhere'
		? ['review', 'mode', verb, '--scope', 'global', '--global-only', '--json']
		: ['review', 'mode', verb, '--scope', 'clone', '--cwd', folder as string, '--json'];
	return (await run(binary, args, profile)).ok;
}
