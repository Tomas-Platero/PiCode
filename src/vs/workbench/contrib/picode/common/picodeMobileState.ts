/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Pure helpers for the phone settings page and its status bar item: what a bridge state means for
 * the screen, how a last-seen time reads, and how the folder list is edited. The texts themselves
 * are written by the callers, so they can be translated.
 */

/** How the away-from-home tunnel stands, as the windows show it. */
export type MobileTunnelStatus =
	| { readonly state: 'starting' }
	| { readonly state: 'ready'; readonly host: string }
	| { readonly state: 'offline'; readonly reason?: string }
	| { readonly state: 'failed'; readonly reason: string };

export type MobileBridgeState =
	| { readonly kind: 'off' }
	| { readonly kind: 'starting' }
	| { readonly kind: 'running'; readonly port: number; readonly fingerprint: string; readonly tunnel?: MobileTunnelStatus }
	| { readonly kind: 'error'; readonly reason: string };

export interface MobileAddress {
	readonly address: string;
	readonly kind: 'this-computer' | 'local-network' | 'tailscale';
	readonly exposed: boolean;
}

export const MOBILE_SETTING_ENABLED = 'picode.mobile.enabled';
export const MOBILE_SETTING_HOST = 'picode.mobile.host';
export const MOBILE_SETTING_PORT = 'picode.mobile.port';
export const MOBILE_SETTING_FOLDERS = 'picode.mobile.folders';
export const MOBILE_SETTING_DEFAULT_MODEL = 'picode.mobile.defaultModel';
export const MOBILE_SETTING_DEFAULT_THINKING = 'picode.mobile.defaultThinking';
export const MOBILE_SETTING_DEFAULT_PLAN = 'picode.mobile.defaultPlan';
export const MOBILE_SETTING_VOICE_ENABLED = 'picode.mobile.voiceEnabled';
export const MOBILE_SETTING_VOICE_LANGUAGE = 'picode.mobile.voiceLanguage';
export const MOBILE_SETTING_VOICE_INTERIM = 'picode.mobile.voiceInterim';
export const MOBILE_SEEN_EXPLAINER_KEY = 'picode.mobile.seenExplainer';

/** What the panel shows about dictation; computed on this computer, never editable from the phone. */
export interface MobileTranscriptionStatus {
	readonly provider: 'whisper' | 'openai' | 'deepgram' | 'unknown';
	readonly model?: string;
	readonly ready: boolean;
	readonly detail?: string;
}

/** What the status bar shows: nothing while the feature is off, otherwise one of three looks. */
export type MobileStatusLook = 'hidden' | 'working' | 'ready' | 'problem';

export function statusLook(enabled: boolean, state: MobileBridgeState): MobileStatusLook {
	if (!enabled && state.kind === 'off') {
		return 'hidden';
	}
	switch (state.kind) {
		case 'running': return 'ready';
		case 'error': return 'problem';
		default: return 'working';
	}
}

/** The same files, whatever the order. */
export function sameFiles(a: readonly string[], b: readonly string[]): boolean {
	return a.length === b.length && [...a].sort().every((file, index) => file === [...b].sort()[index]);
}

/** How long ago a phone was last seen, as a number a translated sentence can use. */
export type LastSeen =
	| { readonly unit: 'never' }
	| { readonly unit: 'now' }
	| { readonly unit: 'minutes' | 'hours' | 'days'; readonly count: number };

export function lastSeenSince(now: number, seen: number | null): LastSeen {
	if (seen === null || !Number.isFinite(seen)) {
		return { unit: 'never' };
	}
	const minutes = Math.floor(Math.max(0, now - seen) / 60_000);
	if (minutes < 1) {
		return { unit: 'now' };
	}
	if (minutes < 60) {
		return { unit: 'minutes', count: minutes };
	}
	const hours = Math.floor(minutes / 60);
	return hours < 48 ? { unit: 'hours', count: hours } : { unit: 'days', count: Math.floor(hours / 24) };
}

const sameFolder = (a: string, b: string) => a.replace(/[\\/]+$/, '').toLowerCase() === b.replace(/[\\/]+$/, '').toLowerCase();

/** The list with this folder added; one that is already there (any case, trailing slash or not) is not added twice. */
export function withFolder(list: readonly string[], folder: string): string[] {
	return list.some(item => sameFolder(item, folder)) ? [...list] : [...list, folder];
}

export function withoutFolder(list: readonly string[], folder: string): string[] {
	return list.filter(item => !sameFolder(item, folder));
}

/** The open folders that are not in the list yet. */
export function foldersToOffer(open: readonly string[], list: readonly string[]): string[] {
	return open.filter(folder => !list.some(item => sameFolder(item, folder)));
}

/**
 * The choices for the address picker. The address that is set stays in the list even when this
 * computer no longer has it, so the page can say it changed instead of silently showing another one.
 */
export function addressChoices(offered: readonly MobileAddress[], current: string): { readonly address: string; readonly kind: MobileAddress['kind'] | 'gone'; readonly exposed: boolean }[] {
	const choices: { address: string; kind: MobileAddress['kind'] | 'gone'; exposed: boolean }[] = offered.map(a => ({ address: a.address, kind: a.kind, exposed: a.exposed }));
	if (!choices.some(choice => choice.address === current)) {
		choices.unshift({ address: current, kind: 'gone', exposed: false });
	}
	return choices;
}
