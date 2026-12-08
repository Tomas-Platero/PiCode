/* Record a release only after the pin workflow has passed its compatibility checks. */
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const names = ['pi', 'gentle-pi', 'gentle-engram', 'pi-intercom', 'pi-web-access', 'engram'];
const exactVersion = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export function recordTestedCombination(feed, combination) {
	if (typeof feed !== 'object' || feed === null || !Array.isArray(feed.combinations)) { throw new Error('Invalid tested versions feed'); }
	if (typeof combination !== 'object' || combination === null || names.some(name => typeof combination[name] !== 'string' || !exactVersion.test(combination[name]))) { throw new Error('Invalid tested combination'); }
	const row = Object.fromEntries(names.map(name => [name, combination[name]]));
	const duplicate = feed.combinations.some(existing => names.every(name => existing?.[name] === row[name]));
	return { ...feed, combinations: duplicate ? feed.combinations : [...feed.combinations, row] };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
	const [name, version] = process.argv.slice(2);
	const root = resolve(import.meta.dirname, '..');
	const file = resolve(root, 'updates', 'stable', 'tested-packages.json');
	const feed = JSON.parse(readFileSync(file, 'utf8'));
	const specs = JSON.parse(execFileSync(process.execPath, [resolve(root, 'build/pin-smoke-specs.mjs')], { encoding: 'utf8' }));
	const combination = { pi: specs.runtime.slice(specs.runtime.lastIndexOf('@') + 1), engram: JSON.parse(readFileSync(resolve(root, 'build/distribution/engram.json'), 'utf8')).version };
	for (const spec of specs.packages) { const split = spec.lastIndexOf('@'); combination[spec.slice(0, split)] = spec.slice(split + 1); }
	if (!names.includes(name) || combination[name] !== version) { throw new Error('The tested combination does not match the candidate'); }
	writeFileSync(file, `${JSON.stringify(recordTestedCombination(feed, combination), null, 2)}\n`);
}
