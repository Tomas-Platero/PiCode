#!/usr/bin/env node
/*
 * pins -- keeps the Gentle AI pieces the product pins up to date, without letting them float.
 *
 * PiCode pins five pieces at exact versions (ADR-031): pi itself, the pi packages gentle-pi,
 * gentle-engram and pi-web-access (`extensions/picode/src/product-packages.ts`) and the memory
 * engine itself (`build/distribution/engram.json`). A pin means nobody gets a release nobody
 * tried; it also means that, without help, every new upstream release waits for someone to
 * notice it. This file is that help: it finds the newer release, reads what changed between the
 * two published artifacts, and says whether PiCode can take the step.
 *
 * The owner approves every step (ADR-063): the pull request says what it brings and waits. A step is
 * **blocked** when PiCode would stop working with it until its own code changes:
 *   - the package's peer range for pi no longer includes the pi this product ships (`runtime.json`);
 *   - gentle-pi changes the one file PiCode adapts, so code review would stay off;
 *   - the memory engine is no longer under the MIT licence PiCode ships it with.
 * Everything else a step changes (a major, new extensions, scripts or dependencies) is written in
 * the pull request. A new gentle-pi extension is excluded from the editor as the pin moves: they
 * have been terminal ones, and the editor takes one up when it is integrated.
 * gentle-pi asks for one exact version of the Gentle AI program, which PiCode builds and ships next
 * to it (`build/distribution/gentle-ai.json`). Both move together, read from the package itself and
 * checked against the public Go checksum database.
 *
 * A stable release is looked at as soon as it is published (`--min-age <hours>` waits longer). An npm
 * package is never taken past its `latest` tag (a `candidate` or `next` is not finished).
 *
 * Usage:
 *   node build/pins.mjs check [--min-age <hours>] [--json]
 *   node build/pins.mjs bump <name> [--min-age <hours>] [--report <file>] [--github-output <file>]
 *   node build/pins.mjs audit <name> <from> <to>
 *
 * `bump` writes the new pin (and the tests that name it) and, with `--report`, the pull request
 * body. With `--github-output` it appends `changed`, `verdict`, `from`, `to` and `title` for the
 * workflow (`.github/workflows/pins.yml`). It exits 0 when there is nothing to do.
 */

import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { AGENT_LISTS, INNER_FILE, innerVersions, writeAgentList, writePackageLists } from './piece-lists.mjs';

const REPO = resolve(import.meta.dirname, '..');
const PRODUCT_PACKAGES = join(REPO, 'extensions', 'picode', 'src', 'product-packages.ts');
const CONNECTOR_TESTS = join(REPO, 'extensions', 'picode', 'test');
const ENGRAM_PIN = join(REPO, 'build', 'distribution', 'engram.json');
const RUNTIME_PIN = join(REPO, 'build', 'distribution', 'runtime.json');
const GENTLE_AI_PIN = join(REPO, 'build', 'distribution', 'gentle-ai.json');
const ENGRAM_LICENSE = join(REPO, 'build', 'distribution', 'LICENSE-engram.txt');
const REVIEW_RUNTIME = join(REPO, 'extensions', 'picode', 'src', 'gentle-review-runtime.ts');
const ENGRAM_REPO = 'Gentleman-Programming/engram';

/** The pieces this file looks after. */
const PINS = [
	{ name: 'pi', kind: 'runtime', package: '@earendil-works/pi-coding-agent' },
	{ name: 'gentle-pi', kind: 'npm' },
	{ name: 'gentle-engram', kind: 'npm' },
	{ name: 'pi-web-access', kind: 'npm' },
	{ name: 'engram', kind: 'github' },
];

// ---------------------------------------------------------------------------------------------
// Versions

function parseVersion(text) {
	const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/.exec(String(text).trim());
	return m ? { major: +m[1], minor: +m[2], patch: +m[3], pre: m[4] } : undefined;
}

function compareVersions(a, b) {
	const x = typeof a === 'string' ? parseVersion(a) : a;
	const y = typeof b === 'string' ? parseVersion(b) : b;
	return x.major - y.major || x.minor - y.minor || x.patch - y.patch
		|| (x.pre === undefined ? (y.pre === undefined ? 0 : 1) : (y.pre === undefined ? -1 : x.pre.localeCompare(y.pre)));
}

