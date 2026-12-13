#!/usr/bin/env node
/*
 * The brakes of the daily agent (docs/AGENTE-DIARIO.md): what is left to do about new pi and
 * Gentle AI versions, and when it may publish a release on its own.
 *
 *   node build/auto-release.mjs status           what is pending, and whether a release may go out
 *   node build/auto-release.mjs guard            the branch changes nothing the agent must not touch
 *   node build/auto-release.mjs bump [--urgent]  raise the last number of the version, if a release may go out
 *   node build/auto-release.mjs ready [--urgent] last check on `master`, right before the tag
 *
 * The agent publishes only its own work and the pin bot's: anything else merged since the last
 * release is the owner's, and it waits for them. `status` reads GitHub through `gh`.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = resolve(import.meta.dirname, '..');
const REPO = 'Tomas-Platero/PiCode';
const LEDGER = 'docs/NOVEDADES-MOTOR.md';
const HOUR = 3_600_000;
/** A release sends an email to every subscriber, so they are spaced out unless something is broken. */
const SPACING_HOURS = { normal: 7 * 24, urgent: 24 };
const PRODUCT_PATHS = /^(src|extensions|resources|cli|remote)\/|^(package|product)\.json$/;
const PROTECTED_PATHS = /^(\.github|\.claude|updates|certs?)\/|^build\/(auto-release(\.test)?|release|pins|tested-pins|smoke-pins)\.mjs$|^build\/pin-smoke\.ps1$|^docs\/AGENTE-DIARIO\.md$/;
const AUTOMATIC_BRANCHES = /^(bot\/pin-|auto\/|feed-ship-)/;

/** The versions named in the ledger's table, as `name@version`. */
export function ledgerVersions(text) {
	return new Set([...text.matchAll(/^\|\s*`?([a-z][a-z-]*)`?\s*\|\s*(\d+\.\d+\.\d+)\s*\|/gm)].map(match => `${match[1]}@${match[2]}`));
}

/** The same version with its last number raised. Anything bigger is the owner's decision. */
export function nextPatch(version) {
	const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
	if (!match) { throw new Error(`Not an exact version: ${version}`); }
	return `${match[1]}.${match[2]}.${Number(match[3]) + 1}`;
}

export function protectedFiles(files) {
	return files.filter(file => PROTECTED_PATHS.test(file));
}

/** Whether a diff of product.json moves only the two version lines. */
export function onlyVersionLines(diff) {
	return diff.split(/\r?\n/).filter(line => /^[+-](?![+-]{2} )/.test(line)).every(line => /^[+-]\s*"(version|picodeVersion)": "\d+\.\d+\.\d+",?$/.test(line));
}

/**
 * Whether a release may go out, and why not.
 * @param commits merged since the last release: `{ subject, branch, files }`, `branch` of its pull request
 */
