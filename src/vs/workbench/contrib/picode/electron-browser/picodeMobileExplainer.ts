/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import '../browser/media/picodeMobilePairing.css';
import { $, addDisposableListener, append, EventType } from '../../../../base/browser/dom.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { DisposableStore, toDisposable } from '../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { localize } from '../../../../nls.js';
import { ConfigurationTarget, IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { IStorageService, StorageScope, StorageTarget } from '../../../../platform/storage/common/storage.js';
import { IWorkspaceContextService } from '../../../../platform/workspace/common/workspace.js';
import { IWorkbenchLayoutService } from '../../../services/layout/browser/layoutService.js';
import { buildPicodeMascot } from '../browser/picodeMascot.js';
import { MOBILE_SEEN_EXPLAINER_KEY, MOBILE_SETTING_ENABLED, MOBILE_SETTING_FOLDERS, withFolder } from '../common/picodeMobileState.js';

/**
 * Turning the phone remote on. The first time, a short window says what it does, what the phone
 * can and cannot do and where it can be reached from; it only turns on after "Turn on". It is
 * the one place that switches the setting on, so the settings page and the commands behave alike.
 */

function showExplainer(accessor: ServicesAccessor): Promise<boolean> {
	const layoutService = accessor.get(IWorkbenchLayoutService);
	return new Promise<boolean>(resolve => {
		const disposables = new DisposableStore();
		const backdrop = append(layoutService.activeContainer, $('.picode-mobile-backdrop'));
		disposables.add(toDisposable(() => backdrop.remove()));
		const card = append(backdrop, $('.picode-mobile-pair', { role: 'dialog', 'aria-label': localize('picode.mobile.explainer.title', "PiCode Mobile") }));
		const header = append(card, $('.picode-mobile-header'));
		header.appendChild(buildPicodeMascot('phone')).classList.add('waiting');
		append(header, $('h2.picode-mobile-title')).textContent = localize('picode.mobile.explainer.title', "PiCode Mobile");
		const content = append(card, $('.picode-mobile-content'));
		append(content, $('p.picode-mobile-lead')).textContent = localize('picode.mobile.explainer.lead', "Start a chat from your phone and keep it going from anywhere, while PiCode works on this computer.");
		const points = append(content, $('ul.picode-mobile-points'));
		for (const [icon, text] of [
			[Codicon.deviceMobile, localize('picode.mobile.explainer.what', "Your phone can start chats and continue conversations in the folders you choose, and answer when PiCode asks for permission.")],
			[Codicon.lock, localize('picode.mobile.explainer.cannot', "It cannot open folders you haven't added. Each phone is paired once with a code that works one time, and you can revoke it whenever you like.")],
			[Codicon.broadcast, localize('picode.mobile.explainer.where', "It chooses the best network address by itself and opens a private tunnel for when you are away from home. Windows may ask you to allow it the first time.")],
		] as [ThemeIcon, string][]) {
			const item = append(points, $('li'));
			append(item, $(`span.picode-mobile-point-icon${ThemeIcon.asCSSSelector(icon)}`));
			append(item, $('span')).textContent = text;
		}
		const buttons = append(content, $('.picode-mobile-buttons'));
		const done = (answer: boolean) => {
			disposables.dispose();
			resolve(answer);
		};
		const cancel = append(buttons, $('button.picode-mobile-button.secondary', { type: 'button' }));
		cancel.textContent = localize('picode.mobile.explainer.cancel', "Not now");
		const turnOn = append(buttons, $('button.picode-mobile-button', { type: 'button' }));
		turnOn.textContent = localize('picode.mobile.explainer.turnOn', "Turn on");
		disposables.add(addDisposableListener(cancel, EventType.CLICK, () => done(false)));
		disposables.add(addDisposableListener(turnOn, EventType.CLICK, () => done(true)));
		disposables.add(addDisposableListener(backdrop, EventType.MOUSE_DOWN, e => { if (e.target === backdrop) { done(false); } }));
		disposables.add(addDisposableListener(card, EventType.KEY_DOWN, e => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } }));
		turnOn.focus();
	});
}

/** Turns the phone remote on (after the first-use window) or off. Returns whether it is on now. */
export async function setMobileEnabled(accessor: ServicesAccessor, on: boolean): Promise<boolean> {
	const configurationService = accessor.get(IConfigurationService);
	const storageService = accessor.get(IStorageService);
	// An accessor only works until the first `await`: take every service this function needs now.
	const workspaceContextService = accessor.get(IWorkspaceContextService);
	if (!on) {
		await configurationService.updateValue(MOBILE_SETTING_ENABLED, false, ConfigurationTarget.USER);
		return false;
	}
	if (!storageService.getBoolean(MOBILE_SEEN_EXPLAINER_KEY, StorageScope.APPLICATION, false)) {
		if (!await showExplainer(accessor)) {
			return false;
		}
		storageService.store(MOBILE_SEEN_EXPLAINER_KEY, true, StorageScope.APPLICATION, StorageTarget.MACHINE);
	}
	// A phone with no folder can start nothing: begin with the folders this window has open, which the person can change.
	const folders = configurationService.getValue<string[]>(MOBILE_SETTING_FOLDERS) ?? [];
	if (folders.length === 0) {
		const open = workspaceContextService.getWorkspace().folders.map(folder => folder.uri.fsPath);
		if (open.length > 0) {
			await configurationService.updateValue(MOBILE_SETTING_FOLDERS, open.reduce(withFolder, [] as string[]), ConfigurationTarget.USER);
		}
	}
	await configurationService.updateValue(MOBILE_SETTING_ENABLED, true, ConfigurationTarget.USER);
	return true;
}
