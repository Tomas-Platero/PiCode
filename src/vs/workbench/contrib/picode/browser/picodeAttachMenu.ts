/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/**
 * The chat's **+** menu. It opens above the button, like the other chips of the chat input,
 * instead of the editor's search box at the top of the window: files and photos from the computer
 * first, then everything else the chat can take (project files and folders, screenshots, problems, sessions…),
 * and the cloud storage connectors, so a file in Google Drive or Dropbox is one click away.
 *
 * A cloud service opens the cloud file window (`picodeCloudFiles.ts`), which browses and searches
 * it like a file explorer.
 */

import { Codicon } from '../../../../base/common/codicons.js';
import { AnchorPosition } from '../../../../base/common/layout.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { URI } from '../../../../base/common/uri.js';
import { localize } from '../../../../nls.js';
import { IActionWidgetService } from '../../../../platform/actionWidget/browser/actionWidget.js';
import { ActionListItemKind, IActionListItem } from '../../../../platform/actionWidget/browser/actionList.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IFileDialogService } from '../../../../platform/dialogs/common/dialogs.js';
import { IInstantiationService, ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { ILogService } from '../../../../platform/log/common/log.js';
import { INotificationService } from '../../../../platform/notification/common/notification.js';
import { IProgressService, ProgressLocation } from '../../../../platform/progress/common/progress.js';
import { IAgentPluginService } from '../../chat/common/plugins/agentPluginService.js';
import { IChatRequestVariableEntry } from '../../chat/common/attachments/chatVariableEntries.js';
import { showPicodeCloudFiles } from './picodeCloudFiles.js';

/** The cloud storage connectors the menu knows, by their name in the connector list. */
const CLOUD_CONNECTORS: readonly { readonly name: string; readonly title: string }[] = [
	{ name: 'google-drive', title: 'Google Drive' },
	{ name: 'dropbox', title: 'Dropbox' },
];

/** Services PiCode signs in to itself: no connector to install, they are always offered. */
const NATIVE_CLOUDS: readonly { readonly name: string; readonly title: string }[] = [
	{ name: 'onedrive', title: 'OneDrive' },
	{ name: 'google-photos', title: 'Google Photos' },
];

/** Sign-in states read the last time the menu opened: asking takes a few seconds. */
let knownAccounts: Record<string, string> = {};
let knownNative: Record<string, string> = {};

/** One entry of the editor's own context list (`IChatContextPickService.items`). */
export interface IPicodeAttachPick {
	readonly label: string;
	readonly icon: ThemeIcon;
	readonly run: () => void;
}

export interface IPicodeAttachMenu {
	/** The **+** button the menu opens above. */
	readonly anchor: HTMLElement;
	/** The editor's other ways to add context, in their own order. */
	readonly picks: readonly IPicodeAttachPick[];
	/** Adds the files the person picked from the computer. */
	readonly attachFiles: (files: readonly URI[]) => Promise<void>;
	readonly attach: (entry: IChatRequestVariableEntry) => void;
	/** Starts a goal with what the chat box holds. */
	readonly setGoal: () => void;
	/** Asks to turn the conversation into a skill. */
	readonly learnSkill: () => void;
	readonly focusInput: () => void;
}

type Choice = () => void;

export async function showPicodeAttachMenu(accessor: ServicesAccessor, menu: IPicodeAttachMenu): Promise<void> {
	const actionWidgetService = accessor.get(IActionWidgetService);
	const commandService = accessor.get(ICommandService);
	const fileDialogService = accessor.get(IFileDialogService);
	const instantiationService = accessor.get(IInstantiationService);
	const pluginService = accessor.get(IAgentPluginService);
	const logService = accessor.get(ILogService);
	const notificationService = accessor.get(INotificationService);
	const progressService = accessor.get(IProgressService);
	// The first time, wait a moment for the cloud sign-ins: they are read from this computer.
	if (Object.keys(knownNative).length === 0) {
		await Promise.race([refreshNative(commandService, logService), new Promise(resolve => setTimeout(resolve, 600))]);
	}

	const items: IActionListItem<Choice>[] = [];
	const action = (label: string, icon: ThemeIcon, run: Choice, detail?: string): void => {
		items.push({ kind: ActionListItemKind.Action, label, group: { title: '', icon }, item: run, ...(detail ? { description: detail } : {}) });
	};
	const header = (title: string): void => {
		items.push({ kind: ActionListItemKind.Header, group: { title } });
	};

	action(localize('picodeAttach.files', "Add files or photos"), Codicon.attach, async () => {
		const files = await fileDialogService.showOpenDialog({
			title: localize('picodeAttach.filesTitle', "Add files or photos"),
			canSelectFiles: true,
			canSelectFolders: false,
			canSelectMany: true,
		});
		if (files?.length) {
			await menu.attachFiles(files);
		}
		menu.focusInput();
	});
	action(localize('picodeAttach.goal', "Set a goal"), Codicon.target, menu.setGoal);
	action(localize('picodeAttach.learn', "Learn a skill from this chat"), Codicon.lightbulb, menu.learnSkill);
	for (const pick of menu.picks) {
		action(pick.label, pick.icon, pick.run);
	}

	const installed = new Set(pluginService.plugins.get().map(plugin => plugin.label));
	const clouds = CLOUD_CONNECTORS.filter(cloud => installed.has(cloud.name));
	const natives = NATIVE_CLOUDS.filter(cloud => knownNative[cloud.name] !== undefined && knownNative[cloud.name] !== 'unavailable');
	/** Every service the file window can browse right now. */
	const browsable = [...clouds.filter(other => knownAccounts[other.name] !== 'signedOut'), ...natives.filter(other => other.name === 'onedrive' && knownNative[other.name] === 'signedIn')];
	header(localize('picodeAttach.cloud', "Cloud"));
	for (const cloud of clouds) {
		if (knownAccounts[cloud.name] === 'signedOut') {
			action(localize('picodeAttach.connect', "Connect {0}", cloud.title), Codicon.plug, () => {
				void commandService.executeCommand('picode.plugins.signIn', cloud.name).then(() => refreshAccounts(commandService, logService));
			});
			continue;
		}
		action(localize('picodeAttach.fromCloud', "Add from {0}…", cloud.title), Codicon.cloud, () => {
			instantiationService.invokeFunction(showPicodeCloudFiles, { services: browsable, start: cloud.name, attach: menu.attach, attachFiles: menu.attachFiles, focusInput: menu.focusInput });
		});
	}
	for (const cloud of natives) {
		if (knownNative[cloud.name] !== 'signedIn') {
			action(localize('picodeAttach.connect', "Connect {0}", cloud.title), Codicon.plug, () => {
				void commandService.executeCommand('picode.cloudNative.signIn', cloud.name).then(
					() => refreshNative(commandService, logService),
					() => notificationService.error(localize('picodeAttach.signInFailed', "Couldn't connect {0}. Try again from the + menu.", cloud.title)));
			});
		} else if (cloud.name === 'onedrive') {
			action(localize('picodeAttach.fromCloud', "Add from {0}…", cloud.title), Codicon.cloud, () => {
				instantiationService.invokeFunction(showPicodeCloudFiles, { services: browsable, start: cloud.name, attach: menu.attach, attachFiles: menu.attachFiles, focusInput: menu.focusInput });
			});
		} else {
			action(localize('picodeAttach.fromPhotos', "Add from Google Photos…"), Codicon.fileMedia, () => {
				void progressService.withProgress({
					location: ProgressLocation.Notification,
					title: localize('picodeAttach.pickingPhotos', "Choose your photos in the browser. PiCode adds them when you're done."),
					cancellable: true,
				}, async () => {
					const files = await commandService.executeCommand<string[]>('picode.photos.pick') ?? [];
					if (files.length > 0) {
						await menu.attachFiles(files.map(file => URI.file(file)));
					}
					menu.focusInput();
				}, () => void commandService.executeCommand('picode.photos.cancel')).catch(() => notificationService.error(localize('picodeAttach.photosFailed', "Google Photos didn't answer. Try again in a moment.")));
			});
		}
	}
	action(
		clouds.length === 0 ? localize('picodeAttach.addCloud', "Connect Google Drive or Dropbox") : localize('picodeAttach.manage', "Manage connectors"),
		clouds.length === 0 ? Codicon.plug : Codicon.settingsGear,
		() => void commandService.executeCommand('picode.connectors.show'),
	);

	if (clouds.length > 0) {
		refreshAccounts(commandService, logService);
	}
	void refreshNative(commandService, logService);

	actionWidgetService.show<Choice>('picodeAttachMenu', false, items, {
		onSelect: choice => {
			actionWidgetService.hide();
			choice();
		},
		onHide: didCancel => {
			if (didCancel) {
				menu.focusInput();
			}
		},
	}, menu.anchor, undefined, undefined, undefined, { anchorPosition: AnchorPosition.ABOVE });
}

function refreshNative(commandService: ICommandService, logService: ILogService): Promise<void> {
	return commandService.executeCommand<Record<string, string>>('picode.cloudNative.accounts').then(
		accounts => { knownNative = accounts ?? {}; },
		error => logService.trace('picode attach menu: the cloud sign-ins could not be read', error),
	);
}

function refreshAccounts(commandService: ICommandService, logService: ILogService): void {
	commandService.executeCommand<Record<string, string>>('picode.plugins.accounts').then(
		accounts => { knownAccounts = accounts ?? {}; },
		error => logService.trace('picode attach menu: the sign-ins could not be read', error),
	);
}