/** True when the author marks the step as one that may break (semver: a major, or the minor of a 0.x). */
function isBreakingStep(from, to) {
	const a = parseVersion(from);
	const b = parseVersion(to);
	return a.major !== b.major || (a.major === 0 && a.minor !== b.minor);
}

/**
 * Whether `version` satisfies an npm range. Covers the forms peer ranges use (`*`, `x`, `>=1.2.0`,
 * `^1.2.0`, `~1.2.0`, `1.2.x`, `a || b`, space-joined comparators); `undefined` for anything else,
 * which the caller notes: the installed-package smoke says whether it loads.
 */
function satisfies(version, range) {
	const v = parseVersion(version);
	const text = String(range ?? '').trim();
	if (text === '' || text === '*' || text === 'x' || text === 'latest') {
		return true;
	}
	let unreadable = false;
	const any = text.split('||').some(part => {
		const tokens = part.trim().split(/\s+/).filter(Boolean);
		return tokens.length > 0 && tokens.every(token => {
			const m = /^(>=|<=|>|<|=|\^|~)?v?(\d+|x|\*)(?:\.(\d+|x|\*))?(?:\.(\d+|x|\*))?(?:-[0-9A-Za-z.-]+)?$/.exec(token);
			if (!m) {
				unreadable = true;
				return false;
			}
			const [, op = '', ...parts] = m;
			const nums = parts.map(p => (p === undefined || p === 'x' || p === '*') ? undefined : +p);
			if (nums[0] === undefined) {
				return true;
			}
			const floor = { major: nums[0], minor: nums[1] ?? 0, patch: nums[2] ?? 0 };
			const c = compareVersions(v, floor);
			switch (op) {
				case '>=': return c >= 0;
				case '>': return c > 0;
				case '<=': return c <= 0;
				case '<': return c < 0;
				case '^': {
					const ceiling = floor.major > 0 ? { major: floor.major + 1, minor: 0, patch: 0 }
						: floor.minor > 0 || nums[2] === undefined ? { major: 0, minor: floor.minor + 1, patch: 0 }
							: { major: 0, minor: 0, patch: floor.patch + 1 };
					return c >= 0 && compareVersions(v, ceiling) < 0;
				}
				case '~': {
					const ceiling = nums[1] === undefined ? { major: floor.major + 1, minor: 0, patch: 0 } : { major: floor.major, minor: floor.minor + 1, patch: 0 };
					return c >= 0 && compareVersions(v, ceiling) < 0;
				}
				default: {
					if (nums[1] === undefined) {
						return v.major === floor.major;
					}
					if (nums[2] === undefined) {
						return v.major === floor.major && v.minor === floor.minor;
					}
					return c === 0;
				}
			}
		});
	});
	return any ? true : unreadable ? undefined : false;
}

// ---------------------------------------------------------------------------------------------
// Reading what is pinned

function pinnedNpmVersion(name) {
	const source = readFileSync(PRODUCT_PACKAGES, 'utf8');
	const m = new RegExp(`\\{ name: '${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}', version: '([^']+)'`).exec(source);
	if (!m) {
		throw new Error(`${name} is not pinned in product-packages.ts`);
	}
	return m[1];
}

function pinnedVersion(pin) {
	return pin.kind === 'npm' ? pinnedNpmVersion(pin.name) : JSON.parse(readFileSync(pin.kind === 'runtime' ? RUNTIME_PIN : ENGRAM_PIN, 'utf8')).version;
}

function shippedPiVersion() {
	return JSON.parse(readFileSync(RUNTIME_PIN, 'utf8')).version;
}

// ---------------------------------------------------------------------------------------------
// Upstream

async function fetchOk(url, init) {
	const response = await fetch(url, init);
	if (!response.ok) {
		throw new Error(`${url} answered ${response.status}`);
	}
	return response;
}

function githubHeaders() {
	const token = process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN;
	return { accept: 'application/vnd.github+json', ...(token ? { authorization: `Bearer ${token}` } : {}) };
}

const packuments = new Map();
async function packument(name) {
	if (!packuments.has(name)) {
		packuments.set(name, await (await fetchOk(`https://registry.npmjs.org/${name.replace('/', '%2f')}`)).json());
	}
	return packuments.get(name);
}

