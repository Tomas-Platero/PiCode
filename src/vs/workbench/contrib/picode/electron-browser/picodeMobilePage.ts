/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import '../browser/media/picodeMobilePage.css';
import * as DOM from '../../../../base/browser/dom.js';
import { renderIcon } from '../../../../base/browser/ui/iconLabel/iconLabels.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { onUnexpectedError } from '../../../../base/common/errors.js';
import { toDisposable } from '../../../../base/common/lifecycle.js';
import { localize } from '../../../../nls.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { ConfigurationTarget, IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { IDialogService } from '../../../../platform/dialogs/common/dialogs.js';
import { IFileDialogService } from '../../../../platform/dialogs/common/dialogs.js';
import { IWorkspaceContextService } from '../../../../platform/workspace/common/workspace.js';
import { aiCustomizationManagementSectionRegistry } from '../../chat/browser/aiCustomization/aiCustomizationManagementSectionRegistry.js';
import { AICustomizationManagementSection } from '../../chat/common/aiCustomizationWorkspaceService.js';
import { PicodeSettingsPage } from '../browser/settings/picodeSettingsRows.js';
import {
	addressChoices, foldersToOffer, lastSeenSince, MOBILE_SETTING_ENABLED, MOBILE_SETTING_FOLDERS, MOBILE_SETTING_HOST, MOBILE_SETTING_PORT, MOBILE_SETTING_RELAY_ENABLED, MOBILE_SETTING_RELAY_HOST, MOBILE_SETTING_RELAY_REQUIRE_FRESH,
	MobileAddress, MobileBridgeState, withFolder, withoutFolder,
} from '../common/picodeMobileState.js';
import { setMobileEnabled } from './picodeMobileExplainer.js';
import { MobileDevice, mobileAddresses, mobileDevices, mobileState, onMobileDevicesChanged, onMobileState, revokeMobileDevice } from './picodeMobileIpc.js';
import { PICODE_MOBILE_PAIR_COMMAND_ID } from './picodeMobilePairing.js';

const $ = DOM.$;

function lastSeenText(device: MobileDevice): string {
	if (device.connected) {
		return localize('picode.mobile.page.connected', "Connected now");
	}
	const seen = lastSeenSince(Date.now(), device.lastSeen);
	switch (seen.unit) {
		case 'never': return localize('picode.mobile.page.neverSeen', "Not connected yet");
		case 'now': return localize('picode.mobile.page.justNow', "Seen just now");
		case 'minutes': return localize('picode.mobile.page.minutesAgo', "Seen {0} min ago", seen.count);
		case 'hours': return localize('picode.mobile.page.hoursAgo', "Seen {0} h ago", seen.count);
		default: return localize('picode.mobile.page.daysAgo', "Seen {0} days ago", seen.count);
	}
}

function addressKindLabel(kind: MobileAddress['kind'] | 'gone'): string {
	switch (kind) {
		case 'this-computer': return localize('picode.mobile.page.thisComputer', "This computer only");
		case 'local-network': return localize('picode.mobile.page.localNetwork', "Local network");
		case 'tailscale': return localize('picode.mobile.page.tailscale', "Tailscale");
		default: return localize('picode.mobile.page.gone', "Not available now");
	}
}

