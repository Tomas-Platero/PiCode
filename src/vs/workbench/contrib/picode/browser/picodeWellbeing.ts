/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Disposable } from '../../../../base/common/lifecycle.js';
import { localize } from '../../../../nls.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { INotificationService, NotificationPriority, Severity } from '../../../../platform/notification/common/notification.js';
import { IStorageService, StorageScope, StorageTarget } from '../../../../platform/storage/common/storage.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { IHostService } from '../../../services/host/browser/host.js';
import { IChatService } from '../../chat/common/chatService/chatService.js';
import { AICustomizationManagementSection } from '../../chat/common/aiCustomizationWorkspaceService.js';
import { onDidChangePicodeAgentStatus, picodeAgentStatus } from './picodeAgentStatusPill.js';
import { isPiWorking } from './picodeKeepAwakeData.js';
import {
	applyBreakSettings, BREAK_AFTER_SETTING, BREAK_EVERY_SETTING, breakSettings, formatClock, IBreakState, isBreakDue, markReminded, QUIET_DAYS_SETTING,
	QUIET_END_SETTING, QUIET_START_SETTING, quietHours, quietStretchStart, recordActivity, SNOOZE_MINUTES, snoozeBreak, streakMinutes,
} from './picodeWellbeingData.js';
import { wellbeingDuration } from './settings/picodeWellbeingPage.js';

/** How often the stretch is looked at while pi works or a reminder may be due. */
const TICK_MS = 60_000;
/** Shared by every window, so two windows never remind twice for the same moment. */
const LAST_BREAK_REMINDER_KEY = 'picode.wellbeing.lastBreakReminder';
const QUIET_REMINDED_KEY = 'picode.wellbeing.quietReminded';

/**
 * Settings › Wellbeing at work: a gentle break reminder after the chosen stretch of chat use,
 * and a friendly word when a message goes to pi during quiet hours. Chat use is a message sent
 * or pi still at work (an answer, queued messages, background jobs), as the status pill sees it.
 *
 * Quiet hours only remind and never block: the message has already gone, and the person decides.
 */
class PicodeWellbeing extends Disposable implements IWorkbenchContribution {
	static readonly ID = 'workbench.contrib.picodeWellbeing';

	private state: IBreakState = {};
	private readonly timer: ReturnType<typeof setInterval>;

	constructor(
		@IChatService chatService: IChatService,
		@IConfigurationService private readonly configurationService: IConfigurationService,
		@INotificationService private readonly notificationService: INotificationService,
		@ICommandService private readonly commandService: ICommandService,
		@IStorageService private readonly storageService: IStorageService,
		@IHostService private readonly hostService: IHostService,
	) {
		super();
		this._register(chatService.onDidSubmitRequest(() => {
			this.activity();
			this.quietReminder();
		}));
		this._register(onDidChangePicodeAgentStatus(() => {
			if (isPiWorking(picodeAgentStatus())) {
				this.activity();
			}
		}));
		this._register(this.configurationService.onDidChangeConfiguration(e => {
			if (e.affectsConfiguration(BREAK_AFTER_SETTING) || e.affectsConfiguration(BREAK_EVERY_SETTING)) {
				this.state = applyBreakSettings(this.state, this.settings());
			}
		}));
		this._register(this.hostService.onDidChangeFocus(focused => {
			if (focused) {
				this.check();
			}
		}));
		this.timer = setInterval(() => {
			if (isPiWorking(picodeAgentStatus())) {
				this.activity();
			} else {
				this.check();
			}
		}, TICK_MS);
		this._register({ dispose: () => clearInterval(this.timer) });
	}

	private settings() {
		return breakSettings(this.configurationService.getValue(BREAK_AFTER_SETTING), this.configurationService.getValue(BREAK_EVERY_SETTING));
	}

	private activity(): void {
		this.state = recordActivity(this.state, Date.now(), this.settings());
		this.check();
	}

	private check(): void {
		const now = Date.now();
		// A reminder nobody sees helps nobody: it waits until the window is in front.
		if (!isBreakDue(this.state, now) || !this.hostService.hasFocus) {
			return;
		}
		const settings = this.settings();
		this.state = markReminded(this.state, now, settings);
		const last = this.storageService.getNumber(LAST_BREAK_REMINDER_KEY, StorageScope.APPLICATION, 0);
		if (now - last < settings.every * 60_000 - TICK_MS) {
			return; // Another window has just said it.
		}
		this.storageService.store(LAST_BREAK_REMINDER_KEY, now, StorageScope.APPLICATION, StorageTarget.MACHINE);
		const minutes = streakMinutes(this.state, now);
		this.notificationService.prompt(
			Severity.Info,
			localize('picodeWellbeingBreakMessage', "You've been at it with PiCode for {0}. How about a short break? Stretch, grab some water, rest your eyes. Your chats will be right here.", wellbeingDuration(minutes)),
			[
				{
					label: localize('picodeWellbeingSnooze', "Snooze {0}", wellbeingDuration(SNOOZE_MINUTES)),
					run: () => { this.state = snoozeBreak(this.state, Date.now()); },
				},
				{
					label: localize('picodeWellbeingChangeReminders', "Change reminders"),
					run: () => this.openSettings(),
				},
			],
			{ priority: NotificationPriority.DEFAULT },
		);
	}

	private quietReminder(): void {
		const quiet = quietHours(
			this.configurationService.getValue(QUIET_DAYS_SETTING),
			this.configurationService.getValue(QUIET_START_SETTING),
			this.configurationService.getValue(QUIET_END_SETTING),
		);
		const stretch = quietStretchStart(new Date(), quiet);
		// Once per quiet stretch, across every window: a word, not a nag.
		if (stretch === undefined || this.storageService.getNumber(QUIET_REMINDED_KEY, StorageScope.APPLICATION, 0) === stretch) {
			return;
		}
		this.storageService.store(QUIET_REMINDED_KEY, stretch, StorageScope.APPLICATION, StorageTarget.MACHINE);
		this.notificationService.prompt(
			Severity.Info,
			localize('picodeWellbeingQuietMessage', "It's your quiet time, until {0}. PiCode is happy to help, but this can probably wait. Rest well!", formatClock(quiet.end)),
			[{ label: localize('picodeWellbeingChangeQuiet', "Change quiet hours"), run: () => this.openSettings() }],
		);
	}

	private openSettings(): void {
		void this.commandService.executeCommand('aiCustomization.openManagementEditor', AICustomizationManagementSection.Wellbeing);
	}
}

registerWorkbenchContribution2(PicodeWellbeing.ID, PicodeWellbeing, WorkbenchPhase.AfterRestored);