/** The newest stable release at least `minAgeHours` old: `{ version, date }`. */
async function latestRelease(pin, minAgeHours) {
	const cutoff = Date.now() - minAgeHours * 3600_000;
	if (pin.kind === 'npm' || pin.kind === 'runtime') {
		const doc = await packument(pin.package ?? pin.name);
		// Never past the author's `latest` tag: a version published under `next` or `candidate`
		// is one they have not called finished yet.
		const ceiling = doc['dist-tags']?.latest;
		const candidates = Object.keys(doc.versions)
			.filter(v => parseVersion(v) && parseVersion(v).pre === undefined && !doc.versions[v].deprecated)
			.filter(v => ceiling === undefined || compareVersions(v, ceiling) <= 0)
			.filter(v => doc.time?.[v] && Date.parse(doc.time[v]) <= cutoff)
			.sort(compareVersions);
		const version = candidates.at(-1);
		return version ? { version, date: doc.time[version] } : undefined;
	}
	const releases = await (await fetchOk(`https://api.github.com/repos/${ENGRAM_REPO}/releases?per_page=30`, { headers: githubHeaders() })).json();
	const stable = releases
		.filter(r => !r.draft && !r.prerelease && parseVersion(r.tag_name) && parseVersion(r.tag_name).pre === undefined && Date.parse(r.published_at) <= cutoff)
		.sort((a, b) => compareVersions(a.tag_name, b.tag_name));
	const release = stable.at(-1);
	return release ? { version: release.tag_name.replace(/^v/, ''), date: release.published_at, release } : undefined;
}

