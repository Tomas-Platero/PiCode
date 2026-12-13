/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Installs the few packages the connector tests and their types load from the repository root, for jobs that
 * do not run the editor's full `npm ci` (`.github/workflows/pins.yml`). Versions come from the
 * root lockfile. They are installed aside and moved in, so npm never reads the root manifest.
 *
 *   node build/test-deps.mjs
 */

import { execSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const REPO = resolve(import.meta.dirname, '..');
const NEEDED = ['playwright', 'typescript', '@vscode/windows-mutex', '@earendil-works/pi-coding-agent', '@types/node'];

/** `name@version` for each package, keeping npm aliases (`typescript@npm:...`). */
export function testDependencySpecs(lock, names = NEEDED) {
	return names.map(name => {
		const entry = lock.packages?.[`node_modules/${name}`];
		if (!entry?.version) { throw new Error(`${name} is not in the lockfile`); }
		return entry.name && entry.name !== name ? `${name}@npm:${entry.name}@${entry.version}` : `${name}@${entry.version}`;
	});
}

/** Moves a directory, copying it when the destination is on another drive (`rename` cannot cross them). */
export function moveDirectory(from, to, rename = renameSync) {
	try {
		rename(from, to);
	} catch (error) {
		if (error.code !== 'EXDEV') { throw error; }
		cpSync(from, to, { recursive: true, verbatimSymlinks: true });
		rmSync(from, { recursive: true, force: true });
	}
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const target = join(REPO, 'node_modules');
	if (existsSync(target)) {
		process.stdout.write('node_modules is already there; nothing to install\n');
	} else {
		const specs = testDependencySpecs(JSON.parse(readFileSync(join(REPO, 'package-lock.json'), 'utf8')));
		const aside = mkdtempSync(join(process.env.RUNNER_TEMP ?? tmpdir(), 'picode-test-deps-'));
		writeFileSync(join(aside, 'package.json'), '{ "private": true }\n');
		execSync(`npm install --no-audit --no-fund ${specs.map(spec => `"${spec}"`).join(' ')}`, { cwd: aside, stdio: 'inherit', env: { ...process.env, PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: '1' } });
		moveDirectory(join(aside, 'node_modules'), target);
	}
}
