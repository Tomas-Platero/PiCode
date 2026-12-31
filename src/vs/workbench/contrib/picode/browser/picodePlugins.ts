/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Emitter } from '../../../../base/common/event.js';
import { isLinux } from '../../../../base/common/platform.js';
import { dirname } from '../../../../base/common/resources.js';
import { CommandsRegistry } from '../../../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { IPathService } from '../../../services/path/common/pathService.js';
import { ChatConfiguration } from '../../chat/common/constants.js';
import { isContributionEnabled } from '../../chat/common/enablement.js';
import { getCanonicalPluginCommandId, IAgentPlugin, IAgentPluginService } from '../../chat/common/plugins/agentPluginService.js';
import { parseMarketplaceReference } from '../../chat/common/plugins/marketplaceReference.js';
import { IMarketplacePlugin, PluginSourceKind } from '../../chat/common/plugins/pluginMarketplaceService.js';
import { isInstalledByPerson, serverWithCwd } from '../common/picodePluginsData.js';

/** PiCode's own list of apps. A person's own `chat.plugins.marketplaces` replaces it. */
export const MAIN_LIST = 'Tomas-Platero/picode-plugin';

/** The Connectors page has just read the sign-ins: how each installed plugin stands, by name. */
export const pluginAccountsRead = new Emitter<Readonly<Record<string, string>>>();
export const onDidReadPluginAccounts = pluginAccountsRead.event;

export function isMainList(plugin: IMarketplacePlugin): boolean {
	return plugin.marketplaceReference.canonicalId === parseMarketplaceReference(MAIN_LIST)?.canonicalId;
}

/**
 * A plugin whose files are in PiCode's own list. An entry of that list pointing at another
 * repository is not one: it is asked about and gets nothing of PiCode's.
 */
export function isOfficial(plugin: IMarketplacePlugin | undefined): boolean {
	return plugin !== undefined && isMainList(plugin) && plugin.sourceDescriptor.kind === PluginSourceKind.RelativePath;
}

/**
 * The plugins the person installed: the ones the agent gets (docs/PLUGINS.md). One per name, so the
 * page, the sign-in and the agent always mean the same one: a turned-on plugin first, then an official one.
 */
export async function personPlugins(plugins: readonly IAgentPlugin[], configurationService: IConfigurationService, pathService: IPathService): Promise<IAgentPlugin[]> {
	const locations = configurationService.getValue<Record<string, boolean>>(ChatConfiguration.PluginLocations) ?? {};
	const home = (await pathService.userHome({ preferLocal: true })).fsPath;
	const rank = (plugin: IAgentPlugin) => (isContributionEnabled(plugin.enablement.get()) ? 2 : 0) + (isOfficial(plugin.fromMarketplace) ? 1 : 0);
	const names = new Set<string>();
	return plugins
		.filter(plugin => isInstalledByPerson(plugin.uri.fsPath, plugin.fromMarketplace !== undefined, locations, home, !isLinux))
		.sort((a, b) => rank(b) - rank(a))
		.filter(plugin => !names.has(plugin.label) && !!names.add(plugin.label));
}

// The connector asks for this before it builds the agent's session; `all` includes the turned-off ones,
// whose sign-ins still have to be found.
CommandsRegistry.registerCommand('picode.plugins.list', async (accessor, all?: boolean) => {
	const plugins = await personPlugins(accessor.get(IAgentPluginService).plugins.get(), accessor.get(IConfigurationService), accessor.get(IPathService));
	return plugins
		.filter(plugin => all || isContributionEnabled(plugin.enablement.get()))
		.map(plugin => ({
			name: plugin.label,
			enabled: isContributionEnabled(plugin.enablement.get()),
			official: isOfficial(plugin.fromMarketplace),
			skills: plugin.skills.get().map(skill => ({
				folder: dirname(skill.uri).fsPath,
				name: skill.name,
				command: getCanonicalPluginCommandId(plugin, skill.name),
			})),
			mcpServers: plugin.mcpServerDefinitions.get().map(server => ({
				name: server.name,
				configuration: serverWithCwd(server.configuration, server.defaultCwd?.fsPath),
			})),
		}));
});
