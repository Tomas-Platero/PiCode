/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Settings › Your agent and Settings › Chat (docs/AJUSTES.md, S21). Each row says what is chosen
 * now; pressing it opens a side panel with the options and their explanation. What used to be the
 * Instructions, Gentle AI and Memory pages lives in *Your agent*.
 */

import * as DOM from '../../../../../base/browser/dom.js';
import { dictationWordsList, dictationWordsText } from '../../common/picodeDictationWords.js';
import { isConnectorWorking } from '../../common/picodeStatusFacts.js';
import { IPicodeConnectorService } from '../account/issues/picodeConnectorService.js';
import { connectedProApps } from '../account/picodeConnectors.js';
import { IPicodeProEntitlement } from '../account/picodeProEntitlement.js';
import { renderIcon } from '../../../../../base/browser/ui/iconLabel/iconLabels.js';
import { Codicon } from '../../../../../base/common/codicons.js';
import { autorun } from '../../../../../base/common/observable.js';
import { ThemeIcon } from '../../../../../base/common/themables.js';
import { localize } from '../../../../../nls.js';
import { ICommandService } from '../../../../../platform/commands/common/commands.js';
import { ConfigurationTarget, IConfigurationService } from '../../../../../platform/configuration/common/configuration.js';
import { isWindows } from '../../../../../base/common/platform.js';
import { IKeybindingService } from '../../../../../platform/keybinding/common/keybinding.js';
import { filterVisibleSectionItems, IAICustomizationItemsModel } from '../../../chat/browser/aiCustomization/aiCustomizationItemsModel.js';
import { AICustomizationManagementSection } from '../../../chat/common/aiCustomizationWorkspaceService.js';
import { ILanguageModelsService } from '../../../chat/common/languageModels.js';
import { instructionCount } from '../picodeInstructionsData.js';
import { buildInstructions } from './picodeInstructionsPage.js';
import { toolEnabled } from './picodeSettingsData.js';
import { registerPage } from './picodeSettingsPageSpec.js';
import { PicodeSettingsPage } from './picodeSettingsRows.js';
import { PI_TOOLS, PICODE_DISABLED_TOOLS_SETTING } from './picodeToolsPage.js';

/** What the connector's status reading says about dictation and the MCP servers; the rest is unused here. */
interface IAgentStatus {
	readonly voice?: { readonly state: 'unsupported' | 'not-installed' | 'downloading' | 'ready'; readonly sizeMb?: number; readonly percent?: number };
	readonly mcpServers?: readonly { readonly on: boolean; readonly signIn?: string; readonly failing?: boolean; readonly internal?: boolean }[];
}

const STATUS_DATA_COMMAND = 'picode.setup.status';
const OPEN_SETTINGS_PAGE = 'aiCustomization.openManagementEditor';
const MCP_SERVERS_SETTING = 'picode.mcp.servers';
const DEFAULT_MODEL_SETTING = 'chat.defaultModel';
const BACKUP_MODELS_SETTING = 'picode.chat.backupModels';
const LIGHT_MODEL_SETTING = 'picode.chat.lightModel';
const HELPER_MODELS_SETTING = 'picode.chat.helperModels';
const HELPER_KEYWORDS = 'helper cheap small fast utility title summary compact cost enhance vision image screenshot memory approval risky sampling mcp voice read aloud tone issue split commit profile skill';

const OFF = localize('picodePrefOff', "Off");
/** For memory and code review: several languages need the word to agree with them. */
const FEATURE_ON = localize('picodeAgentFeatureOn', "On");
const FEATURE_OFF = localize('picodeAgentFeatureOff', "Off");

/** The memory check as the connector sums it up (`memory-client.ts`, `memoryDoctorSummary`). */
interface IMemoryCheckSummary {
	readonly healthy: boolean;
	readonly headline: string;
	readonly passed: number;
	readonly issues: readonly { readonly severity: string; readonly title: string; readonly detail: string }[];
}

function paintMemoryCheck(target: HTMLElement, summary: IMemoryCheckSummary | undefined): void {
	DOM.clearNode(target);
	if (!summary) {
		target.className = 'picode-set-memory-result warn';
		DOM.append(target, DOM.$('.picode-set-memory-head')).append(
			renderIcon(Codicon.warning),
			DOM.$('span', undefined, localize('picodeSetMemoryNoAnswer', "The memory isn't answering right now. Try again in a moment.")),
		);
		return;
	}
	target.className = `picode-set-memory-result ${summary.healthy ? 'ok' : 'warn'}`;
	const head = DOM.append(target, DOM.$('.picode-set-memory-head'));
	head.appendChild(renderIcon(summary.healthy ? Codicon.passFilled : Codicon.warning));
	const text = DOM.append(head, DOM.$('.picode-set-memory-text'));
	DOM.append(text, DOM.$('strong')).textContent = summary.headline;
	DOM.append(text, DOM.$('span')).textContent = summary.passed === 1
		? localize('picodeSetMemoryPassedOne', "1 check passed.")
		: localize('picodeSetMemoryPassed', "{0} checks passed.", summary.passed);
	for (const issue of summary.issues) {
		const item = DOM.append(target, DOM.$('.picode-set-memory-issue'));
		item.appendChild(renderIcon(issue.severity === 'error' ? Codicon.error : Codicon.warning));
		const body = DOM.append(item, DOM.$('.picode-set-memory-text'));
		DOM.append(body, DOM.$('strong')).textContent = issue.title;
		if (issue.detail) {
			DOM.append(body, DOM.$('span')).textContent = issue.detail;
		}
	}
}

/** Gentle's own preferences as the connector reads them from the profile (`gentle-settings.ts`). */
interface IGentleSettings {
	readonly persona: 'gentleman' | 'neutral';
	readonly permissions: 'normal' | 'auto' | 'yolo' | 'super-yolo';
	readonly permissionsBroken: boolean;
	readonly background: boolean;
}

/** What the connector answers about the review switch (`review-mode.ts`). */
interface IReviewModeState {
	readonly available: boolean;
	readonly everywhere: boolean;
	readonly project?: { readonly name: string; readonly on: boolean };
}

/** The agent profile the chat uses, as far as this card needs it: the reviewers' models. */
interface IReviewProfiles {
	readonly profiles: readonly { readonly name: string; readonly routes: Readonly<Record<string, { readonly model?: string }>> }[];
	readonly resolved?: { readonly name?: string };
}

/** The four reviewers, in the order Gentle runs them, with the words and icons people read. */
const REVIEWERS: readonly { readonly agent: string; readonly icon: ThemeIcon; readonly tone: string; readonly label: () => string }[] = [
	{ agent: 'review-risk', icon: Codicon.lock, tone: 'risk', label: () => localize('picodeReviewRisk', "Security") },
	{ agent: 'review-resilience', icon: Codicon.zap, tone: 'resilience', label: () => localize('picodeReviewResilience', "When things fail") },
	{ agent: 'review-reliability', icon: Codicon.beaker, tone: 'reliability', label: () => localize('picodeReviewReliability', "Tests") },
	{ agent: 'review-readability', icon: Codicon.book, tone: 'readability', label: () => localize('picodeReviewReadability', "Readability") },
];

/**
 * Settings › Your agent › Code review: one switch for every project, the open project as an
 * exception (Gentle lets a project turn reviews off, never force them on), and the four reviewers
 * with their models, since a reviewer without one stops the review from starting.
 */