/** The files inside an npm tarball, by path without the leading `package/`. */
function tarEntries(gz) {
	const buf = gunzipSync(gz);
	const files = new Map();
	let offset = 0;
	let longName;
	while (offset + 512 <= buf.length) {
		const header = buf.subarray(offset, offset + 512);
		if (header.every(byte => byte === 0)) {
			break;
		}
		const field = (start, end) => header.subarray(start, end).toString('utf8').replace(/\0[\s\S]*$/, '');
		const size = parseInt(field(124, 136).trim() || '0', 8);
		const type = header[156] === 0 ? '0' : String.fromCharCode(header[156]);
		const body = buf.subarray(offset + 512, offset + 512 + size);
		offset += 512 + Math.ceil(size / 512) * 512;
		if (type === 'x') {
			longName = /\d+ path=([^\n]*)\n/.exec(body.toString('utf8'))?.[1];
			continue;
		}
		if (type === 'L') {
			longName = body.toString('utf8').replace(/\0[\s\S]*$/, '');
			continue;
		}
		if (type === 'g') {
			continue;
		}
		const prefix = field(345, 500);
		const name = longName ?? (prefix ? `${prefix}/${field(0, 100)}` : field(0, 100));
		longName = undefined;
		if (type === '0' || type === '7') {
			files.set(name.replace(/^[^/]+\//, ''), body);
		}
	}
	return files;
}

function tarFiles(gz) {
	return [...tarEntries(gz).keys()];
}

async function publishedFiles(manifest) {
	return tarEntries(Buffer.from(await (await fetchOk(manifest.dist.tarball)).arrayBuffer()));
}

/** The Gentle AI program a gentle-pi release asks for, read from its installer without running it. */
function gentleCompanion(installer) {
	const read = (name, shape) => {
		const value = new RegExp(`^export const ${name} = "([^"]+)";$`, 'm').exec(installer)?.[1];
		if (value === undefined || !shape.test(value)) {
			throw new Error(`gentle-pi's installer does not declare a readable ${name}`);
		}
		return value;
	};
	return {
		gentleAiVersion: read('INSTALLER_VERSION', /^\d+\.\d+\.\d+$/),
		goModule: read('GENTLE_AI_WINDOWS_SOURCE_MODULE', /^github\.com\/gentleman-programming\/gentle-ai(\/v\d+)?$/),
		goModuleChecksum: read('GENTLE_AI_WINDOWS_SOURCE_MODULE_CHECKSUM', /^h1:[A-Za-z0-9+/]{43}=$/),
	};
}

/** Whether a Go checksum database record lists this exact module version and sum. */
function isPublishedModule(record, companion) {
	return record.split('\n').includes(`${companion.goModule} v${companion.gentleAiVersion} ${companion.goModuleChecksum}`);
}

/** The Gentle AI pin that goes with a gentle-pi release, and what would stop PiCode from taking it. */
async function auditGentleCompanion(to) {
	const files = await publishedFiles((await packument('gentle-pi')).versions[to]);
	const text = path => {
		const body = files.get(path);
		if (body === undefined) {
			throw new Error(`gentle-pi ${to} does not ship ${path}`);
		}
		return body.toString('utf8');
	};
	const companion = gentleCompanion(text('scripts/gentle-ai-installer.mjs'));
	const record = await (await fetchOk(`https://sum.golang.org/lookup/${companion.goModule}@v${companion.gentleAiVersion}`)).text();
	if (!isPublishedModule(record, companion)) {
		throw new Error(`Gentle AI ${companion.gentleAiVersion} does not match its record in the Go checksum database`);
	}
	const current = JSON.parse(readFileSync(GENTLE_AI_PIN, 'utf8'));
	const blocked = [];
	// PiCode adapts this one file so reviews stay inside its profile, and only when it knows it.
	const digest = createHash('sha256').update(text('lib/gentle-ai-binary.ts')).digest('hex');
	if (!readFileSync(REVIEW_RUNTIME, 'utf8').includes(`'${digest}'`)) {
		blocked.push('`lib/gentle-ai-binary.ts` changed. PiCode only adapts the version it knows, so code review would stay off until `gentle-review-runtime.ts` is checked against the new one.');
	}
	return {
		blocked,
		notes: [`Gentle AI program: ${current.gentleAiVersion} → ${companion.gentleAiVersion}, checked against the Go checksum database.`],
		pin: { gentlePiVersion: to, ...companion },
	};
}

/** What pi would load as extensions: each declared file, and each top-level entry of a declared folder. */
function extensionEntryPoints(manifest, files) {
	const declared = manifest.pi?.extensions ?? [];
	const entries = new Set();
	for (const item of declared) {
		const path = String(item).replace(/^\.\//, '').replace(/\/$/, '');
		if (files.includes(path)) {
			entries.add(path);
			continue;
		}
		for (const file of files) {
			if (file.startsWith(`${path}/`)) {
				const rest = file.slice(path.length + 1);
				entries.add(`${path}/${rest.includes('/') ? `${rest.split('/')[0]}/` : rest}`);
			}
		}
	}
	return [...entries].sort();
}

const INSTALL_SCRIPTS = ['preinstall', 'install', 'postinstall', 'prepare'];

/** Reads two published versions of an npm package and says what the step from one to the other changes. */
async function auditNpm(name, from, to) {
	const doc = await packument(name);
	const [a, b] = [doc.versions[from], doc.versions[to]];
	if (!a || !b) {
		throw new Error(`${name}: ${!a ? from : to} is not published`);
	}
	const [filesA, filesB] = await Promise.all([a, b].map(async manifest => [...(await publishedFiles(manifest)).keys()]));
	const blocked = [];
	const notes = [];

	if (isBreakingStep(from, to)) {
		notes.push(`The version moves ${from} → ${to}: by its own numbering the author says it may break.`);
	}

	const entriesA = extensionEntryPoints(a, filesA);
	const entriesB = extensionEntryPoints(b, filesB);
	const added = entriesB.filter(entry => !entriesA.includes(entry));
	const removed = entriesA.filter(entry => !entriesB.includes(entry));
	if (added.length > 0) {
		notes.push(`New extensions: ${added.map(e => `\`${e}\``).join(', ')}.${name === 'gentle-pi' ? ' Excluded from the editor (`product-packages.ts`) until one is integrated.' : ''}`);
	}
	if (removed.length > 0) {
		notes.push(`Extensions it no longer ships: ${removed.map(e => `\`${e}\``).join(', ')}. A filter line naming one of them can go.`);
	}

	const strip = manifest => JSON.stringify({ ...(manifest.pi ?? {}), image: undefined });
	if (strip(a) !== strip(b)) {
		notes.push(`Its pi manifest changed: \`${JSON.stringify(a.pi ?? {})}\` → \`${JSON.stringify(b.pi ?? {})}\`.`);
	}

	for (const script of INSTALL_SCRIPTS) {
		if ((a.scripts?.[script] ?? '') !== (b.scripts?.[script] ?? '')) {
			notes.push(`Its \`${script}\` script changed: \`${a.scripts?.[script] ?? '(none)'}\` → \`${b.scripts?.[script] ?? '(none)'}\`. It runs on every install.`);
		}
	}

	const depsA = Object.keys(a.dependencies ?? {});
	const depsB = Object.keys(b.dependencies ?? {});
	const newDeps = depsB.filter(dep => !depsA.includes(dep));
	if (newDeps.length > 0) {
		notes.push(`New dependencies: ${newDeps.map(dep => `\`${dep}@${b.dependencies[dep]}\``).join(', ')}.`);
	}
	const movedDeps = depsB.filter(dep => depsA.includes(dep) && a.dependencies[dep] !== b.dependencies[dep]);
	if (movedDeps.length > 0) {
		notes.push(`Dependencies that moved: ${movedDeps.map(dep => `\`${dep}\` ${a.dependencies[dep]} → ${b.dependencies[dep]}`).join(', ')}.`);
	}

	const pi = shippedPiVersion();
	const peer = b.peerDependencies?.['@earendil-works/pi-coding-agent'];
	if (peer !== undefined) {
		const ok = satisfies(pi, peer);
		if (ok === false) {
			blocked.push(`It asks for pi \`${peer}\`, and the product ships pi ${pi}.`);
		} else if (ok === undefined) {
			notes.push(`Its pi range \`${peer}\` could not be read; the installed-package smoke loads it with pi ${pi}.`);
		}
	}
	if (JSON.stringify(a.engines ?? {}) !== JSON.stringify(b.engines ?? {})) {
		notes.push(`Its engines moved: \`${JSON.stringify(a.engines ?? {})}\` → \`${JSON.stringify(b.engines ?? {})}\`.`);
	}

	notes.push(`Files: ${filesA.length} → ${filesB.length}. Compare: https://npmdiff.dev/${encodeURIComponent(name)}/${from}/${to}/`);
	return { blocked, notes, added };
}

