/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { join } from 'node:path';
import { type BridgeChildConfig, startConfigProblem } from './childProtocol.js';
import { checkFolders, type FolderRules } from './folders.js';
import { addressProblem, chooseAddress, classifyAddress, type OfferedAddress } from './network.js';
import { normalizeSharedSettings, type MobileSharedSettings } from './sharedSettings.js';

/** The user's choices, as the settings hold them. */
export interface MobileSettings {
	readonly enabled: boolean;
	readonly host: string;
	readonly port: number;
	readonly folders: readonly string[];
	/** Shared options edited in Remote Mobile's panel; absent fields mean PiCode's defaults. */
	readonly defaultModel?: string;
	readonly defaultThinking?: string;
	readonly defaultPlan?: boolean;
	readonly voiceEnabled?: boolean;
	readonly voiceLanguage?: string;
	readonly voiceInterim?: boolean;
}

/** Where things are on this computer. */
export interface MobilePaths {
	/** The folder holding `resources/` (the install, or the portable pack). */
	readonly distributionRoot: string;
	/** The editor's own executable. */
	readonly execPath: string;
	/** PiCode's own pi profile. */
	readonly profileDir: string;
	/** `<user data>`: this feature keeps its own folder there, outside the synced profile. */
	readonly userDataPath: string;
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

/** Keys that only change shared behaviour and reach the running child without restarting it. */
export const MOBILE_SHARED_SETTING_KEYS = [
	MOBILE_SETTING_DEFAULT_MODEL,
	MOBILE_SETTING_DEFAULT_THINKING,
	MOBILE_SETTING_DEFAULT_PLAN,
	MOBILE_SETTING_VOICE_ENABLED,
	MOBILE_SETTING_VOICE_LANGUAGE,
	MOBILE_SETTING_VOICE_INTERIM,
] as const;

/** The shared part of the settings, normalized for the bridge child and the phone. */
export function sharedSettingsOf(settings: MobileSettings): MobileSharedSettings {
	return normalizeSharedSettings({
		defaultModel: settings.defaultModel,
		defaultThinking: settings.defaultThinking,
		defaultPlan: settings.defaultPlan,
		voiceEnabled: settings.voiceEnabled,
		voiceLanguage: settings.voiceLanguage,
		voiceInterim: settings.voiceInterim,
	});
}

/** Empty means "choose the best address available now" (see `chooseAddress`). */
export const DEFAULT_MOBILE_HOST = '';
export const DEFAULT_MOBILE_PORT = 8787;

export function mobileStateDir(userDataPath: string): string {
	return join(userDataPath, 'mobile');
}

export function piCliPath(distributionRoot: string): string {
	return join(distributionRoot, 'resources', 'pi-runtime', 'node_modules', '@earendil-works', 'pi-coding-agent', 'dist', 'bundle', 'cli.js');
}

/** What this computer offers right now: the addresses the phone may use and the rules for folders. */
export interface MobileEnvironment {
	readonly addresses: readonly OfferedAddress[];
	readonly folderRules: FolderRules;
}

/** What to start the bridge with, or why it cannot start. Feature off is not an error: it is `undefined`. */
export function childConfigFor(settings: MobileSettings, paths: MobilePaths, environment: MobileEnvironment): BridgeChildConfig | { readonly problem: string } | undefined {
	if (!settings.enabled) {
		return undefined;
	}
	// An address that could never be offered (wildcard, public, garbage) is still refused; a good
	// address that went away with a network is replaced by the best one this computer has now.
	const configuredHost = settings.host.trim();
	if (configuredHost.length > 0 && classifyAddress(configuredHost) === undefined) {
		return { problem: addressProblem(configuredHost, environment.addresses) ?? 'Choose one address of this computer: this computer only, your local network or Tailscale.' };
	}
	const host = chooseAddress(configuredHost, environment.addresses);
	if (host === undefined) {
		return { problem: 'This computer has no usable network address.' };
	}
	// With no folder yet (a first run, a window with nothing open) a phone can pair and nothing else:
	// it sees and starts nothing until PiCode opens a folder, which reaches the running bridge live.
	// One unusable folder stops the start: silently dropping it would hide a choice the person made.
	const folders = checkFolders(settings.folders, environment.folderRules);
	if (folders.rejected.length > 0) {
		return { problem: `${folders.rejected[0].path}: ${folders.rejected[0].reason}` };
	}
	const config: BridgeChildConfig = {
		host,
		port: settings.port,
		roots: folders.accepted,
		stateDir: mobileStateDir(paths.userDataPath),
		execPath: paths.execPath,
		cliPath: piCliPath(paths.distributionRoot),
		profileDir: paths.profileDir,
		// The away-from-home tunnel always starts with Remote Mobile: one switch, no second step.
		tunnel: true,
		shared: sharedSettingsOf(settings),
	};
	const problem = startConfigProblem(config);
	return problem === undefined ? config : { problem };
}