function buildReviewCard(page: PicodeSettingsPage, commandService: ICommandService, onState: (on: boolean) => void): void {
	const card = page.block('picode-review-card');
	card.dataset.picodeSettingRow = 'review code rdd project reviewers models';
	const head = DOM.append(card, DOM.$('.picode-review-head'));
	DOM.append(head, DOM.$('.picode-review-mark')).appendChild(renderIcon(Codicon.shield));
	const text = DOM.append(head, DOM.$('.picode-review-text'));
	DOM.append(text, DOM.$('.picode-set-row-name')).textContent = localize('picodeReviewEverywhere', "In all your projects");
	const main = DOM.append(head, DOM.$('input.picode-set-switch')) as HTMLInputElement;
	main.type = 'checkbox';
	main.setAttribute('role', 'switch');
	main.setAttribute('aria-label', localize('picodeGentleCodeReview', "Code review"));

	const body = DOM.append(card, DOM.$('.picode-review-body'));
	const project = DOM.append(body, DOM.$('.picode-review-line'));
	project.appendChild(renderIcon(Codicon.folder));
	const projectText = DOM.append(project, DOM.$('.picode-review-line-text'));
	const projectName = DOM.append(projectText, DOM.$('.picode-review-line-name'));
	const projectNote = DOM.append(projectText, DOM.$('.picode-set-row-desc'));
	const here = DOM.append(project, DOM.$('input.picode-set-switch')) as HTMLInputElement;
	here.type = 'checkbox';
	here.setAttribute('role', 'switch');
	here.setAttribute('aria-label', localize('picodeReviewHereLabel', "Code review in this project"));

	const reviewers = DOM.append(body, DOM.$('.picode-review-reviewers'));
	const reviewersHead = DOM.append(reviewers, DOM.$('.picode-review-reviewers-head'));
	DOM.append(reviewersHead, DOM.$('span')).textContent = localize('picodeReviewReviewers', "Reviewers");
	page.button(reviewersHead, localize('picodeReviewChooseModels', "Choose models"), async () => {
		await commandService.executeCommand('picode.providersModels.open', 'agents');
	}, { icon: Codicon.settingsGear });
	const grid = DOM.append(reviewers, DOM.$('.picode-review-grid'));
	const lens = REVIEWERS.map(reviewer => {
		const item = DOM.append(grid, DOM.$(`.picode-review-lens.${reviewer.tone}`));
		DOM.append(item, DOM.$('.picode-review-lens-icon')).appendChild(renderIcon(reviewer.icon));
		const words = DOM.append(item, DOM.$('.picode-review-lens-text'));
		DOM.append(words, DOM.$('.picode-review-lens-name')).textContent = reviewer.label();
		return { item, model: DOM.append(words, DOM.$('.picode-review-lens-model')) };
	});

	let state: IReviewModeState = { available: true, everywhere: false };
	const paint = () => {
		card.classList.toggle('unavailable', !state.available);
		main.checked = state.everywhere;
		main.disabled = !state.available;
		body.classList.toggle('off', !state.everywhere);
		onState(state.everywhere);
		project.style.display = state.project ? '' : 'none';
		if (state.project) {
			projectName.textContent = localize('picodeReviewHere', "In this project · {0}", state.project.name);
			here.checked = state.everywhere && state.project.on;
			here.disabled = !state.everywhere;
			projectNote.textContent = !state.everywhere
				? localize('picodeReviewHereOff', "Turn on code review to choose here")
				: state.project.on
					? localize('picodeReviewHereFollows', "Follows your choice for all projects")
					: localize('picodeReviewHereException', "Off here, on in your other projects");
		}
	};
	const apply = async (change: { scope: 'everywhere' | 'project'; on: boolean }) => {
		try {
			state = await commandService.executeCommand<IReviewModeState>('picode.review.setMode', change) ?? state;
		} catch {
			// Not changed: the switches go back to what is really stored.
		}
		paint();
	};
	page.register(DOM.addDisposableListener(main, DOM.EventType.CHANGE, () => void apply({ scope: 'everywhere', on: main.checked })));
	page.register(DOM.addDisposableListener(here, DOM.EventType.CHANGE, () => void apply({ scope: 'project', on: here.checked })));
	paint();
	void commandService.executeCommand<IReviewModeState>('picode.review.mode').then(read => {
		if (read) {
			state = read;
			paint();
		}
	}, () => { /* the connector is not running (AI off) */ });
	void commandService.executeCommand<IReviewProfiles>('picode.agentProfiles.state').then(view => {
		const profile = view?.profiles.find(candidate => candidate.name === view.resolved?.name) ?? view?.profiles[0];
		REVIEWERS.forEach((reviewer, index) => {
			const model = profile?.routes[reviewer.agent]?.model;
			lens[index].item.classList.toggle('unset', !model);
			lens[index].model.textContent = model ? model.slice(model.lastIndexOf('/') + 1) : localize('picodeReviewNoModel', "No model yet");
		});
	}, () => { /* no profiles to read: the names stay without models */ });
}

// ---- Your agent -------------------------------------------------------------------------

/** The names of the page's rows, which are also the words the search box finds the page by. */
const AGENT = {
	instructions: localize('picodeInstructionsTitle', "Your instructions"),
	persona: localize('picodeGentlePersona', "How it talks"),
	memory: localize('picodePrefMemory', "Memory"),
	model: localize('picodeSetModelGroup', "Model"),
	thinking: localize('picodeSetThinking', "Reasoning effort"),
	backup: localize('picodeBackupModelSetting', "Backup model"),
	light: localize('picodeHelpers', "Auxiliary models"),
	context: localize('picodeAgentContext', "Editor context"),
	summarize: localize('picodeSummarizeAtSetting', "Summarize long chats"),
	permissions: localize('picodeGentlePermissions', "Permissions for new chats"),
	skills: localize('picodeAgentSkills', "Skills"),
	mcp: localize('picode.connectors.title', "Connectors"),
	tools: localize('picodePrefTools', "Tools"),
	computer: localize('picodeComputerSetting', "Control of the computer"),
	agents: localize('picodePrefAgentGroup', "Agents"),
	background: localize('picodeGentleBackground', "Background work"),
	review: localize('picodeGentleCodeReview', "Code review"),
	keepAwake: localize('picodeKeepAwakeSetting', "Keep the computer awake while PiCode works"),
	passwords: localize('picodeAskPasswords', "Ask for passwords in PiCode"),
	otherApps: localize('picodeAgentBridgeSetting', "Let other apps start chats"),
};

/** What waits inside the side panels, so the search box finds the page by it too. */
const AGENT_PANELS = [
	localize('picodeSetMemoryOn', "Enable memory"),
	localize('picodeMemoryConfirmSetting', "Confirm before saving memories"),
	localize('picodePrefMemoryCheck', "Check memory"),
	localize('picodeSetRuntime', "Which agent to use"),
	localize('picodeBackupModelSecondSetting', "Second backup model"),
	localize('picodeSetAttach', "Include editor context"),
	localize('picodeSetContextMode', "Context scope"),
	localize('picodeSetProjectMode', "Working folder"),
	localize('picodeSuggestInstructionsSetting', "Suggest saving preferences"),
];

