/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Notices an extension sends to the chat that the product expects and does not show.
 *
 * gentle-pi tries to read the status of its review mode through a helper program it installs
 * next to itself. The product does not install that helper (`product-env.ts`: an install script
 * fetches nothing), so on every session gentle-pi says, in a yellow card with a path and an
 * environment variable in it, that the helper is missing. That is not news to the person using
 * the chat — it is how the product ships — and the card names internals, which the editor does
 * not put on screen. The notice is dropped here; the missing helper stays a plain fact in the
 * documentation (ADR-031) and the review operations that need it say so when they are used.
 *
 * No `vscode` import, so `node --test` runs this file directly.
 */

/** Whether a notice only says that gentle-pi's helper program is not installed. */
export function isExpectedHelperNotice(message: string): boolean {
	return message.includes('package-local-binary-missing')
		|| /Gentle AI v\d+\.\d+\.\d+ is not installed at/.test(message);
}

/**
 * Whether a notice says that gentle-pi could not open its channel between sessions ("Session
 * transport startup failed: phase=…").
 *
 * The chat answers the same without it, gentle-pi tries once more by itself, and the tools that need
 * the channel say so when they are used. The notice is a line of codes nobody can act on, so it
 * goes to the log.
 */
export function isSessionTransportNotice(message: string): boolean {
	return message.trimStart().startsWith('Session transport startup failed:');
}

/**
 * Whether a notice says that gentle-pi could not put the agents' models back at the start of a chat
 * ("el Gentleman model config sweep failed: EPERM…").
 *
 * The chat answers the same, and the next one puts them back by itself. The notice is a file error
 * with paths in it, so it goes to the log.
 */
export function isAgentModelsNotice(message: string): boolean {
	return message.trimStart().startsWith('el Gentleman model config sweep failed:');
}

/**
 * Whether a notice is about gentle-pi's own list of skills ("Skill registry refreshed (7 skills)",
 * "Skill registry is unavailable: … is not writable (EPERM)").
 *
 * Every chat writes that list when it starts, so two starting together can trip over the file. The
 * skills work the same and the next start writes it again: nothing to do, so it goes to the log.
 */
export function isSkillRegistryNotice(message: string): boolean {
	return /^Skill registry (refreshed|refresh failed|is unavailable|watcher stopped)\b/.test(message.trimStart());
}

/**
 * Whether a notice is gentle-pi's start-up housekeeping report ("applied saved model config to 6
 * agent(s). Global delegation/review assets ready: 10 new agent(s)…").
 *
 * It arrives at the top of a conversation, in bold, before the answer to the first question, and
 * it reports setup the person never asked about and cannot act on. The chat drops it; the same
 * facts stay visible where they belong (the agents and their models in the editor's settings).
 */
export function isStartupHousekeepingNotice(message: string): boolean {
	return /applied saved model config to \d+ agent/i.test(message)
		|| /delegation\/review assets ready/i.test(message)
		|| isProfileStartWithoutChange(message);
}

/**
 * gentle-pi 4.9's note that a chat started with its agent profile, when the profile left the chat's
 * model alone: the profile is already on the chip in the chat input. When the profile moved the chat
 * to another model, or could not, the note says something worth reading and stays.
 */
function isProfileStartWithoutChange(message: string): boolean {
	const [first, ...rest] = message.trim().split(/\r?\n/);
	if (!/^el Gentleman started with profile ".+"\.$/.test(first.trim())) {
		return false;
	}
	const note = rest.join('\n').trim();
	return note === '' || /^profile ".+" has no orchestrator model; this session keeps its current model\.$/.test(note);
}

/** `/name` at the start of a word, as code: a command the person can type. */
function withCommandsAsCode(line: string): string {
	return line.replace(/(^|\s)(\/[A-Za-z][\w:./-]*[\w/])/g, '$1`$2`');
}

/** A plain line that would otherwise read as a heading, a quote or a list in markdown. */
function escapedParagraph(line: string): string {
	return line.replace(/^([#>]|[-*+](?=\s))/, '\$1').replace(/^(\d+)\.(?=\s)/, '$1\.');
}

/**
 * A notice an extension wrote for a terminal, as chat markdown: its first line in bold, then every
 * other line **in the order the extension wrote it** — `key: value` rows and indented rows as a
 * list, a line that introduces indented rows as a bold section title, anything else as its own
 * paragraph, and `/commands` as code. Keeping the order matters for reports with sections, such as
 * `/nan-usage`, which read as nonsense when the rows are gathered apart from their titles.
 */
export function styledExtensionNotice(message: string): string {
	const raw = message.split('\n').map(line => line.replace(/\s+$/, '')).filter(line => line.trim() !== '');
	if (raw.length <= 1) {
		return `**${message.trim()}**`;
	}
	const blocks: string[] = [`**${raw[0].trim().replace(/:$/, '')}**`];
	let inList = false;
	raw.slice(1).forEach((line, index, rest) => {
		const text = line.trim();
		const indented = /^\s/.test(line);
		const nextIndented = index + 1 < rest.length && /^\s/.test(rest[index + 1]);
		if (indented || /^[^:]+:\s+.+$/.test(text)) {
			blocks.push(`${inList ? '\n' : '\n\n'}- ${withCommandsAsCode(text)}`);
			inList = true;
			return;
		}
		blocks.push(`\n\n${nextIndented ? `**${text.replace(/:$/, '')}**` : escapedParagraph(withCommandsAsCode(text))}`);
		inList = false;
	});
	return blocks.join('');
}