aiCustomizationManagementSectionRegistry.register({
	id: AICustomizationManagementSection.Mobile,
	label: localize('picode.mobile.page.label', "Remote Mobile"),
	icon: Codicon.deviceMobile,
	description: localize('picode.mobile.page.desc', "Use PiCode from your phone: choose where it can connect from, which folders it can use and which phones are paired."),
	keywords: ['phone', 'mobile', 'android', 'remote', 'pair', 'qr', 'tailscale', 'network'],
	supportsHarness: () => true,
	create: (instantiationService, container) => instantiationService.invokeFunction(accessor => {
		const configurationService = accessor.get(IConfigurationService);
		const commandService = accessor.get(ICommandService);
		const dialogService = accessor.get(IDialogService);
		const fileDialogService = accessor.get(IFileDialogService);
		const workspaceService = accessor.get(IWorkspaceContextService);
		const page = instantiationService.createInstance(PicodeSettingsPage, container,
			localize('picode.mobile.page.label', "Remote Mobile"),
			localize('picode.mobile.page.lead', "Start chats from your phone and pick them up again later. PiCode only listens on the address you choose, and each phone needs a code that works once."));
		const save = (key: string, value: unknown) => configurationService.updateValue(key, value, ConfigurationTarget.USER).catch(onUnexpectedError);
		let state: MobileBridgeState = { kind: 'off' };

		// ---- Remote Mobile ----
		page.group(localize('picode.mobile.page.group', "Remote Mobile"));
		const paintSwitch = page.customSwitchRow({
			icon: Codicon.deviceMobile,
			name: localize('picode.mobile.page.enable', "Let my phone connect"),
			description: localize('picode.mobile.page.enableDesc', "Off until you turn it on. Your phone can then start and continue chats in the folders below."),
			keywords: 'phone mobile on off enable',
		}, () => configurationService.getValue<boolean>(MOBILE_SETTING_ENABLED) === true, (on, saved) => {
			instantiationService.invokeFunction(current => setMobileEnabled(current, on)).then(() => { paintSwitch(); page.markSaved(saved); }, onUnexpectedError);
		}, [MOBILE_SETTING_ENABLED]);
		const stateTag = page.infoRow({
			icon: Codicon.pulse,
			name: localize('picode.mobile.page.state', "Status"),
			keywords: 'status running error',
		}, '');
		const problem = page.block('picode-mobile-problem');

		// ---- Where it can be reached from ----
		page.group(localize('picode.mobile.page.where', "Where it can be reached from"));
		const addressControl = page.row({
			icon: Codicon.broadcast,
			name: localize('picode.mobile.page.address', "Network address"),
			description: localize('picode.mobile.page.addressDesc', "The one address your phone connects to. PiCode never listens on all of them at once."),
			keywords: 'address network ip tailscale lan wifi',
		});
		const addressWrap = DOM.append(addressControl, $('.picode-set-select-wrap'));
		const addressSelect = DOM.append(addressWrap, $('select.picode-set-select')) as HTMLSelectElement;
		addressWrap.appendChild(renderIcon(Codicon.chevronDown));
		const addressNote = page.block('picode-mobile-note');
		page.numberRow({
			key: MOBILE_SETTING_PORT,
			icon: Codicon.symbolNumeric,
			name: localize('picode.mobile.page.port', "Port"),
			description: localize('picode.mobile.page.portDesc', "If another program already uses it, PiCode says so instead of picking a different one."),
			keywords: 'port',
			min: 1,
			max: 65535,
		});

		// ---- Folders ----
		page.group(localize('picode.mobile.page.folders', "Folders your phone can use"));
		const foldersBox = page.block('picode-mobile-folders');

		// ---- Away from home ----
		page.group(localize('picode.mobile.page.away', "Away from home"));
		page.switchRow({
			key: MOBILE_SETTING_RELAY_ENABLED,
			icon: Codicon.cloud,
			name: localize('picode.mobile.page.relay', "Reach my phone away from home"),
			description: localize('picode.mobile.page.relayDesc', "Your phone connects through a relay you set up, so it works on mobile data too. Everything is encrypted on your phone and on this computer: the relay can see when you connect, but never what you say."),
			keywords: 'relay away remote internet cloudflare mobile data outside',
		});
		page.textRow({
			key: MOBILE_SETTING_RELAY_HOST,
			icon: Codicon.globe,
			name: localize('picode.mobile.page.relayHost', "Relay address"),
			description: localize('picode.mobile.page.relayHostDesc', "Only the name, like picode-relay.example.workers.dev. Turning this off and on again gives your phones a new key, so they need to be paired again."),
			keywords: 'relay address host cloudflare workers',
			placeholder: 'picode-relay.example.workers.dev',
		});
		page.switchRow({
			key: MOBILE_SETTING_RELAY_REQUIRE_FRESH,
			icon: Codicon.shield,
			name: localize('picode.mobile.page.relayFresh', "Only phones with a new key each time"),
			description: localize('picode.mobile.page.relayFreshDesc', "A stolen key then cannot open chats from the past. Turn it on once all your paired phones are updated; older ones will stop connecting through the relay."),
			keywords: 'relay forward secrecy fresh key security',
		});
		const relayTag = page.infoRow({
			icon: Codicon.pulse,
			name: localize('picode.mobile.page.relayState', "Relay"),
			keywords: 'relay status connected',
		}, '');

		// ---- Phones ----
		page.group(localize('picode.mobile.page.phones', "Paired phones"));
		page.buttonRow({
			icon: Codicon.add,
			name: localize('picode.mobile.page.pair', "Pair a phone"),
			description: localize('picode.mobile.page.pairDesc', "Shows a code to scan with the PiCode Mobile app. It works once and expires in two minutes."),
			keywords: 'pair qr code scan new phone',
		}, localize('picode.mobile.page.pairButton', "Pair a phone…"), () => commandService.executeCommand(PICODE_MOBILE_PAIR_COMMAND_ID), { primary: true });
		const devicesBox = page.block('picode-mobile-devices');

		// ---- Painting ----
		const currentFolders = () => (configurationService.getValue<string[]>(MOBILE_SETTING_FOLDERS) ?? []).filter(folder => typeof folder === 'string');
		const currentHost = () => configurationService.getValue<string>(MOBILE_SETTING_HOST) ?? '127.0.0.1';
		let offered: MobileAddress[] = [];

		const paintRelay = () => {
			const relayOn = configurationService.getValue<boolean>(MOBILE_SETTING_RELAY_ENABLED) === true;
			relayTag.classList.remove('ok', 'warn');
			const link = state.kind === 'running' ? state.relay : undefined;
			if (!relayOn) {
				relayTag.textContent = localize('picode.mobile.page.relayOff', "Off");
			} else if (link === 'connected') {
				relayTag.textContent = localize('picode.mobile.page.relayConnected', "Connected");
				relayTag.classList.add('ok');
			} else if (link === 'taken') {
				relayTag.textContent = localize('picode.mobile.page.relayTaken', "This address belongs to another computer");
				relayTag.classList.add('warn');
			} else if (link === 'offline') {
				relayTag.textContent = localize('picode.mobile.page.relayOffline', "Can't reach the relay. Trying again…");
				relayTag.classList.add('warn');
			} else {
				relayTag.textContent = localize('picode.mobile.page.relayConnecting', "Connecting…");
			}
		};

		const paintState = () => {
			paintRelay();
			const enabled = configurationService.getValue<boolean>(MOBILE_SETTING_ENABLED) === true;
			stateTag.classList.remove('ok', 'warn');
			problem.replaceChildren();
			switch (state.kind) {
				case 'running':
					stateTag.textContent = localize('picode.mobile.page.running', "On · port {0}", state.port);
					stateTag.classList.add('ok');
					break;
				case 'starting':
					stateTag.textContent = localize('picode.mobile.page.starting', "Starting…");
					break;
				case 'error':
					stateTag.textContent = localize('picode.mobile.page.problem', "Needs attention");
					stateTag.classList.add('warn');
					DOM.append(problem, $('p')).textContent = state.reason;
					break;
				default:
					stateTag.textContent = enabled ? localize('picode.mobile.page.starting', "Starting…") : localize('picode.mobile.page.off', "Off");
			}
		};

		const paintAddress = () => {
			const host = currentHost();
			const choices = addressChoices(offered, host);
			addressSelect.replaceChildren();
			for (const choice of choices) {
				const option = DOM.append(addressSelect, $('option')) as HTMLOptionElement;
				option.value = choice.address;
				option.textContent = `${addressKindLabel(choice.kind)} · ${choice.address}`;
			}
			addressSelect.value = host;
			const chosen = choices.find(choice => choice.address === host);
			addressNote.replaceChildren();
			if (chosen?.kind === 'gone') {
				DOM.append(addressNote, $('p.warn')).textContent = localize('picode.mobile.page.addressGone', "This computer no longer has that address. Choose another one to connect again.");
			} else if (chosen?.kind === 'this-computer') {
				DOM.append(addressNote, $('p')).textContent = localize('picode.mobile.page.loopback', "Only this computer can connect. To use your phone, choose your local network or Tailscale address.");
			} else if (chosen?.exposed) {
				DOM.append(addressNote, $('p.warn')).textContent = chosen.kind === 'tailscale'
					? localize('picode.mobile.page.tailscaleNote', "Only devices on your Tailscale network can reach this address, and each one still needs a pairing code.")
					: localize('picode.mobile.page.exposedNote', "Anyone on this network can reach this address. They still need a pairing code, so only use networks you trust.");
			}
		};

		const paintFolders = () => {
			const list = currentFolders();
			foldersBox.replaceChildren();
			if (list.length === 0) {
				DOM.append(foldersBox, $('p.picode-mobile-empty')).textContent = localize('picode.mobile.page.noFolders', "No folders yet. Your phone can't start anything until you add one.");
			}
			for (const folder of list) {
				const row = DOM.append(foldersBox, $('.picode-mobile-folder'));
				row.appendChild(renderIcon(Codicon.folder));
				DOM.append(row, $('span.picode-mobile-folder-path')).textContent = folder;
				const remove = DOM.append(row, $('button.picode-set-button', { type: 'button' })) as HTMLButtonElement;
				remove.textContent = localize('picode.mobile.page.remove', "Remove");
				page.register(DOM.addDisposableListener(remove, DOM.EventType.CLICK, () => { save(MOBILE_SETTING_FOLDERS, withoutFolder(currentFolders(), folder)); }));
			}
			const actions = DOM.append(foldersBox, $('.picode-mobile-folder-actions'));
			for (const folder of foldersToOffer(workspaceService.getWorkspace().folders.map(f => f.uri.fsPath), list)) {
				const add = DOM.append(actions, $('button.picode-set-button', { type: 'button' })) as HTMLButtonElement;
				add.appendChild(renderIcon(Codicon.add));
				DOM.append(add, $('span')).textContent = folder;
				page.register(DOM.addDisposableListener(add, DOM.EventType.CLICK, () => { save(MOBILE_SETTING_FOLDERS, withFolder(currentFolders(), folder)); }));
			}
			const other = DOM.append(actions, $('button.picode-set-button', { type: 'button' })) as HTMLButtonElement;
			other.appendChild(renderIcon(Codicon.folderOpened));
			DOM.append(other, $('span')).textContent = localize('picode.mobile.page.addFolder', "Add a folder…");
			page.register(DOM.addDisposableListener(other, DOM.EventType.CLICK, async () => {
				const picked = await fileDialogService.showOpenDialog({ title: localize('picode.mobile.page.pickFolder', "Choose a folder for your phone"), canSelectFiles: false, canSelectFolders: true, canSelectMany: true });
				if (picked && picked.length > 0) {
					await save(MOBILE_SETTING_FOLDERS, picked.reduce((all, uri) => withFolder(all, uri.fsPath), currentFolders()));
				}
			}));
		};

		let devices: MobileDevice[] = [];
		const paintDevices = () => {
			devicesBox.replaceChildren();
			if (devices.length === 0) {
				DOM.append(devicesBox, $('p.picode-mobile-empty')).textContent = state.kind === 'running'
					? localize('picode.mobile.page.noPhones', "No phones paired yet.")
					: localize('picode.mobile.page.noPhonesOff', "Turn on Remote Mobile to pair a phone.");
				return;
			}
			for (const device of devices) {
				const row = DOM.append(devicesBox, $('.picode-mobile-device'));
				DOM.append(row, $(`span.picode-mobile-dot${device.connected ? '.on' : ''}`));
				const text = DOM.append(row, $('.picode-mobile-device-text'));
				DOM.append(text, $('span.picode-mobile-device-name')).textContent = device.name;
				DOM.append(text, $('span.picode-mobile-device-seen')).textContent = lastSeenText(device);
				const revoke = DOM.append(row, $('button.picode-set-button', { type: 'button' })) as HTMLButtonElement;
				revoke.textContent = localize('picode.mobile.page.revoke', "Revoke");
				page.register(DOM.addDisposableListener(revoke, DOM.EventType.CLICK, async () => {
					const confirmed = await dialogService.confirm({
						message: localize('picode.mobile.page.revokeTitle', "Revoke {0}?", device.name),
						detail: localize('picode.mobile.page.revokeDetail', "This phone is disconnected right away and can't connect again unless you pair it again."),
						primaryButton: localize('picode.mobile.page.revokeConfirm', "Revoke"),
					});
					if (confirmed.confirmed) {
						await revokeMobileDevice(device.id);
						await refreshDevices();
					}
				}));
			}
		};

		const refreshDevices = async () => {
			devices = state.kind === 'running' ? await mobileDevices().catch(() => []) : [];
			paintDevices();
		};
		const refreshAddresses = async () => {
			offered = await mobileAddresses().catch(() => []);
			paintAddress();
		};

		page.register(DOM.addDisposableListener(addressSelect, DOM.EventType.CHANGE, () => { save(MOBILE_SETTING_HOST, addressSelect.value); }));
		page.onSettingChange(MOBILE_SETTING_HOST, paintAddress);
		page.onSettingChange(MOBILE_SETTING_FOLDERS, paintFolders);
		page.onSettingChange(MOBILE_SETTING_ENABLED, paintState);
		page.onSettingChange(MOBILE_SETTING_RELAY_ENABLED, paintRelay);
		page.register(onMobileState(next => { state = next; paintState(); refreshDevices().catch(onUnexpectedError); }));
		page.register(onMobileDevicesChanged(() => { refreshDevices().catch(onUnexpectedError); }));
		// "Seen 5 min ago" and the addresses of this computer drift on their own, so look again now and then.
		const timer = setInterval(() => { refreshDevices().catch(onUnexpectedError); refreshAddresses().catch(onUnexpectedError); }, 30_000);
		page.register(toDisposable(() => clearInterval(timer)));

		paintState();
		paintAddress();
		paintFolders();
		paintDevices();
		mobileState().then(next => { state = next; paintState(); return refreshDevices(); }).catch(onUnexpectedError);
		refreshAddresses().catch(onUnexpectedError);
		return page;
	}),
});
