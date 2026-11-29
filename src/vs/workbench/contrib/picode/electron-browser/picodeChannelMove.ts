/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Disposable } from '../../../../base/common/lifecycle.js';
import { isWindows } from '../../../../base/common/platform.js';
import { URI } from '../../../../base/common/uri.js';
import { localize } from '../../../../nls.js';
import { INativeHostService } from '../../../../platform/native/common/native.js';
import { INotificationService, NotificationPriority, Severity } from '../../../../platform/notification/common/notification.js';
import { IOpenerService } from '../../../../platform/opener/common/opener.js';
import { IProductService } from '../../../../platform/product/common/productService.js';
import { IProgressService, ProgressLocation } from '../../../../platform/progress/common/progress.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';

const DOWNLOAD_PAGE = 'https://www.getpicode.app/#download';

/**
 * PiCode ships on one channel (docs/UN-CANAL.md).
 *
 * On a beta or experimental build, the last one those channels get, this moves the user to
 * stable on its own as it starts: it installs stable, brings this copy's settings, chats and
 * extensions along and closes this copy. Where it cannot (not Windows), it offers the download. On stable, right after it brought a retired copy in, it says so once and
 * offers to uninstall the old one.
 */
class PicodeChannelMove extends Disposable implements IWorkbenchContribution {

	static readonly ID = 'workbench.contrib.picodeChannelMove';

	constructor(
		@IProductService private readonly productService: IProductService,
		@INativeHostService private readonly nativeHostService: INativeHostService,
		@INotificationService private readonly notificationService: INotificationService,
		@IProgressService private readonly progressService: IProgressService,
		@IOpenerService private readonly openerService: IOpenerService,
	) {
		super();
		const quality = this.productService.quality;
		if (this.productService.picodeLocalBuild) {
			return;
		}
		if (quality === 'beta' || quality === 'experimental') {
			if (isWindows) {
				void this.move();
			} else {
				this.offerMove();
			}
		} else if (quality === 'stable') {
			void this.welcomeMoved();
		}
	}

	private offerMove(): void {
		this.notificationService.prompt(
			Severity.Info,
			localize('picode.channelMove.offer', "PiCode now comes in a single version. Move to it to keep getting updates: your settings, chats and extensions come along with you."),
			[{
				label: localize('picode.channelMove.move', "Move to PiCode"),
				run: () => isWindows ? this.move() : this.openerService.open(URI.parse(DOWNLOAD_PAGE)),
			}, {
				label: localize('picode.channelMove.later', "Later"),
				run: () => { /* asked again at the next start */ },
			}],
			{ sticky: true, priority: NotificationPriority.URGENT },
		);
	}

	private async move(): Promise<void> {
		const result = await this.progressService.withProgress(
			{ location: ProgressLocation.Notification, title: localize('picode.channelMove.installing', "Installing PiCode and bringing your things over…") },
			() => this.nativeHostService.movePiCodeToStable(),
		);
		if (result === 'started' || result === 'not-ready') {
			// Started: this copy is closing and PiCode opens in its place. Not ready: the stable
			// that can bring the data along is not out yet; the next start tries again.
			return;
		}
		const message = result === 'offline'
			? localize('picode.channelMove.offline', "We couldn't download PiCode. Check your connection and try again.")
			: result === 'stable-open'
			? localize('picode.channelMove.stableOpen', "PiCode is already open. Close it, then try again.")
			: localize('picode.channelMove.failed', "PiCode couldn't be installed this time. You can try again, or download it from the website.");
		this.notificationService.prompt(Severity.Warning, message, [{
			label: localize('picode.channelMove.retry', "Try again"),
			run: () => this.move(),
		}, {
			label: localize('picode.channelMove.download', "Open download page"),
			run: () => this.openerService.open(URI.parse(DOWNLOAD_PAGE)),
		}]);
	}

	private async welcomeMoved(): Promise<void> {
		const moved = await this.nativeHostService.takePiCodeChannelMoved();
		if (!moved) {
			return;
		}
		const actions = moved.canUninstall ? [{
			label: localize('picode.channelMove.uninstall', "Uninstall {0}", moved.from),
			run: () => { void this.nativeHostService.uninstallPiCodePreviousChannel(); },
		}, {
			label: localize('picode.channelMove.keep', "Keep it for now"),
			run: () => { /* nothing to do */ },
		}] : [];
		this.notificationService.prompt(
			Severity.Info,
			localize('picode.channelMove.welcome', "Welcome to PiCode! Your settings, chats and extensions from {0} are all here.", moved.from),
			actions,
			{ sticky: moved.canUninstall },
		);
	}
}

registerWorkbenchContribution2(PicodeChannelMove.ID, PicodeChannelMove, WorkbenchPhase.Eventually);
