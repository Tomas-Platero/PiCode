/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { CHAT_SOUND_STYLES } from '../common/picodeChatSoundData.js';
import { KEEP_RUNNING_SETTING, QUICK_ENTRY_DEFAULT_SHORTCUT, QUICK_ENTRY_SETTING, QUICK_ENTRY_SHORTCUT_SETTING, SEARCH_ANYWHERE_DEFAULT_SHORTCUT, SEARCH_ANYWHERE_SETTING, SEARCH_ANYWHERE_SHORTCUT_SETTING, START_WITH_WINDOWS_SETTING } from '../../../../platform/window/common/picodeQuickEntry.js';
import { localize } from '../../../../nls.js';
import { ConfigurationScope, Extensions as ConfigurationExtensions, IConfigurationRegistry } from '../../../../platform/configuration/common/configurationRegistry.js';
import { Registry } from '../../../../platform/registry/common/platform.js';

// The account contribution has no entry of its own in a workbench .main.ts: it is loaded
// from here, because this module is the one picode file the core already imports at
// startup (from the chat and preferences contributions). Keeping the registration inside
// the contrib folder is deliberate — the provider is core code, not an extension.
import './picodeAccount.js';
import './picodeAutoArchive.js';
import './picodeAutoTrust.js';
import './picodeDialogStyle.js';
import './picodeExtensionsKept.js';
import './picodeChatSound.js';
import './picodeChatYou.js';
import './settings/picodeImportPage.js';
import './settings/picodeAgentPages.js';
import './picodeSetupNudge.js';
import './picodeSetupPending.js';
import './account/picodeAccount.contribution.js';
import './account/issues/picodeIssues.contribution.js';
import './account/picodePlanRefresh.js';
import './picodeChatLateTurn.js';
import './picodeChatRemote.js';
import './picodeChatAgentCards.js';
import './picodeChatFileCards.js';
import './picodeNewSessionOffer.js';
import './picodeWellbeing.js';
import './picodePlayfulMotion.js';
import './picodeIconSwap.js';
import './account/issues/picodeIssuesView.js';
import './picodeMcpSection.js';
import './picodeProvidersModelsSection.js';
import './picodeUsageLimitsSection.js';
import './settings/picodePreferencesPages.js';
import './settings/picodeUpdatesPage.js';
import './settings/picodeToolsPage.js';
import './settings/picodeThemesPage.js';
import './picodeUsageMeter.js';
import './picodeChatBranchChip.js';
import './picodeChatFiles.js';
import './picodeChatProfileChip.js';
import './picodeChatPlanChip.js';
import './picodeChatGoalBar.js';
import './picodeLearnSkill.js';
import './picodePlugins.js';
import './picodeConnectors.js';
import './picodeChatEnhance.js';
import './picodeUsageAlerts.js';
import './picodeUsageSharingNotice.js';
import './picodeAgentStatusPill.js';
import './picodeUsageStatus.js';
import './picodeStartupCard.js';
import './picodeSetupCommands.js';
import './picodeWhatsNew.js';
import './picodeSpeech.js';
import './picodeLayoutStyle.js';
import './picodeAgentOverviewView.js';
import './picodeStatusView.js';
import './picodeAgentSessionsView.js';
import './picodeAgentSearch.js';
import './picodeSessionsQuickAccess.js';
import './picodeArtifacts.js';
import './picodeReview.js';
import './picodeStore.js';
import './picodeMemory.js';
import './picodeControlPanel.js';
import './picodeImageViewer.js';
import './picodeNewTabButton.js';
import './picodeScheduler.js';
import './picodeChatVisual.js';

/**
 * PiCode's settings, declared by the core and not by PiCode's own extension.
 *
 * That is not a stylistic choice. The Settings tree is built by matching `tocData`
 * (`settingsLayout.ts`) against **core** configuration groups only
 * (`settingsEditor2.ts`), while an extension's settings are always filed under
 * `Extensions > <extension name>` by `createTocTreeForExtensionSettings` and never see
 * `tocData` at all. So a setting that has to appear inside a core node — like the Chat node
 * `patches/picode/04-pi-settings-under-chat.patch` extends — has to be declared here.
 *
 * The keys are what decide where each row appears, because the tree matches nodes by key
 * pattern: `picode.providers` is its own node under Chat (`Settings > Chat > Providers`, the
 * owner's request) and `picode.pi.*` is the `pi` node beside it, with `picode.context.*` landing
 * there too through its own glob later if it needs one.
 */
export const PICODE_PROVIDERS_SETTING = 'picode.providers';

/** How hard pi thinks, as the setting offers it. `default` leaves pi's own setting alone. */
export const PICODE_THINKING_LEVEL_SETTING = 'picode.pi.thinkingLevel';

