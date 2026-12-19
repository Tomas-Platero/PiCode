/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { join } from 'node:path';
import { type BridgeChildConfig, startConfigProblem } from './childProtocol.js';
import { checkFolders, type FolderRules } from './folders.js';
import { addressProblem, type OfferedAddress } from './network.js';
import { relayHostProblem, type RelayIdentity } from './relayIdentity.js';

/** The user's choices, as the settings hold them. */
export interface MobileSettings {
	readonly enabled: boolean;
	readonly host: string;
	readonly port: number;
	readonly folders: readonly string[];
	/** Also reach this computer through the relay, away from home. Off by default. */
	readonly relayEnabled: boolean;
	/** The relay's address, like `picode-relay.example.workers.dev`. */
	readonly relayHost: string;
	/** Refuse phones that cannot use a fresh key per connection. Off until every paired phone can. */
	readonly relayRequireFreshKey: boolean;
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
export const MOBILE_SETTING_RELAY_ENABLED = 'picode.mobile.relayEnabled';
export const MOBILE_SETTING_RELAY_HOST = 'picode.mobile.relayHost';
export const MOBILE_SETTING_RELAY_REQUIRE_FRESH = 'picode.mobile.relayRequireFreshKey';

export const DEFAULT_MOBILE_HOST = '127.0.0.1';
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
/**
 * What to start the bridge with, or why it cannot start. `relay` is this computer's room at the relay,
 * read from the secure store; it is needed only when the relay is on.
 */
export function childConfigFor(settings: MobileSettings, paths: MobilePaths, environment: MobileEnvironment, relay?: RelayIdentity): BridgeChildConfig | { readonly problem: string } | undefined {
	if (!settings.enabled) {
		return undefined;
	}
	const addressIssue = addressProblem(settings.host, environment.addresses);
	if (addressIssue !== undefined) {
		return { problem: addressIssue };
	}
	if (settings.folders.length === 0) {
		return { problem: 'Choose at least one folder the phone may work in.' };
	}
	// One unusable folder stops the start: silently dropping it would hide a choice the person made.
	const folders = checkFolders(settings.folders, environment.folderRules);
	if (folders.rejected.length > 0) {
		return { problem: `${folders.rejected[0].path}: ${folders.rejected[0].reason}` };
	}
	let relayConfig: BridgeChildConfig['relay'];
	if (settings.relayEnabled) {
		const hostIssue = relayHostProblem(settings.relayHost);
		if (hostIssue !== undefined) {
			return { problem: hostIssue };
		}
		if (relay === undefined) {
			return { problem: 'PiCode could not keep the relay keys safe on this computer, so the relay stays off.' };
		}
		relayConfig = { host: settings.relayHost.trim().toLowerCase(), room: relay.room, hostSecret: relay.hostSecret, key: relay.key, ...(settings.relayRequireFreshKey ? { requireFreshKey: true } : {}) };
	}
	const config: BridgeChildConfig = {
		host: settings.host,
		port: settings.port,
		roots: folders.accepted,
		stateDir: mobileStateDir(paths.userDataPath),
		execPath: paths.execPath,
		cliPath: piCliPath(paths.distributionRoot),
		profileDir: paths.profileDir,
		...(relayConfig !== undefined ? { relay: relayConfig } : {}),
	};
	const problem = startConfigProblem(config);
	return problem === undefined ? config : { problem };
}
