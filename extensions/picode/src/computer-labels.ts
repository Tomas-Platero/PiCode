/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from 'vscode';
import type { ComputerLabels } from './computer-control';

/** Every word of "control the PC" that the person reads: the cards in the chat and the strip on screen. */
export function computerLabels(): ComputerLabels {
	return {
		allow: vscode.l10n.t('Allow'),
		deny: vscode.l10n.t('Don\'t allow'),
		askUse: app => vscode.l10n.t('Let PiCode see {0} and use it in the background? You keep using your own mouse and keyboard.', app),
		askView: app => vscode.l10n.t('Let PiCode look at {0}? It will not click or type there.', app),
		askInput: app => vscode.l10n.t('{0} can\'t be used in the background. Let PiCode use your mouse and keyboard in it now? You can\'t use them until it finishes, and Stop or Ctrl+Alt+Shift+X ends it.', app),
		using: app => vscode.l10n.t('PiCode is using your mouse and keyboard in {0}', app),
		working: app => vscode.l10n.t('PiCode is using your computer in {0}. Your mouse and keyboard stay yours.', app),
		looking: app => vscode.l10n.t('PiCode is looking at {0}', app),
	};
}
