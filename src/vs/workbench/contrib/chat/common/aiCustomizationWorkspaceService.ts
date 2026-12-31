/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { CancellationToken } from '../../../../base/common/cancellation.js';
import { IObservable } from '../../../../base/common/observable.js';
import { URI } from '../../../../base/common/uri.js';
import { createDecorator } from '../../../../platform/instantiation/common/instantiation.js';
import { PromptsType } from './promptSyntax/promptTypes.js';
import { IChatPromptSlashCommand } from './promptSyntax/service/promptsService.js';

export const IAICustomizationWorkspaceService = createDecorator<IAICustomizationWorkspaceService>('aiCustomizationWorkspaceService');

/**
 * Extended storage type for AI Customization that includes built-in prompts
 * shipped with the application, alongside the core `PromptsStorage` values.
 */
export type AICustomizationSource = 'local' | 'user' | 'extension' | 'plugin' | 'builtin';

export namespace AICustomizationSources {
	export const local: AICustomizationSource = 'local';
	export const user: AICustomizationSource = 'user';
	export const extension: AICustomizationSource = 'extension';
	export const plugin: AICustomizationSource = 'plugin';
	export const builtin: AICustomizationSource = 'builtin';
	export const all: AICustomizationSource[] = [local, user, extension, plugin, builtin];
}

/**
 * Storage type discriminator for built-in customizations shipped with the application.
 */
export const BUILTIN_STORAGE = AICustomizationSources.builtin;

/**
 * Possible section IDs for the AI Customization Management Editor sidebar.
 */
export const AICustomizationManagementSection = {
	Agents: 'agents',
	Skills: 'skills',
	Instructions: 'instructions',
	Prompts: 'prompts',
	Hooks: 'hooks',
	Automations: 'automations',
	McpServers: 'mcpServers',
	Plugins: 'plugins',
	Models: 'models',
	/** PiCode's own panel: providers and models in one place (see `picodeProvidersModelsSection.ts`). */
	ProvidersModels: 'providersModels',
	/** PiCode's own panel: the plan allowances of the signed-in providers (see `picodeUsageLimitsSection.ts`). */
	UsageLimits: 'usageLimits',
	Tools: 'tools',
	HarnessSettings: 'harnessSettings',
	Status: 'status',
	// PiCode's Settings window: the same window also holds the editor preferences and the account.
	General: 'general',
	Themes: 'themes',
	EditorPreferences: 'editorPreferences',
	Files: 'files',
	/** PiCode: *Your agent*, how it is, what it knows and what it may do. Instructions, Gentle AI and Memory live in it. */
	ChatAgent: 'chatAgent',
	/** PiCode: *Chat*, how you write and what the conversation shows. */
	ChatPreferences: 'chatPreferences',
	Terminal: 'terminal',
	Memory: 'memory',
	Updates: 'updates',
	Accessibility: 'accessibility',
	Keyboard: 'keyboard',
	/** PiCode: break reminders, quiet hours and the report on how the chat is used. */
	Wellbeing: 'wellbeing',
	/** PiCode: bring packages, themes, extensions and settings from pi or VS Code, as in the setup. */
	Import: 'import',
	/** PiCode: the phone remote (docs/mobile-remote-control.md): on or off, address, folders and paired phones. */
	Mobile: 'mobile',
	Account: 'account',
	CloudSync: 'cloudSync',
	Connections: 'connections',
	Privacy: 'privacy',
	/** PiCode: opens *Your agent*, which has Gentle AI's preferences (`settingsTarget`). */
	Gentle: 'gentle',
	/** PiCode: opens the owner's own instructions in *Your agent* (docs/INSTRUCCIONES.md). */
	PersonalInstructions: 'personalInstructions',
} as const;

/** The groups of the Settings side list, in order. */
export type PicodeSettingsGroup = 'general' | 'editor' | 'agent' | 'models' | 'account' | 'more';

/**
 * Which group a section sits in, from everyday use to the technical: how PiCode looks and
 * behaves, the editor, the agent, what the agent can use, the account, and the rarely used
 * pages at the end (they sit under a line, with no heading). Everything not listed is about
 * what the agent can use.
 */
