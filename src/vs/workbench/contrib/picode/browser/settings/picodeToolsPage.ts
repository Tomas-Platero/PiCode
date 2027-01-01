/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Codicon } from '../../../../../base/common/codicons.js';
import { onUnexpectedError } from '../../../../../base/common/errors.js';
import { localize } from '../../../../../nls.js';
import { ConfigurationTarget, IConfigurationService } from '../../../../../platform/configuration/common/configuration.js';
import { websiteName } from '../../../../../platform/browserView/common/browserSignedInSites.js';
import { IBrowserViewWorkbenchService } from '../../../browserView/common/browserView.js';
import { aiCustomizationManagementSectionRegistry } from '../../../chat/browser/aiCustomization/aiCustomizationManagementSectionRegistry.js';
import { AICustomizationManagementSection } from '../../../chat/common/aiCustomizationWorkspaceService.js';
import { toolEnabled, toolsAfterToggle } from './picodeSettingsData.js';
import { PicodeSettingsPage } from './picodeSettingsRows.js';

/** The setting that keeps tools off (declared in `picodeConfiguration.ts`, which loads this page). */
export const PICODE_DISABLED_TOOLS_SETTING = 'picode.pi.disabledTools';

/** pi's own tools, by the names `picode.pi.disabledTools` takes. */
export const PI_TOOLS = [
	{ name: 'read', icon: Codicon.eye, label: () => localize('picodeToolRead', "Read files"), description: () => localize('picodeToolReadDesc', "Open and read any file in the project.") },
	{ name: 'grep', icon: Codicon.search, label: () => localize('picodeToolGrep', "Search"), description: () => localize('picodeToolGrepDesc', "Look for text across the project.") },
	{ name: 'edit', icon: Codicon.edit, label: () => localize('picodeToolEdit', "Edit files"), description: () => localize('picodeToolEditDesc', "Change parts of a file.") },
	{ name: 'write', icon: Codicon.newFile, label: () => localize('picodeToolWrite', "Write files"), description: () => localize('picodeToolWriteDesc', "Create files or replace them whole.") },
	{ name: 'bash', icon: Codicon.terminal, label: () => localize('picodeToolBash', "Run commands"), description: () => localize('picodeToolBashDesc', "Run commands in a terminal: builds, tests, git.") },
	{ name: 'background', icon: Codicon.tasklist, label: () => localize('picodeToolBackground', "Background jobs"), description: () => localize('picodeToolBackgroundDesc', "Start long commands and keep working while they run.") },
] as const;

aiCustomizationManagementSectionRegistry.register({
	id: AICustomizationManagementSection.Tools,
	label: localize('picodeToolsLabel', "Tools"),
	icon: Codicon.tools,
	description: localize('picodeSetToolsPageDesc', "Choose which tools PiCode can use. Changes apply to the next message."),
	keywords: [...PI_TOOLS.map(tool => tool.name), localize('picodeSignedInSites', "Websites you signed in to")],
	supportsHarness: () => true,
	create: (instantiationService, container) => instantiationService.invokeFunction(accessor => {
		const configurationService = accessor.get(IConfigurationService);
		const page = instantiationService.createInstance(PicodeSettingsPage, container, localize('picodeToolsLabel', "Tools"), localize('picodeSetToolsPageDesc', "Choose which tools PiCode can use. Changes apply to the next message."));
		const disabled = () => configurationService.getValue<string[]>(PICODE_DISABLED_TOOLS_SETTING);
		for (const tool of PI_TOOLS) {
			page.customSwitchRow(
				{ name: tool.label(), description: tool.description(), icon: tool.icon, keywords: tool.name },
				() => toolEnabled(disabled(), tool.name),
				async (on, saved) => {
					await configurationService.updateValue(PICODE_DISABLED_TOOLS_SETTING, toolsAfterToggle(disabled(), tool.name, on), ConfigurationTarget.USER);
					page.markSaved(saved);
				},
				[PICODE_DISABLED_TOOLS_SETTING],
			);
		}
		addSignedInSites(page, accessor.get(IBrowserViewWorkbenchService));
		return page;
	}),
});

/** The websites the person signed in to in a private tab, which PiCode can use from then on. */
function addSignedInSites(page: PicodeSettingsPage, browserService: IBrowserViewWorkbenchService): void {
	const signIns = browserService.privateSignIn;
	if (!signIns) {
		return;
	}
	page.group(localize('picodeSignedInSites', "Websites you signed in to"));
	const list = page.block('picode-set-signed-in');
	let latest = 0;
	const refresh = async () => {
		const request = ++latest;
		const sites = await signIns.getSignedInSites();
		if (request !== latest) {
			return;
		}
		list.replaceChildren();
		page.within(list, () => {
			if (sites.length === 0) {
				page.row({ icon: Codicon.lock, name: localize('picodeSignedInSitesNone', "None yet"), description: localize('picodeSignedInSitesNoneDesc', "When PiCode needs you to sign in to a website, you do it in a private tab that it can't see. The website then shows here.") });
			}
			for (const site of sites) {
				page.buttonRow({
					icon: Codicon.globe,
					name: websiteName(site.origin),
					description: site.kept
						? localize('picodeSignedInSiteKept', "PiCode can use your account there until you sign out.")
						: localize('picodeSignedInSiteChat', "PiCode can use your account there from that chat, until you close PiCode."),
				}, localize('picodeSignedInSiteSignOut', "Sign out"), () => signIns.signOut(site.origin).catch(onUnexpectedError));
			}
		});
	};
	page.track(signIns.onDidChangeSignedInSites(() => void refresh().catch(onUnexpectedError)));
	void refresh().catch(onUnexpectedError);
}