/** Whether the model's thinking is written into the chat. */
export const PICODE_REASONING_SETTING = 'picode.pi.reasoning';
export const PICODE_DISABLED_TOOLS_SETTING = 'picode.pi.disabledTools';

/** Whether pi gets the tools of the editor's MCP servers. */
export const PICODE_MCP_ENABLED_SETTING = 'picode.mcp.enabled';

/** The MCP servers pi runs, written into its own profile for the adapter to read. */
export const PICODE_MCP_SERVERS_SETTING = 'picode.mcp.servers';

/** Whether the editor's context travels with every prompt. */
export const PICODE_CONTEXT_ATTACH_SETTING = 'picode.context.attach';
export const PICODE_CONTEXT_MODE_SETTING = 'picode.context.mode';

/** Which pi runs as the editor's agent: PiCode's own, or the machine's. */
export const PICODE_PI_RUNTIME_SETTING = 'picode.pi.runtime';

/** Whether pi works on the whole workspace area or on the first folder alone. */
export const PICODE_PROJECT_MODE_SETTING = 'picode.pi.projectMode';

Registry.as<IConfigurationRegistry>(ConfigurationExtensions.Configuration).registerConfiguration({
	id: 'picode',
	title: 'PiCode',
	properties: {
		'picode.review.enabled': {
			type: 'boolean',
			default: false,
			scope: ConfigurationScope.APPLICATION,
			description: localize('picode.review.enabled', "Make Gentle code review available in PiCode chats."),
		},
		'picode.chat.confirmSend': {
			type: 'boolean',
			default: false,
			description: localize('picode.chat.confirmSend', "Confirm before sending a chat message."),
		},
		'picode.chat.enterToSend': {
			type: 'boolean',
			default: true,
			description: localize('picode.chat.enterToSend', "Send chat messages with Enter. When off, use Ctrl+Enter or Cmd+Enter."),
		},
		// Read by the main process (`code/electron-main/picodeAgentBridge.ts`). Machine scope: each
		// computer decides for itself, Settings Sync never turns it on elsewhere.
		'picode.agentBridge.enabled': {
			type: 'boolean',
			default: false,
			scope: ConfigurationScope.MACHINE,
			description: localize('picode.agentBridge.enabled', "Let apps you run on this computer open a project and start a PiCode chat. Only your Windows account on this computer can connect."),
		},
		// The next six are read by the main process (`code/electron-main/picodeAlwaysAtHand.ts`), on
		// Windows. Machine scope: each computer decides for itself.
		[KEEP_RUNNING_SETTING]: {
			type: 'boolean',
			default: false,
			scope: ConfigurationScope.MACHINE,
			description: localize('picodeKeepRunningDesc', "When you close the window, PiCode stays next to the clock and your chats and scheduled messages carry on. Right-click its icon to quit."),
		},
		[START_WITH_WINDOWS_SETTING]: {
			type: 'boolean',
			default: false,
			scope: ConfigurationScope.MACHINE,
			description: localize('picodeStartWithWindowsDesc', "Opens PiCode when you sign in. If it keeps running in the background, it waits next to the clock without opening a window."),
		},
		[QUICK_ENTRY_SETTING]: {
			type: 'boolean',
			default: true,
			scope: ConfigurationScope.MACHINE,
			description: localize('picodeQuickEntryDesc', "A shortcut opens a small box over any program to write to PiCode. It works while PiCode is running."),
		},
		[QUICK_ENTRY_SHORTCUT_SETTING]: {
			type: 'string',
			default: QUICK_ENTRY_DEFAULT_SHORTCUT,
			scope: ConfigurationScope.MACHINE,
			description: localize('picodeQuickEntryShortcutDesc', "The keys that open quick entry."),
		},
		[SEARCH_ANYWHERE_SETTING]: {
			type: 'boolean',
			default: true,
			scope: ConfigurationScope.MACHINE,
			description: localize('picodeSearchAnywhereDesc', "A shortcut opens PiCode's search over any program. PiCode only comes forward when you open a result. It works while PiCode is running."),
		},
		[SEARCH_ANYWHERE_SHORTCUT_SETTING]: {
			type: 'string',
			default: SEARCH_ANYWHERE_DEFAULT_SHORTCUT,
			scope: ConfigurationScope.MACHINE,
			description: localize('picodeSearchAnywhereShortcutDesc', "The keys that open PiCode's search from any program."),
		},
		// Read by the main process (`code/electron-main/picodeMobile/`). Machine scope: each computer decides for itself.
		'picode.mobile.enabled': {
			type: 'boolean',
			default: false,
			scope: ConfigurationScope.MACHINE,
			description: localize('picode.mobile.enabled', "Let the PiCode Mobile app on your phone start and continue chats on this computer. It needs a pairing code and works on your network or through a private tunnel away from home."),
		},
		'picode.mobile.host': {
			type: 'string',
			default: '',
			scope: ConfigurationScope.MACHINE,
			description: localize('picode.mobile.host', "Leave it empty and PiCode chooses a network address by itself."),
		},
		'picode.mobile.port': {
			type: 'number',
			default: 8787,
			minimum: 1,
			maximum: 65535,
			scope: ConfigurationScope.MACHINE,
			description: localize('picode.mobile.port', "The port your phone connects to."),
		},
		'picode.mobile.folders': {
			type: 'array',
			items: { type: 'string' },
			default: [],
			scope: ConfigurationScope.MACHINE,
			description: localize('picode.mobile.folders', "Folders your phone may start chats in. Nothing outside them is reachable."),
		},
		'picode.mobile.defaultModel': {
			type: 'string',
			default: '',
			scope: ConfigurationScope.MACHINE,
			description: localize('picode.mobile.defaultModel', "Model new phone sessions start with. Leave it at PiCode's default to use your default model."),
		},
		'picode.mobile.defaultThinking': {
			type: 'string',
			enum: ['default', 'off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
			default: 'default',
			scope: ConfigurationScope.MACHINE,
			description: localize('picode.mobile.defaultThinking', "Reasoning effort new phone sessions start with. Leave it at Default to use PiCode's default."),
		},
		'picode.mobile.defaultPlan': {
			type: 'boolean',
			default: false,
			scope: ConfigurationScope.MACHINE,
			description: localize('picode.mobile.defaultPlan', "Start new phone sessions in plan mode: the agent explores and proposes a plan without changing files."),
		},
		'picode.mobile.voiceEnabled': {
			type: 'boolean',
			default: true,
			scope: ConfigurationScope.MACHINE,
			description: localize('picode.mobile.voiceEnabled', "Allow the phone to dictate messages with the microphone. Turn it off to hide and disable voice input on the phone."),
		},
		'picode.mobile.voiceLanguage': {
			type: 'string',
			default: '',
			scope: ConfigurationScope.MACHINE,
			description: localize('picode.mobile.voiceLanguage', "Dictation language for the phone, for example es or en. Leave it empty to use the phone's language."),
		},
		'picode.mobile.voiceInterim': {
			type: 'boolean',
			default: true,
			scope: ConfigurationScope.MACHINE,
			description: localize('picode.mobile.voiceInterim', "Show live interim transcriptions while the person is still speaking on the phone."),
		},
		'picode.sessions.autoName': {
			type: 'boolean',
			default: true,
			description: localize('picodeSessionAutoNameDescription', "Name new sessions from their first message. Turn off to choose a name."),
		},
		// Read by `picodeAutoArchive.ts`. In days; off by default, so an update never moves anyone's chats.
		'picode.sessions.archiveAfter': {
			type: 'number',
			enum: [0, 7, 14, 30, 90],
			default: 0,
			description: localize('picodeAutoArchiveDesc', "Moves chats you haven't used in a while to Archived. Pinned and open chats stay where they are. Nothing is deleted, and you can bring any chat back."),
		},
		// Read by `picodeChatSound.ts`.
		'picode.chat.sound': {
			type: 'string',
			enum: ['off', 'windowNotFocused', 'always'],
			default: 'off',
			description: localize('picodeChatSoundDesc', "Hear a short sound when PiCode finishes or needs you."),
		},
		// Read by `picodeChatSound.ts`.
		'picode.chat.soundStyle': {
			type: 'string',
			enum: [...CHAT_SOUND_STYLES],
			enumDescriptions: [
				localize('picodeChatSoundBellDesc', "Two rising notes, clear and short."),
				localize('picodeChatSoundWoodDesc', "Warm and dry, like a marimba."),
				localize('picodeChatSoundSoftDesc', "A round chord, the quietest one."),
				localize('picodeChatSoundGlassDesc', "Bright, heard from further away."),
				localize('picodeChatSoundDropDesc', "Two very short bubbles."),
			],
			default: 'bell',
			description: localize('picodeChatSoundStyleDesc', "Pick the one you'll recognize. You hear it when you choose it, and it has another version for when PiCode needs you."),
		},
		// Read by `electron-browser/picodeKeepAwake.ts`. Machine scope: plugged in or not is this computer's matter.
		'picode.chat.keepAwake': {
			type: 'string',
			enum: ['whenPluggedIn', 'always', 'never'],
			enumDescriptions: [
				localize('picode.chat.keepAwake.whenPluggedIn', "While PiCode works and the computer is plugged in."),
				localize('picode.chat.keepAwake.always', "While PiCode works, also on battery."),
				localize('picode.chat.keepAwake.never', "Never: the computer sleeps as usual."),
			],
			default: 'whenPluggedIn',
			scope: ConfigurationScope.MACHINE,
			description: localize('picode.chat.keepAwake', "Keep the computer from going to sleep while PiCode is answering or running background tasks."),
		},
		// Read by the connector when it starts (`extensions/picode/src/askpass.ts`).
		'picode.chat.askForPasswords': {
			type: 'boolean',
			default: true,
			description: localize('picodeAskPasswordsDesc', "When something PiCode runs needs a password, like git or ssh, it asks you in a private box. Only that command sees it; it never reaches the chat. Takes effect after a reload."),
		},
		'picode.editor.newTabButton': {
			type: 'boolean',
			default: true,
			description: localize('picodeNewTabSettingDesc', "A + next to the tabs opens a new file, a Markdown document, a browser tab or a chat."),
		},
		// Settings › Wellbeing, read by `picodeWellbeing.ts`. Break reminders are off until chosen.
		'picode.wellbeing.breakReminders.after': {
			type: 'number',
			enum: [0, 30, 45, 60, 90, 120],
			default: 0,
			description: localize('picodeWellbeingBreakAfterDesc', "Minutes of chatting with PiCode before a gentle reminder to take a break. 0 turns reminders off."),
		},
		'picode.wellbeing.breakReminders.every': {
			type: 'number',
			enum: [10, 15, 30, 45, 60],
			default: 30,
			description: localize('picodeWellbeingBreakEveryDesc', "Minutes between reminders once the first one has appeared."),
		},
		'picode.wellbeing.quietHours.days': {
			type: 'array',
			items: { type: 'number', minimum: 0, maximum: 6 },
			default: [],
			description: localize('picodeWellbeingQuietDaysDesc', "The days with quiet hours, 0 for Sunday to 6 for Saturday. When you send a message to PiCode in your quiet hours, PiCode gives you a friendly reminder."),
		},
		'picode.wellbeing.quietHours.start': {
			type: 'string',
			pattern: '^\\d{1,2}:\\d{2}$',
			default: '22:00',
			description: localize('picodeWellbeingQuietStartDesc', "When your quiet hours begin, as HH:MM."),
		},
		'picode.wellbeing.quietHours.end': {
			type: 'string',
			pattern: '^\\d{1,2}:\\d{2}$',
			default: '08:00',
			description: localize('picodeWellbeingQuietEndDesc', "When your quiet hours end, as HH:MM. Earlier than the start means they run overnight."),
		},
		// Read by the connector on every offer (`extensions/picode/src/new-session-offer-ui.ts`). On by
		// default: the card only asks, nothing moves until the user picks, and a follow-up never shows it.
		'picode.chat.suggestNewSessions': {
			type: 'boolean',
			default: true,
			description: localize('picodeSuggestNewSessionsDesc', "When you ask for something unrelated in the middle of a chat, PiCode offers to start it in a new session so this conversation stays focused."),
		},
		// Read by the connector on every check (`extensions/picode/src/compaction-limit.ts`). In tokens;
		// 0 leaves it to the agent, which waits until the model's room is nearly full. 200,000 by default: real
		// chats sent a third less and the agent kept what it had been told (docs/AJUSTES.md).
		'picode.chat.summarizeAt': {
			type: 'number',
			enum: [0, 200_000, 300_000],
			default: 200_000,
			description: localize('picodeSummarizeAtDesc', "Every message sends the whole chat again. Summarizing it sooner usually costs less, though PiCode may forget small details from the start."),
		},
		// Read by the connector before each message (`extensions/picode/src/unfinished-work.ts`).
		'picode.chat.checkUnfinishedTasks': {
			type: 'boolean',
			default: true,
			description: localize('picodeUnfinishedTasksDesc', "When PiCode stops with tasks still open, it goes over them once and carries on if it can. This may use one more request per message."),
		},
		// Read by the connector when a goal starts or goes on (`extensions/picode/src/goal-mode.ts`). A step is
		// one answer of the model with its actions, so this is what bounds the cost of leaving it alone.
		'picode.chat.goalSteps': {
			type: 'number',
			enum: [25, 50, 100, 200],
			default: 50,
			description: localize('picodeGoalStepsDesc', "How many steps PiCode takes toward a goal before it stops and asks whether to go on. More steps get further and use more of your plan."),
		},
		// Read by the connector when a model fails (`extensions/picode/src/chat-recovery.ts`), in order, as
		// `provider/model`. Empty by default: only the owner knows which other accounts may be spent.
		'picode.chat.backupModels': {
			type: 'array',
			items: { type: 'string' },
			uniqueItems: true,
			default: [],
			description: localize('picodeBackupModelDesc', "If your model is down or runs out of usage, this one carries on with the answer. PiCode tells you in the chat, and goes back to yours after a few minutes."),
		},
		// Read by the connector (`extensions/picode/src/light-model.ts`), as `provider/model`. Empty by
		// default: chats keep their first message as the title and their own model writes the summaries.
		'picode.chat.lightModel': {
			type: 'string',
			default: '',
			description: localize('picodeHelpersDesc', "Cheaper models for the small tasks around your chats, so your main model is saved for the work."),
		},
		// Each task's own choice (`extensions/picode/src/helper-models.ts`): `provider/model`, `chat` or `off`.
		'picode.chat.helperModels': {
			type: 'object',
			additionalProperties: { type: 'string' },
			default: {},
			description: localize('picodeHelpersSettingDesc', "Tasks that use their own model instead of the one shared by all."),
		},
		// Read by the connector on every proposal (`extensions/picode/src/instruction-proposal.ts`). On by
		// default: the card only asks, and nothing is saved unless the owner picks Save.
		'picode.chat.suggestInstructions': {
			type: 'boolean',
			default: true,
			description: localize('picodeSuggestInstructionsDesc', "When you tell PiCode how you like things done from now on, it offers to save that to your instructions. Nothing is saved unless you say so."),
		},
		// Read by the Status panel and the tray over the chat input (`picodeAgentOverviewView.ts`,
		// `picodeAgentStatusPill.ts`). Off by default: the tasks sit in Status with Context and Memory.
		'picode.chat.tasksAboveChat': {
			type: 'boolean',
			default: false,
			description: localize('picodeTasksAboveChatDesc', "Show the plan, the agents and the commands a chat is running above the chat box. When off, they appear in Status, next to Context and Memory."),
		},
		// Both read by the connector (`extensions/picode/src/cloud-copies.ts`). Off until asked for:
		// they send things to PiCode Cloud.
		'picode.cloud.safeCopies': {
			type: 'boolean',
			default: false,
			scope: ConfigurationScope.APPLICATION,
			description: localize('picodeSafeCopiesDesc', "Keep a copy in the cloud of the files PiCode changes, so you can get them back on any computer. Files with keys or passwords stay on this one. Part of PiCode Pro."),
		},
		'picode.cloud.memory': {
			type: 'boolean',
			default: false,
			scope: ConfigurationScope.APPLICATION,
			description: localize('picodeCloudMemoryDesc', "Everything in your memory travels to your other computers, including the messages you've written to PiCode and to other AI tools that share it. Part of PiCode Pro."),
		},
		// Read by the connector on every checklist (`extensions/picode/src/report-checks.ts`).
		'picode.chat.showChecks': {
			type: 'boolean',
			default: true,
			description: localize('picodeShowChecksDesc', "When PiCode finishes a task, it lists what you asked for and how it checked each point."),
		},
		// Read by the connector (`computer-control.ts`). Only the person's own settings: a project can never turn it on.
		'picode.computer.enabled': {
			type: 'boolean',
			default: false,
			scope: ConfigurationScope.APPLICATION,
			description: localize('picodeComputerDesc', "Let PiCode look at other programs and click and type in them when a task needs it. It asks for each program first, shows a frame around the screen while it works, and Stop or Ctrl+Alt+Shift+X halts it. Windows only."),
		},
		// Read by the ✨ button of the chat input (`picodeChatEnhance.ts`); the shortcut works either way.
		'picode.chat.enhanceButton': {
			type: 'boolean',
			default: true,
			description: localize('picodeEnhanceButtonDesc', "Show ✨ next to Send once you start typing. It rewrites your message into a clearer one using what PiCode knows about this chat and project, and leaves it for you to review. The keyboard shortcut works even when the button is hidden."),
		},
		'picode.chat.confirmClose': {
			type: 'boolean',
			default: true,
			description: localize('picodeChatConfirmCloseDescription', "Ask before closing a window while a chat is responding."),
		},
		// Declared here, not by the connector: settings an extension declares land under
		// `Extensions › PiCode` for ever (`settingsEditor2.ts` builds the tree from core groups only),
		// so a row the owner needs to find has to be born in the core.
		'picode.updates.check': {
			type: 'boolean',
			default: true,
			description: localize('picode.updates.check', "Check for updates in the background and offer to install them when there are any."),
		},
		'picode.memory.enabled': {
			type: 'boolean',
			default: true,
			description: localize('picode.memory.enabled', "Keep memory on: remember decisions, conventions and traps across conversations."),
		},
		'picode.memory.confirmSave': {
			type: 'boolean',
			default: false,
			description: localize('picodeMemoryConfirmDescription', "Ask before memory tools save or change a memory in chat."),
		},

		[PICODE_PROVIDERS_SETTING]: {
			type: 'array',
			items: {
				type: 'object',
				required: ['id', 'endpoint'],
				properties: {
					id: {
						type: 'string',
						description: localize('picode.providers.id', "A short name for this provider, with no spaces (for example omni). The model list shows it in front of every model of this provider."),
					},
					endpoint: {
						type: 'string',
						description: localize('picode.providers.endpoint', "The provider's address, ending in /v1 when it asks for one."),
					},
					api: {
						type: 'string',
						enum: ['openai-completions', 'openai-responses', 'anthropic-messages', 'google-generative-ai'],
						enumDescriptions: [
							localize('picode.providers.api.openai', "OpenAI (compatible): the usual one."),
							localize('picode.providers.api.responses', "OpenAI (responses)."),
							localize('picode.providers.api.anthropic', "Anthropic (messages)."),
							localize('picode.providers.api.google', "Google (generative AI)."),
						],
						description: localize('picode.providers.api.description', "The dialect that endpoint speaks."),
					},
					key: {
						type: 'string',
						description: localize('picode.providers.key', "The provider's key. Leave it empty when the endpoint needs none. To keep the key out of your settings, write `$NAME` instead. PiCode then reads it from an environment variable called NAME when it runs."),
					},
				},
			},
			default: [],
			scope: ConfigurationScope.APPLICATION,
			// The providers are managed in Chat Settings › Providers & Models; this key is only where
			// they are stored, so it has no row of its own in the settings tree.
			included: false,
			markdownDescription: localize(
				'picode.providers',
				"Model providers for PiCode. Each row is one provider: its name, its address, the dialect it speaks and its key. [Connect a subscription](command:picode.connectProvider) opens the providers PiCode can log in with your own account (ChatGPT, Claude, Copilot…)."
			),
		},

		// pi itself: which one runs, how hard it thinks, whether its thinking is shown, and whether
		// the editor's context travels with what he writes. The runtime choice was re-introduced on
		// the owner's request ("si interno o externo") together with the first-run setup; the other
		// questions the retired extension had — transport, voice, its own panel — still do not exist
		// here, and a setting that changes nothing would be a surface that lies.
		[PICODE_PI_RUNTIME_SETTING]: {
			type: 'string',
			enum: ['internal', 'external'],
			enumDescriptions: [
				localize('picode.pi.runtime.internal', "PiCode's built-in agent. PiCode keeps it up to date."),
				localize('picode.pi.runtime.external', "The agent installed on your computer. PiCode uses it and never changes it."),
			],
			default: 'internal',
			scope: ConfigurationScope.APPLICATION,
			order: 1,
			markdownDescription: localize('picode.pi.runtime', "Which agent answers in the chat. The one installed on your computer keeps its own settings, so subscriptions you connect stay with PiCode's built-in agent. The choice applies to new conversations, and it is the first step of [Set up PiCode](command:picode.setup)."),
		},
		[PICODE_THINKING_LEVEL_SETTING]: {
			type: 'string',
			enum: ['default', 'off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
			enumDescriptions: [
				localize('picode.pi.thinkingLevel.default', "Whatever the agent itself is set to."),
				localize('picode.pi.thinkingLevel.off', "No thinking at all."),
				localize('picode.pi.thinkingLevel.minimal', "Barely any thinking: the fastest."),
				localize('picode.pi.thinkingLevel.low', "A little thinking."),
				localize('picode.pi.thinkingLevel.medium', "The agent's own default."),
				localize('picode.pi.thinkingLevel.high', "More thinking, for harder work."),
				localize('picode.pi.thinkingLevel.xhigh', "A lot of thinking. Slow and thorough."),
				localize('picode.pi.thinkingLevel.max', "As much as the model allows. The slowest."),
			],
			default: 'default',
			order: 3,
			markdownDescription: localize('picode.pi.thinkingLevel', "How hard PiCode thinks before answering. Its own setting is used when this is left alone."),
		},
		// Not APPLICATION on purpose: each editor profile keeps its own, which is the point of it.
		'picode.agents.profile': {
			type: 'string',
			default: '',
			order: 3.5,
			markdownDescription: localize('picode.agents.profile', "The agent profile this editor profile uses. Switching to this editor profile makes it the default for your agents. Leave it empty to keep whichever profile is in use. [Manage agent profiles](command:picode.providersModels.open?%22agents%22)."),
		},
		[PICODE_REASONING_SETTING]: {
			type: 'string',
			enum: ['hide', 'show'],
			enumDescriptions: [
				localize('picode.pi.reasoning.hide', "Only the answer."),
				localize('picode.pi.reasoning.show', "The thinking first, quoted above the answer."),
			],
			default: 'show',
			order: 4,
			markdownDescription: localize('picode.pi.reasoning', "Whether the model's thinking is written into the chat. It is long, and the answer is usually what is wanted."),
		},
		'picode.pi.notices.cacheMisses': {
			type: 'boolean', default: false,
			description: localize('picode.pi.notices.cacheMisses', "Notify when a request cannot reuse much of the prompt cache."),
		},
		'picode.pi.notices.cacheWarming': {
			type: 'boolean', default: false,
			description: localize('picode.pi.notices.cacheWarming', "Notify when the prompt cache is refreshed and show its cost."),
		},
		'picode.pi.notices.compactionCosts': {
			type: 'boolean', default: false,
			description: localize('picode.pi.notices.compactionCosts', "Notify about the cost of compacting the conversation."),
		},
		'picode.pi.notices.reasoningDrops': {
			type: 'boolean', default: false,
			description: localize('picode.pi.notices.reasoningDrops', "Notify when a provider omits earlier reasoning."),
		},
		[PICODE_DISABLED_TOOLS_SETTING]: {
			type: 'array',
			items: { type: 'string' },
			default: [],
			scope: ConfigurationScope.APPLICATION,
			markdownDescription: localize('picode.pi.disabledTools', "Tools you've turned off. The agent won't use them in any chat. You can also switch them in Settings › Tools."),
		},
		// The MCP servers are the **editor's** (its screen, its `mcp.json`, its trust and its
		// credentials) and the connector gives their tools to pi, through `lm.invokeTool` — one path
		// to a server, not two.
		//
		// The MCP servers are the **editor's** (its page, pi's `mcp.json`, its trust and its
		// credentials) and the connector gives their tools to pi. Neither key below is a row in the
		// Settings tree: the live store is `<profile>/mcp.json`, written by the MCP Servers page.
		//
		// They are declared `included: false` on purpose. Undeclared, a leftover value in
		// `settings.json` shows up as an *Unknown Configuration Setting* warning — the editor
		// telling the owner off for a key it wrote itself. Declared and hidden, the value stays
		// readable by the readers that still honour it and nothing appears in any tree.
		'picode.mcp.enabled': {
			type: 'boolean',
			default: true,
			included: false,
		},
		// Written by the setup window when the owner switched dictation on; the connector reads it
		// once at start, begins the download and clears it. Hidden for the same reason as above.
		'picode.voice.downloadOnStart': {
			type: 'boolean',
			default: false,
			included: false,
		},
		// Which model dictation listens with: PiCode's own, or a Whisper model in a folder of the person's.
		'picode.voice.model': {
			type: 'string',
			enum: ['default', 'custom'],
			default: 'default',
			scope: ConfigurationScope.APPLICATION,
			description: localize('picodeVoiceModelSetting', "Which model dictation uses."),
		},
		'picode.voice.customModelFolder': {
			type: 'string',
			default: '',
			scope: ConfigurationScope.APPLICATION,
			description: localize('picodeVoiceFolderSetting', "The folder with your own Whisper model."),
		},
		'picode.voice.language': {
			type: 'string',
			default: '',
			scope: ConfigurationScope.APPLICATION,
			description: localize('picodeVoiceLanguageSetting', "The language of your own model, such as en or es. Empty lets Whisper work it out."),
		},
		// Machine scope: the microphones of one computer mean nothing on another.
		'picode.voice.microphone': {
			type: 'string',
			default: '',
			scope: ConfigurationScope.MACHINE,
			description: localize('picodeVoiceMicrophoneSetting', "The microphone dictation uses on this computer. Empty uses the system default."),
		},
		'picode.voice.words': {
			type: 'array',
			items: { type: 'string', maxLength: 40 },
			maxItems: 100,
			uniqueItems: true,
			default: [],
			scope: ConfigurationScope.APPLICATION,
			description: localize('picodeVoiceWordsSetting', "Names and terms dictation should recognize. Only used with PiCode's own dictation model."),
		},
		// Switched from the Account window's sync list; the connector backs the recent chats up in the
		// background while it is on. It must stay registered (not `included: false`): a setting hidden
		// that way is dropped from the registry and the editor refuses to write it.
		// Application scope: a folder's settings must not be able to send the chats to the cloud.
		'picode.sync.chats': {
			scope: ConfigurationScope.APPLICATION,
			type: 'boolean',
			default: false,
			description: localize('picodeSyncChatsDescription', "Your chats of the last 7 days."),
		},
		// The parts of the agents' cloud sync switched off on the Account window's Cloud sync page
		// (`piProfileContent.ts`). It must be registered: the editor refuses to write an unknown setting.
		'picode.sync.agentsSkip': {
			type: 'array',
			items: { type: 'string', enum: ['agents', 'subagents', 'skills', 'agentProfiles', 'mcp', 'models', 'agentSettings', 'memory'] },
			default: [],
			scope: ConfigurationScope.APPLICATION,
			markdownDescription: localize('picodeSyncAgentsSkipSetting', "The parts of your agents that stay on this computer when cloud sync is on. Choose them in [Account › Cloud sync](command:picode.account.open?%22sync%22)."),
		},
		'picode.mcp.servers': {
			type: 'array',
			default: [],
			included: false,
		},
		[PICODE_PROJECT_MODE_SETTING]: {
			type: 'string',
			enum: ['auto', 'workspace', 'folder'],
			enumDescriptions: [
				localize('picode.pi.projectMode.auto', "One folder open: PiCode works in that folder. Several folders open: PiCode works across the whole workspace area."),
				localize('picode.pi.projectMode.workspace', "The whole workspace area: PiCode sees and works across every open folder."),
				localize('picode.pi.projectMode.folder', "The first open folder only, whatever else is open beside it."),
			],
			default: 'auto',
			order: 2,
			// A window is what a workspace area belongs to, and a folder cannot be chosen per editor tab.
			scope: ConfigurationScope.WINDOW,
			markdownDescription: localize('picode.pi.projectMode', "How much of your workspace PiCode works on: only the first folder, or every folder of the workspace area together. A change here applies to new conversations."),
		},
		// Written by the setup window, read and cleared by the account contribution. Nobody sets it
		// by hand: it exists so the first sign-in can be asked for before the editor exists.
		// Written by the setup window when it finished the browser round-trip, read once by the
		// account provider (which trades it for its own session and clears it). Nobody types here.
		// The session the setup minted, waiting for the editor's first start (which moves it into
		// encrypted storage and clears these).
		// All `picode.account.*` keys are application scoped: only the user's own settings can carry a
		// session, never the settings of an opened folder.
		// Published by the editor on every auth change so any other surface (PiCode's setup window)
		// can show the same truth. Empty means signed out.
		'picode.account.sessionEmail': {
			scope: ConfigurationScope.APPLICATION,
			// Internal hand-over between the setup window and the editor: readable, never edited by hand.
			included: false,
			type: 'string',
			default: '',
			markdownDescription: localize('picode.account.sessionEmail', "Written by the editor: the account it is signed in with, or empty. Read by PiCode's setup window."),
		},
		'picode.account.pendingRefreshToken': {
			scope: ConfigurationScope.APPLICATION,
			// Internal hand-over between the setup window and the editor: readable, never edited by hand.
			included: false,
			type: 'string',
			default: '',
			markdownDescription: localize('picode.account.pendingRefreshToken', "Session left by PiCode's setup. The editor adopts it on start and clears it."),
		},
		'picode.account.pendingUid': { type: 'string', default: '', included: false, scope: ConfigurationScope.APPLICATION },
		'picode.account.pendingEmail': { type: 'string', default: '', included: false, scope: ConfigurationScope.APPLICATION },
		'picode.account.pendingCode': {
			scope: ConfigurationScope.APPLICATION,
			// Internal hand-over between the setup window and the editor: readable, never edited by hand.
			included: false,
			type: 'string',
			default: '',
			markdownDescription: localize('picode.account.pendingCode', "One-time code from a sign-in completed in PiCode's setup. The editor redeems it once and clears it."),
		},
		'picode.account.signOutOnStart': {
			scope: ConfigurationScope.APPLICATION,
			// Internal hand-over between the setup window and the editor: readable, never edited by hand.
			included: false,
			type: 'boolean',
			default: false,
			markdownDescription: localize('picode.account.signOutOnStart', "Set by PiCode's setup when you signed out there. The editor drops its PiCode session on start and clears it."),
		},
		'picode.account.signInOnStart': {
			scope: ConfigurationScope.APPLICATION,
			// Internal hand-over between the setup window and the editor: readable, never edited by hand.
			included: false,
			type: 'boolean',
			default: false,
			markdownDescription: localize('picode.account.signInOnStart', "Set by PiCode's setup when you asked to sign in there. The editor signs in on start and clears it."),
		},
		[PICODE_CONTEXT_ATTACH_SETTING]: {
			type: 'boolean',
			default: true,
			markdownDescription: localize('picode.context.attach', "Send the folder, the file you have open and what is selected in it with every message, so \"fix this\" needs no explaining. The selection is capped: PiCode can read the rest of the file itself when it needs it."),
		},
		[PICODE_CONTEXT_MODE_SETTING]: {
			type: 'string',
			enum: ['project', 'file', 'selection'],
			enumDescriptions: [
				localize('picode.context.mode.project', "The workspace folder, the open file and the selection. What \"fix this\" needs."),
				localize('picode.context.mode.file', "The open file and the selection, without naming the folder."),
				localize('picode.context.mode.selection', "Only the text you selected, plus what you attached by hand. No paths leave the editor."),
			],
			default: 'project',
			markdownDescription: localize('picode.context.mode', "How much of what you see travels with each message. The agent can still read any file it needs; this says what it is told without asking."),
		},
	},
});
