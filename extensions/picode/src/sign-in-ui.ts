/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** The editor's side of private sign-ins (`sign-in.ts`): the card's labels and the editor's commands. */

import * as vscode from 'vscode';
import type { SignInHooks, SignInLabels, SignInTarget } from './sign-in';

function signInLabels(): SignInLabels {
	return {
		question: website => vscode.l10n.t('Sign in to {0}? It opens in a private tab that PiCode can\'t see.', website),
		signIn: vscode.l10n.t('Sign in'),
		notNow: vscode.l10n.t('Not now'),
	};
}

/** The commands are registered by the editor (`browserPrivateSignInFeature.ts`). */
export function signInHooks(ask: SignInHooks['ask']): SignInHooks {
	return {
		ask,
		labels: signInLabels(),
		target: async pageId => vscode.commands.executeCommand<SignInTarget | undefined>('_picode.browser.signInTarget', pageId),
		// Asked of the window itself: `vscode.window.state` misses a window that came to the front with the
		// cursor inside a web page and got its click in the chat afterwards.
		isInFront: async () => await vscode.commands.executeCommand<boolean>('_picode.browser.isInFront') === true,
		signIn: async (pageId, origin) => vscode.commands.executeCommand<'done' | 'closed' | 'unavailable'>('_picode.browser.privateSignIn', pageId, origin),
		cancel: () => void vscode.commands.executeCommand('_picode.browser.cancelPrivateSignIn'),
	};
}