registerPage({
	id: AICustomizationManagementSection.ChatAgent,
	label: localize('picodeAgentPage', "Your agent"),
	icon: Codicon.robot,
	description: localize('picodeAgentPageDesc', "What PiCode is like, what it knows and what it can do."),
	keywords: [...Object.values(AGENT), ...AGENT_PANELS, 'instructions', 'custom instructions', 'system prompt', 'rules', 'agents.md', 'gentle', 'persona', 'gentleman', 'neutral', 'permissions', 'yolo', 'memory', 'engram', 'remember', 'thinking', 'reasoning', 'fallback', 'context', 'compact', 'background', 'jobs', 'review'],
	build: (page, { commandService, configurationService, instantiationService }) => {
		page.useCards();
		const openPage = (section: AICustomizationManagementSection) => () => commandService.executeCommand(OPEN_SETTINGS_PAGE, section);

		// Gentle AI's own preferences: the connector writes each change into PiCode's profile, where it reads them.
		let gentle: IGentleSettings = { persona: 'gentleman', permissions: 'normal', permissionsBroken: false, background: true };
		const repaintGentle: Array<() => void> = [];
		const saveGentle = async (key: 'persona' | 'permissions' | 'background', value: string, saved: HTMLElement) => {
			try {
				gentle = await commandService.executeCommand<IGentleSettings>('picode.gentle.setSetting', { key, value }) ?? gentle;
				page.markSaved(saved);
			} catch {
				// Not saved: the control goes back to what is really stored.
			}
			repaintGentle.forEach(paint => paint());
		};

		page.group(localize('picodeAgentGroupWho', "Who it is"));
		let instructions = '';
		let paintInstructions = () => { };
		paintInstructions = page.valueRow({
			id: 'instructions',
			name: AGENT.instructions,
			description: localize('picodeInstructionsLead', "Tell PiCode how you like to work. It keeps this in mind in every chat, from your next message on."),
			icon: Codicon.note,
			keywords: 'custom instructions system prompt rules preferences personalize append_system agents.md',
			value: () => {
				const count = instructionCount(instructions);
				return count === 0
					? localize('picodeChatInstructionsNone', "None yet")
					: count === 1
						? localize('picodeChatInstructionsOne', "1 instruction")
						: localize('picodeChatInstructionsMany', "{0} instructions", count);
			},
			build: () => buildInstructions(page, commandService, text => {
				instructions = text;
				paintInstructions();
			}),
		});

		const personas: readonly { readonly value: IGentleSettings['persona']; readonly label: string; readonly description: string }[] = [
			{ value: 'gentleman', label: localize('picodeGentlePersonaGentleman', "Gentleman"), description: localize('picodeAgentGentlemanDesc', "Direct, and explains the why behind each step.") },
			{ value: 'neutral', label: localize('picodeGentlePersonaNeutral', "Neutral"), description: localize('picodeAgentNeutralDesc', "Plain and professional.") },
		];
		repaintGentle.push(page.valueRow({
			id: 'persona',
			name: AGENT.persona,
			description: localize('picodeAgentPersonaDesc', "The tone it answers you in."),
			icon: Codicon.commentDiscussion,
			keywords: 'persona gentleman neutral voice tone gentle',
			value: () => personas.find(choice => choice.value === gentle.persona)?.label ?? '',
			build: () => { repaintGentle.push(page.choiceCards(AGENT.persona, personas, () => gentle.persona, (value, saved) => void saveGentle('persona', value, saved), []).paint); },
		}));

		page.valueRow({
			id: 'memory',
			name: AGENT.memory,
			description: localize('picodeSetMemoryDesc', "What PiCode remembers across chats."),
			icon: Codicon.database,
			keywords: 'engram remember',
			value: () => configurationService.getValue<boolean>('picode.memory.enabled') !== true
				? FEATURE_OFF
				: configurationService.getValue<boolean>('picode.memory.confirmSave') === true
					? localize('picodeAgentMemoryAsks', "On, asks before saving")
					: FEATURE_ON,
			watchKeys: ['picode.memory.enabled', 'picode.memory.confirmSave'],
			build: () => buildMemory(page, commandService),
		});

		page.group(localize('picodeAgentGroupThink', "How it thinks"));
		buildModels(page, { commandService, configurationService, languageModels: instantiationService.invokeFunction(accessor => accessor.get(ILanguageModelsService)) });

		const scopes = [
			{ value: 'project', label: localize('picodeSetContextProject', "Workspace") },
			{ value: 'file', label: localize('picodeSetContextFile', "Current file") },
			{ value: 'selection', label: localize('picodeSetContextSelection', "Selection only") },
		];
		page.valueRow({
			id: 'context',
			name: AGENT.context,
			description: localize('picodeSetContextModeDesc', "How much of the editor goes with each message."),
			icon: Codicon.eye,
			value: () => configurationService.getValue<boolean>('picode.context.attach') !== true
				? localize('picodeAgentContextOff', "Not included")
				: scopes.find(scope => scope.value === configurationService.getValue('picode.context.mode'))?.label ?? '',
			watchKeys: ['picode.context.attach', 'picode.context.mode'],
			build: () => {
				page.switchRow({ key: 'picode.context.attach', name: localize('picodeSetAttach', "Include editor context"), description: localize('picodeSetAttachDesc', "Send the open folder, file and selection with each message.") });
				page.selectRow<string>({ key: 'picode.context.mode', name: localize('picodeSetContextMode', "Context scope"), choices: scopes });
				page.selectRow<string>({
					key: 'picode.pi.projectMode',
					name: localize('picodeSetProjectMode', "Working folder"),
					description: localize('picodeSetProjectModeDesc', "Where PiCode works when several folders are open."),
					choices: [
						{ value: 'auto', label: localize('picodeSetProjectAuto', "Automatic") },
						{ value: 'workspace', label: localize('picodeSetProjectWorkspace', "All folders") },
						{ value: 'folder', label: localize('picodeSetProjectFolder', "First folder") },
					],
				});
			},
		});
		page.choiceRow<number>({
			key: 'picode.chat.summarizeAt',
			name: AGENT.summarize,
			description: localize('picodeSummarizeAtDesc', "Every message sends the whole chat again. Summarizing it sooner usually costs less, though PiCode may forget small details from the start."),
			icon: Codicon.fold,
			keywords: 'compact compaction tokens cost context',
			choices: [
				{ value: 0, label: localize('picodeSummarizeAtFull', "When nearly full") },
				{ value: 300_000, label: localize('picodeSummarizeAt300', "At 300,000 tokens") },
				{ value: 200_000, label: localize('picodeSummarizeAt200', "At 200,000 tokens (recommended)") },
			],
		});

		page.group(localize('picodeAgentGroupUse', "What it can use"));
		const permissions: readonly { readonly value: IGentleSettings['permissions']; readonly label: string; readonly description: string }[] = [
			{ value: 'normal', label: localize('picodeGentlePermNormal', "Normal"), description: localize('picodeAgentPermNormalDesc', "Works in your project without asking at every step. Asks before writing outside it or taking delicate steps, like uploading your code or losing data.") },
			{ value: 'auto', label: localize('picodeGentlePermAuto', "Auto"), description: localize('picodeAgentPermAutoDesc', "A second AI checks each step. It costs a little more.") },
			{ value: 'yolo', label: localize('picodeGentlePermYolo', "YOLO"), description: localize('picodeAgentPermYoloDesc', "Also uploads your changes. Only asks before something destructive.") },
			{ value: 'super-yolo', label: localize('picodeGentlePermSuperYolo', "Super YOLO"), description: localize('picodeAgentPermSuperDesc', "Never asks, not even before deleting.") },
		];
		// The four in view, with what the chosen one means: how much PiCode may do is not something to go looking for.
		const permissionsBlock = page.block('picode-agent-permissions');
		page.within(permissionsBlock, () => {
			const paintChoice = page.customSegmentedRow({
				name: AGENT.permissions,
				description: localize('picodeAgentPermissionsDesc', "How much PiCode can do without asking you. It can't touch your private files, like keys and passwords."),
				icon: Codicon.shield,
				keywords: 'permissions mode normal auto yolo super ask gentle',
			}, permissions, () => gentle.permissions, (value, saved) => {
				paintMeaning(value);
				void saveGentle('permissions', value, saved);
			}, []);
			const meaning = page.block('picode-agent-permissions-meaning');
			meaning.setAttribute('role', 'status');
			const paintMeaning = (value: IGentleSettings['permissions']) => {
				meaning.textContent = permissions.find(choice => choice.value === value)?.description ?? '';
				meaning.classList.toggle('risky', value === 'super-yolo');
			};
			paintMeaning(gentle.permissions);
			repaintGentle.push(() => {
				paintChoice();
				paintMeaning(gentle.permissions);
			});
		});

		const items = instantiationService.invokeFunction(accessor => accessor.get(IAICustomizationItemsModel));
		const skills = page.linkRow({ name: AGENT.skills, icon: Codicon.mortarBoard }, () => commandService.executeCommand('picode.extensions.show', 'installed', 'skill'));
		page.register(autorun(reader => {
			// The editor says when they change; the agent says which ones it uses.
			items.getItems(AICustomizationManagementSection.Skills).read(reader);
			void commandService.executeCommand<{ skills: readonly unknown[] }>('picode.skills.installed').then(read => {
				const active = read?.skills.length ?? 0;
				skills.setValue(active === 0 ? '' : localize('picodeAgentSkillsActive', "{0} active", active));
			}, () => { /* the connector is not running (AI off): the row stays without a number */ });
		}));
		const servers = page.linkRow({ name: AGENT.mcp, icon: Codicon.plug, keywords: 'mcp servers' }, () => commandService.executeCommand('picode.connectors.show'));
		// Taken now: the window may be closed, and its services with it, before the count arrives.
		const proApps = instantiationService.invokeFunction(accessor => {
			const connectors = accessor.get(IPicodeConnectorService);
			const entitlement = accessor.get(IPicodeProEntitlement);
			return () => connectedProApps(connectors, entitlement);
		});
		const paintServers = () => void commandService.executeCommand<IAgentStatus>(STATUS_DATA_COMMAND).then(status => {
			const on = (status?.mcpServers ?? []).filter(isConnectorWorking).length
				+ proApps().length;
			servers.setValue(on === 0 ? '' : localize('picodeAgentServersOn', "{0} on", on));
		}, () => { /* the connector is not running (AI off): the row stays without a number */ });
		paintServers();
		page.onSettingChange(MCP_SERVERS_SETTING, paintServers);
		const tools = page.linkRow({ name: AGENT.tools, description: localize('picodeSetToolsDesc', "Choose which tools PiCode can use."), icon: Codicon.tools, keywords: 'bash edit write read' }, openPage(AICustomizationManagementSection.Tools));
		const paintTools = () => {
			const disabled = configurationService.getValue<string[]>(PICODE_DISABLED_TOOLS_SETTING);
			const on = PI_TOOLS.filter(tool => toolEnabled(disabled, tool.name)).length;
			tools.setValue(on === PI_TOOLS.length ? localize('picodeAgentToolsAll', "All on") : localize('picodeSyncCount', "{0} of {1}", on, PI_TOOLS.length));
		};
		paintTools();
		page.onSettingChange(PICODE_DISABLED_TOOLS_SETTING, paintTools);
		page.switchRow({ key: 'picode.computer.enabled', name: AGENT.computer, icon: Codicon.deviceDesktop, description: localize('picodeComputerDesc', "Let PiCode look at other programs and click and type in them when a task needs it. It asks for each program first, shows a frame around the screen while it works, and Stop or Ctrl+Alt+Shift+X halts it. Windows only.") });

		page.group(localize('picodeAgentGroupAlone', "How it works on its own"));
		const agents = page.linkRow({ name: AGENT.agents, description: localize('picodePrefProfilesDesc', "Which model each agent uses."), icon: Codicon.organization, keywords: 'gentle profile models subagents' }, openPage(AICustomizationManagementSection.Agents));
		page.register(autorun(reader => {
			const ready = filterVisibleSectionItems(AICustomizationManagementSection.Agents, items.getItems(AICustomizationManagementSection.Agents).read(reader)).filter(item => !item.disabled).length;
			agents.setValue(ready === 0 ? '' : localize('picodeAgentAgentsReady', "{0} ready", ready));
		}));
		repaintGentle.push(page.customSwitchRow(
			{ name: AGENT.background, icon: Codicon.serverProcess, description: localize('picodeGentleBackgroundDesc', "Let your agents keep long jobs running while you keep chatting. You'll find them in Tasks."), keywords: 'background jobs subagents tasks gentle' },
			() => gentle.background,
			(on, saved) => void saveGentle('background', on ? 'on' : 'off', saved),
			[],
		));
		let reviewOn = false;
		let paintReview = () => { };
		paintReview = page.valueRow({
			id: 'review',
			name: AGENT.review,
			description: localize('picodeReviewDesc', "Before PiCode calls an important change done, a second agent checks it and shows you what it finds."),
			icon: Codicon.checklist,
			keywords: 'review code rdd project reviewers models',
			value: () => reviewOn ? FEATURE_ON : FEATURE_OFF,
			build: () => buildReviewCard(page, commandService, on => {
				reviewOn = on;
				paintReview();
			}),
		});
		page.choiceRow<string>({ key: 'picode.chat.keepAwake', name: AGENT.keepAwake, icon: Codicon.coffee, description: localize('picodeKeepAwakeSettingDesc', "Long tasks keep going when you step away. The screen can still turn off."), choices: [
			{ value: 'whenPluggedIn', label: localize('picodeKeepAwakePlugged', "When plugged in") },
			{ value: 'always', label: localize('picodeKeepAwakeAlways', "Always") },
			{ value: 'never', label: localize('picodeKeepAwakeNever', "Never") },
		] });
		page.switchRow({ key: 'picode.chat.askForPasswords', name: AGENT.passwords, icon: Codicon.key, description: localize('picodeAskPasswordsDesc', "When something PiCode runs needs a password, like git or ssh, it asks you in a private box. Only that command sees it; it never reaches the chat. Takes effect after a reload.") });
		page.switchRow({ key: 'picode.agentBridge.enabled', name: AGENT.otherApps, icon: Codicon.linkExternal, description: localize('picodeAgentBridgeSettingDesc', "Apps you run on this computer can open a project and start a chat with PiCode. Only your Windows account on this computer can connect.") });

		void commandService.executeCommand<IGentleSettings>('picode.gentle.settings').then(read => {
			if (read) {
				gentle = read;
				repaintGentle.forEach(paint => paint());
				if (read.permissionsBroken) {
					// The saved permissions could not be read: replacing them is a person's call, not ours.
					for (const choice of permissions) {
						page.lockChoice(permissionsBlock, choice.value, localize('picodeGentlePermissionsBroken', "Your saved permissions couldn't be read. Delete the file and try again."));
					}
				}
			}
		}, () => { /* the connector is not running (AI off): the defaults stay on show */ });
	},
});

