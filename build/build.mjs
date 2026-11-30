/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// `npm run build`: the whole build in one command, on any operating system.
//
//   npm run build                       portable PiCode pack, the same product that is published
//   npm run build -- --installer        also build the installer (off by default)
//
// It only sets the environment `build/build.sh` reads and runs it, so it works the same way on
// Windows, macOS and Linux (an inline `VAR=value command` does not work in cmd).

import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);

function fail(message) {
	console.error(message);
	process.exit(1);
}

const env = { ...process.env };
let installer = false;
const passthrough = [];

for (let i = 0; i < args.length; i++) {
	const arg = args[i];
	if (arg === '--installer') {
		installer = true;
	} else {
		passthrough.push(arg);
	}
}

// PiCode ships as one product: a local build is that same product, sealed the way a release is
// (build.sh still names it `stable` internally), whatever the branch.
env.PICODE_CHANNEL = 'stable';

if (!installer) {
	env.PICODE_SKIP_INSTALLER = 'yes';
}

const result = spawnSync('bash', [join(root, 'build', 'build.sh'), ...passthrough], { cwd: root, env, stdio: 'inherit' });
if (result.error) {
	fail(`Could not run bash (${result.error.message}). On Windows, install Git for Windows and run this from its terminal.`);
}
process.exit(result.status ?? 1);
