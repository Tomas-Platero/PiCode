/*
 * The list of version combinations PiCode may offer between releases
 * (`updates/stable/tested-packages.json`). A combination is added only after the connector tests
 * and the installed-package smoke have passed with it (`.github/workflows/pins.yml`).
 *
 *   node build/tested-pins.mjs check [--github-output <file>]   is the pinned combination listed?
 *   node build/tested-pins.mjs record [<name> <version>]        list it; with a name, it must be at that version
 *
 * Rows go to `tested`. `combinations` is the list PiCode 3.1.26 to 4.0.3 read: it stays empty
 * because those versions do not check which Gentle AI program a gentle-pi release asks for.
 *
 * `inner` holds, for the latest versions of each package, the exact versions of everything it brings
 * (`build/piece-lists.mjs`): the app installs those and not whatever is newest that day.
 *
 * Every row still names pi-intercom, which left the product (ADR-033, addendum 4): released versions
 * skip a row without it, so it stays frozen at the last version that shipped.
 */
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const names = ['pi', 'gentle-pi', 'gentle-engram', 'pi-intercom', 'pi-web-access', 'engram', 'gentle-ai'];
const retired = { 'pi-intercom': '0.19.0' };
const exactVersion = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export function isRecorded(feed, combination) {
	if (typeof feed !== 'object' || feed === null || !Array.isArray(feed.tested)) { throw new Error('Invalid tested versions feed'); }
	return feed.tested.some(existing => names.every(name => existing?.[name] === combination[name]));
}

export function recordTestedCombination(feed, combination) {
	if (typeof combination !== 'object' || combination === null || names.some(name => typeof combination[name] !== 'string' || !exactVersion.test(combination[name]))) { throw new Error('Invalid tested combination'); }
	const row = Object.fromEntries(names.map(name => [name, combination[name]]));
	return isRecorded(feed, row) ? feed : { ...feed, tested: [...feed.tested, row] };
}

/** How many versions of each package keep their inner list: the ones a copy may still be offered. */
const KEPT_INNER = 5;

/** The feed with what the pinned packages bring. */
export function recordInner(feed, inner) {
	const next = { ...feed.inner, ...inner };
	const name = key => key.slice(0, key.lastIndexOf('@'));
	const keys = Object.keys(next);
	return { ...feed, inner: Object.fromEntries(keys.filter((key, index) => keys.slice(index + 1).filter(later => name(later) === name(key)).length < KEPT_INNER).map(key => [key, next[key]])) };
}

/** The versions this tree pins, all of them together. */
export function pinnedCombination(root) {
	const read = file => JSON.parse(readFileSync(resolve(root, 'build/distribution', file), 'utf8'));
	const specs = JSON.parse(execFileSync(process.execPath, [resolve(root, 'build/pin-smoke-specs.mjs')], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
	const combination = { pi: specs.runtime.slice(specs.runtime.lastIndexOf('@') + 1), engram: read('engram.json').version };
	for (const spec of specs.packages) { const split = spec.lastIndexOf('@'); combination[spec.slice(0, split)] = spec.slice(split + 1); }
	const gentle = read('gentle-ai.json');
	if (gentle.gentlePiVersion !== combination['gentle-pi']) { throw new Error('gentle-pi and its Gentle AI program are pinned for different versions'); }
	return { ...combination, ...retired, 'gentle-ai': gentle.gentleAiVersion };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
	const [command, ...args] = process.argv.slice(2);
	const root = resolve(import.meta.dirname, '..');
	const file = resolve(root, 'updates', 'stable', 'tested-packages.json');
	const feed = JSON.parse(readFileSync(file, 'utf8'));
	const combination = pinnedCombination(root);
	if (command === 'check') {
		const line = `recorded=${isRecorded(feed, combination)}\n`;
		process.stdout.write(line);
		if (args[0] === '--github-output') { appendFileSync(args[1], line); }
	} else if (command === 'record') {
		const [name, version] = args;
		if (name !== undefined && (!names.includes(name) || combination[name] !== version)) { throw new Error('The tested combination does not match the candidate'); }
		const { PRODUCT_INNER } = await import(pathToFileURL(resolve(root, 'extensions/picode/src/product-inner.ts')).href);
		writeFileSync(file, `${JSON.stringify(recordInner(recordTestedCombination(feed, combination), PRODUCT_INNER), null, 2)}\n`);
	} else {
		throw new Error('usage: node build/tested-pins.mjs <check [--github-output <file>]|record [<name> <version>]>');
	}
}
