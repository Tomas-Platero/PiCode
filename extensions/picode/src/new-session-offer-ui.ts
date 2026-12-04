/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The editor's side of new session offers (`new-session-offer.ts`): the card's labels, the setting,
 * and the editor commands that start the new chat and bring it to the front.
 */

import * as vscode from 'vscode';
import { SUGGEST_NEW_SESSIONS_SETTING, type NewSessionLabels } from './new-session-offer';
import type { PermissionLabels } from './ask-permission';

/** Registered by the editor (`picodeNewSessionOffer.ts`): opens a new chat and sends it a message. */
export const START_SESSION_WITH_BRIEF_COMMAND = 'picode.chat.startSessionWithBrief';
/** Registered by the editor: brings a chat to the front by its resource. */
export const OPEN_CHAT_SESSION_COMMAND = 'picode.chat.openSession';

/** Whether offers are on. On by default: the card only asks, and nothing moves until the user picks. */
export function newSessionOffersEnabled(): boolean {
	return vscode.workspace.getConfiguration().get<boolean>(SUGGEST_NEW_SESSIONS_SETTING, true) !== false;
}

/** The card's question and buttons, in the editor's language. */
export function newSessionLabels(): NewSessionLabels {
	return {
		question: title => vscode.l10n.t('“{0}” sounds like a new task. Start it in a fresh session?', title),
		newSession: vscode.l10n.t('New session'),
		here: vscode.l10n.t('Do it here'),
	};
}

/** Opens a new chat with the brief and sends it. Returns the new chat's resource. */
export async function startSessionWithBrief(brief: string): Promise<string | undefined> {
	const resource = await vscode.commands.executeCommand<string | undefined>(START_SESSION_WITH_BRIEF_COMMAND, brief);
	return typeof resource === 'string' && resource.length > 0 ? resource : undefined;
}

/** The permission card's question and buttons (`ask-permission.ts`), in the editor's language. */
export function permissionLabels(): PermissionLabels {
	return {
		// pi writes the action in its own language, so the question mark is not localized around it.
		question: action => `${action}?`,
		allow: vscode.l10n.t('Allow'),
		deny: vscode.l10n.t('Don\'t allow'),
	};
}
