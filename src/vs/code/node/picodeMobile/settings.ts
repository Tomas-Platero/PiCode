/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { join } from 'node:path';
import { type BridgeChildConfig, startConfigProblem } from './childProtocol.js';
import { checkFolders, type FolderRules } from './folders.js';
import { addressProblem, chooseAddress, classifyAddress, type OfferedAddress } from './network.js';

/** The user's choices, as the settings hold them. */
export interface MobileSettings {
	readonly enabled: boolean;
	readonly host: string;
	readonly port: number;
	readonly folders: readonly string[];
	/** Also reach this computer away from home through an OpenTunnel address. Off by default. */
	readonly tunnelEnabled: boolean;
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
export const MOBILE_SETTING_TUNNEL_ENABLED = 'picode.mobile.tunnelEnabled';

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
	if (settings.folders.length === 0) {
		return { problem: 'Choose at least one folder the phone may work in.' };
	}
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
		...(settings.tunnelEnabled ? { tunnel: true } : {}),
	};
	const problem = startConfigProblem(config);
	return problem === undefined ? config : { problem };
}
