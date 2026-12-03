/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// The switch for PiCode's decorative motion (the waving robot of the chat greeting, the Settings
// icons that move under the pointer). Off, every window's body carries `picode-still` and the
// stylesheets drop those animations. Reduce motion still stops them on its own.

import { onDidRegisterWindow, getWindows } from '../../../../base/browser/dom.js';
import { Event } from '../../../../base/common/event.js';
import { Disposable } from '../../../../base/common/lifecycle.js';
import { localize } from '../../../../nls.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { Extensions as ConfigurationExtensions, IConfigurationRegistry } from '../../../../platform/configuration/common/configurationRegistry.js';
import { Registry } from '../../../../platform/registry/common/platform.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';

export const PICODE_PLAYFUL_ANIMATIONS_SETTING = 'picode.playfulAnimations';

/** The class every window's body carries while the decorative motion is off. */
const STILL_CLASS = 'picode-still';

Registry.as<IConfigurationRegistry>(ConfigurationExtensions.Configuration).registerConfiguration({
	id: 'picode',
	properties: {
		[PICODE_PLAYFUL_ANIMATIONS_SETTING]: {
			type: 'boolean',
			default: true,
			description: localize('picodePlayfulAnimationsSetting', "Let the chat's robot wave and the icons in Settings, the top bar, the side tabs and the sessions column move when you point at them. Turn it off to keep things still and save a little power."),
		},
	},
});

class PicodePlayfulMotionContribution extends Disposable implements IWorkbenchContribution {
	static readonly ID = 'workbench.contrib.picodePlayfulMotion';

	constructor(@IConfigurationService private readonly configurationService: IConfigurationService) {
		super();
		this._register(Event.runAndSubscribe(onDidRegisterWindow, () => this.apply(), undefined));
		this._register(configurationService.onDidChangeConfiguration(e => {
			if (e.affectsConfiguration(PICODE_PLAYFUL_ANIMATIONS_SETTING)) {
				this.apply();
			}
		}));
	}

	private apply(): void {
		const still = this.configurationService.getValue<boolean>(PICODE_PLAYFUL_ANIMATIONS_SETTING) === false;
		for (const { window } of getWindows()) {
			window.document.body.classList.toggle(STILL_CLASS, still);
		}
	}
}

registerWorkbenchContribution2(PicodePlayfulMotionContribution.ID, PicodePlayfulMotionContribution, WorkbenchPhase.BlockRestore);