function buildMemory(page: PicodeSettingsPage, commandService: ICommandService): void {
	page.switchRow({ key: 'picode.memory.enabled', name: localize('picodeSetMemoryOn', "Enable memory"), description: localize('picodeSetMemoryOnDesc', "Let PiCode save decisions and learnings and recall them in later chats.") });
	page.switchRow({ key: 'picode.memory.confirmSave', name: localize('picodeMemoryConfirmSetting', "Confirm before saving memories"), description: localize('picodeMemoryConfirmSettingDesc', "PiCode asks you first, right in the chat, before it saves or changes a memory.") });
	// The check runs here and its answer appears right below, instead of in a document of its own.
	let result: HTMLElement | undefined;
	const checkButton = page.buttonRow(
		{ name: localize('picodePrefMemoryCheck', "Check memory"), description: localize('picodeSetMemoryCheckDesc', "Make sure PiCode's memory is working well.") },
		localize('picodePrefCheck', "Check"),
		async () => {
			const row = checkButton.closest('.picode-set-row');
			if (!row) {
				return;
			}
			result ??= DOM.$('.picode-set-memory-result');
			row.insertAdjacentElement('afterend', result);
			DOM.clearNode(result);
			result.className = 'picode-set-memory-result checking';
			DOM.append(result, DOM.$('span')).appendChild(renderIcon(ThemeIcon.modify(Codicon.loading, 'spin')));
			DOM.append(result, DOM.$('span')).textContent = localize('picodeSetMemoryChecking', "Checking your memory…");
			checkButton.disabled = true;
			let summary: IMemoryCheckSummary | undefined;
			try {
				summary = await commandService.executeCommand<IMemoryCheckSummary>('picode.memory.checkSummary');
			} catch {
				summary = undefined;
			}
			checkButton.disabled = false;
			paintMemoryCheck(result, summary);
		},
		{ icon: Codicon.pulse },
	);
}

