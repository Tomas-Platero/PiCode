/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The editor's side of the setup: the window is already open and working underneath, blank but
 * for the logo, while the setup floats on top. Each choice made there is applied here as it is
 * made, and the cover is lifted when the setup is done, with no restart.
 */

import '../browser/media/picodeSetupCover.css';
import { raceTimeout, timeout } from '../../../../base/common/async.js';
import { $, append } from '../../../../base/browser/dom.js';
import { mainWindow } from '../../../../base/browser/window.js';
import { onUnexpectedError } from '../../../../base/common/errors.js';
import { Disposable, toDisposable } from '../../../../base/common/lifecycle.js';
import { ipcRenderer } from '../../../../base/parts/sandbox/electron-browser/globals.js';
import { CommandsRegistry, ICommandService } from '../../../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { IStorageService } from '../../../../platform/storage/common/storage.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { IWorkbenchEnvironmentService } from '../../../services/environment/common/environmentService.js';
import { completePicodeSetup, whenPicodeSetupDone } from '../../../services/environment/common/picodeSetupDone.js';
import { setPicodeWindowLayout } from '../browser/picodeLayoutStyle.js';

/** What the main process says about the setup. */
interface SetupMessage {
	readonly layout?: unknown;
	readonly done?: unknown;
}

/** How long the cover waits for PiCode to be ready underneath before lifting anyway. */
const READY_WAIT_MS = 8000;

/** The cover's fade, as in its stylesheet. */
const LIFT_MS = 260;

// The connector asks this before touching the profile: the setup is writing it.
CommandsRegistry.registerCommand('_picode.setup.whenDone', accessor => whenPicodeSetupDone(accessor.get(IWorkbenchEnvironmentService)));

class PicodeSetupCoverContribution extends Disposable implements IWorkbenchContribution {

	static readonly ID = 'workbench.contrib.picodeSetupCover';

	private cover: HTMLElement | undefined;

	constructor(
		@IWorkbenchEnvironmentService environmentService: IWorkbenchEnvironmentService,
		@IConfigurationService private readonly configurationService: IConfigurationService,
		@IStorageService private readonly storageService: IStorageService,
		@ICommandService private readonly commandService: ICommandService,
	) {
		super();
		if (environmentService.picodeSetupCover) {
			this.cover = append(mainWindow.document.body, $('.picode-setup-cover'));
			append(this.cover, $('.picode-setup-cover-logo'));
			append(this.cover, $('.picode-setup-cover-dots', undefined, $('i'), $('i'), $('i')));
		}
		const listener = (_event: unknown, ...args: unknown[]) => { void this.receive(args[0] as SetupMessage).catch(onUnexpectedError); };
		ipcRenderer.on('vscode:picodeSetup', listener);
		this._register(toDisposable(() => ipcRenderer.removeListener('vscode:picodeSetup', listener)));
	}

	private async receive(message: SetupMessage): Promise<void> {
		if (message.layout === 'agent' || message.layout === 'editor') {
			await setPicodeWindowLayout(this.configurationService, this.storageService, message.layout);
		}
		if (message.done === true) {
			completePicodeSetup();
			const cover = this.cover;
			if (!cover) {
				return;
			}
			this.cover = undefined;
			// PiCode starts now; its own command answers once it is ready.
			await raceTimeout(this.commandService.executeCommand('picode.setup.status').then(undefined, () => undefined), READY_WAIT_MS);
			cover.classList.add('leaving');
			await timeout(LIFT_MS);
			cover.remove();
		}
	}
}

registerWorkbenchContribution2(PicodeSetupCoverContribution.ID, PicodeSetupCoverContribution, WorkbenchPhase.BlockStartup);
