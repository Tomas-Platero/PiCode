#!/usr/bin/env node
/*
 * release -- what a release publishes.
 *
 * The release page's "what changed" section, grouped by kind of change, and the
 * static update feed every channel reads to learn it has a new version.
 *
 * Usage:
 *   node build/release.mjs update-feed
 *   node build/release.mjs carry-deltas
 *   node build/release.mjs check-signing-key
 *   node build/release.mjs release-notes
 *   node build/release.mjs whats-new-history
 *
 * One file per domain: the scripts that used to sit side by side in build/ were fused
 * here, each keeping its own explanation directly above the code it runs. Commands are
 * functions, so this file can also be imported (build/checks.mjs imports resolvePack)
 * without anything running.
 */

import { pathToFileURL } from 'node:url';

/** How many small packages a release carries, its own included, and how much they may weigh together. */
const MAX_DELTAS = 5;
const MAX_DELTA_BYTES = 80 * 1024 * 1024;

/** The end of a list of small packages where each one starts where the one before it ended, up to `version`. */
export function deltaChain(deltas, version) {
	const chain = [];
	let wanted = version;
	for (const delta of Array.isArray(deltas) ? [...deltas].reverse() : []) {
		const valid = typeof delta?.url === 'string' && /^[0-9a-f]{64}$/.test(delta.sha256hash ?? '')
			&& /^\d+\.\d+\.\d+$/.test(delta.from ?? '') && delta.to === wanted && delta.from !== wanted;
		if (!valid) {
			break;
		}
		chain.unshift(delta);
		wanted = delta.from;
	}
	return chain;
}
	// update-feed -- was build/update-feed.mjs
	/*
	 * Writes the static update feed a PiCode release needs.
	 *
	 * Why a feed at all: the editor's updater (VSCodium's `11-update-use-github-release`
	 * change, baked into the source tree) reads a JSON document per platform from
	 *
	 *     <updateUrl>/<quality>/<platform>/<architecture>[/<target>]/latest.json
	 *
	 * and compares `productVersion` against the running build. The GitHub Releases API does
	 * not answer in that shape, so `updateUrl` cannot point at it directly; this file is what
	 * turns one published release into the document the updater expects. Serving it from
	 * `raw.githubusercontent.com` means there is no server to run.
	 *
	 * The one failure this generator refuses to produce is the known "an update is always
	 * available" bug: a feed whose `productVersion` is not newer than what is installed makes
	 * the toolbar permanently claim an update. When the caller passes `--installed`, that is
	 * checked before anything is written.
	 *
	 * Usage:
	 *   node build/release.mjs update-feed \
	 *     --version 1.135.1 --commit <sha> \
	 *     --url https://github.com/TomasPlatero/PiCode/releases/download/v1.135.1/PiCode-win32-x64-1.135.1.zip \
	 *     --sha256 <hex> --platform win32 --arch x64 [--target user] \
	 *     [--picode-version 3.1.0] [--installed 1.135.0] [--out updates] [--force] [--unsigned]
	 *
	 * The feed is signed with HOTFIX_SIGNING_KEY (the PEM itself): a build that carries the public
	 * key ignores a feed without a valid signature. `--unsigned` is for a build made without that public key.
	 *
	 * `--version` is the editor's number the updater compares; `--picode-version` is PiCode's own
	 * number the updater UI shows. They are different on purpose (see updates/README.md).
	 */
	async function cmdUpdateFeed(cli) {
	const { mkdirSync, readFileSync, writeFileSync } = await import('node:fs');
	const path = await import('node:path');
	// The channels a feed can be cut for. PiCode ships on one channel, stable, whose feed lives on
	// master (ADR-048, docs/UN-CANAL.md); beta and experimental are retired and never get a feed again.
	// `insider` is not one of ours: it is upstream's own quality, kept here because a
	// feed can be cut for it and because the version-suffix rule keys off it.
	const QUALITIES = new Set(["stable", "insider"]);
	const PLATFORMS = new Set([
	  "aix",
	  "android",
	  "darwin",
	  "freebsd",
	  "haiku",
	  "linux",
	  "openbsd",
	  "sunos",
	  "win32",
	  "cygwin",
	  "netbsd",
	]);
	const ARCHITECTURES = new Set([
	  "arm",
	  "arm64",
	  "ia32",
	  "loong64",
	  "mips",
	  "mipsel",
	  "ppc",
	  "ppc64",
	  "riscv64",
	  "s390",
	  "s390x",
	  "x64",
	]);
	const TARGETS = new Set(["archive", "msi", "system", "user"]);

	function usage(message) {
	  if (message) {
	    console.error(`error: ${message}`);
	  }
	  console.error("usage: node build/release.mjs update-feed --version <v> --commit <sha> --url <asset> --sha256 <hex> --platform <p> --arch <a> [--target <t>] [--picode-version <v>] [--quality stable] [--kind hotfix|minor|release] [--deltas <file.json>] [--installed <v>] [--out updates] [--force]");
	  process.exit(2);
	}

	function parseArgs(argv) {
	  const flags = {};
	  for (let index = 0; index < argv.length; index += 1) {
	    const token = argv[index];
	    if (!token.startsWith("--")) {
	      usage(`unexpected argument "${token}"`);
	    }
	    const name = token.slice(2);
	    if (name === "unsigned") {
	      flags.unsigned = true;
	      continue;
	    }
	    if (name === "force") {
	      flags.force = true;
	      continue;
	    }
	    const value = argv[index + 1];
	    if (value === undefined || value.startsWith("--")) {
	      usage(`--${name} needs a value`);
	    }
	    flags[name] = value;
	    index += 1;
	  }
	  return flags;
	}

	/**
	 * Compares two dotted versions numerically.
	 *
	 * Deliberately not `semver`: the versions involved are VS Code's, and PiCode's own
	 * builds carry a four-part form (`1.135.06055`) that `semver` rejects. Returns a positive
	 * number when `left` is newer, a negative one when it is older, and `0` when equal.
	 */
	function compareVersions(left, right) {
	  const a = left.split(".").map((part) => Number.parseInt(part, 10) || 0);
	  const b = right.split(".").map((part) => Number.parseInt(part, 10) || 0);
	  const length = Math.max(a.length, b.length);
	  for (let index = 0; index < length; index += 1) {
	    const diff = (a[index] ?? 0) - (b[index] ?? 0);
	    if (diff !== 0) {
	      return diff;
	    }
	  }
	  return 0;
	}

	function required(flags, name) {
	  const value = flags[name];
	  if (typeof value !== "string" || value.trim() === "") {
	    usage(`--${name} is required`);
	  }
	  return value.trim();
	}

	async function main() {
	  const flags = parseArgs(cli);

	  const version = required(flags, "version");
	  const commit = required(flags, "commit");
	  const url = required(flags, "url");
	  const sha256 = required(flags, "sha256");
	  const platform = required(flags, "platform");
	  const architecture = required(flags, "arch");
	  const quality = flags.quality ?? "stable";
	  const out = flags.out ?? "updates";

	  if (!QUALITIES.has(quality)) {
	    usage(`--quality must be one of ${[...QUALITIES].join(", ")}`);
	  }
	  if (!PLATFORMS.has(platform)) {
	    usage(`--platform must be one of ${[...PLATFORMS].join(", ")}`);
	  }
	  if (!ARCHITECTURES.has(architecture)) {
	    usage(`--arch must be one of ${[...ARCHITECTURES].join(", ")}`);
	  }
	  if (flags.target !== undefined && !TARGETS.has(flags.target)) {
	    usage(`--target must be one of ${[...TARGETS].join(", ")}`);
	  }
	  if (!/^[0-9a-f]{64}$/i.test(sha256)) {
	    usage("--sha256 must be 64 hexadecimal characters");
	  }

	  // The bug this prevents is not hypothetical: a feed that is not newer makes the editor
	  // offer the same update forever. Refusing to write it is the honest answer, and
	  // `--force` exists only for republishing a corrected feed for the version already out.
	  if (flags.installed !== undefined && !flags.force) {
	    const order = compareVersions(version, flags.installed);
	    if (order <= 0) {
	      console.error(
	        `error: the feed's version ${version} is not newer than the installed ${flags.installed}; ` +
	          "writing it would make the editor offer an update that is not one. Pass --force to publish anyway.",
	      );
	      process.exit(1);
	    }
	  }

	  const directory = [out, quality, platform, architecture, ...(flags.target ? [flags.target] : [])];
	  // What kind of update this is, and the small packages that lead to it: the last one is for people
	  // on the previous release, and the ones before it are for people who skipped versions.
	  const KINDS = new Set(["hotfix", "minor", "release"]);
	  if (flags.kind !== undefined && !KINDS.has(flags.kind)) {
	    usage(`--kind must be one of ${[...KINDS].join(", ")}`);
	  }
	  if (flags.deltas !== undefined && (flags.kind === undefined || flags.kind === "release")) {
	    usage("a small package needs --kind hotfix or minor");
	  }
	  let deltas = [];
	  if (flags.deltas !== undefined) {
	    deltas = JSON.parse(readFileSync(flags.deltas, "utf8"));
	    if (deltas.length === 0 || deltaChain(deltas, flags["picode-version"]?.trim()).length !== deltas.length) {
	      usage("--deltas must be a chain of small packages that ends in this release");
	    }
	  }

	  const feed = {
	    version: commit,
	    productVersion: version,
	    ...(flags["picode-version"] === undefined ? {} : { picodeVersion: flags["picode-version"].trim() }),
	    ...(flags.kind === undefined ? {} : { kind: flags.kind }),
	    timestamp: Date.now(),
	    url,
	    sha256hash: sha256,
	    // `delta` alone is what PiCode 5.1.8 and earlier read.
	    ...(deltas.length > 0
	      ? { delta: { url: deltas.at(-1).url, sha256hash: deltas.at(-1).sha256hash, from: deltas.at(-1).from }, deltas }
	      : {}),
	  };

	  // Checked before anything is written: an unsigned feed offers nothing to a released build.
	  const signingKey = process.env.HOTFIX_SIGNING_KEY;
	  if (!signingKey && !flags.unsigned) {
	    usage("HOTFIX_SIGNING_KEY is not set; released builds ignore an unsigned feed (--unsigned for a build without the public key)");
	  }
	  if (signingKey && !flags.unsigned) {
	    const { signUpdate } = await import("../src/vs/platform/update/node/updateSignature.ts");
	    feed.signature = signUpdate(feed, directory.slice(1).join("/"), signingKey);
	  }

	  const target = path.join(...directory, "latest.json");
	  mkdirSync(path.dirname(target), { recursive: true });
	  writeFileSync(target, `${JSON.stringify(feed, null, 2)}\n`);

	  console.log(`wrote ${target}`);
	  console.log(`served at ${["<updateUrl>", ...directory.slice(1), "latest.json"].join("/")}`);
	}

	await main();
	}

	// carry-deltas -- the small packages of earlier releases that still lead to the next one
	/*
	 * GitHub keeps one release, so the small packages of the one before it go away with it. Someone
	 * two versions behind would then need the full build. This brings those packages along: they are
	 * downloaded, checked against the feed that published them and attached to the new release too.
	 * The editor applies them one after another.
	 *
	 *   node build/release.mjs carry-deltas --feed <previous latest.json> --out <dir>
	 *
	 * It writes the packages and `chain.json` (file, sha256hash, from, to) in <dir>. A package that
	 * cannot be downloaded ends the chain there: whoever needed it takes the full build.
	 */
	async function cmdCarryDeltas(cli) {
	const { mkdirSync, readFileSync, writeFileSync } = await import('node:fs');
	const path = await import('node:path');
	const { createHash } = await import('node:crypto');
	const value = name => cli[cli.indexOf(`--${name}`) + 1];
	if (!cli.includes('--feed') || !cli.includes('--out')) {
		console.error('usage: node build/release.mjs carry-deltas --feed <latest.json> --out <dir>');
		process.exit(2);
	}
	const feed = JSON.parse(readFileSync(value('feed'), 'utf8'));
	mkdirSync(value('out'), { recursive: true });
	const chain = [];
	let bytes = 0;
	for (const delta of deltaChain(feed.deltas, feed.picodeVersion).slice(1 - MAX_DELTAS).reverse()) {
		try {
			const response = await fetch(delta.url, { signal: AbortSignal.timeout(300_000) });
			if (!response.ok) { throw new Error(`HTTP ${response.status}`); }
			const body = Buffer.from(await response.arrayBuffer());
			if (createHash('sha256').update(body).digest('hex') !== delta.sha256hash) { throw new Error('it does not match its published hash'); }
			bytes += body.length;
			if (bytes > MAX_DELTA_BYTES) { break; }
			const file = `PiCode-win32-x64-${delta.to}-update-from-${delta.from}.zip`;
			writeFileSync(path.join(value('out'), file), body);
			chain.unshift({ file, sha256hash: delta.sha256hash, from: delta.from, to: delta.to });
		} catch (error) {
			console.error(`the small package from ${delta.from} to ${delta.to} is not carried: ${error.message}`);
			break;
		}
	}
	writeFileSync(path.join(value('out'), 'chain.json'), `${JSON.stringify(chain, undefined, 2)}\n`);
	console.log(`carried ${chain.length} small package(s)`);
	}

	// check-signing-key -- whether the release can sign what it publishes
	/*
	 * Run first in the release pipeline: finding out after the build and the publishing that the
	 * key is missing or belongs to another product would leave a release nobody is offered.
	 *
	 * Usage: HOTFIX_SIGNING_KEY=<pem> node build/release.mjs check-signing-key [--public-key <base64>]
	 */
	async function cmdCheckSigningKey(cli) {
	const { readFileSync } = await import("node:fs");
	const { signUpdate, verifyUpdateSignature } = await import("../src/vs/platform/update/node/updateSignature.ts");
	const index = cli.indexOf("--public-key");
	const publicKey = index === -1 ? JSON.parse(readFileSync(new URL("../product.json", import.meta.url), "utf8")).hotfixPublicKey : cli[index + 1];
	const update = { version: "check", productVersion: "0.0.0", sha256hash: "0".repeat(64) };
	let signature;
	try {
		signature = signUpdate(update, "check", process.env.HOTFIX_SIGNING_KEY ?? "");
	} catch {
		console.error("error: HOTFIX_SIGNING_KEY is missing or is not a private key.");
		process.exit(1);
	}
	if (!verifyUpdateSignature({ ...update, signature }, "check", publicKey)) {
		console.error("error: HOTFIX_SIGNING_KEY does not match the public key in product.json (hotfixPublicKey).");
		process.exit(1);
	}
	console.log("the signing key matches the product");
	}

	// kind -- what to call an update: hotfix, minor update or release
	/*
	 * Names the update from what it carries, so nobody has to remember to.
	 *
	 *   - no small package possible (it touches something a small update may not)  -> release
	 *   - the commits include a new feature                                         -> minor
	 *   - otherwise (fixes, speed, housekeeping)                                    -> hotfix
	 *
	 * The label is not the download: a minor update can still arrive as a small package, and a
	 * hotfix as a full one. An explicit `--override` wins, for the day the owner disagrees.
	 *
	 * Usage: node build/release.mjs kind --delta yes|no [--from <tag> --to <tag>] [--override <kind>]
	 */
	async function cmdKind(cli) {
	const { execFileSync } = await import('node:child_process');
	const arg = (name, fallback) => {
		const i = cli.indexOf(`--${name}`);
		return i >= 0 && cli[i + 1] !== undefined ? cli[i + 1] : fallback;
	};
	const override = arg('override');
	if (override) {
		if (!['hotfix', 'minor', 'release'].includes(override)) {
			console.error('error: --override must be hotfix, minor or release');
			process.exit(2);
		}
		console.log(override);
		return;
	}
	if (arg('delta', 'no') !== 'yes') {
		console.log('release');
		return;
	}
	const from = arg('from');
	const to = arg('to');
	let subjects = [];
	if (from && to) {
		try {
			subjects = execFileSync('git', ['log', `${from}..${to}`, '--no-merges', '--pretty=%s'], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
				.split('\n').map(line => line.trim()).filter(Boolean);
		} catch {
			subjects = [];
		}
	}
	// Without a readable history there is nothing to say it is only fixes: a small
	// package that cannot be classified is the safer, bigger label.
	if (subjects.length === 0) {
		console.log('minor');
		return;
	}
	console.log(subjects.some(subject => /^feat(\(|:)/.test(subject)) ? 'minor' : 'hotfix');
	}

	// release-notes -- was build/release-notes.mjs
	/**
	 * The release page's "what changed" section, built from the commits the release
	 * carries.
	 *
	 * The updater's audience is the owner and the users of a channel: what they want
	 * from the release page is a short, grouped, honest list — features, fixes, the
	 * rest — above the raw changelog GitHub generates. The commit subjects already
	 * speak plainly (conventional prefixes), so the grouping is mechanical and the
	 * output is only as creative as the history is.
	 *
	 * Usage: node build/release.mjs release-notes --from <tag> --to <tag> [--max <n>]
	 * Emits Markdown on stdout; a gap it cannot bridge (no tags, no commits) prints
	 * nothing and exits 0 — the caller then ships the page without the section.
	 */
	async function cmdReleaseNotes(cli) {
	const { execFileSync } = await import('node:child_process');
	const args = cli;
	const arg = (name, fallback) => {
		const i = args.indexOf(`--${name}`);
		return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
	};

	const from = arg('from');
	const to = arg('to');
	const max = Number(arg('max', '60'));
	if (!from || !to) {
		// No previous release: the section would have nothing to compare, and the
		// generated changelog already covers the whole history. Silence is correct.
		process.exit(0);
	}

	const range = `${from}..${to}`;
	let log;
	try {
		log = execFileSync('git', [
			'log', range, '--no-merges', '--pretty=%s',
		], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
	} catch {
		process.exit(0);
	}

	/** One group per kind of change, in the order the page shows them. */
	const GROUPS = [
		{ match: /^feat(\(|:)/, title: '✨ New' },
		{ match: /^fix(\(|:)/, title: '🐛 Fixed' },
		{ match: /^perf(\(|:)/, title: '⚡ Faster' },
		{ match: /^editor(\(|:)/, title: '🎨 Editor' },
		{ match: /^security(\(|:)/, title: '🔒 Security' },
	];
	const FALLBACK = { match: /.*/, title: '🔧 Other changes' };

	/** Feed-and-housekeeping commits never tell a user anything. */
	const NOISE = /^(release|chore|ci|docs|test|style|merge)(\(|:)/i;

	const seen = new Set();
	const groups = new Map();
	for (const subject of log.split('\n').map(line => line.trim()).filter(Boolean)) {
		if (NOISE.test(subject) || seen.has(subject)) continue;
		seen.add(subject);
		const group = GROUPS.find(g => g.match.test(subject)) ?? FALLBACK;
		if (!groups.has(group.title)) groups.set(group.title, []);
		if (groups.get(group.title).length >= max) continue;
		// The prefix is the grouping; the sentence after it is what the page says.
		groups.get(group.title).push(subject.replace(/^[a-z]+(\([^)]*\))?:\s*/, ''));
	}

	if (seen.size === 0) process.exit(0);

	const lines = ['## What changed', ''];
	for (const { title } of [...GROUPS, FALLBACK]) {
		const entries = groups.get(title);
		if (!entries) continue;
		lines.push(`### ${title}`, '');
		for (const entry of entries) lines.push(`- ${entry}`);
		lines.push('');
	}
	process.stdout.write(lines.join('\n'));
	}


	// whats-new-history
	/**
	 * Keeps a release's "What changed" summary after its release page is gone.
	 *
	 * A channel shows only its newest release, so the page of the one it replaces is deleted. The
	 * editor's What's New window shows every version a person skipped, so before that page goes,
	 * its summary (as published, including any hand edits) is kept in the channel's history file
	 * beside the update feed: `updates/<channel>/whats-new.json`, newest first.
	 *
	 * Usage: node build/release.mjs whats-new-history --history <file> --version <v> --body <file> [--max <n>]
	 * `--body` is the release page's whole body; a body without the section leaves the file as it is.
	 */
	async function cmdWhatsNewHistory(cli) {
	const { readFileSync, writeFileSync, existsSync } = await import('node:fs');
	const arg = (name, fallback) => {
		const i = cli.indexOf(`--${name}`);
		return i >= 0 && cli[i + 1] !== undefined ? cli[i + 1] : fallback;
	};
	const historyPath = arg('history');
	const version = arg('version', '').replace(/^v/, '');
	const bodyPath = arg('body');
	const max = Number(arg('max', '30'));
	if (!historyPath || !/^\d+\.\d+\.\d+/.test(version) || !bodyPath) {
		process.stderr.write('usage: node build/release.mjs whats-new-history --history <file> --version <v> --body <file> [--max <n>]\n');
		process.exit(2);
	}

	const notes = whatChangedSection(readFileSync(bodyPath, 'utf8'));
	if (!notes) {
		return;
	}
	let versions = [];
	if (existsSync(historyPath)) {
		const parsed = JSON.parse(readFileSync(historyPath, 'utf8'));
		versions = Array.isArray(parsed?.versions) ? parsed.versions : [];
	}
	versions = [{ version, notes }, ...versions.filter(entry => entry?.version !== version)]
		.sort((a, b) => compareVersionNumbers(b.version, a.version))
		.slice(0, max);
	writeFileSync(historyPath, `${JSON.stringify({ versions }, null, '\t')}\n`);
	}

	/** The "## What changed" section without its heading; the app reads it the same way (picodeWhatsNewData.ts). */
	export function whatChangedSection(body) {
	const match = /^##\s+What changed\s*$/m.exec(body);
	if (!match) {
		return undefined;
	}
	const rest = body.slice(match.index + match[0].length);
	const next = /^##\s+(?!#)/m.exec(rest);
	// A horizontal rule closes the section on the release page; it is layout, not part of the summary.
	const section = (next ? rest.slice(0, next.index) : rest).replace(/\r\n/g, '\n').replace(/\n-{3,}\s*$/, '').trim();
	return section || undefined;
	}

	/** `0.7.10-experimental` after `0.7.9-experimental`: only the numbers count. */
	export function compareVersionNumbers(a, b) {
	const parts = version => (/^(\d+)\.(\d+)\.(\d+)/.exec(version ?? '') ?? []).slice(1).map(Number);
	const left = parts(a);
	const right = parts(b);
	for (let i = 0; i < 3; i++) {
		const diff = (left[i] ?? 0) - (right[i] ?? 0);
		if (diff !== 0) {
			return diff;
		}
	}
	return 0;
	}


const USAGE = `usage: node build/release.mjs <update-feed|check-signing-key|release-notes|whats-new-history|kind>\n`;
const cli = process.argv.slice(2);

async function dispatch() {
	switch (cli[0]) {
		case 'update-feed':
			return cmdUpdateFeed(cli.slice(1));
		case 'carry-deltas':
			return cmdCarryDeltas(cli.slice(1));
		case 'check-signing-key':
			return cmdCheckSigningKey(cli.slice(1));
		case 'release-notes':
			return cmdReleaseNotes(cli.slice(1));
		case 'whats-new-history':
			return cmdWhatsNewHistory(cli.slice(1));
		case 'kind':
			return cmdKind(cli.slice(1));
		default:
			process.stderr.write(USAGE);
			return process.exit(2);
	}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	await dispatch();
}
