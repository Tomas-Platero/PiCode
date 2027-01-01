/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/** Words a line uses when something went wrong; the lines that count or announce have none. */
const PROBLEM = /\b(fail(s|ed|ure|ures|ing)?|errors?|could not|couldn't|cannot|can't|refused|aborted|timed out|damaged|unreadable|not answering)\b/i;

/**
 * One line of what PiCode does by itself, for the developer tools and the logs. Ordinary news is not
 * an error: an error list full of it hides the real ones.
 */
export function logLine(scope: string, line: string): void {
	if (PROBLEM.test(line)) {
		console.warn(`[${scope}] ${line}`);
	} else {
		console.info(`[${scope}] ${line}`);
	}
}
