/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * What a failure says about itself: the useful line of a command's error output, and the text a
 * person can copy or send to GitHub. The report is public, so everything that could identify the
 * person, their computer or their company is taken out first.
 */

/** The error lines npm prints around the reason: they name a field, not what happened. */
const NPM_FIELD = /^(?:code|errno|syscall|path|dest|cwd|signal|command(?! failed))\b/i;

/**
 * The reason in a command's error output, or nothing when it said nothing usable. npm always ends with
 * "A complete log of this run can be found in…", so for npm it is the error code and the first line that
 * explains it; for anything else, the last line.
 */
export function failureReason(stderr: string): string | undefined {
	const lines = stderr.split(/\r?\n/).map(line => line.trim()).filter(line => line.length > 0 && !/complete log of this run/i.test(line));
	const npm = lines.filter(line => /^npm (?:error|ERR!)\s+\S/.test(line));
	const body = (line: string): string => line.replace(/^npm (?:error|ERR!)\s+/, '');
	const code = npm.find(line => /^code\s/i.test(body(line)));
	const explained = npm.find(line => !NPM_FIELD.test(body(line)));
	const reason = code !== undefined && explained !== undefined ? `${code}: ${body(explained)}` : explained ?? code ?? lines.at(-1);
	return reason !== undefined && reason.length > 200 ? `${reason.slice(0, 200)}…` : reason;
}

/** Hosts everybody's PiCode talks to. Any other address may be a company's own. */
const PUBLIC_HOSTS: readonly string[] = ['registry.npmjs.org', 'github.com', 'api.github.com', 'codeload.github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com', 'raw.githubusercontent.com'];

/** GitHub refuses very long addresses, and the report travels in one. */
const MAX_CAUSE = 1_200;

function escaped(text: string): string {
	return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Only what is inside `node_modules` is kept of a path: it names the package that failed, not the person. */
function shortPath(found: string): string {
	const inside = /node_modules[\\/][\w@.\\/:-]*/.exec(found);
	return inside === null ? '<path>' : `<path>/${inside[0].replace(/\\/g, '/')}`;
}

/** `text` without paths, private addresses, emails, keys or any of `names` (the user, the computer). */
export function withoutPersonalData(text: string, names: readonly string[] = []): string {
	let clean = text
		.replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>)]+/gi, found => {
			let url: URL;
			try {
				url = new URL(found);
			} catch {
				return '<address>';
			}
			return PUBLIC_HOSTS.includes(url.host) ? `${url.protocol}//${url.host}${url.pathname}` : '<address>';
		})
		// Windows, network and home paths. They may hold spaces, so they run to the closing quote, the next path or the end of the line.
		.replace(/(?<![a-z])[a-z]:[\\/](?:(?!(?<![a-z])[a-z]:[\\/])[^"'<>|\r\n])*/gi, shortPath)
		.replace(/\\\\[^\s\\/"'<>|]+[\\/][^"'<>|\r\n]*/g, shortPath)
		.replace(/(?<![\w./:>])\/(?:home|Users|root|tmp|var|mnt|opt)\/[^"'<>|\r\n]*/g, shortPath)
		.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b/gi, '<email>')
		.replace(/\b(?:npm_|gh[a-z]_|github_pat_|sk-)[\w-]{8,}/g, '<hidden>')
		.replace(/\b(bearer|basic)\s+\S+/gi, '$1 <hidden>')
		.replace(/((?:token|password|passwd|secret|api[_-]?key|_auth)["']?\s*[=:]\s*)\S+/gi, '$1<hidden>')
		.replace(/[A-Za-z0-9+=_-]{32,}/g, '<hidden>')
		.replace(/\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b/g, '<address>')
		.replace(/\b((?:ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EHOSTUNREACH)\s+)([\w.-]+)/g, (whole, before: string, host: string) => PUBLIC_HOSTS.includes(host) || !host.includes('.') ? whole : `${before}<address>`);
	for (const name of names) {
		if (name.length >= 3) {
			clean = clean.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escaped(name)}(?![\\p{L}\\p{N}])`, 'giu'), '<name>');
		}
	}
	return clean;
}

export interface FailureReport {
	readonly message: string;
	/** What the update wrote to its log, oldest first. */
	readonly cause: readonly string[];
	/** The versions and the system, one per line. */
	readonly environment: readonly string[];
	readonly names: readonly string[];
	readonly at: Date;
}

/** The text of *Copy details* and of the GitHub report. The end of a long cause is what counts, so its start is cut. */
export function failureDetails(report: FailureReport): string {
	const cause = withoutPersonalData([...new Set(report.cause.map(line => line.trim()).filter(line => line.length > 0 && line !== report.message))].join('\n'), report.names);
	return [
		withoutPersonalData(report.message, report.names),
		...cause.length === 0 ? [] : ['', 'Cause:', cause.length > MAX_CAUSE ? `…${cause.slice(-MAX_CAUSE)}` : cause],
		'',
		...report.environment,
		report.at.toISOString(),
	].join('\n');
}
