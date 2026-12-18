/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { join } from 'node:path';
import type { PiLaunchSpec } from './piProcess.js';

export interface PiLauncherPaths {
	/** The binary that runs the script: the editor's own executable, used as plain Node. */
	execPath: string;
	/** `resources/pi-runtime/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js`. */
	cliPath: string;
	/** PiCode's own pi profile (`<data>/pi-agent`). Every session the phone starts lives there, never in `~/.pi`. */
	profileDir: string;
}

/** Where PiCode's pi keeps its transcripts. The same folder the editor's session list reads. */
export function sessionsDirOf(profileDir: string): string {
	return join(profileDir, 'sessions');
}

/**
 * How to start pi in RPC mode: the editor's own executable as Node (`ELECTRON_RUN_AS_NODE`) running
 * the pi that ships with the editor, against PiCode's profile. No shell, no `.cmd` shim, and nothing
 * from the pi on the PATH. `resumeId` was validated by the session manager as letters, digits and
 * dashes before it gets here.
 */
export function piLaunchSpec(paths: PiLauncherPaths, context: { resumeId?: string } = {}): PiLaunchSpec {
	const resume = context.resumeId ? ['--session', context.resumeId] : [];
	return {
		command: paths.execPath,
		args: [paths.cliPath, '--mode', 'rpc', ...resume],
		env: { ELECTRON_RUN_AS_NODE: '1', PI_CODING_AGENT_DIR: paths.profileDir },
	};
}