/** The model new chats start with, how hard it thinks and who steps in when it can't answer. */
function buildModels(page: PicodeSettingsPage, services: { readonly commandService: ICommandService; readonly configurationService: IConfigurationService; readonly languageModels: ILanguageModelsService }): void {
	const { commandService, configurationService, languageModels } = services;
	const models = () => languageModels.getLanguageModelIds()
		.flatMap(id => languageModels.lookupLanguageModel(id) ?? [])
		// Only the connector's own ids are `provider/model`, which is what the chat can switch to.
		.filter(model => model.vendor === 'picode' && model.id.includes('/'));
	const nameOf = (id: string) => models().find(model => model.id === id)?.name ?? id.slice(id.indexOf('/') + 1);
	const choices = () => models()
		.map(model => ({ value: model.id, label: model.family ? `${model.name} · ${model.family}` : model.name }))
		.sort((left, right) => left.label.localeCompare(right.label));
	const paints: Array<() => void> = [];

	const automatic = localize('picodeSetThinkingDefault', "Default");
	const chosen = () => configurationService.getValue<string>(DEFAULT_MODEL_SETTING) ?? '';
	paints.push(page.valueRow({
		id: 'model',
		name: AGENT.model,
		description: localize('picodeAgentModelDesc', "The model new chats start with. You can pick another one in each chat."),
		icon: Codicon.sparkle,
		value: () => chosen() ? nameOf(chosen()) : automatic,
		watchKeys: [DEFAULT_MODEL_SETTING],
		build: () => {
			paints.push(page.customSelectRow<string>(
				{ name: AGENT.model },
				() => [{ value: '', label: automatic }, ...choices()],
				chosen,
				(value, saved) => void configurationService.updateValue(DEFAULT_MODEL_SETTING, value, ConfigurationTarget.USER).then(() => page.markSaved(saved)),
				[DEFAULT_MODEL_SETTING],
			));
			const runtime = page.segmentedRow({
				key: 'picode.pi.runtime',
				name: localize('picodeSetRuntime', "Which agent to use"),
				description: localize('picodeSetRuntimeDesc', "The one that comes with PiCode, or the one installed on your computer. Applies to new chats."),
				choices: [
					{ value: 'internal', label: localize('picodeSetRuntimeInternal', "Built in") },
					{ value: 'external', label: localize('picodeSetRuntimeExternal', "Your own") },
				],
			});
			// Your own only makes sense when this computer has one: without it the option is locked.
			void commandService.executeCommand<{ readonly found: boolean }>('picode.setup.probeExternal').then(probe => {
				if (probe && !probe.found) {
					page.lockChoice(runtime, 'external', localize('picodeSetRuntimeNoSystem', "There's no agent installed on this computer yet."));
				}
			}, () => { /* the connector is not running (AI off): nothing to say */ });
		},
	}));

	page.choiceRow<string>({
		key: 'picode.pi.thinkingLevel',
		name: AGENT.thinking,
		description: localize('picodeSetThinkingDesc', "How much the model thinks before answering."),
		icon: Codicon.lightbulb,
		keywords: 'reasoning effort',
		choices: [
			{ value: 'default', label: automatic },
			{ value: 'off', label: localize('picodePrefThinkingOff', "Off") },
			{ value: 'minimal', label: localize('picodePrefThinkingMinimal', "Minimal") },
			{ value: 'low', label: localize('picodePrefThinkingLow', "Low") },
			{ value: 'medium', label: localize('picodePrefThinkingMedium', "Medium") },
			{ value: 'high', label: localize('picodePrefThinkingHigh', "High") },
			{ value: 'xhigh', label: localize('picodeSetThinkingXhigh', "Extra high") },
			{ value: 'max', label: localize('picodeSetThinkingMax', "Max") },
		],
	});

	const none = localize('picodeBackupModelNone', "None");
	// What was just picked counts at once: the second choice can come before the first one is stored.
	let picked: string[] | undefined;
	const backups = () => picked ?? configurationService.getValue<string[]>(BACKUP_MODELS_SETTING) ?? [];
	const setBackup = (position: number, value: string, saved: HTMLElement) => {
		const next = [backups()[0] ?? '', backups()[1] ?? ''];
		next[position] = value;
		const refs = picked = next.filter(ref => ref.length > 0);
		paints.forEach(paint => paint());
		void configurationService.updateValue(BACKUP_MODELS_SETTING, refs, ConfigurationTarget.USER).then(() => page.markSaved(saved)).finally(() => {
			if (picked === refs) {
				picked = undefined;
				paints.forEach(paint => paint());
			}
		});
	};
	paints.push(page.valueRow({
		id: 'backup',
		name: AGENT.backup,
		description: localize('picodeBackupModelDesc', "If your model is down or runs out of usage, this one carries on with the answer. PiCode tells you in the chat, and goes back to yours after a few minutes."),
		icon: Codicon.sync,
		keywords: 'fallback backup model provider down quota limit',
		value: () => {
			const [first, second] = backups();
			return !first ? none : second ? localize('picodeAgentBackupThen', "{0}, then {1}", nameOf(first), nameOf(second)) : nameOf(first);
		},
		watchKeys: [BACKUP_MODELS_SETTING],
		build: () => {
			[
				{ name: AGENT.backup },
				{ name: localize('picodeBackupModelSecondSetting', "Second backup model"), description: localize('picodeBackupModelSecondDesc', "Used if the first backup can't answer either.") },
			].forEach((row, position) => paints.push(page.customSelectRow<string>(
				row,
				() => [{ value: '', label: none }, ...choices().filter(choice => !backups().some((ref, index) => index !== position && ref === choice.value))],
				() => backups()[position] ?? '',
				(value, saved) => setBackup(position, value, saved),
				[BACKUP_MODELS_SETTING],
			)));
		},
	}));

	const light = () => configurationService.getValue<string>(LIGHT_MODEL_SETTING) ?? '';
	const own = () => configurationService.getValue<Record<string, string>>(HELPER_MODELS_SETTING) ?? {};
	// Several can be changed before the first is stored: each change starts from the last one made.
	let changed: Record<string, string> | undefined;
	const setOwn = (task: string, value: string, saved: HTMLElement) => {
		const next = changed = { ...(changed ?? own()) };
		if (value) {
			next[task] = value;
		} else {
			delete next[task];
		}
		void configurationService.updateValue(HELPER_MODELS_SETTING, next, ConfigurationTarget.USER).then(() => page.markSaved(saved)).finally(() => {
			if (changed === next) {
				changed = undefined;
			}
		});
	};
	const chatModel = { value: 'chat', label: localize('picodeHelperChat', "The chat's model") };
	const shared = { value: '', label: localize('picodeHelperShared', "Same for all") };
	const helperRow = (task: string, name: string, description: string, options: { readonly first: readonly { readonly value: string; readonly label: string }[]; readonly only?: () => { value: string; label: string }[] }) => paints.push(page.customSelectRow<string>(
		{ name, description },
		() => [...options.first, ...(options.only ?? choices)()],
		() => (changed ?? own())[task] ?? '',
		(value, saved) => setOwn(task, value, saved),
		[HELPER_MODELS_SETTING],
	));
	const seeing = () => {
		const able = new Set(models().filter(model => model.capabilities?.vision).map(model => model.id));
		return choices().filter(choice => able.has(choice.value));
	};
	const follows = [shared, chatModel];
	const switchable = [shared, { value: 'off', label: OFF }, chatModel];
	const byChoice = [{ value: '', label: OFF }, chatModel];
	paints.push(page.valueRow({
		id: 'light',
		name: AGENT.light,
		description: localize('picodeHelpersDesc', "Cheaper models for the small tasks around your chats, so your main model is saved for the work."),
		icon: Codicon.layers,
		keywords: HELPER_KEYWORDS,
		value: () => {
			const count = Object.keys(own()).length;
			return count === 0 ? light() ? nameOf(light()) : none
				: light() ? localize('picodeHelpersOwnAnd', "{0}, {1} changed", nameOf(light()), count) : localize('picodeHelpersOwn', "{0} changed", count);
		},
		watchKeys: [LIGHT_MODEL_SETTING, HELPER_MODELS_SETTING],
		build: () => {
			paints.push(page.customSelectRow<string>(
				{ name: localize('picodeHelpersAll', "Model for all of them"), description: localize('picodeHelpersAllDesc', "It does the tasks set to \"Same for all\". It receives what each task needs, such as part of a chat. With None, or if it can't answer, the chat's model does them; titles keep your first message.") },
				() => [{ value: '', label: none }, ...choices()],
				light,
				(value, saved) => void configurationService.updateValue(LIGHT_MODEL_SETTING, value, ConfigurationTarget.USER).then(() => page.markSaved(saved)),
				[LIGHT_MODEL_SETTING],
			));

			page.group(localize('picodeHelpersChats', "In your chats"));
			helperRow('title', localize('picodeHelperTitle', "Chat titles"), localize('picodeHelperTitleDesc', "Names each new chat. Turned off, the title is your first message."), { first: switchable });
			helperRow('summary', localize('picodeHelperSummary', "Summaries"), localize('picodeHelperSummaryDesc', "Summarizes a long chat so it can go on."), { first: follows });
			helperRow('enhance', localize('picodeHelperEnhance', "Improve your message"), localize('picodeHelperEnhanceDesc', "Rewrites your draft when you use Enhance."), { first: follows });
			helperRow('vision', localize('picodeHelperVision', "Images"), localize('picodeHelperVisionDesc', "Describes images and screenshots when the chat's model can't see them. Only models that can see are listed."), { first: [{ value: '', label: OFF }], only: seeing });
			helperRow('memory', localize('picodeHelperMemory', "Memory searches"), localize('picodeHelperMemoryDesc', "Turns what you write into better searches. Each search takes a little longer."), { first: byChoice });
			helperRow('approval', localize('picodeHelperApproval', "Risky actions"), localize('picodeHelperApprovalDesc', "Checks actions that publish or delete before they run. If they aren't clearly harmless, PiCode asks you. Subagents aren't checked."), { first: byChoice });
			helperRow('mcp', localize('picodeHelperMcp', "Requests from MCP servers"), localize('picodeHelperMcpDesc', "Lets your servers ask this model for help, up to 10 times a minute each. They pay with your usage and only see their own request. Applies to new chats."), { first: byChoice });

			if (isWindows) {
				page.group(localize('picodeHelpersVoice', "Reading aloud"));
				helperRow('voice', localize('picodeHelperVoice', "Spoken answers"), localize('picodeHelperVoiceDesc', "Rewrites an answer so it sounds natural when you use Read Aloud."), { first: switchable });
				helperRow('voiceTone', localize('picodeHelperTone', "Tone of voice"), localize('picodeHelperToneDesc', "Decides where the voice sounds warm, excited, serious or calm."), { first: byChoice });
			}

			page.group(localize('picodeHelpersWork', "Issues and changes"));
			helperRow('issueDetail', localize('picodeHelperIssueDetail', "Add detail to an issue"), localize('picodeHelperIssueDetailDesc', "Suggests a clearer description. You decide whether to use it."), { first: follows });
			helperRow('issueSplit', localize('picodeHelperIssueSplit', "Split an issue into tasks"), localize('picodeHelperIssueSplitDesc', "Suggests the steps to finish it. You choose which ones to add."), { first: follows });
			helperRow('commit', localize('picodeHelperCommit', "Commit messages"), localize('picodeHelperCommitDesc', "Writes the message from your changes when you ask for it in Review."), { first: follows });

			page.group(localize('picodeHelpersAgents', "Agents and skills"));
			helperRow('profile', localize('picodeHelperProfile', "Profile descriptions"), localize('picodeHelperProfileDesc', "Explains what each agent profile is good for."), { first: follows });
			helperRow('skillFind', localize('picodeHelperSkillFind', "Find skills"), localize('picodeHelperSkillFindDesc', "Turns what you need into searches on skills.sh."), { first: follows });
			helperRow('skillReview', localize('picodeHelperSkillReview', "Review your skills"), localize('picodeHelperSkillReviewDesc', "Says which ones overlap or aren't used. It never changes them."), { first: follows });
			page.linkRow({ name: localize('picodeHelperSubagents', "Subagents and code reviewers"), icon: Codicon.organization }, () => commandService.executeCommand(OPEN_SETTINGS_PAGE, AICustomizationManagementSection.Agents));
		},
	}));
	page.register(languageModels.onDidChangeLanguageModels(() => paints.forEach(paint => paint())));
}

