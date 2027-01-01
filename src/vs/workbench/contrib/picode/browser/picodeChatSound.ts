/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Disposable, DisposableMap, IDisposable } from '../../../../base/common/lifecycle.js';
import { autorun, autorunIterableDelta } from '../../../../base/common/observable.js';
import { AccessibilitySignal, AcknowledgeDocCommentsToken, IAccessibilitySignalService, Sound } from '../../../../platform/accessibilitySignal/browser/accessibilitySignalService.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { IHostService } from '../../../services/host/browser/host.js';
import { IChatService } from '../../chat/common/chatService/chatService.js';
import { IChatModel } from '../../chat/common/model/chatModel.js';
import { CHAT_SOUND_SETTING, CHAT_SOUND_STYLE_SETTING, chatSoundStyle, chatMoment, PicodeChatMoment, PicodeChatProgress, soundAllowed } from '../common/picodeChatSoundData.js';

/**
 * A short sound when a chat finishes or waits for the person (`picode.chat.sound`), in every chat of
 * the window and not only the one on screen. The accessibility signals keep their own settings; when
 * one of them already sounds for the same thing, this stays quiet.
 */
class PicodeChatSound extends Disposable implements IWorkbenchContribution {
	static readonly ID = 'workbench.contrib.picodeChatSound';

	constructor(
		@IChatService chatService: IChatService,
		@IConfigurationService private readonly configurationService: IConfigurationService,
		@IHostService private readonly hostService: IHostService,
		@IAccessibilitySignalService private readonly signalService: IAccessibilitySignalService,
	) {
		super();
		const chats = this._register(new DisposableMap<IChatModel>());
		this._register(autorunIterableDelta(reader => chatService.chatModels.read(reader), ({ addedValues, removedValues }) => {
			removedValues.forEach(model => chats.deleteAndDispose(model));
			addedValues.forEach(model => chats.set(model, this.follow(model)));
		}));
		// Heard once when it is turned on or changed, so the choice is not made blind.
		let mode = configurationService.getValue(CHAT_SOUND_SETTING);
		this._register(configurationService.onDidChangeConfiguration(e => {
			if (e.affectsConfiguration(CHAT_SOUND_SETTING)) {
				const before = mode;
				mode = configurationService.getValue(CHAT_SOUND_SETTING);
				if (before === 'off' && mode !== 'off' && this.hostService.hasFocus) {
					this.play('finished');
				}
			} else if (e.affectsConfiguration(CHAT_SOUND_STYLE_SETTING) && this.hostService.hasFocus) {
				this.play('finished');
			}
		}));
	}

	private follow(model: IChatModel): IDisposable {
		let before: PicodeChatProgress | undefined;
		let activeSince = 0;
		return autorun(reader => {
			const now: PicodeChatProgress = {
				active: model.hasActiveRequest.read(reader),
				needsInput: model.requestNeedsInput.read(reader) !== undefined,
				stopped: model.lastRequest?.response?.isCanceled === true,
			};
			if (now.active && !before?.active) {
				activeSince = Date.now();
			}
			const moment = before === undefined ? undefined : chatMoment(before, now, Date.now() - activeSince);
			before = now;
			if (moment !== undefined) {
				this.sound(moment);
			}
		});
	}

	private sound(moment: PicodeChatMoment): void {
		const signal = moment === 'finished' ? AccessibilitySignal.chatResponseReceived : AccessibilitySignal.chatUserActionRequired;
		if (soundAllowed(this.configurationService.getValue(CHAT_SOUND_SETTING), this.hostService.hasFocus) && !this.signalService.isSoundEnabled(signal)) {
			this.play(moment);
		}
	}

	private play(moment: PicodeChatMoment): void {
		const style = chatSoundStyle(this.configurationService.getValue(CHAT_SOUND_STYLE_SETTING));
		void this.signalService.playSound(Sound.picodeChat[style][moment], false, AcknowledgeDocCommentsToken);
	}
}

registerWorkbenchContribution2(PicodeChatSound.ID, PicodeChatSound, WorkbenchPhase.Eventually);
