/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * "Your setup has a few steps left": a reminder of what the first-run setup left unfinished.
 *
 * The setup records the steps it closed without (`pending` in `onboarding.json`). The provider and
 * the model are not repeated here: the card over the chat already walks through them and ticks them
 * live. Everything else is named once per day, with a button that reopens the setup on the first of
 * them; finishing the setup clears the list, and "Don't remind me" silences this list for good
 * (a different list later is said again).
 */

import { Disposable } from '../../../../base/common/lifecycle.js';
import { dirname, joinPath } from '../../../../base/common/resources.js';
import { localize } from '../../../../nls.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IFileService } from '../../../../platform/files/common/files.js';
import { INotificationService, Severity } from '../../../../platform/notification/common/notification.js';
import { IStorageService, StorageScope, StorageTarget } from '../../../../platform/storage/common/storage.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { IWorkbenchEnvironmentService } from '../../../services/environment/common/environmentService.js';
import { whenPicodeSetupDone } from '../../../services/environment/common/picodeSetupDone.js';
import { PICODE_OPEN_SETUP_COMMAND_ID } from './picodeSetupCommands.js';
import { reminderSteps } from './picodeSetupPendingData.js';

const SILENCED_KEY = 'picode.setupPending.silenced';
const LAST_SHOWN_KEY = 'picode.setupPending.lastShown';
const DAY = 24 * 60 * 60 * 1000;

/** The setup's own step names, in the editor's language. */
function stepName(step: string): string {
	switch (step) {
		case 'layout': return localize('picodePending.layout', "Layout");
		case 'gentle': return localize('picodePending.gentle', "How your agents work");
		case 'memory': return localize('picodePending.memory', "Memory");
		case 'you': return localize('picodePending.you', "About you");
		case 'packages': return localize('picodePending.packages', "Agent packages");
		case 'extensions': return localize('picodePending.extensions', "Editor extensions");
		case 'look': return localize('picodePending.look', "Look");
		default: return step;
	}
}

class PicodeSetupPendingContribution extends Disposable implements IWorkbenchContribution {

	static readonly ID = 'workbench.contrib.picodeSetupPending';

	constructor(
		@IFileService private readonly fileService: IFileService,
		@IWorkbenchEnvironmentService private readonly environmentService: IWorkbenchEnvironmentService,
		@INotificationService private readonly notificationService: INotificationService,
		@IStorageService private readonly storageService: IStorageService,
		@ICommandService private readonly commandService: ICommandService,
	) {
		super();
		void whenPicodeSetupDone(environmentService).then(() => this.remind());
	}

	/** The steps the setup left unfinished: the flag it writes beside the user data. */
	private async readPending(): Promise<unknown> {
		const userData = dirname(this.environmentService.userRoamingDataHome);
		// Installed: next to the user data. Portable: in the data folder, one level up.
		for (const folder of [userData, dirname(userData)]) {
			try {
				const content = await this.fileService.readFile(joinPath(folder, 'onboarding.json'));
				return (JSON.parse(content.value.toString()) as { pending?: unknown }).pending;
			} catch {
				// Not here: try the next place.
			}
		}
		return undefined;
	}

	private async remind(): Promise<void> {
		const steps = reminderSteps(await this.readPending());
		if (steps.length === 0) {
			return;
		}
		const key = steps.join(',');
		if (this.storageService.get(SILENCED_KEY, StorageScope.APPLICATION) === key) {
			return;
		}
		// Once a day is a reminder; every window would be nagging.
		const last = this.storageService.getNumber(LAST_SHOWN_KEY, StorageScope.APPLICATION, 0);
		if (Date.now() - last < DAY) {
			return;
		}
		this.storageService.store(LAST_SHOWN_KEY, Date.now(), StorageScope.APPLICATION, StorageTarget.MACHINE);
		this.notificationService.prompt(
			Severity.Info,
			localize('picodePending.message', "Your PiCode setup still has a few steps left: {0}. They only take a minute and help PiCode work the way you like.", steps.map(stepName).join(', ')),
			[
				{
					label: localize('picodePending.finish', "Finish setup"),
					run: () => void this.commandService.executeCommand(PICODE_OPEN_SETUP_COMMAND_ID),
				},
				{
					label: localize('picodePending.silence', "Don't remind me"),
					isSecondary: true,
					run: () => this.storageService.store(SILENCED_KEY, key, StorageScope.APPLICATION, StorageTarget.USER),
				},
			],
			{ sticky: false },
		);
	}
}

registerWorkbenchContribution2(PicodeSetupPendingContribution.ID, PicodeSetupPendingContribution, WorkbenchPhase.Eventually);
