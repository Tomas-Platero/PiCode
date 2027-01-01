/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Settings › Import: the setup's import, on any day.
 *
 * The import itself is the setup window's Import view (its own page, talking to the main process),
 * so this page tells what can come over from each place and opens that window.
 */

import '../media/picodeImportPage.css';
import * as DOM from '../../../../../base/browser/dom.js';
import { renderIcon } from '../../../../../base/browser/ui/iconLabel/iconLabels.js';
import { Codicon } from '../../../../../base/common/codicons.js';
import { ThemeIcon } from '../../../../../base/common/themables.js';
import { localize } from '../../../../../nls.js';
import { ICommandService } from '../../../../../platform/commands/common/commands.js';
import { aiCustomizationManagementSectionRegistry } from '../../../chat/browser/aiCustomization/aiCustomizationManagementSectionRegistry.js';
import { AICustomizationManagementSection } from '../../../chat/common/aiCustomizationWorkspaceService.js';
import { PicodeSettingsPage } from './picodeSettingsRows.js';

const $ = DOM.$;
const OPEN_IMPORT_COMMAND = 'picode.import.open';
// Passed as arguments: the build renames "VS Code" to "PiCode" in every message, and here it must stay.
const VSCODE = 'VS Code';
const VSCODIUM = 'VSCodium';
const CLAUDE = 'Claude Code';
const CODEX = 'Codex';
const CURSOR = 'Cursor';

interface IImportSource {
	readonly icon: ThemeIcon;
	readonly tone: string;
	readonly title: string;
	readonly lead: string;
	readonly items: readonly [ThemeIcon, string][];
}

aiCustomizationManagementSectionRegistry.register({
	id: AICustomizationManagementSection.Import,
	label: localize('picodeImportLabel', "Import"),
	icon: Codicon.cloudDownload,
	description: localize('picodeImportDesc', "Bring your things over from {0}, {1}, {2}, {3} or your terminal agent.", CLAUDE, CODEX, CURSOR, VSCODE),
	keywords: ['import', 'migrate', 'vs code', 'vscodium', 'pi', 'claude', 'codex', 'cursor', 'hermes', 'zed', 'opencode', 'gemini', 'windsurf', 'copilot', 'skills', 'agents', 'mcp', 'extensions', 'themes', 'keybindings', 'snippets', 'packages'],
	supportsHarness: () => true,
	create: (instantiationService, container) => instantiationService.invokeFunction(accessor => {
		const commandService = accessor.get(ICommandService);
		const page = instantiationService.createInstance(PicodeSettingsPage, container,
			localize('picodeImportLabel', "Import"),
			localize('picodeImportLead', 'Bring your setup from another app. You choose what comes over, and what you already have in PiCode stays as it is.'));

		const assistantItems: IImportSource['items'] = [
			[Codicon.sparkle, localize('picodeImportPiInstructions', "Your instructions")],
			[Codicon.lightbulb, localize('picodeImportPiSkills', "Skills and agents")],
			[Codicon.terminal, localize('picodeImportCommands', "Your commands")],
			[Codicon.mcp, localize('picodeImportPiMcp', "MCP servers")],
		];
		const assistant = (icon: ThemeIcon, tone: string, name: string, items = assistantItems): IImportSource => ({
			icon, tone, items,
			title: localize('picodeImportFrom', "From {0}", name),
			lead: localize('picodeImportFromAssistantLead', "What you have set up for all your projects."),
		});
		const sources: IImportSource[] = [
			assistant(Codicon.claude, 'claude', CLAUDE),
			assistant(Codicon.openai, 'codex', CODEX),
			// Cursor keeps the person's rules in its account, so there are none to bring.
			assistant(Codicon.cursor, 'cursor', CURSOR, assistantItems.slice(1)),
			{
				icon: Codicon.sparkle,
				tone: 'pi',
				title: localize('picodeImportFromPi', "From your terminal agent"),
				lead: localize('picodeImportFromPiLead', "The agent you use in the terminal."),
				items: [
					[Codicon.sparkle, localize('picodeImportPiInstructions', "Your instructions")],
					[Codicon.package, localize('picodeImportPiPackages', "Packages")],
					[Codicon.server, localize('picodeImportPiProviders', "Providers and models")],
					[Codicon.mcp, localize('picodeImportPiMcp', "MCP servers")],
					[Codicon.lightbulb, localize('picodeImportPiSkills', "Skills and agents")],
				],
			},
			{
				icon: Codicon.vscode,
				tone: 'vscode',
				title: localize('picodeImportFromVSCode', "From {0} or {1}", VSCODE, VSCODIUM),
				lead: localize('picodeImportFromVSCodeLead', "The editor you used before PiCode."),
				items: [
					[Codicon.extensions, localize('picodeImportCodeExtensions', "Extensions")],
					[Codicon.symbolColor, localize('picodeImportCodeThemes', "Themes")],
					[Codicon.settingsGear, localize('picodeImportCodeSettings', "Settings")],
					[Codicon.keyboard, localize('picodeImportCodeKeys', "Shortcuts and snippets")],
				],
			},
			{
				icon: Codicon.multipleWindows,
				tone: 'other',
				title: localize('picodeImportOther', "From other apps"),
				lead: localize('picodeImportOtherLead', "You'll see the ones you have on this computer."),
				items: [
					[Codicon.robot, 'Hermes'],
					[Codicon.edit, 'Zed'],
					[Codicon.terminal, 'OpenCode'],
					[Codicon.googleGemini, 'Gemini CLI'],
					[Codicon.edit, 'Windsurf'],
					[Codicon.copilot, 'GitHub Copilot'],
				],
			},
		];

		const grid = page.block('picode-import-grid');
		for (const source of sources) {
			const card = DOM.append(grid, $(`.picode-import-card.${source.tone}`));
			const head = DOM.append(card, $('.picode-import-card-head'));
			DOM.append(head, $('.picode-import-card-mark')).appendChild(renderIcon(source.icon));
			const text = DOM.append(head, $('.picode-import-card-text'));
			DOM.append(text, $('h3')).textContent = source.title;
			DOM.append(text, $('p')).textContent = source.lead;
			const list = DOM.append(card, $('ul.picode-import-card-items'));
			for (const [icon, label] of source.items) {
				const item = DOM.append(list, $('li'));
				item.appendChild(renderIcon(icon));
				DOM.append(item, $('span')).textContent = label;
			}
		}

		const foot = page.block('picode-import-foot');
		DOM.append(foot, $('p')).textContent = localize('picodeImportNote', "Sign-ins only come over if you tick them yourself.");
		page.button(foot, localize('picodeImportOpen', "Choose what to import…"), () => commandService.executeCommand(OPEN_IMPORT_COMMAND), { primary: true, icon: Codicon.arrowRight });

		return page;
	}),
});
