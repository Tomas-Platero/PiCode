/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Settings › Updates: one status for everything, one row per part (PiCode, its agent, the
 * extensions) with what can be done about it, and how updates arrive.
 */

import '../media/picodeUpdatesPage.css';
import * as DOM from '../../../../../base/browser/dom.js';
import { renderIcon } from '../../../../../base/browser/ui/iconLabel/iconLabels.js';
import { timeout } from '../../../../../base/common/async.js';
import { Codicon } from '../../../../../base/common/codicons.js';
import { fromNow } from '../../../../../base/common/date.js';
import { DisposableStore } from '../../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../../base/common/themables.js';
import { localize } from '../../../../../nls.js';
import { ConfigurationTarget } from '../../../../../platform/configuration/common/configuration.js';
import { IUpdateService, StateType } from '../../../../../platform/update/common/update.js';
import { AICustomizationManagementSection } from '../../../chat/common/aiCustomizationWorkspaceService.js';
import { IExtensionsWorkbenchService } from '../../../extensions/common/extensions.js';
import { editorPartState, overallState, PicodePartState } from '../../common/picodeUpdatesData.js';
import { registerPage } from './picodeSettingsPageSpec.js';

const $ = DOM.$;
const STATUS_DATA_COMMAND = 'picode.setup.status';
/** Opening the page again within this time shows the last answer instead of asking once more. */
const RECHECK_AFTER_MS = 10 * 60_000;

/** What the connector's status reading says about versions; the rest is unused here. */
interface IAgentStatus {
	readonly runtime?: string;
	readonly piVersion?: string;
	readonly updates?: {
		readonly checkedAt?: number;
		readonly targets?: readonly { readonly kind?: 'runtime' | 'package' | 'engine'; readonly name: string; readonly installed: string; readonly latest: string }[];
	};
}

interface IPart {
	readonly id: 'picode' | 'agent' | 'extensions';
	readonly icon: ThemeIcon;
	readonly name: string;
	readonly detail: string;
	readonly state: PicodePartState;
	/** What is waiting, as short "from → to" chips. */
	readonly changes: readonly string[];
	/** How many updates it stands for. */
	readonly count: number;
	readonly action?: { readonly label: string; run(): Promise<unknown> };
}

// Kept while the window lives, so reopening the page remembers what was already looked up.
let editorChecked = false;
let lastCheck = 0;

