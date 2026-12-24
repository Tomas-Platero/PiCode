/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Disposable } from '../../../../base/common/lifecycle.js';
import { localize } from '../../../../nls.js';
import { ConfigurationTarget, IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { INotificationService, Severity } from '../../../../platform/notification/common/notification.js';
import { IStorageService, StorageScope, StorageTarget } from '../../../../platform/storage/common/storage.js';
import { SHARE_USAGE_SETTING, shouldShowUsageNotice } from './picodeUsageSharingData.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { IWorkbenchEnvironmentService } from '../../../services/environment/common/environmentService.js';
import { whenPicodeSetupDone } from '../../../services/environment/common/picodeSetupDone.js';

const NOTICE_SHOWN_STORAGE_KEY = 'picode.privacy.usageNoticeShown';

/** The one-time notice for installs that updated to 2.4.1 without seeing the setup's switch. */
class PicodeUsageSharingNotice extends Disposable implements IWorkbenchContribution {

	static readonly ID = 'workbench.contrib.picodeUsageSharingNotice';

	constructor(
		@IConfigurationService private readonly configurationService: IConfigurationService,
		@INotificationService private readonly notificationService: INotificationService,
		@IStorageService private readonly storageService: IStorageService,
		@IWorkbenchEnvironmentService environmentService: IWorkbenchEnvironmentService,
	) {
		super();
		// The setup's last step asks this itself: read the answer once it is done.
		void whenPicodeSetupDone(environmentService).then(() => this.ask());
	}

	private ask(): void {
		const shown = this.storageService.getBoolean(NOTICE_SHOWN_STORAGE_KEY, StorageScope.APPLICATION, false);
		if (!shouldShowUsageNotice(this.configurationService.inspect(SHARE_USAGE_SETTING).userValue, shown)) {
			return;
		}
		this.storageService.store(NOTICE_SHOWN_STORAGE_KEY, true, StorageScope.APPLICATION, StorageTarget.MACHINE);
		const choose = (value: boolean) => { void this.configurationService.updateValue(SHARE_USAGE_SETTING, value, ConfigurationTarget.USER); };
		this.notificationService.prompt(
			Severity.Info,
			localize('picodeUsageNotice.warm', "Want to help make PiCode better? We'd love to count, anonymously, how many people use it. Your code, your chats and your files always stay yours."),
			[
				{ label: localize('picodeUsageNoticeKeep.warm', "Happy to help"), run: () => choose(true) },
				{ label: localize('picodeUsageNoticeOff.warm', "No, thanks"), run: () => choose(false) },
			],
			{ sticky: true },
		);
	}
}

registerWorkbenchContribution2(PicodeUsageSharingNotice.ID, PicodeUsageSharingNotice, WorkbenchPhase.Eventually);
