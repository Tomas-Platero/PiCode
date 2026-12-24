/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { constObservable, derived, IObservable, observableFromEventOpts } from '../../../../../base/common/observable.js';
import { URI } from '../../../../../base/common/uri.js';
import { CancellationToken } from '../../../../../base/common/cancellation.js';
import { IWorkspaceContextService } from '../../../../../platform/workspace/common/workspace.js';
import { IAICustomizationWorkspaceService, AICustomizationManagementSection } from '../../common/aiCustomizationWorkspaceService.js';
import { InstantiationType, registerSingleton } from '../../../../../platform/instantiation/common/extensions.js';
import { IChatPromptSlashCommand, IPromptsService } from '../../common/promptSyntax/service/promptsService.js';
import { ICommandService } from '../../../../../platform/commands/common/commands.js';
import { PromptsType } from '../../common/promptSyntax/promptTypes.js';
import {
	GENERATE_AGENT_COMMAND_ID,
	GENERATE_HOOK_COMMAND_ID,
	GENERATE_ON_DEMAND_INSTRUCTIONS_COMMAND_ID,
	GENERATE_PROMPT_COMMAND_ID,
	GENERATE_SKILL_COMMAND_ID,
} from '../actions/chatActions.js';

class AICustomizationWorkspaceService implements IAICustomizationWorkspaceService {
	declare readonly _serviceBrand: undefined;

	readonly activeProjectRoot: IObservable<URI | undefined>;

	constructor(
		@IWorkspaceContextService private readonly workspaceContextService: IWorkspaceContextService,
		@ICommandService private readonly commandService: ICommandService,
		@IPromptsService private readonly promptsService: IPromptsService,
	) {
		const workspaceFolders = observableFromEventOpts(
			{ owner: this },
			this.workspaceContextService.onDidChangeWorkspaceFolders,
			() => this.workspaceContextService.getWorkspace().folders
		);
		this.activeProjectRoot = derived(reader => {
			const folders = workspaceFolders.read(reader);
			return folders[0]?.uri;
		});
	}

	getActiveProjectRoot(): URI | undefined {
		const folders = this.workspaceContextService.getWorkspace().folders;
		return folders[0]?.uri;
	}

	/**
	 * The sections of PiCode's Settings window. Instructions, Prompts and
	 * Hooks are deliberately absent: this product's agent is pi, which has none of
	 * them (see AGENTS.md, "The chat management window talks about pi, not
	 * Copilot"). Harness descriptors can only hide sections, never re-show them.
	 */
	readonly managementSections: readonly AICustomizationManagementSection[] = [
		// Preferences: the editor and chat options people change most, as rows.
		AICustomizationManagementSection.General,
		AICustomizationManagementSection.Themes,
		AICustomizationManagementSection.EditorPreferences,
		AICustomizationManagementSection.Files,
		AICustomizationManagementSection.ChatAgent,
		AICustomizationManagementSection.Terminal,
		AICustomizationManagementSection.Memory,
		AICustomizationManagementSection.Updates,
		AICustomizationManagementSection.Accessibility,
		AICustomizationManagementSection.Keyboard,
		AICustomizationManagementSection.Wellbeing,
		AICustomizationManagementSection.Import,
		AICustomizationManagementSection.Mobile,
		// Account: everything that belongs to the PiCode account, Pro included.
		AICustomizationManagementSection.Account,
		AICustomizationManagementSection.CloudSync,
		AICustomizationManagementSection.Privacy,
		// Agent: pi itself and what it can use. The owner's instructions come first: the page people
		// look for when they want to tell PiCode how they like to work (docs/INSTRUCCIONES.md).
		// Status left (2026-12-24): its facts already live in Updates, Chat and agent, and Providers & Models.
		AICustomizationManagementSection.PersonalInstructions,
		// Providers and models together, right after the agent's own overview.
		AICustomizationManagementSection.ProvidersModels,
		AICustomizationManagementSection.Agents,
		// Gentle AI's own preferences, right after the agents it drives.
		AICustomizationManagementSection.Gentle,
		AICustomizationManagementSection.Skills,
		AICustomizationManagementSection.McpServers,
		AICustomizationManagementSection.Plugins,
		AICustomizationManagementSection.Tools,
		// How much of each plan is left.
		AICustomizationManagementSection.UsageLimits,
	];

	readonly isSessionsWindow = false;

	readonly welcomePageFeatures = {
		// The getting-started banner was removed from the Overview page; the flag
		// stays for the feature contract but no longer enables anything.
		showGettingStartedBanner: false,
	};

	readonly hasOverrideProjectRoot = constObservable(false);
	setOverrideProjectRoot(_root: URI): void { }
	clearOverrideProjectRoot(): void { }

	async commitFiles(_projectRoot: URI, _fileUris: URI[]): Promise<void> {
		// No-op in core VS Code.
	}

	async deleteFiles(_projectRoot: URI, _fileUris: URI[]): Promise<void> {
		// No-op in core VS Code.
	}

	async generateCustomization(type: PromptsType): Promise<void> {
		const commandIds: Partial<Record<PromptsType, string>> = {
			[PromptsType.agent]: GENERATE_AGENT_COMMAND_ID,
			[PromptsType.skill]: GENERATE_SKILL_COMMAND_ID,
			[PromptsType.instructions]: GENERATE_ON_DEMAND_INSTRUCTIONS_COMMAND_ID,
			[PromptsType.prompt]: GENERATE_PROMPT_COMMAND_ID,
			[PromptsType.hook]: GENERATE_HOOK_COMMAND_ID,
		};
		const commandId = commandIds[type];
		if (commandId) {
			await this.commandService.executeCommand(commandId);
		}
	}

	async getFilteredPromptSlashCommands(token: CancellationToken): Promise<readonly IChatPromptSlashCommand[]> {
		return this.promptsService.getPromptSlashCommands(token);
	}

	private static readonly _emptyIntegrations: ReadonlyMap<string, string> = new Map();

	getSkillUIIntegrations(): ReadonlyMap<string, string> {
		return AICustomizationWorkspaceService._emptyIntegrations;
	}
}

registerSingleton(IAICustomizationWorkspaceService, AICustomizationWorkspaceService, InstantiationType.Delayed);