registerPage({
	id: AICustomizationManagementSection.Updates,
	label: localize('picodePrefUpdates', "Updates"),
	icon: Codicon.cloudDownload,
	description: localize('picodeUpdLead', "Keep PiCode, its agent and your extensions up to date."),
	keywords: ['version', 'update', 'pi', 'packages', 'gentle', 'engram', 'memory', 'extensions', "what's new"],
	build: (page, { commandService, productService, configurationService, instantiationService }) => {
		const [updateService, extensionsService] = instantiationService.invokeFunction(accessor => [accessor.get(IUpdateService), accessor.get(IExtensionsWorkbenchService)] as const);
		const version = (productService.picodeVersion ?? productService.version).replace(/-.*$/, '');
		const painted = page.register(new DisposableStore());
		const hero = page.block('picode-upd-hero');
		const list = page.block('picode-upd-list');

		let agent: IAgentStatus | undefined;
		let agentState: PicodePartState = 'checking';
		let extensionsState: PicodePartState | undefined;
		let closed = false;
		page.register({ dispose: () => { closed = true; } });

		const readAgent = async (failed = false, justChecked = false): Promise<void> => {
			try {
				agent = await commandService.executeCommand<IAgentStatus>(STATUS_DATA_COMMAND);
				if (justChecked && !failed && !agent?.updates) {
					// Right after an update, the answer of the check can take a moment to be stored.
					await timeout(1000);
					agent = await commandService.executeCommand<IAgentStatus>(STATUS_DATA_COMMAND);
				}
			} catch {
				failed = true;
			}
			agentState = agent?.runtime === 'external' ? 'off'
				: failed ? 'failed'
					: agent?.updates?.targets?.length ? 'available'
						: agent?.updates ? 'current' : 'unknown';
			paint();
		};

		const updateAgent = async (): Promise<void> => {
			agentState = 'working';
			paint();
			let failed = false;
			try {
				// Some parts go one at a time, so look again: there may be another one waiting.
				await commandService.executeCommand('picode.updates.apply');
				failed = await commandService.executeCommand<string>('picode.updates.check') === 'failed';
			} catch {
				failed = true;
			}
			await readAgent(failed, true);
		};

		const updateExtensions = async (): Promise<void> => {
			extensionsState = 'working';
			paint();
			try {
				await extensionsService.updateAll();
			} catch {
				// The ones that could not be updated stay in the list as pending.
			}
			extensionsState = undefined;
			paint();
		};

		const checkAll = async (): Promise<void> => {
			lastCheck = Date.now();
			extensionsState = 'checking';
			if (agent?.runtime !== 'external') {
				agentState = 'checking';
			}
			paint();
			// Not `explicit`: the answer is said here, without the editor's own dialog on top.
			void updateService.checkForUpdates(false);
			await Promise.all([
				(async () => {
					let failed = false;
					try {
						failed = await commandService.executeCommand<string>('picode.updates.check') === 'failed';
					} catch {
						failed = true;
					}
					await readAgent(failed, true);
				})(),
				(async () => {
					try {
						await extensionsService.checkForUpdates();
						extensionsState = undefined;
					} catch {
						extensionsState = 'failed';
					}
					paint();
				})(),
			]);
		};

		const picodePart = (): IPart => {
			const state = updateService.state;
			const update = 'update' in state ? state.update : undefined;
			const next = update?.picodeVersion ?? update?.productVersion;
			const run = (label: string, command: string) => ({ label, run: () => commandService.executeCommand(command) });
			return {
				id: 'picode',
				icon: Codicon.robot,
				name: 'PiCode',
				detail: localize('picodeAbout.version', "Version {0}", version),
				state: editorPartState(state, editorChecked),
				changes: next && next !== version ? [`${version} → ${next}`] : [],
				count: 1,
				action: state.type === StateType.AvailableForDownload ? run(localize('picodeAbout.update.download', "Download"), 'update.downloadNow')
					: state.type === StateType.Downloaded ? run(localize('picodeAbout.update.install', "Install"), 'update.install')
						: state.type === StateType.Ready ? run(localize('picodeAbout.update.restart', "Restart"), 'update.restart')
							: undefined,
			};
		};

		const agentPart = (): IPart => {
			const targets = agentState === 'available' || agentState === 'working' ? agent?.updates?.targets ?? [] : [];
			return {
				id: 'agent',
				icon: Codicon.sparkle,
				name: localize('picodeUpdAgent', "Agent"),
				detail: agent?.runtime === 'external'
					? localize('picodeUpdExternal', "You use the agent installed on your computer, which updates separately.")
					: agent?.piVersion
						? localize('picodeUpdAgentDetail', "Version {0}, with its packages and memory", agent.piVersion)
						: localize('picodeUpdAgentParts', "With its packages and memory"),
				state: agentState,
				changes: targets.map(target => `${target.kind === 'runtime' ? localize('picodeUpdAgent', "Agent") : target.kind === 'engine' ? localize('picodeUpdMemory', "Memory") : target.name} ${target.installed} → ${target.latest}`),
				count: targets.length,
				action: agentState === 'available' ? { label: localize('picodeUpdUpdate', "Update"), run: updateAgent } : undefined,
			};
		};

		const extensionsPart = (): IPart => {
			const installed = extensionsService.local.filter(extension => !extension.isBuiltin);
			const outdated = installed.filter(extension => extension.outdated);
			const state = extensionsState ?? (outdated.length ? 'available' : 'current');
			return {
				id: 'extensions',
				icon: Codicon.extensions,
				name: localize('picodeImportCodeExtensions', "Extensions"),
				detail: installed.length === 1 ? localize('picodeUpdOneInstalled', "1 installed") : localize('picodeUpdInstalled', "{0} installed", installed.length),
				state,
				changes: state === 'available' || state === 'working' ? outdated.map(extension => `${extension.displayName} ${extension.version} → ${extension.latestVersion}`) : [],
				count: outdated.length,
				action: state === 'available' ? { label: localize('picodeUpdUpdate', "Update"), run: updateExtensions } : undefined,
			};
		};

		const button = (parent: HTMLElement, id: string, label: string, run: () => unknown, options: { primary?: boolean; icon?: ThemeIcon; disabled?: boolean } = {}): void => {
			const element = DOM.append(parent, $<HTMLButtonElement>('button.picode-set-button', { type: 'button' }));
			element.dataset.action = id;
			element.disabled = !!options.disabled;
			element.classList.toggle('primary', !!options.primary);
			if (options.icon) {
				element.appendChild(renderIcon(options.icon));
			}
			DOM.append(element, $('span')).textContent = label;
			painted.add(DOM.addDisposableListener(element, DOM.EventType.CLICK, () => run()));
		};

		const STATUS: Record<PicodePartState, { readonly icon: ThemeIcon; readonly label: string }> = {
			unknown: { icon: Codicon.cloud, label: localize('picodeUpdNotChecked', "Not checked yet") },
			checking: { icon: ThemeIcon.modify(Codicon.loading, 'spin'), label: localize('picodeSetAgentChecking', "Checking…") },
			current: { icon: Codicon.passFilled, label: localize('picodeUpdCurrent', "Up to date") },
			available: { icon: Codicon.gift, label: localize('picodeUpdAvailable', "Update available") },
			working: { icon: ThemeIcon.modify(Codicon.loading, 'spin'), label: localize('picodeAbout.update.working', "Updating…") },
			restart: { icon: Codicon.debugRestart, label: localize('picodeUpdRestart', "Restart needed") },
			failed: { icon: Codicon.warning, label: localize('picodeUpdFailed', "Couldn't check") },
			off: { icon: Codicon.circleSlash, label: localize('picodePrefOff', "Off") },
		};

		const paintHero = (parts: readonly IPart[]): void => {
			const state = overallState(parts.map(part => part.state));
			const pending = parts.filter(part => part.state === 'available');
			const count = pending.reduce((sum, part) => sum + part.count, 0);
			hero.dataset.state = state;
			DOM.append(hero, $('.picode-upd-mark')).appendChild(renderIcon(STATUS[state].icon));
			const text = DOM.append(hero, $('.picode-upd-text', { role: 'status' }));
			const title: Record<PicodePartState, string> = {
				unknown: localize('picodeAbout.update.idle', "Get the latest version"),
				checking: localize('picodeAbout.update.checking', "Looking for updates…"),
				current: localize('picodeUpdAllCurrent', "Everything is up to date"),
				available: count === 1 ? localize('picodeUpdOne', "1 update available") : localize('picodeUpdMany', "{0} updates available", count),
				working: STATUS.working.label,
				restart: localize('picodeAbout.update.ready', "Restart to finish updating"),
				failed: localize('picodeAbout.update.failed', "Could not check for updates"),
				off: localize('picodeAbout.update.off', "Updates are turned off"),
			};
			DOM.append(text, $('h3')).textContent = title[state];
			const checkedAt = Math.max(lastCheck, agent?.updates?.checkedAt ?? 0);
			const sub = state === 'failed' ? localize('picodeUpdFailedHelp', "Check your connection and try again.")
				: state === 'checking' || !checkedAt ? ''
					: Date.now() - checkedAt < 60_000 ? localize('picodeUpdJustNow', "Checked just now")
						: localize('picodeUpdLast', "Last checked {0}", fromNow(checkedAt, true));
			if (sub) {
				DOM.append(text, $('p')).textContent = sub;
			}
			const actions = DOM.append(hero, $('.picode-upd-actions'));
			const busy = state === 'checking' || state === 'working';
			button(actions, 'check', localize('picodeAbout.update.check', "Check for updates"), checkAll, { icon: Codicon.refresh, disabled: busy });
			if (pending.length > 1 && !busy) {
				button(actions, 'all', localize('picodePrefUpdateAll', "Update all ({0})", count), async () => {
					// PiCode goes last: its update may close the window.
					for (const part of [...pending].reverse()) {
						await part.action?.run();
					}
				}, { primary: true });
			}
		};

		const paintPart = (part: IPart): void => {
			const row = DOM.append(list, $(`.picode-upd-part.${part.id}`));
			row.dataset.state = part.state;
			DOM.append(row, $('.picode-upd-part-mark')).appendChild(renderIcon(part.icon));
			const text = DOM.append(row, $('.picode-upd-text'));
			DOM.append(text, $('h4')).textContent = part.name;
			DOM.append(text, $('p')).textContent = part.detail;
			if (part.changes.length) {
				const changes = DOM.append(text, $('ul.picode-upd-changes'));
				for (const change of part.changes) {
					DOM.append(changes, $('li')).textContent = change;
				}
			}
			const actions = DOM.append(row, $('.picode-upd-actions'));
			const status = DOM.append(actions, $('span.picode-upd-status'));
			status.appendChild(renderIcon(STATUS[part.state].icon));
			DOM.append(status, $('span')).textContent = STATUS[part.state].label;
			if (part.id === 'picode' && !part.action) {
				button(actions, 'news', localize('picodePrefWhatsNew', "What's new"), () => commandService.executeCommand('picode.showWhatsNew'));
			}
			if (part.action) {
				button(actions, part.id, part.action.label, part.action.run, { primary: true });
			}
		};

		const paint = (): void => {
			if (closed) {
				return;
			}
			// Repainting replaces the buttons: the keyboard stays on the one it was on.
			const active = DOM.getActiveElement();
			const focused = DOM.isHTMLElement(active) && (hero.contains(active) || list.contains(active)) ? active.dataset.action : undefined;
			painted.clear();
			DOM.clearNode(hero);
			DOM.clearNode(list);
			const parts = [picodePart(), agentPart(), extensionsPart()];
			paintHero(parts);
			parts.forEach(paintPart);
			if (focused) {
				[hero, list].map(host => host.querySelector<HTMLElement>(`[data-action="${focused}"]`)).find(element => element)?.focus();
			}
		};

		let previous = updateService.state.type;
		page.register(updateService.onStateChange(state => {
			if (previous === StateType.CheckingForUpdates && state.type === StateType.Idle) {
				editorChecked = true;
			}
			previous = state.type;
			paint();
		}));
		page.register(extensionsService.onChange(() => paint()));
		paint();

		const mode = () => configurationService.getValue<string>('update.mode');
		void readAgent().then(() => {
			if (!closed && (mode() === 'default' || mode() === 'start') && Date.now() - lastCheck > RECHECK_AFTER_MS) {
				void checkAll();
			}
		});

		page.group(localize('picodeSetUpdatesWhen', "Automatic updates"));
		const modeControl = page.segmentedRow({
			key: 'update.mode',
			name: localize('picodeSetUpdateMode', "Update mode"),
			description: ' ',
			choices: [
				{ value: 'default', label: localize('picodePrefUpdateAuto', "Automatic") },
				{ value: 'start', label: localize('picodeSetUpdateStart', "On startup") },
				{ value: 'manual', label: localize('picodeSetUpdateManual', "Manual") },
				{ value: 'none', label: localize('picodePrefUpdateNone', "Off") },
			],
		});
		const modeText = modeControl.closest('.picode-set-row')?.querySelector<HTMLElement>('.picode-set-row-desc');
		const paintMode = () => {
			if (modeText) {
				modeText.textContent = mode() === 'start' ? localize('picodeUpdModeStart', "PiCode looks for a new version each time it opens.")
					: mode() === 'manual' ? localize('picodeUpdModeManual', "PiCode only looks for a new version when you ask it to.")
						: mode() === 'none' ? localize('picodeUpdModeOff', "PiCode stays on this version. You can still update the agent and your extensions here.")
							: localize('picodeSetUpdateModeDesc', "Automatic keeps everything up to date for you: PiCode, its agent, packages and your extensions.");
			}
		};
		paintMode();
		page.switchRow({ key: 'picode.updates.check', name: localize('picodeSetAgentUpdates', "Check for agent updates"), description: localize('picodeSetAgentUpdatesDesc', "The agent, its packages and memory, in the background.") });
		page.switchRow({
			key: 'extensions.autoUpdate',
			name: localize('picodeSetExtensionAutoUpdate', "Update extensions automatically"),
			description: localize('picodeSetExtensionAutoUpdateDesc', "New versions install in the background."),
			read: stored => stored !== false,
			write: on => on,
		});
		// Automatic means everything: choosing it turns the agent's and the extensions' on too. The other modes turn off the extensions'.
		page.onSettingChange('update.mode', () => {
			paintMode();
			const automatic = mode() === 'default';
			if ((configurationService.getValue('extensions.autoUpdate') !== false) !== automatic) {
				void configurationService.updateValue('extensions.autoUpdate', automatic, ConfigurationTarget.USER);
			}
			if (automatic && configurationService.getValue('picode.updates.check') === false) {
				void configurationService.updateValue('picode.updates.check', true, ConfigurationTarget.USER);
			}
		});
	},
});