export function picodeSettingsGroupOf(section: AICustomizationManagementSection): PicodeSettingsGroup {
	switch (section) {
		case AICustomizationManagementSection.General:
		case AICustomizationManagementSection.Themes:
		case AICustomizationManagementSection.Accessibility:
		case AICustomizationManagementSection.Keyboard:
		case AICustomizationManagementSection.Wellbeing:
			return 'general';
		case AICustomizationManagementSection.EditorPreferences:
		case AICustomizationManagementSection.Files:
		case AICustomizationManagementSection.Terminal:
			return 'editor';
		case AICustomizationManagementSection.ChatAgent:
		case AICustomizationManagementSection.ChatPreferences:
		case AICustomizationManagementSection.Agents:
			return 'agent';
		case AICustomizationManagementSection.Account:
		case AICustomizationManagementSection.CloudSync:
		case AICustomizationManagementSection.Connections:
		case AICustomizationManagementSection.Privacy:
		case AICustomizationManagementSection.Mobile:
			return 'account';
		case AICustomizationManagementSection.Updates:
		case AICustomizationManagementSection.Import:
			return 'more';
		default:
			return 'models';
	}
}

export type AICustomizationManagementSection = typeof AICustomizationManagementSection[keyof typeof AICustomizationManagementSection];

/**
 * Per-type filter policy controlling which storage sources are visible
 * for a given customization type.
 */
export interface IWelcomePageFeatures {
	/** Show the "Configure Your AI" getting-started banner. */
	readonly showGettingStartedBanner: boolean;
}

/**
 * Provides workspace context for AI Customization views.
 */
export interface IAICustomizationWorkspaceService {
	readonly _serviceBrand: undefined;

	/**
	 * Observable that fires when the active project root changes.
	 */
	readonly activeProjectRoot: IObservable<URI | undefined>;

	/**
	 * Returns the current active project root, if any.
	 */
	getActiveProjectRoot(): URI | undefined;

	/**
	 * The sections to show in the AI Customization Management Editor sidebar.
	 */
	readonly managementSections: readonly AICustomizationManagementSection[];

	/**
	 * Whether this is a sessions window (vs core VS Code).
	 */
	readonly isSessionsWindow: boolean;

	/**
	 * Controls which features are displayed on the welcome page.
	 */
	readonly welcomePageFeatures: IWelcomePageFeatures;

	/**
	 * Commits files in the active project.
	 */
	commitFiles(projectRoot: URI, fileUris: URI[]): Promise<void>;

	/**
	 * Commits the deletion of resources that have already been removed from disk.
	 * The URIs may point to individual files or to directories (for example, when
	 * deleting a skill, the entire customization folder is removed). Implementations
	 * should ensure that directory deletions are handled recursively as needed.
	 * In sessions this stages and commits the removal in the relevant repositories.
	 */
	deleteFiles(projectRoot: URI, fileUris: URI[]): Promise<void>;

	/**
	 * Launches the AI-guided creation flow for the given customization type.
	 */
	generateCustomization(type: PromptsType): Promise<void>;

	/**
	 * Whether a transient project root override is currently active.
	 */
	readonly hasOverrideProjectRoot: IObservable<boolean>;

	/**
	 * Sets a transient override for the active project root.
	 * While set, `activeProjectRoot` returns this value instead of the
	 * session- or workspace-derived root. Call `clearOverrideProjectRoot()` to revert.
	 */
	setOverrideProjectRoot(root: URI): void;

	/**
	 * Clears the transient project root override, reverting to the
	 * session-derived (or workspace-derived) root.
	 */
	clearOverrideProjectRoot(): void;

	/**
	 * Returns prompt/skill slash commands filtered through the workspace
	 * service's storage source policy, ensuring the results match the
	 * customizations visible in the AI Customization views.
	 */
	getFilteredPromptSlashCommands(token: CancellationToken): Promise<readonly IChatPromptSlashCommand[]>;

	/**
	 * Returns a map of built-in skill names that have direct UI integrations
	 * (toolbar buttons, menu items, etc.) to a tooltip describing the
	 * integration. Used to display a 'UI Integration' badge in the
	 * customizations editor, especially important when users override a
	 * built-in skill that drives a UI surface.
	 */
	getSkillUIIntegrations(): ReadonlyMap<string, string>;
}
