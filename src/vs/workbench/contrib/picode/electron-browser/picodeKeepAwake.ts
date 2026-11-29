/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Disposable } from '../../../../base/common/lifecycle.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { ILogService } from '../../../../platform/log/common/log.js';
import { INativeHostService } from '../../../../platform/native/common/native.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { onDidChangePicodeAgentStatus, picodeAgentStatus } from '../browser/picodeAgentStatusPill.js';
import { isPiWorking, KEEP_AWAKE_SETTING, keepAwakeMode, shouldKeepAwake } from '../browser/picodeKeepAwakeData.js';

/** How long the hold outlives the work, so a pause between two turns does not let the computer sleep. */
const RELEASE_AFTER_MS = 60_000;
/** How often the battery is read while pi works and the setting depends on it. */
const BATTERY_CHECK_MS = 60_000;

/**
 * Keeps the computer from idle sleep while pi works (`picode.chat.keepAwake`): an answer in flight,
 * messages waiting for their turn or background jobs, as the connector reports them for the status
 * pill. The screen may still turn off; only the system's idle sleep is held. The hold is let go a
 * minute after the work ends, and at once when the setting turns it off.
 */
class PicodeKeepAwake extends Disposable implements IWorkbenchContribution {
	static readonly ID = 'workbench.contrib.picodeKeepAwake';

	private blocker: number | undefined;
	private releaseTimer: ReturnType<typeof setTimeout> | undefined;
	private batteryTimer: ReturnType<typeof setInterval> | undefined;
	private onBattery = false;

	constructor(
		@INativeHostService private readonly nativeHostService: INativeHostService,
		@IConfigurationService private readonly configurationService: IConfigurationService,
		@ILogService private readonly logService: ILogService,
	) {
		super();
		this._register(onDidChangePicodeAgentStatus(() => void this.update()));
		this._register(this.configurationService.onDidChangeConfiguration(e => {
			if (e.affectsConfiguration(KEEP_AWAKE_SETTING)) {
				void this.update();
			}
		}));
		this._register({
			dispose: () => {
				clearTimeout(this.releaseTimer);
				clearInterval(this.batteryTimer);
				if (this.blocker !== undefined) {
					void this.nativeHostService.stopPowerSaveBlocker(this.blocker);
				}
			}
		});
		void this.update();
	}

	private async update(): Promise<void> {
		const mode = keepAwakeMode(this.configurationService.getValue(KEEP_AWAKE_SETTING));
		const working = isPiWorking(picodeAgentStatus());
		// The battery only matters while there is work and the setting looks at it.
		const watchBattery = working && mode === 'whenPluggedIn';
		if (watchBattery && this.batteryTimer === undefined) {
			this.batteryTimer = setInterval(() => void this.update(), BATTERY_CHECK_MS);
		} else if (!watchBattery && this.batteryTimer !== undefined) {
			clearInterval(this.batteryTimer);
			this.batteryTimer = undefined;
		}
		if (watchBattery) {
			this.onBattery = await this.nativeHostService.isOnBatteryPower().catch(() => false);
		}
		if (shouldKeepAwake(mode, working, this.onBattery)) {
			clearTimeout(this.releaseTimer);
			this.releaseTimer = undefined;
			await this.hold();
		} else if (this.blocker !== undefined) {
			// Turned off, or on battery: let go now. Work over: let go after a minute.
			const now = mode === 'never' || (working && this.onBattery);
			if (now) {
				await this.release();
			} else if (this.releaseTimer === undefined) {
				this.releaseTimer = setTimeout(() => {
					this.releaseTimer = undefined;
					void this.release();
				}, RELEASE_AFTER_MS);
			}
		}
	}

	private async hold(): Promise<void> {
		if (this.blocker === undefined) {
			try {
				this.blocker = await this.nativeHostService.startPowerSaveBlocker('prevent-app-suspension');
				this.logService.info('[picode] keeping the computer awake while pi works');
			} catch (error) {
				this.logService.warn(`[picode] could not keep the computer awake: ${error}`);
			}
		}
	}

	private async release(): Promise<void> {
		clearTimeout(this.releaseTimer);
		this.releaseTimer = undefined;
		const blocker = this.blocker;
		this.blocker = undefined;
		if (blocker !== undefined) {
			await this.nativeHostService.stopPowerSaveBlocker(blocker).catch(() => false);
			this.logService.info('[picode] the computer may sleep again');
		}
	}
}

registerWorkbenchContribution2(PicodeKeepAwake.ID, PicodeKeepAwake, WorkbenchPhase.AfterRestored);
