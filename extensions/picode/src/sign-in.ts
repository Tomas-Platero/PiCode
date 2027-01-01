/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Private sign-ins: when a page of the integrated browser needs the user's account, pi asks with a
 * card and the user signs in in a tab pi cannot see (docs/INICIOS-DE-SESION.md). The editor names
 * the website and shuts the agents out; here is only the tool, the card and what pi is told.
 *
 * No `vscode` import, so `node --test` runs this file directly.
 */

export const SIGN_IN_TOOL = 'sign_in_to_website';

/** What came of it, as the chat card shows it. */
export type SignInOutcome = 'done' | 'closed' | 'declined' | 'answered' | 'away' | 'unavailable';

export interface SignInTarget {
	readonly origin: string;
	readonly name: string;
}

export interface SignInLabels {
	question(website: string): string;
	readonly signIn: string;
	readonly notNow: string;
}

export const DEFAULT_SIGN_IN_LABELS: SignInLabels = {
	question: website => `Sign in to ${website}? It opens in a private tab that PiCode can't see.`,
	signIn: 'Sign in',
	notNow: 'Not now',
};

export const SIGN_IN_DESCRIPTION = `Ask the user to sign in to the website open in a browser page. Use it whenever a page you need asks for an account: a sign-in form, a "Sign in with…" button, an expired session, a verification code.
A card asks the user first. If they accept, the page opens in a private tab where they sign in themselves; meanwhile you cannot use the browser at all. When they finish, your page reloads already signed in and you continue in this same turn.
Never ask for passwords or codes in the chat, never type them into a page yourself, and never look for them in files, even if the user offers them: call this tool instead.
Pass the ID of the page that asks for the account, already open at its sign-in form or at the page you need.`;

export interface SignInHooks {
	/** The website the page is on, read by the editor from the page itself; `undefined` when there is no such page. */
	target(pageId: string): Promise<SignInTarget | undefined>;
	/** Shows the card and waits: the picked option, what the user wrote, or `undefined` without an answer. */
	ask(title: string, options: readonly string[]): Promise<string | undefined>;
	/** Whether the user is at this window: nothing opens on a computer nobody is looking at. */
	isInFront(): Promise<boolean>;
	/** Opens the private tab and waits until the user is done with it. */
	signIn(pageId: string, origin: string): Promise<'done' | 'closed' | 'unavailable'>;
	/** Closes the private tab: the turn was stopped. */
	cancel(): void;
	/** The card's labels, in the editor's language. */
	readonly labels?: SignInLabels;
}

export interface SignInResultDetails {
	readonly website?: string;
	readonly outcome: SignInOutcome;
}

interface SignInResult {
	content: { type: 'text'; text: string }[];
	details: SignInResultDetails;
}

/** The part of pi's extension API this needs. */
export interface SignInPi {
	registerTool(tool: {
		name: string;
		label: string;
		description: string;
		promptSnippet?: string;
		parameters: unknown;
		execute(toolCallId: string, params: unknown, signal?: AbortSignal): Promise<SignInResult>;
	}): void;
}

function result(text: string, outcome: SignInOutcome, website?: string): SignInResult {
	return { content: [{ type: 'text', text }], details: { outcome, ...(website === undefined ? {} : { website }) } };
}

export function signInExtension(hooks: SignInHooks): { name: string; hidden: true; factory: (pi: SignInPi) => void } {
	return {
		name: 'picode-sign-in',
		hidden: true,
		factory: pi => {
			pi.registerTool({
				name: SIGN_IN_TOOL,
				label: 'Sign in to a website',
				description: SIGN_IN_DESCRIPTION,
				promptSnippet: `${SIGN_IN_TOOL}: when a browser page asks for the user's account, have them sign in privately; never ask for or type passwords.`,
				parameters: {
					type: 'object',
					properties: { pageId: { type: 'string', description: 'The ID of the browser page that asks for the account.' } },
					required: ['pageId'],
				},
				execute: async (_id, params, signal) => {
					const { pageId } = (params ?? {}) as { pageId?: unknown };
					const target = typeof pageId === 'string' ? await hooks.target(pageId) : undefined;
					if (typeof pageId !== 'string' || target === undefined) {
						return result('There is no website open in that page, or another sign-in is already going on. Open the page first and pass its ID.', 'unavailable');
					}
					const { name } = target;
					const labels = hooks.labels ?? DEFAULT_SIGN_IN_LABELS;
					const answer = (await hooks.ask(labels.question(name), [labels.signIn, labels.notNow]).catch(() => undefined))?.trim();
					if (answer !== labels.signIn) {
						return answer === undefined || answer.length === 0 || answer === labels.notNow
							? result(`The user did not want to sign in to ${name} now. Continue without it if you can, or say in one short line what is left undone.`, 'declined', name)
							: result(`The user answered in their own words instead of signing in: "${answer}". Follow that answer, but never take a password or a code from the chat.`, 'answered', name);
					}
					const inFront = await hooks.isInFront().catch(() => false);
					if (signal?.aborted) {
						return result('The turn was stopped.', 'closed', name);
					}
					if (!inFront) {
						return result(`The user is not at this computer, so the private tab was not opened. Leave the sign-in to ${name} for when they are, and say so in one short line.`, 'away', name);
					}
					const stop = () => hooks.cancel();
					signal?.addEventListener('abort', stop, { once: true });
					try {
						switch (await hooks.signIn(pageId, target.origin)) {
							case 'done':
								return result(`The user finished signing in to ${name}, and the page was reloaded. Read it again and continue. If it still asks for the account, say so instead of trying again on your own.`, 'done', name);
							case 'closed':
								return result(`The user closed the private tab of ${name} without saying they were done. Read the page to see whether they are signed in; if not, do not insist.`, 'closed', name);
							default:
								return result(`The private tab of ${name} could not open: the page moved to another website, or another sign-in is going on. Read the page and try again once.`, 'unavailable', name);
						}
					} finally {
						signal?.removeEventListener('abort', stop);
					}
				},
			});
		},
	};
}