/** Reads the engine's release, checks its published sums against the downloaded archives, and returns the new pin. */
async function auditEngram(from, to, release) {
	const assets = new Map(release.assets.map(asset => [asset.name, asset]));
	const sums = assets.get('checksums.txt');
	if (!sums) {
		throw new Error(`engram ${to} publishes no checksums.txt`);
	}
	const published = new Map((await (await fetchOk(sums.browser_download_url)).text())
		.split('\n').map(line => line.trim().split(/\s+/)).filter(parts => parts.length === 2).map(([hash, file]) => [file.replace(/^\*/, ''), hash.toLowerCase()]));
	const pin = {};
	for (const [assetKey, shaKey, arch] of [['asset', 'sha256', 'amd64'], ['assetArm64', 'sha256Arm64', 'arm64']]) {
		const file = `engram_${to}_windows_${arch}.zip`;
		const asset = assets.get(file);
		if (!asset || !published.has(file)) {
			throw new Error(`engram ${to} has no ${file} with a published sum`);
		}
		const hash = createHash('sha256').update(Buffer.from(await (await fetchOk(asset.browser_download_url)).arrayBuffer())).digest('hex');
		if (hash !== published.get(file)) {
			throw new Error(`${file} does not match its published sum`);
		}
		pin[assetKey] = file;
		pin[shaKey] = hash;
	}
	const license = await (await fetchOk(`https://raw.githubusercontent.com/${ENGRAM_REPO}/v${to}/LICENSE`)).text();
	const blocked = isMitLicense(license) ? [] : ['Its licence is no longer the MIT text PiCode ships it with.'];
	const notes = [];
	if (isBreakingStep(from, to)) {
		notes.push(`The version moves ${from} → ${to}: by its own numbering the author says it may break.`);
	}
	notes.push(
		`Both Windows archives were downloaded and match the release's \`checksums.txt\`.`,
		`Its store, \`~/.engram\`, is shared with other agents: the smoke opens a store written by ${from} with ${to}, and goes back to ${from}.`,
		`Release notes: ${release.html_url}`,
	);
	return { blocked, notes, pin, license };
}