export function releaseDecision({ commits, programChanged, hoursSinceRelease, urgent }) {
	const product = commits.filter(commit => commit.files.some(file => PRODUCT_PATHS.test(file)));
	const owners = product.filter(commit => !AUTOMATIC_BRANCHES.test(commit.branch ?? ''));
	const agents = product.filter(commit => /^auto\//.test(commit.branch ?? ''));
	const blockers = [];
	if (owners.length > 0) { blockers.push(`work of the owner is waiting for their release: ${owners.map(commit => commit.subject).join('; ')}`); }
	if (agents.length === 0 && !programChanged) { blockers.push('nothing needs a release: the app already offers the tested versions'); }
	const spacing = urgent ? SPACING_HOURS.urgent : SPACING_HOURS.normal;
	if (!(hoursSinceRelease >= spacing)) { blockers.push(`the last release is ${Math.floor(hoursSinceRelease)} h old; the next one waits until ${spacing} h`); }
	return { allowed: blockers.length === 0, blockers };
}

const run = (command, ...args) => execFileSync(command, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const git = (...args) => run('git', ...args);
const gh = (...args) => JSON.parse(run('gh', ...args));
const lines = text => text.split(/\r?\n/).filter(Boolean);
const at = (ref, file) => git('show', `${ref}:${file}`);

/** The versions a revision pins, one per piece. */
function pinsAt(ref) {
	const packages = at(ref, 'extensions/picode/src/product-packages.ts');
	const gentle = JSON.parse(at(ref, 'build/distribution/gentle-ai.json'));
	const pins = { pi: JSON.parse(at(ref, 'build/distribution/runtime.json')).version, engram: JSON.parse(at(ref, 'build/distribution/engram.json')).version, 'gentle-ai': gentle.gentleAiVersion };
	for (const match of packages.matchAll(/\{ name: '([a-z-]+)', version: '(\d+\.\d+\.\d+)'/g)) { pins[match[1]] = match[2]; }
	return pins;
}

/** Everything the decision needs, read from `ref` and from GitHub. */
function facts(ref) {
	const released = JSON.parse(at('origin/master', 'updates/stable/win32/x64/archive/latest.json')).picodeVersion;
	const tag = `v${released}`;
	const release = gh('release', 'view', tag, '-R', REPO, '--json', 'publishedAt');
	const commits = lines(git('log', '--first-parent', '--format=%H%x09%s', `${tag}..${ref}`)).map(line => {
		const [sha, subject] = line.split('\t');
		const number = /\(#(\d+)\)$/.exec(subject)?.[1];
		const pull = number === undefined ? undefined : gh('pr', 'view', number, '-R', REPO, '--json', 'headRefName,headRefOid,mergeCommit');
		return { sha, subject, branch: pull?.mergeCommit?.oid === sha ? pull.headRefName : undefined, head: pull?.headRefOid, files: lines(git('diff', '--name-only', `${sha}^`, sha)) };
	});
	const before = pinsAt(tag);
	const now = pinsAt(ref);
	return { tag, released, commits, before, now, programChanged: before['gentle-ai'] !== now['gentle-ai'], hoursSinceRelease: (Date.now() - Date.parse(release.publishedAt)) / HOUR };
}

/** Fails when a change reaches something the agent must leave alone. */
function assertGuard(from, to) {
	const touched = protectedFiles(lines(git('diff', '--name-only', from, to)));
	if (touched.length > 0) { throw new Error(`The agent must not change: ${touched.join(', ')}`); }
	if (!onlyVersionLines(git('diff', '--unified=0', from, to, '--', 'product.json'))) { throw new Error('Only the two version lines of product.json may change'); }
	const rules = lines(git('diff', '--unified=0', from, to, '--', 'AGENTS.md')).filter(line => /^-(?!-- )/.test(line));
	if (rules.length > 0) { throw new Error('AGENTS.md may only grow: the owner\'s words are never removed'); }
}

function assertAllowed(found, urgent) {
	const decision = releaseDecision({ ...found, urgent });
	if (!decision.allowed) { throw new Error(`No release: ${decision.blockers.join(' · ')}`); }
}

function replaceVersion(file, key, from, to, times) {
	const path = resolve(ROOT, file);
	let text = readFileSync(path, 'utf8');
	for (let index = 0; index < times; index++) {
		if (!text.includes(`"${key}": "${from}"`)) { throw new Error(`${file} does not say ${key} ${from}`); }
		text = text.replace(`"${key}": "${from}"`, `"${key}": "${to}"`);
	}
	writeFileSync(path, text);
}

function main([command, ...options]) {
	const urgent = options.includes('--urgent');
	git('fetch', '--quiet', '--tags', 'origin', 'master');
	if (command === 'status') {
		const found = facts('origin/master');
		const ledger = ledgerVersions(at('origin/master', LEDGER));
		const pulls = gh('pr', 'list', '-R', REPO, '--state', 'open', '--json', 'number,title,headRefName,createdAt,body');
		process.stdout.write(`${JSON.stringify({
			released: found.released,
			unread: Object.entries(found.now).filter(([name, version]) => !ledger.has(`${name}@${version}`)).map(([name, version]) => ({ name, version, released: found.before[name] })),
			stuck: pulls.filter(pull => pull.headRefName.startsWith('bot/pin-')),
			mine: pulls.filter(pull => pull.headRefName.startsWith('auto/')).map(({ number, title, headRefName, createdAt }) => ({ number, title, headRefName, createdAt })),
			release: releaseDecision({ ...found, urgent: false }),
			urgentRelease: releaseDecision({ ...found, urgent: true }),
		}, undefined, 2)}\n`);
	} else if (command === 'guard') {
		assertGuard(git('merge-base', 'origin/master', 'HEAD'), 'HEAD');
		process.stdout.write('ok\n');
	} else if (command === 'bump') {
		if (git('rev-parse', 'origin/master') !== git('merge-base', 'origin/master', 'HEAD')) { throw new Error('Bring the branch up to date with master first'); }
		const found = facts('origin/master');
		const changed = lines(git('diff', '--name-only', 'origin/master', 'HEAD'));
		assertAllowed({ ...found, commits: [...found.commits, { subject: 'this branch', branch: 'auto/this', files: changed }] }, urgent);
		const product = JSON.parse(readFileSync(resolve(ROOT, 'product.json'), 'utf8'));
		if (product.picodeVersion !== found.released) { throw new Error(`product.json says ${product.picodeVersion}, and ${found.released} is the last release`); }
		const editor = nextPatch(product.version);
		const picode = nextPatch(product.picodeVersion);
		replaceVersion('product.json', 'version', product.version, editor, 1);
		replaceVersion('product.json', 'picodeVersion', product.picodeVersion, picode, 1);
		replaceVersion('package.json', 'version', product.version, editor, 1);
		replaceVersion('package-lock.json', 'version', product.version, editor, 2);
		process.stdout.write(`${picode}\n`);
	} else if (command === 'ready') {
		const found = facts('origin/master');
		const last = found.commits[0];
		assertAllowed(found, urgent);
		for (const commit of found.commits) {
			if (/^auto\//.test(commit.branch ?? '')) { assertGuard(`${commit.sha}^`, commit.sha); }
		}
		const version = JSON.parse(at('origin/master', 'product.json')).picodeVersion;
		if (version !== nextPatch(found.released)) { throw new Error(`master says ${version}; the next one after ${found.released} is ${nextPatch(found.released)}`); }
		if (!/^auto\//.test(last?.branch ?? '')) { throw new Error('The last change on master is not the release\'s own pull request'); }
		git('fetch', '--quiet', 'origin', `refs/pull/${/\(#(\d+)\)$/.exec(last.subject)[1]}/head`);
		if (git('rev-parse', `${last.sha}^{tree}`) !== git('rev-parse', `${last.head}^{tree}`)) { throw new Error('master is not exactly what the checks tested'); }
		const runs = gh('run', 'list', '-R', REPO, '--workflow', 'ci.yml', '--commit', last.head, '--json', 'conclusion');
		if (!runs.some(item => item.conclusion === 'success')) { throw new Error('The checks of the release pull request did not pass'); }
		process.stdout.write(`v${version} ${last.sha}\n`);
	} else {
		throw new Error('usage: node build/auto-release.mjs <status|guard|bump [--urgent]|ready [--urgent]>');
	}
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
	try {
		main(process.argv.slice(2));
	} catch (error) {
		process.stderr.write(`${error.stderr?.toString().trim() || error.message}\n`);
		process.exitCode = 1;
	}
}