// ---- Chat -------------------------------------------------------------------------------

const CHAT = {
	enter: localize('picodeChatEnterSetting', "Send with Enter"),
	confirm: localize('picodeChatConfirmSetting', "Confirm before sending"),
	enhance: localize('picodeEnhanceButtonSetting', "Show the Enhance button"),
	dictation: localize('picodePrefDictation', "Dictation"),
	fontSize: localize('picodeExtraChatFont', "Chat text size"),
	reasoning: localize('picodeSetReasoning', "Show thinking"),
	groupActions: localize('picodeExtraToolsView', "Group agent actions"),
	checks: localize('picodeShowChecksSetting', "Show what was checked"),
	tasks: localize('picodeTasksAboveChatSetting', "Show tasks and agents above the chat"),
	autoName: localize('picodeSessionAutoNameSetting', "Name sessions automatically"),
	newSessions: localize('picodeSuggestNewSessionsSetting', "Suggest new sessions for unrelated tasks"),
	unfinished: localize('picodeUnfinishedTasksSetting', "Go over unfinished tasks"),
	goalSteps: localize('picodeGoalStepsSetting', "Goal step limit"),
	confirmClose: localize('picodeChatConfirmCloseSetting', "Confirm before closing an active chat"),
	archive: localize('picodeAutoArchiveSetting', "Archive inactive chats"),
	sound: localize('picodeChatSoundSetting', "Play a sound"),
	soundStyle: localize('picodeChatSoundStyle', "Sound"),
	notify: localize('picodeExtraNotify', "Notify when a response arrives"),
	cost: localize('picodePiNoticeCacheMisses', "When a message costs more than usual"),
	ready: localize('picodePiNoticeCacheWarming', "Keeping the conversation ready"),
	shorten: localize('picodePiNoticeCompactionCosts', "Shortening long conversations"),
	reasoningLost: localize('picodePiNoticeReasoningDrops', "Lost reasoning"),
	ai: localize('picodeSetAiOn', "AI features"),
};

const CHAT_PANELS = [
	localize('picodePrefVoiceMicrophone', "Microphone"),
	localize('picodePrefVoiceWords', "Custom words"),
	localize('picodePrefVoiceModel', "Dictation model"),
	localize('picodePrefVoiceFolder', "Model folder"),
	localize('picodePrefVoiceLanguage', "Language"),
	localize('picodePrefVoiceKey', "Dictation shortcut"),
];

