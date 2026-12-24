/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * A plugin reaches the agent only when the person installed it here: from a list or a repository,
 * or as a folder written with its full path. The editor also finds plugins other programs
 * installed, and those must not start anything in PiCode.
 */
export function isInstalledByPerson(folder: string, fromMarketplace: boolean, locations: Record<string, boolean>, home: string, ignoreCase: boolean): boolean {
	if (fromMarketplace) {
		return true;
	}
	const normalize = (value: string) => {
		const clean = value.replace(/\\/g, '/').replace(/\/+$/, '');
		return ignoreCase ? clean.toLowerCase() : clean;
	};
	const wanted = normalize(folder);
	return Object.entries(locations).some(([key, enabled]) => enabled !== false
		&& normalize(key.trim().replace(/^~(?=$|[\\/])/, () => home)) === wanted);
}

/** The parser always writes a `cwd` key, empty when the plugin named none. */
export function serverWithCwd<T extends object>(configuration: T, defaultCwd: string | undefined): T & { cwd?: string } {
	const own = (configuration as { cwd?: string }).cwd;
	return { ...configuration, cwd: own ?? defaultCwd };
}