/** Whether a licence text is the MIT one, whatever its copyright line says. */
function isMitLicense(text) {
	const body = value => value.replace(/^.*copyright \(c\).*$/im, '').replace(/\s+/g, ' ').trim();
	return body(text) === body(readFileSync(ENGRAM_LICENSE, 'utf8'));
}

// ---------------------------------------------------------------------------------------------
// Writing the pin

function escapeRegExp(text) {
	return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Moves an npm pin in `product-packages.ts` and in the connector tests that name the pinned version. */
function writeNpmPin(name, from, to) {
	const source = readFileSync(PRODUCT_PACKAGES, 'utf8');
	const pattern = new RegExp(`(\\{ name: '${escapeRegExp(name)}', version: ')${escapeRegExp(from)}'`);
	writeFileSync(PRODUCT_PACKAGES, source.replace(pattern, `$1${to}'`));
	const touched = [];
	for (const file of readdirSync(CONNECTOR_TESTS).filter(f => f.endsWith('.test.ts'))) {
		const path = join(CONNECTOR_TESTS, file);
		const text = readFileSync(path, 'utf8');
		const next = text.replace(new RegExp(`(?<![\\w-])${escapeRegExp(name)}@${escapeRegExp(from)}(?![\\w.])`, 'g'), `${name}@${to}`);
		if (next !== text) {
			writeFileSync(path, next);
			touched.push(file);
		}
	}
	return touched;
}

/** Adds new gentle-pi extensions to the editor's exclusion list, at its end. */
function excludeExtensions(source, entries, version) {
	const list = /(export const GENTLE_PI_TERMINAL_EXTENSIONS: readonly string\[\] = \[\r?\n)([\s\S]*?)(\r?\n\];)/;
	const match = list.exec(source);
	if (!match) {
		throw new Error('the exclusion list is not in product-packages.ts');
	}
	const missing = entries.map(entry => `'!${entry.endsWith('/') ? `${entry}**` : entry}',`).filter(line => !match[2].includes(line));
	if (missing.length === 0) {
		return source;
	}
	const eol = match[3].startsWith('\r') ? '\r\n' : '\n';
	const lines = [`// New in ${version}, not integrated in the editor yet (added by \`build/pins.mjs\`).`, ...missing];
	return source.replace(list, (_all, head, body, tail) => `${head}${body}${lines.map(line => `${eol}\t${line}`).join('')}${tail}`);
}

/** Moves the engine pin. Without a licence to carry, `licenseVersion` stays behind and the build refuses the engine. */
function writeEngramPin(to, pin, license) {
	const current = JSON.parse(readFileSync(ENGRAM_PIN, 'utf8'));
	if (license !== undefined) {
		writeFileSync(ENGRAM_LICENSE, license);
	}
	writeFileSync(ENGRAM_PIN, `${JSON.stringify({ ...current, version: to, ...(license === undefined ? {} : { licenseVersion: to }), ...pin }, undefined, 2)}\n`);
}

/** The runtime pin at a new version. Its note keeps what was checked by hand for earlier ones. */
function nextRuntimePin(current, version) {
	if (!/^\d+\.\d+\.\d+$/.test(version)) { throw new Error('Invalid runtime version'); }
	return { ...current, version, note: `Pi ${version}: taken by \`build/pins.mjs\` after the connector tests, their types and the installed-package smoke. Earlier: ${current.note ?? ''}`.trim() };
}

/**
 * The source declares the same pi the build installs (`pin-sync.test.ts`), so a runtime step
 * moves `package.json` and its lockfile with it. Only the lockfile is resolved: nothing is
 * installed and no script runs.
 */
function writeRuntimeDependency(version) {
	if (!/^\d+\.\d+\.\d+$/.test(version)) { throw new Error('Invalid runtime version'); }
	execSync(`npm install --package-lock-only --ignore-scripts --save-dev --save-exact --no-audit --no-fund @earendil-works/pi-coding-agent@${version}`, { cwd: REPO, stdio: 'inherit' });
}

// ---------------------------------------------------------------------------------------------
// Commands

function option(cli, name, fallback) {
	const i = cli.indexOf(`--${name}`);
	return i >= 0 && cli[i + 1] !== undefined ? cli[i + 1] : fallback;
}

const pullTitle = (name, version) => `deps(gentle): update ${name} to ${version}`;

/** What moved among the packages a piece brings: `before` and `after` map `name@version` to anything. */
function innerChanges(before, after) {
	const name = key => key.slice(0, key.lastIndexOf('@'));
	const only = (a, b) => Object.keys(a).filter(key => !(key in b));
	const names = keys => new Set(keys.map(name));
	const [gone, come] = [only(before, after), only(after, before)];
	const [had, has] = [names(Object.keys(before)), names(Object.keys(after))];
	const list = keys => keys.map(key => `\`${key}\``).join(', ');
	const added = come.filter(key => !had.has(name(key)));
	const removed = gone.filter(key => !has.has(name(key)));
	const moved = come.filter(key => had.has(name(key)));
	return [
		...(added.length > 0 ? [`Packages it did not bring before: ${list(added)}.`] : []),
		...(removed.length > 0 ? [`Packages it no longer brings: ${list(removed)}.`] : []),
		...(moved.length > 0 ? [`Packages inside it at another version: ${list(moved)}.`] : []),
	];
}

/** Everything the pinned agent, or a pinned package, brings today. */
async function innerOf(pin) {
	const version = pinnedVersion(pin);
	if (pin.kind === 'runtime') {
		return innerVersions(JSON.parse(readFileSync(join(AGENT_LISTS, `${version}.json`), 'utf8')), pin.package);
	}
	const { PRODUCT_INNER } = await import(`${pathToFileURL(INNER_FILE).href}?${version}`);
	return PRODUCT_INNER[`${pin.name}@${version}`] ?? {};
}

async function cmdCheck(cli) {
	const minAge = Number(option(cli, 'min-age', '0'));
	const rows = [];
	for (const pin of PINS) {
		const current = pinnedVersion(pin);
		const latest = await latestRelease(pin, minAge);
		rows.push({ name: pin.name, pinned: current, latest: latest?.version ?? current, outdated: latest !== undefined && compareVersions(latest.version, current) > 0 });
	}
	const output = option(cli, 'github-output');
	if (output) {
		appendFileSync(output, `outdated=${JSON.stringify(rows.filter(row => row.outdated).map(row => ({ pin: row.name, title: pullTitle(row.name, row.latest) })))}\n`);
	}
	if (cli.includes('--json')) {
		process.stdout.write(`${JSON.stringify(rows, undefined, '\t')}\n`);
		return;
	}
	for (const row of rows) {
		process.stdout.write(`${row.outdated ? 'update' : 'ok    '}  ${row.name.padEnd(14)} ${row.pinned}${row.outdated ? ` → ${row.latest}` : ''}\n`);
	}
}

async function cmdBump(cli) {
	const name = cli[0];
	const pin = PINS.find(p => p.name === name);
	if (!pin) {
		process.stderr.write(`error: unknown pin '${name ?? ''}'; one of ${PINS.map(p => p.name).join(', ')}\n`);
		process.exit(2);
	}
	const minAge = Number(option(cli, 'min-age', '0'));
	const output = option(cli, 'github-output');
	const emit = values => {
		if (output) {
			appendFileSync(output, Object.entries(values).map(([k, v]) => `${k}=${v}\n`).join(''));
		}
	};

	const from = pinnedVersion(pin);
	const latest = await latestRelease(pin, minAge);
	if (!latest || compareVersions(latest.version, from) <= 0) {
		process.stdout.write(`${name} ${from} is the newest release${minAge > 0 ? ` at least ${minAge} h old` : ''}\n`);
		emit({ changed: 'false' });
		return;
	}
	const to = latest.version;

	let audit;
	let touched = [];
	const innerBefore = pin.kind === 'github' ? undefined : await innerOf(pin);
	if (pin.kind === 'npm') {
		audit = await auditNpm(name, from, to);
		const companion = name === 'gentle-pi' ? await auditGentleCompanion(to) : undefined;
		touched = writeNpmPin(name, from, to);
		if (name === 'gentle-pi' && audit.added.length > 0) {
			writeFileSync(PRODUCT_PACKAGES, excludeExtensions(readFileSync(PRODUCT_PACKAGES, 'utf8'), audit.added, to));
		}
		if (companion) {
			audit.blocked.push(...companion.blocked);
			audit.notes.push(...companion.notes);
			writeFileSync(GENTLE_AI_PIN, `${JSON.stringify(companion.pin, undefined, 2)}\n`);
		}
	} else if (pin.kind === 'runtime') {
		audit = await auditNpm(pin.package, from, to);
		const current = JSON.parse(readFileSync(RUNTIME_PIN, 'utf8'));
		writeFileSync(RUNTIME_PIN, `${JSON.stringify(nextRuntimePin(current, to), undefined, 2)}\n`);
		writeRuntimeDependency(to);
	} else {
		audit = await auditEngram(from, to, latest.release);
		writeEngramPin(to, audit.pin, audit.blocked.length === 0 ? audit.license : undefined);
	}
	if (innerBefore !== undefined) {
		if (pin.kind === 'runtime') { writeAgentList(to); } else { await writePackageLists(); }
		audit.notes.push(...innerChanges(innerBefore, await innerOf(pin)));
	}
	const verdict = audit.blocked.length === 0 ? 'safe' : 'blocked';
	const title = pullTitle(name, to);

	const report = [
		`Moves the **${name}** pin from **${from}** to **${to}** (published ${latest.date.slice(0, 10)}).`,
		'',
		verdict === 'safe'
			? '🙋 **It waits for the owner.** Merging it offers this version to everyone at once, so what it brings is reviewed first: chat commands, options, new pieces and the texts people will read.'
			: '⛔ **PiCode has to change first.** Until then it stays on the version it has.',
		'',
		...(audit.blocked.length > 0 ? ['### ⛔ What has to change', '', ...audit.blocked.map(line => `- ${line}`), ''] : []),
		'### 📋 What changed',
		'',
		...audit.notes.map(line => `- ${line}`),
		...(touched.length > 0 ? [`- Tests that name the pin, moved with it: ${touched.map(f => `\`${f}\``).join(', ')}.`] : []),
		'',
		'Opened by `build/pins.mjs` (ADR-035).',
	].join('\n');

	process.stdout.write(`${name} ${from} → ${to}: ${verdict}\n`);
	for (const line of audit.blocked) {
		process.stdout.write(`  blocked: ${line}\n`);
	}
	const reportFile = option(cli, 'report');
	if (reportFile) {
		writeFileSync(reportFile, `${report}\n`);
	}
	emit({ changed: 'true', verdict, from, to, title });
}

/** Reads the step between two published versions of an npm pin, without writing anything. */
async function cmdAudit(cli) {
	const [name, from, to] = cli;
	if (!PINS.some(p => p.name === name && p.kind === 'npm') || !parseVersion(from ?? '') || !parseVersion(to ?? '')) {
		process.stderr.write(`usage: node build/pins.mjs audit <${PINS.filter(p => p.kind === 'npm').map(p => p.name).join('|')}> <from> <to>\n`);
		process.exit(2);
	}
	const audit = await auditNpm(name, from, to);
	process.stdout.write(`${name} ${from} → ${to}: ${audit.blocked.length === 0 ? 'safe' : 'blocked'}\n`);
	for (const line of audit.blocked) {
		process.stdout.write(`  blocked: ${line}\n`);
	}
	for (const line of audit.notes) {
		process.stdout.write(`  note:   ${line}\n`);
	}
}

const USAGE = 'usage: node build/pins.mjs <check|bump <name>|audit <name> <from> <to>> [--min-age <hours>] [--report <file>] [--github-output <file>] [--json]\n';
const cli = process.argv.slice(2);

async function dispatch() {
	switch (cli[0]) {
		case 'check':
			return cmdCheck(cli.slice(1));
		case 'bump':
			return cmdBump(cli.slice(1));
		case 'audit':
			return cmdAudit(cli.slice(1));
		default:
			process.stderr.write(USAGE);
			process.exit(2);
	}
}

// Run only as a command: the tests import the pure helpers below.
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
	dispatch().catch(error => {
		process.stderr.write(`error: ${error.message}\n`);
		process.exit(1);
	});
}

export { excludeExtensions, extensionEntryPoints, gentleCompanion, isBreakingStep, isMitLicense, isPublishedModule, innerChanges, nextRuntimePin, satisfies, tarFiles };