registerPage({
	id: AICustomizationManagementSection.ChatPreferences,
	label: localize('picodeChatPage', "Chat"),
	icon: Codicon.comment,
	description: localize('picodeChatPageDesc', "How you write and what you see in the conversation."),
	keywords: [...Object.values(CHAT), ...CHAT_PANELS, 'voice', 'dictation', 'whisper', 'microphone', 'notifications', 'ai', 'sessions'],
	build: (page, { commandService, configurationService, instantiationService }) => {
		page.useCards();

		page.group(localize('picodeChatGroupWrite', "Writing and sending"));
		page.switchRow({ key: 'picode.chat.enterToSend', name: CHAT.enter, icon: Codicon.send, description: localize('picodeChatEnterSettingDesc', "Turn off to use Ctrl+Enter or Cmd+Enter to send.") });
		page.switchRow({ key: 'picode.chat.confirmSend', name: CHAT.confirm, icon: Codicon.check, description: localize('picodeChatConfirmSettingDesc', "Take one last look before your message goes to PiCode.") });
		page.switchRow({ key: 'picode.chat.enhanceButton', name: CHAT.enhance, icon: Codicon.sparkle, description: localize('picodeEnhanceButtonDesc', "Show ✨ next to Send once you start typing. It rewrites your message into a clearer one using what PiCode knows about this chat and project, and leaves it for you to review. The keyboard shortcut works even when the button is hidden.") });
		buildDictation(page, commandService, configurationService, instantiationService.invokeFunction(accessor => accessor.get(IKeybindingService).lookupKeybinding('workbench.action.chat.holdToVoiceChatInChatView')?.getLabel()) ?? undefined);

		page.group(localize('picodeSetChatLook', "In the chat"));
		page.numberRow({ key: 'chat.fontSize', name: CHAT.fontSize, icon: Codicon.textSize, min: 8, max: 40 });
		page.switchRow({
			key: 'picode.pi.reasoning',
			name: CHAT.reasoning,
			icon: Codicon.lightbulb,
			description: localize('picodeSetReasoningDesc', "Show the model's reasoning above its answer."),
			read: stored => stored !== 'hide',
			write: on => on ? 'show' : 'hide',
		});
		page.choiceRow<string>({ key: 'chat.agent.thinking.collapsedTools', name: CHAT.groupActions, icon: Codicon.listTree, description: localize('picodeExtraToolsViewDesc', "Fold the steps PiCode takes into one line you can open."), choices: [
			{ value: 'off', label: OFF },
			{ value: 'withThinking', label: localize('picodeExtraWithThinking', "With thinking") },
			{ value: 'always', label: localize('picodeNewAll', "Always") },
		] });
		page.switchRow({ key: 'picode.chat.showChecks', name: CHAT.checks, icon: Codicon.checklist, description: localize('picodeShowChecksDesc', "When PiCode finishes a task, it lists what you asked for and how it checked each point.") });
		page.switchRow({ key: 'picode.chat.tasksAboveChat', name: CHAT.tasks, icon: Codicon.tasklist, description: localize('picodeTasksAboveChatDesc', "Show the plan, the agents and the commands a chat is running above the chat box. When off, they appear in Status, next to Context and Memory.") });

		page.group(localize('picodeChatGroupSessions', "Sessions"));
		page.switchRow({ key: 'picode.sessions.autoName', name: CHAT.autoName, icon: Codicon.tag, description: localize('picodeSessionAutoNameDescription', "Name new sessions from their first message. Turn off to choose a name.") });
		page.switchRow({ key: 'picode.chat.suggestNewSessions', name: CHAT.newSessions, icon: Codicon.splitHorizontal, description: localize('picodeSuggestNewSessionsDesc', "When you ask for something unrelated in the middle of a chat, PiCode offers to start it in a new session so this conversation stays focused.") });
		page.switchRow({ key: 'picode.chat.checkUnfinishedTasks', name: CHAT.unfinished, icon: Codicon.checklist, description: localize('picodeUnfinishedTasksDesc', "When PiCode stops with tasks still open, it goes over them once and carries on if it can. This may use one more request per message.") });
		page.choiceRow<number>({
			key: 'picode.chat.goalSteps', name: CHAT.goalSteps, icon: Codicon.target,
			description: localize('picodeGoalStepsDesc', "How many steps PiCode takes toward a goal before it stops and asks whether to go on. More steps get further and use more of your plan."),
			choices: [25, 50, 100, 200].map(value => ({ value, label: String(value) })),
		});
		page.switchRow({ key: 'picode.chat.confirmClose', name: CHAT.confirmClose, icon: Codicon.warning, description: localize('picodeChatConfirmCloseDescription', "Ask before closing a window while a chat is responding.") });

		page.choiceRow<number>({
			key: 'picode.sessions.archiveAfter', name: CHAT.archive, icon: Codicon.archive,
			description: localize('picodeAutoArchiveDesc', "Moves chats you haven't used in a while to Archived. Pinned and open chats stay where they are. Nothing is deleted, and you can bring any chat back."),
			choices: [{ value: 0, label: localize('picodeAutoArchiveNever', "Never") }, ...[7, 14, 30, 90].map(value => ({ value, label: localize('picodeAutoArchiveDays', "After {0} days", value) }))],
		});

		page.group(localize('picodeChatGroupNotices', "Notices"));
		page.choiceRow<string>({ key: 'chat.notifyWindowOnResponseReceived', name: CHAT.notify, icon: Codicon.bell, description: localize('picodeExtraNotifyDesc', "Do something else while PiCode answers, and get a notice when it's done."), choices: [
			{ value: 'off', label: OFF },
			{ value: 'windowNotFocused', label: localize('picodeExtraUnfocused', "When the window is inactive") },
			{ value: 'always', label: localize('picodeNewAll', "Always") },
		] });
		page.choiceRow<string>({ key: 'picode.chat.sound', name: CHAT.sound, icon: Codicon.unmute, description: localize('picodeChatSoundDesc', "Hear a short sound when PiCode finishes or needs you."), choices: [
			{ value: 'off', label: OFF },
			{ value: 'windowNotFocused', label: localize('picodeExtraUnfocused', "When the window is inactive") },
			{ value: 'always', label: localize('picodeNewAll', "Always") },
		] });
		page.choiceRow<string>({ key: 'picode.chat.soundStyle', name: CHAT.soundStyle, icon: Codicon.music, description: localize('picodeChatSoundStyleDesc', "Pick the one you'll recognize. You hear it when you choose it, and it has another version for when PiCode needs you."), choices: [
			{ value: 'bell', label: localize('picodeChatSoundBell', "Bell"), description: localize('picodeChatSoundBellDesc', "Two rising notes, clear and short.") },
			{ value: 'wood', label: localize('picodeChatSoundWood', "Wood"), description: localize('picodeChatSoundWoodDesc', "Warm and dry, like a marimba.") },
			{ value: 'soft', label: localize('picodeChatSoundSoft', "Soft"), description: localize('picodeChatSoundSoftDesc', "A round chord, the quietest one.") },
			{ value: 'glass', label: localize('picodeChatSoundGlass', "Glass"), description: localize('picodeChatSoundGlassDesc', "Bright, heard from further away.") },
			{ value: 'drop', label: localize('picodeChatSoundDrop', "Drop"), description: localize('picodeChatSoundDropDesc', "Two very short bubbles.") },
		] });
		page.switchRow({ key: 'picode.pi.notices.cacheMisses', name: CHAT.cost, icon: Codicon.creditCard, description: localize('picodePiNoticeCacheMissesDesc', "Let you know when PiCode couldn't reuse what it had already sent, so the message cost more.") });
		page.switchRow({ key: 'picode.pi.notices.cacheWarming', name: CHAT.ready, icon: Codicon.history, description: localize('picodePiNoticeCacheWarmingDesc', "Show what it costs when PiCode refreshes the conversation so your next message stays cheap.") });
		page.switchRow({ key: 'picode.pi.notices.compactionCosts', name: CHAT.shorten, icon: Codicon.fold, description: localize('picodePiNoticeCompactionCostsDesc', "Show what it costs when PiCode shortens a long conversation to keep going.") });
		page.switchRow({ key: 'picode.pi.notices.reasoningDrops', name: CHAT.reasoningLost, icon: Codicon.info, description: localize('picodePiNoticeReasoningDropsDesc', "Let you know when a provider drops PiCode's earlier reasoning.") });

		page.group(localize('picodeSetAdvanced', "Advanced"));
		page.switchRow({
			key: 'chat.disableAIFeatures',
			name: CHAT.ai,
			icon: Codicon.robot,
			description: localize('picodeSetAiOnDesc', "Turn off to hide the chat and agent everywhere."),
			keywords: 'disable ai',
			danger: true,
			read: stored => stored !== true,
			write: on => !on,
		});
	},
});

