#!/usr/bin/env node
/*
 * piece-lists -- the exact versions of everything a pinned piece brings with it.
 *
 * PiCode pins pi, gentle-pi, gentle-engram and pi-web-access at one version each, but each of them asks
 * npm for ranges of other packages, so two computers could end up with different ones inside. These lists
 * close that: what was tested is what the release carries and what every copy of PiCode installs.
 *
 *   node build/piece-lists.mjs agent [<version>]   the pinned pi (or that one), as npm's own lockfile, in
 *                                                  `updates/stable/agent/<version>.json`: the build and the
 *                                                  update button of the app install from it
 *   node build/piece-lists.mjs packages            the packages, in `extensions/picode/src/product-inner.ts`:
 *                                                  they share a profile with what the person installed, so
 *                                                  they travel as npm overrides and not as a lockfile
 *
 * `build/pins.mjs bump` writes them when a pin moves. Nothing is installed: npm only resolves.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const REPO = resolve(import.meta.dirname, '..');
export const AGENT_LISTS = join(REPO, 'updates', 'stable', 'agent');
export const INNER_FILE = join(REPO, 'extensions', 'picode', 'src', 'product-inner.ts');
const AGENT_PACKAGE = '@earendil-works/pi-coding-agent';
/** Copies of PiCode that have not updated for a while may still be offered an earlier one. */
const KEPT_AGENT_LISTS = 5;
const EXACT = /^\d+\.\d+\.\d+$/;

const compare = (a, b) => {
	const [x, y] = [a, b].map(version => version.split(/[.-]/).map(Number));
	return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
};

/** npm's answer for one package at one version, on its own: a parsed lockfile. */
function resolveAlone(name, version) {
	if (!EXACT.test(version)) {
		throw new Error(`Not an exact version: ${name}@${version}`);
	}
	const dir = mkdtempSync(join(tmpdir(), 'picode-pieces-'));
	try {
		writeFileSync(join(dir, 'package.json'), JSON.stringify({ private: true, dependencies: { [name]: version } }));
		execFileSync('npm install --package-lock-only --ignore-scripts --no-audit --no-fund --loglevel=error', { cwd: dir, shell: true, stdio: ['ignore', 'ignore', 'inherit'] });
		return JSON.parse(readFileSync(join(dir, 'package-lock.json'), 'utf8'));
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

/** Fails unless every package of a lockfile comes from npm with its sum. */
function assertComplete(lock) {
	for (const [path, entry] of Object.entries(lock.packages)) {
		if (path !== '' && (!entry.resolved?.startsWith('https://registry.npmjs.org/') || !entry.integrity?.startsWith('sha512-'))) {
			throw new Error(`${path} does not come from npm with a sum`);
		}
	}
	return lock;
}

export function writeAgentList(version, dir = AGENT_LISTS) {
	const lock = assertComplete(resolveAlone(AGENT_PACKAGE, version));
	const { name: _name, ...rest } = lock;
	mkdirSync(dir, { recursive: true });
	writeFileSync(join(dir, `${version}.json`), `${JSON.stringify({ name: 'picode-agent', ...rest, packages: { ...lock.packages, '': { name: 'picode-agent', dependencies: { [AGENT_PACKAGE]: version } } } }, undefined, 2)}\n`);
	const lists = readdirSync(dir).filter(file => /^\d+\.\d+\.\d+\.json$/.test(file)).sort((a, b) => compare(a.slice(0, -5), b.slice(0, -5)));
	for (const old of lists.slice(0, -KEPT_AGENT_LISTS)) {
		rmSync(join(dir, old));
	}
}

/**
 * The npm overrides that hold everything inside a package at the versions of a lockfile. Packages it
 * only expects to find beside it (pi's own) are left out: pi gives it those. When a package appears at
 * two versions the newest goes first, because npm takes the first one a range could mean.
 */
export function innerVersions(lock, name) {
	const found = new Set();
	for (const [path, entry] of Object.entries(lock.packages)) {
		const inner = path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length);
		if (path !== '' && path !== `node_modules/${name}` && !entry.peer && EXACT.test(entry.version)) {
			found.add(`${inner}@${entry.version}`);
		}
	}
	const split = key => [key.slice(0, key.lastIndexOf('@')), key.slice(key.lastIndexOf('@') + 1)];
	return Object.fromEntries([...found].sort((a, b) => {
		const [[nameA, versionA], [nameB, versionB]] = [split(a), split(b)];
		return nameA === nameB ? compare(versionB, versionA) : nameA < nameB ? -1 : 1;
	}).map(key => [key, split(key)[1]]));
}

/** The pinned packages, read from the source that declares them. */
function productPackages() {
	const source = readFileSync(join(REPO, 'extensions', 'picode', 'src', 'product-packages.ts'), 'utf8');
	return [...source.matchAll(/\{ name: '([a-z-]+)', version: '(\d+\.\d+\.\d+)'/g)].map(match => ({ name: match[1], version: match[2] }));
}

/** The list of a version already written stays as it was tested; only a version without one is resolved. */
export async function writePackageLists() {
	const { PRODUCT_INNER: known } = existsSync(INNER_FILE) ? await import(`${pathToFileURL(INNER_FILE).href}?known`) : { PRODUCT_INNER: {} };
	const inner = Object.fromEntries(productPackages().map(({ name, version }) => {
		const key = `${name}@${version}`;
		return [key, known[key] ?? innerVersions(assertComplete(resolveAlone(name, version)), name)];
	}));
	const body = JSON.stringify(inner, undefined, '\t').replaceAll('"', '\'');
	writeFileSync(INNER_FILE, `/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Written by \`node build/piece-lists.mjs packages\` when a pin moves; never by hand.
 *
 * The exact versions of what each package PiCode ships brings with it, as npm overrides.
 */
export const PRODUCT_INNER: Readonly<Record<string, Readonly<Record<string, string>>>> = ${body};
`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
	const [command, version] = process.argv.slice(2);
	if (command === 'agent') {
		writeAgentList(version ?? JSON.parse(readFileSync(join(REPO, 'build', 'distribution', 'runtime.json'), 'utf8')).version);
	} else if (command === 'packages') {
		await writePackageLists();
	} else {
		process.stderr.write('usage: node build/piece-lists.mjs <agent [<version>]|packages>\n');
		process.exit(2);
	}
}
