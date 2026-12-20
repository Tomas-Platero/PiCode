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
import { ILanguageModelsService } from '../../chat/common/languageModels.js';
import { PicodeSettingsPage } from '../browser/settings/picodeSettingsRows.js';
import {
	lastSeenSince, MOBILE_SETTING_DEFAULT_MODEL, MOBILE_SETTING_DEFAULT_PLAN, MOBILE_SETTING_DEFAULT_THINKING,
	MOBILE_SETTING_ENABLED, MOBILE_SETTING_FOLDERS, MOBILE_SETTING_VOICE_ENABLED, MOBILE_SETTING_VOICE_INTERIM,
	MOBILE_SETTING_VOICE_LANGUAGE, MobileBridgeState, withFolder, withoutFolder,
} from '../common/picodeMobileState.js';
import { collectMobileWorkspaces } from './picodeMobileWorkspaces.js';
import { setMobileEnabled } from './picodeMobileExplainer.js';
import { MobileDevice, mobileDevices, mobileState, mobileTranscriptionStatus, onMobileDevicesChanged, onMobileState, revokeMobileDevice } from './picodeMobileIpc.js';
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

aiCustomizationManagementSectionRegistry.register({
	id: AICustomizationManagementSection.Mobile,
	label: localize('picode.mobile.page.label', "Remote Mobile"),
	icon: Codicon.deviceMobile,
	description: localize('picode.mobile.page.desc', "Use PiCode from your phone: connect on your network or away from home, choose which folders it can use and see which phones are paired."),
	keywords: ['phone', 'mobile', 'android', 'remote', 'pair', 'qr', 'tailscale', 'tunnel', 'network'],
	supportsHarness: () => true,
	create: (instantiationService, container) => instantiationService.invokeFunction(accessor => {
		const configurationService = accessor.get(IConfigurationService);
		const commandService = accessor.get(ICommandService);
		const dialogService = accessor.get(IDialogService);
		const fileDialogService = accessor.get(IFileDialogService);
		const workspaceService = accessor.get(IWorkspaceContextService);
		const languageModelsService = accessor.get(ILanguageModelsService);
		const page = instantiationService.createInstance(PicodeSettingsPage, container,
			localize('picode.mobile.page.label', "Remote Mobile"),
			localize('picode.mobile.page.lead', "Start chats from your phone and pick them up again later. PiCode picks a network address by itself and opens a private tunnel for when you are away from home, and each phone needs a code that works once."));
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

		const hero = page.block('picode-mobile-hero');
		const heroIcon = DOM.append(hero, $('.picode-mobile-hero-icon'));
		heroIcon.appendChild(renderIcon(Codicon.deviceMobile));
		const heroText = DOM.append(hero, $('.picode-mobile-hero-text'));
		const heroTitle = DOM.append(heroText, $('strong.picode-mobile-hero-title'));
		const heroDesc = DOM.append(heroText, $('span.picode-mobile-hero-desc'));
		const heroChips = DOM.append(hero, $('.picode-mobile-hero-chips'));
		const wifiChip = DOM.append(heroChips, $('span.picode-mobile-chip'));
		const awayChip = DOM.append(heroChips, $('span.picode-mobile-chip'));

		// ---- Phone chats ----
		page.group(localize('picode.mobile.page.phoneChats', "New sessions on your phone"));
		const modelChoices = () => {
			const models: { value: string; provider: string; name: string }[] = [];
			for (const modelId of languageModelsService.getLanguageModelIds()) {
				const metadata = languageModelsService.lookupLanguageModel(modelId);
				if (metadata !== undefined) {
					models.push({ value: metadata.id, provider: metadata.family || metadata.vendor, name: metadata.name });
				}
			}
			models.sort((left, right) => left.provider.localeCompare(right.provider) || left.name.localeCompare(right.name));
			return [
				{ value: '', label: localize('picode.mobile.page.modelDefault', "PiCode's default") },
				...models.map(model => ({ value: model.value, label: `${model.name} (${model.provider})` })),
			];
		};
		const repaintModel = page.customSelectRow<string>({
			name: localize('picode.mobile.page.defaultModel', "Model"),
			description: localize('picode.mobile.defaultModel', "Model new phone sessions start with. Leave it at PiCode's default to use your default model."),
			keywords: 'model default phone session',
		}, modelChoices, () => configurationService.getValue<string>(MOBILE_SETTING_DEFAULT_MODEL) ?? '', (value, saved) => {
			configurationService.updateValue(MOBILE_SETTING_DEFAULT_MODEL, value, ConfigurationTarget.USER).then(() => page.markSaved(saved), onUnexpectedError);
		}, [MOBILE_SETTING_DEFAULT_MODEL]);
		page.register(languageModelsService.onDidChangeLanguageModels(() => repaintModel()));
		page.selectRow<string>({
			key: MOBILE_SETTING_DEFAULT_THINKING,
			name: localize('picode.mobile.page.defaultThinking', "Reasoning effort"),
			description: localize('picode.mobile.defaultThinking', "Reasoning effort new phone sessions start with. Leave it at Default to use PiCode's default."),
			keywords: 'thinking reasoning effort phone session',
			choices: [
				{ value: 'default', label: localize('picode.mobile.page.thinkingDefault', "Default") },
				{ value: 'off', label: localize('picodePrefThinkingOff', "Off") },
				{ value: 'minimal', label: localize('picodePrefThinkingMinimal', "Minimal") },
				{ value: 'low', label: localize('picodePrefThinkingLow', "Low") },
				{ value: 'medium', label: localize('picodePrefThinkingMedium', "Medium") },
				{ value: 'high', label: localize('picodePrefThinkingHigh', "High") },
				{ value: 'xhigh', label: localize('picodeSetThinkingXhigh', "Extra high") },
				{ value: 'max', label: localize('picodeSetThinkingMax', "Max") },
			],
		});
		page.switchRow({
			key: MOBILE_SETTING_DEFAULT_PLAN,
			name: localize('picode.mobile.page.defaultPlan', "Start in plan mode"),
			description: localize('picode.mobile.defaultPlan', "Start new phone sessions in plan mode: the agent explores and proposes a plan without changing files."),
			keywords: 'plan mode default phone session',
		});

		// ---- Voice from the phone ----
		page.group(localize('picode.mobile.page.voiceGroup', "Voice from your phone"));
		page.switchRow({
			key: MOBILE_SETTING_VOICE_ENABLED,
			name: localize('picode.mobile.page.voiceEnabled', "Allow voice dictation"),
			description: localize('picode.mobile.voiceEnabled', "Allow the phone to dictate messages with the microphone. Turn it off to hide and disable voice input on the phone."),
			keywords: 'voice dictation microphone speech phone',
		});
		page.textRow({
			key: MOBILE_SETTING_VOICE_LANGUAGE,
			name: localize('picode.mobile.page.voiceLanguage', "Language"),
			description: localize('picode.mobile.voiceLanguage', "Dictation language for the phone, for example es or en. Leave it empty to use the phone's language."),
			placeholder: localize('picode.mobile.page.voiceLanguagePlaceholder', "Phone's language"),
			keywords: 'voice language dictation speech phone',
		});
		page.switchRow({
			key: MOBILE_SETTING_VOICE_INTERIM,
			name: localize('picode.mobile.page.voiceInterim', "Live transcription while speaking"),
			description: localize('picode.mobile.voiceInterim', "Show live interim transcriptions while the person is still speaking on the phone."),
			keywords: 'voice interim live streaming phone',
		});
		const voiceStatusRow = page.row({
			name: localize('picode.mobile.page.voiceStatus', "Transcription on this computer"),
			description: localize('picode.mobile.page.voiceStatusChecking', "Checking."),
			keywords: 'voice transcription whisper openai deepgram model',
		});
		const voiceStatusTag = DOM.append(voiceStatusRow, $('span.picode-set-tag'));
		const voiceStatusDescription = voiceStatusRow.parentElement?.querySelector<HTMLElement>('.picode-set-row-desc');
		const paintTranscription = () => {
			mobileTranscriptionStatus().then(status => {
				if (!voiceStatusDescription) {
					return;
				}
				voiceStatusTag.classList.remove('ok', 'warn');
				const providerName = status.provider === 'whisper' ? 'Whisper' : status.provider === 'openai' ? 'OpenAI' : status.provider === 'deepgram' ? 'Deepgram' : undefined;
				if (providerName === undefined) {
					voiceStatusTag.textContent = localize('picode.mobile.page.voiceSetup', "Needs setup");
					voiceStatusTag.classList.add('warn');
					voiceStatusDescription.textContent = status.detail ?? localize('picode.mobile.page.voiceStatusUnknown', "No transcription backend is available.");
					return;
				}
				voiceStatusDescription.textContent = localize('picode.mobile.page.voiceStatusBackend', "{0} with {1}.", providerName, status.model ?? 'default');
				voiceStatusTag.textContent = status.ready ? localize('picode.mobile.page.voiceReady', "Ready") : localize('picode.mobile.page.voiceSetup', "Needs setup");
				voiceStatusTag.classList.add(status.ready ? 'ok' : 'warn');
				if (!status.ready && status.detail) {
					voiceStatusDescription.textContent = `${voiceStatusDescription.textContent} ${status.detail}`;
				}
			}).catch(onUnexpectedError);
		};
		paintTranscription();

		// ---- Folders ----
		page.group(localize('picode.mobile.page.workspaces', "Workspaces and projects your phone can use"));
		const foldersBox = page.block('picode-mobile-folders');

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

		const paintChip = (chip: HTMLElement, label: string, tone: 'ok' | 'wait' | 'muted') => {
			chip.className = `picode-mobile-chip ${tone}`;
			chip.replaceChildren();
			chip.appendChild(renderIcon(tone === 'ok' ? Codicon.check : tone === 'wait' ? Codicon.loading : Codicon.close));
			DOM.append(chip, $('span')).textContent = label;
		};

		const paintState = () => {
			hero.classList.remove('ok', 'warn', 'idle');
			const running = state.kind === 'running';
			const tunnel = state.kind === 'running' ? state.tunnel : undefined;
			const awayReady = tunnel?.state === 'ready';
			const awayPending = tunnel === undefined || tunnel.state === 'starting';
			const showChips = running || awayPending;
			heroChips.style.display = showChips ? '' : 'none';
			paintChip(wifiChip, localize('picode.mobile.page.sameWifi', "Same Wi-Fi"), running ? 'ok' : 'wait');
			paintChip(
				awayChip,
				awayReady
					? localize('picode.mobile.page.away', "Away from home")
					: awayPending
						? localize('picode.mobile.page.awayPreparing', "Away from home · preparing")
						: localize('picode.mobile.page.awayUnavailable', "Away from home · not available"),
				awayReady ? 'ok' : awayPending ? 'wait' : 'muted',
			);
			switch (state.kind) {
				case 'running':
					hero.classList.add('ok');
					heroTitle.textContent = localize('picode.mobile.page.readyTitle', "Ready for your phone");
					heroDesc.textContent = localize('picode.mobile.page.readyDesc', "Open PiCode on your phone to start or continue a chat.");
					break;
				case 'starting':
					heroTitle.textContent = localize('picode.mobile.page.starting', "Starting…");
					heroDesc.textContent = localize('picode.mobile.page.startingDesc', "Getting your phone connection ready…");
					break;
				case 'error':
					hero.classList.add('warn');
					heroTitle.textContent = localize('picode.mobile.page.problem', "Needs attention");
					heroDesc.textContent = state.reason;
					heroChips.style.display = 'none';
					break;
				default:
					hero.classList.add('idle');
					heroTitle.textContent = localize('picode.mobile.page.off', "Off");
					heroDesc.textContent = localize('picode.mobile.page.offDesc', "Turn it on to start and continue chats from your phone.");
					heroChips.style.display = 'none';
					break;
			}
		};

		const folderKey = (path: string) => path.replace(/[\\/]+$/, '').toLowerCase();
		const paintFolders = async () => {
			const manual = currentFolders();
			const snapshot = collectMobileWorkspaces(workspaceService);
			const automaticKeys = new Set(snapshot.workspaces.flatMap(workspace => workspace.folders).map(folderKey));
			const extras = manual.filter(folder => !automaticKeys.has(folderKey(folder)));
			foldersBox.replaceChildren();
			if (snapshot.workspaces.length === 0 && extras.length === 0) {
				DOM.append(foldersBox, $('p.picode-mobile-empty')).textContent = localize('picode.mobile.page.noFolders', "No folders yet. Your phone can't start anything until you add one.");
			}
			for (const workspace of snapshot.workspaces) {
				const row = DOM.append(foldersBox, $(`.picode-mobile-folder${workspace.current ? '.current' : ''}`));
				row.appendChild(renderIcon(workspace.kind === 'workspace' ? Codicon.folderOpened : Codicon.folder));
				const text = DOM.append(row, $('.picode-mobile-folder-text'));
				const nameLine = DOM.append(text, $('.picode-mobile-folder-name-line'));
				DOM.append(nameLine, $('span.picode-mobile-folder-name')).textContent = workspace.name;
				const kindLabel = workspace.kind === 'workspace'
					? localize('picode.mobile.page.workspace', "Workspace")
					: localize('picode.mobile.page.project', "Project");
				DOM.append(text, $('span.picode-mobile-folder-meta')).textContent = `${kindLabel} · ${workspace.folders.join(' · ')}`;
				if (workspace.current) {
					DOM.append(nameLine, $('span.picode-mobile-current')).textContent = localize('picode.mobile.page.current', "In use now");
				}
			}
			for (const folder of extras) {
				const row = DOM.append(foldersBox, $('.picode-mobile-folder'));
				row.appendChild(renderIcon(Codicon.folder));
				DOM.append(row, $('span.picode-mobile-folder-path')).textContent = folder;
				const remove = DOM.append(row, $('button.picode-set-button', { type: 'button' })) as HTMLButtonElement;
				remove.textContent = localize('picode.mobile.page.remove', "Remove");
				page.register(DOM.addDisposableListener(remove, DOM.EventType.CLICK, () => { save(MOBILE_SETTING_FOLDERS, withoutFolder(currentFolders(), folder)); }));
			}
			const actions = DOM.append(foldersBox, $('.picode-mobile-folder-actions'));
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

		page.onSettingChange(MOBILE_SETTING_FOLDERS, () => { paintFolders().catch(onUnexpectedError); });
		page.onSettingChange(MOBILE_SETTING_ENABLED, paintState);
		page.register(workspaceService.onDidChangeWorkspaceFolders(() => { paintFolders().catch(onUnexpectedError); }));
		page.register(workspaceService.onDidChangeWorkbenchState(() => { paintFolders().catch(onUnexpectedError); }));
		page.register(onMobileState(next => { state = next; paintState(); refreshDevices().catch(onUnexpectedError); }));
		page.register(onMobileDevicesChanged(() => { refreshDevices().catch(onUnexpectedError); }));
		// "Seen 5 min ago" drifts on its own, so look again now and then.
		const timer = setInterval(() => { refreshDevices().catch(onUnexpectedError); }, 30_000);
		page.register(toDisposable(() => clearInterval(timer)));

		paintState();
		paintFolders().catch(onUnexpectedError);
		paintDevices();
		mobileState().then(next => { state = next; paintState(); return refreshDevices(); }).catch(onUnexpectedError);
		return page;
	}),
});