function buildDictation(page: PicodeSettingsPage, commandService: ICommandService, configurationService: IConfigurationService, talkKey: string | undefined): void {
	let voice: IAgentStatus['voice'];
	let known = false;
	/** The microphones connected now; undefined until they have been read. */
	let microphones: readonly { readonly id: string; readonly name: string }[] | undefined;
	let paintPanel = () => { };
	let paintMicrophones = () => { };
	const readMicrophones = () => void commandService.executeCommand<typeof microphones>('picode.voice.microphones').then(list => {
		microphones = list ?? [];
		paintMicrophones();
	}, () => { /* same as below */ });
	const refresh = () => void commandService.executeCommand<IAgentStatus>(STATUS_DATA_COMMAND).then(status => {
		voice = status?.voice;
		known = true;
		paintRow();
		paintPanel();
	}, () => { /* the agent is not running yet: the panel keeps saying it is checking */ });
	const paintRow = page.valueRow({
		id: 'dictation',
		name: CHAT.dictation,
		description: localize('picodeChatDictationDesc', "Speak instead of typing."),
		icon: Codicon.mic,
		keywords: 'microphone speech voice whisper',
		value: () => {
			switch (voice?.state) {
				case 'ready': return localize('picodeChatDictationReady', "Ready");
				case 'downloading': return localize('picodeChatDictationDownloading', "Downloading");
				case 'not-installed': return localize('picodeChatDictationMissing', "Not downloaded");
				default: return known ? localize('picodeChatDictationUnsupported', "Not available") : '';
			}
		},
		onOpen: () => {
			refresh();
			readMicrophones();
		},
		build: () => {
			const control = page.row({ name: localize('picodeSetVoicePiCode', "PiCode's dictation"), description: localize('picodePrefDictationChecking', "Checking…") });
			const desc = control.parentElement!.querySelector<HTMLElement>('.picode-set-row-desc')!;
			const run = (command: string) => async () => {
				await commandService.executeCommand(command);
				refresh();
				readMicrophones();
			};
			const remove = page.button(control, localize('picodePrefRemove', "Remove"), run('picode.voice.remove'));
			const cancel = page.button(control, localize('picodePrefCancel', "Cancel"), run('picode.voice.cancel'));
			const download = page.button(control, localize('picodePrefDownload', "Download"), run('picode.voice.download'), { icon: Codicon.cloudDownload });
			paintPanel = () => {
				remove.style.display = voice?.state === 'ready' ? '' : 'none';
				cancel.style.display = voice?.state === 'downloading' ? '' : 'none';
				download.style.display = voice?.state === 'not-installed' ? '' : 'none';
				if (!known) {
					return;
				}
				desc.textContent = voice?.state === 'ready'
					? localize('picodeSetDictationReady', "Ready. Use the microphone button in the chat.")
					: voice?.state === 'downloading'
						? localize('picodePrefDictationDownloading', "Downloading, {0}%.", Math.round(voice.percent ?? 0))
						: voice?.state === 'not-installed'
							? localize('picodeSetDictationMissing', "Speak instead of typing. Runs on this computer (about {0} MB).", voice.sizeMb ?? 700)
							: localize('picodePrefDictationUnsupported', "Not available on this computer.");
			};
			paintPanel();
			const chosenMicrophone = () => configurationService.getValue<string>('picode.voice.microphone') ?? '';
			paintMicrophones = page.customSelectRow<string>(
				{ name: localize('picodePrefVoiceMicrophone', "Microphone"), description: localize('picodePrefVoiceMicrophoneDesc', "The one dictation uses on this computer."), keywords: 'headset input device audio' },
				() => {
					const chosen = chosenMicrophone();
					const list = [{ value: '', label: localize('picodePrefVoiceMicrophoneDefault', "System default") }, ...(microphones ?? []).map(({ id, name }) => ({ value: id, label: name }))];
					if (!list.some(choice => choice.value === chosen)) {
						list.push({ value: chosen, label: microphones === undefined ? localize('picodePrefDictationChecking', "Checking…") : localize('picodePrefVoiceMicrophoneGone', "Not connected") });
					}
					return list;
				},
				chosenMicrophone,
				(value, saved) => void configurationService.updateValue('picode.voice.microphone', value, ConfigurationTarget.USER).then(() => page.markSaved(saved)),
				['picode.voice.microphone'],
			);
			page.textRow({
				key: 'picode.voice.words',
				name: localize('picodePrefVoiceWords', "Custom words"),
				description: localize('picodePrefVoiceWordsDesc', "Names and terms dictation gets wrong, separated by commas. It will recognize them more often, though not always. Up to 100, only with PiCode's own model."),
				keywords: 'vocabulary dictionary names terms hotwords',
				placeholder: localize('picodePrefVoiceWordsExample', "Supabase, Ana Ruiz, Vercel"),
				read: dictationWordsText,
				write: dictationWordsList,
			});
			page.selectRow<string>({
				key: 'picode.voice.model',
				name: localize('picodePrefVoiceModel', "Dictation model"),
				description: localize('picodePrefVoiceModelDesc', "PiCode's own model, or a Whisper model you downloaded yourself."),
				keywords: 'whisper speech recognition microphone',
				choices: [
					{ value: 'default', label: localize('picodePrefVoiceModelDefault', "PiCode's own") },
					{ value: 'custom', label: localize('picodePrefVoiceModelCustom', "My own Whisper model") },
				],
			});
			page.textRow({ key: 'picode.voice.customModelFolder', name: localize('picodePrefVoiceFolder', "Model folder"), description: localize('picodePrefVoiceFolderDesc', "The folder with the model's encoder, decoder and tokens files."), keywords: 'whisper folder path' });
			page.textRow({ key: 'picode.voice.language', name: localize('picodePrefVoiceLanguage', "Language"), description: localize('picodePrefVoiceLanguageDesc', "For example en or es. Leave empty and Whisper works it out."), keywords: 'whisper language' });
			page.buttonRow(
				{ name: localize('picodePrefVoiceKey', "Dictation shortcut"), description: talkKey ? localize('picodePrefVoiceKeyDesc', "Hold {0} to talk to the chat.", talkKey) : localize('picodePrefVoiceKeyNone', "No shortcut yet. Pick the keys you like."), keywords: 'hotkey keybinding talk' },
				localize('picodePrefVoiceKeyChange', "Change"),
				() => commandService.executeCommand('workbench.action.openGlobalKeybindings', 'workbench.action.chat.holdToVoiceChatInChatView'),
			);
		},
	});
	refresh();
}
