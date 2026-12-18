/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Codicon } from '../../../../base/common/codicons.js';
import { onUnexpectedError } from '../../../../base/common/errors.js';
import { Disposable, DisposableStore } from '../../../../base/common/lifecycle.js';
import { localize, localize2 } from '../../../../nls.js';
import { Action2, registerAction2 } from '../../../../platform/actions/common/actions.js';
import { CommandsRegistry, ICommandService } from '../../../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { IStatusbarEntry, IStatusbarEntryAccessor, IStatusbarService, StatusbarAlignment } from '../../../services/statusbar/browser/statusbar.js';
import { MOBILE_SETTING_ENABLED, MobileBridgeState, statusLook } from '../common/picodeMobileState.js';
import { setMobileEnabled } from './picodeMobileExplainer.js';
import { mobileDevices, mobileState, onMobileDevicesChanged, onMobileState } from './picodeMobileIpc.js';
import { PICODE_MOBILE_PAIR_COMMAND_ID } from './picodeMobilePairing.js';

/**
 * The phone remote in the status bar and the command palette. The status item is not there while
 * the feature is off; once it is on it shows how many phones are connected, or that something
 * needs attention, and a click opens the settings page. The commands start, stop and manage it.
 */
const MANAGE_COMMAND_ID = 'picode.mobile.manage';
const START_COMMAND_ID = 'picode.mobile.start';
const STOP_COMMAND_ID = 'picode.mobile.stop';
const ENTRY_ID = 'picode.mobile.status';

CommandsRegistry.registerCommand(MANAGE_COMMAND_ID, accessor => accessor.get(ICommandService).executeCommand('aiCustomization.openManagementEditor', 'mobile'));

const category = localize2('picode.category', "PiCode");

registerAction2(class extends Action2 {
	constructor() {
		super({ id: START_COMMAND_ID, title: localize2('picode.mobile.start', "Turn On Remote Mobile"), category, f1: true });
	}
	async run(accessor: ServicesAccessor): Promise<void> {
		await setMobileEnabled(accessor, true);
	}
});

registerAction2(class extends Action2 {
	constructor() {
		super({ id: STOP_COMMAND_ID, title: localize2('picode.mobile.stop', "Turn Off Remote Mobile"), category, f1: true });
	}
	async run(accessor: ServicesAccessor): Promise<void> {
		await setMobileEnabled(accessor, false);
	}
});

registerAction2(class extends Action2 {
	constructor() {
		super({ id: MANAGE_COMMAND_ID + '.palette', title: localize2('picode.mobile.manage', "Manage Remote Mobile…"), category, icon: Codicon.deviceMobile, f1: true });
	}
	run(accessor: ServicesAccessor): Promise<unknown> {
		return accessor.get(ICommandService).executeCommand(MANAGE_COMMAND_ID);
	}
});

class PicodeMobileStatus extends Disposable implements IWorkbenchContribution {
	static readonly ID = 'workbench.contrib.picodeMobileStatus';

	private entry: IStatusbarEntryAccessor | undefined;
	private readonly shown = this._register(new DisposableStore());
	private state: MobileBridgeState = { kind: 'off' };
	private phones = 0;

	constructor(
		@IStatusbarService private readonly statusbarService: IStatusbarService,
		@IConfigurationService private readonly configurationService: IConfigurationService,
	) {
		super();
		this._register(onMobileState(state => { this.state = state; this.refresh(); }));
		this._register(onMobileDevicesChanged(() => this.countPhones()));
		this._register(this.configurationService.onDidChangeConfiguration(e => {
			if (e.affectsConfiguration(MOBILE_SETTING_ENABLED)) {
				this.refresh();
			}
		}));
		mobileState().then(state => { this.state = state; this.refresh(); }, onUnexpectedError);
	}

	private countPhones(): void {
		if (this.state.kind !== 'running') {
			this.phones = 0;
			this.update();
			return;
		}
		mobileDevices().then(devices => {
			this.phones = devices.filter(device => device.connected).length;
			this.update();
		}, onUnexpectedError);
	}

	private refresh(): void {
		this.countPhones();
		this.update();
	}

	private update(): void {
		const look = statusLook(this.configurationService.getValue<boolean>(MOBILE_SETTING_ENABLED) === true, this.state);
		if (look === 'hidden') {
			this.shown.clear();
			this.entry = undefined;
			return;
		}
		const text = look === 'ready'
			? localize('picode.mobile.status.ready', "$(device-mobile) {0}", this.phones)
			: look === 'problem' ? '$(device-mobile) $(warning)' : '$(device-mobile) $(loading~spin)';
		const tooltip = look === 'ready'
			? (this.phones === 0 ? localize('picode.mobile.status.none', "Remote Mobile is on. No phone is connected.") : localize('picode.mobile.status.some', "Remote Mobile is on. {0} connected.", this.phones))
			: look === 'problem' ? (this.state.kind === 'error' ? this.state.reason : localize('picode.mobile.status.problem', "Remote Mobile needs attention."))
				: localize('picode.mobile.status.starting', "Remote Mobile is starting…");
		const entry: IStatusbarEntry = {
			name: localize('picode.mobile.status.name', "Remote Mobile"),
			text,
			ariaLabel: tooltip,
			tooltip,
			kind: look === 'problem' ? 'warning' : 'standard',
			command: MANAGE_COMMAND_ID,
		};
		if (this.entry === undefined) {
			this.entry = this.shown.add(this.statusbarService.addEntry(entry, ENTRY_ID, StatusbarAlignment.RIGHT, -90));
		} else {
			this.entry.update(entry);
		}
	}
}

registerWorkbenchContribution2(PicodeMobileStatus.ID, PicodeMobileStatus, WorkbenchPhase.AfterRestored);
// Also reachable by id from the pairing window and the settings page.
export { MANAGE_COMMAND_ID as PICODE_MOBILE_MANAGE_COMMAND_ID, PICODE_MOBILE_PAIR_COMMAND_ID };
