/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The npm command that installs a nested package from a script. `npm_command` names whatever npm
 * command started the script, so under `npm run` it is `run-script`, which installs nothing.
 */
export function npmInstallCommand(npmCommand: string | undefined): 'ci' | 'install' {
	return npmCommand === 'install' ? 'install' : 'ci';
}
