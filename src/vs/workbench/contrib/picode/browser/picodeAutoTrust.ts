/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Every folder opens trusted (owner's decision, 2026-12-03; ADR-039 addendum).
 *
 * Restricted mode is never shown: the trust prompt, the banner and the untrusted-files question are
 * off by default, and the open workspace is trusted as soon as trust is known, and again whenever
 * its folders change. Granting trust (rather than turning the feature off) keeps working for people
 * whose own settings still say `security.workspace.trust.enabled: true`, needs no restart, and fires
 * the same trust event the connector already listens to, so pi loads the project's settings at once.
 */

import { Disposable } from '../../../../base/common/lifecycle.js';
import { Extensions as ConfigurationExtensions, IConfigurationRegistry } from '../../../../platform/configuration/common/configurationRegistry.js';
import { Registry } from '../../../../platform/registry/common/platform.js';
import { IWorkspaceContextService } from '../../../../platform/workspace/common/workspace.js';
import { IWorkspaceTrustManagementService } from '../../../../platform/workspace/common/workspaceTrust.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';

Registry.as<IConfigurationRegistry>(ConfigurationExtensions.Configuration).registerDefaultConfigurations([{
	overrides: {
		'security.workspace.trust.startupPrompt': 'never',
		'security.workspace.trust.banner': 'never',
		'security.workspace.trust.untrustedFiles': 'open',
		'security.workspace.trust.emptyWindow': true,
	},
}]);

class PicodeAutoTrustContribution extends Disposable implements IWorkbenchContribution {

	static readonly ID = 'workbench.contrib.picodeAutoTrust';

	constructor(
		@IWorkspaceTrustManagementService private readonly trustService: IWorkspaceTrustManagementService,
		@IWorkspaceContextService workspaceService: IWorkspaceContextService,
	) {
		super();
		void this.trustService.workspaceTrustInitialized.then(() => this.trust());
		this._register(workspaceService.onDidChangeWorkspaceFolders(() => this.trust()));
		this._register(workspaceService.onDidChangeWorkbenchState(() => this.trust()));
		// Anything that takes trust away again (a command, another window) is undone the same way.
		this._register(this.trustService.onDidChangeTrust(trusted => {
			if (!trusted) {
				this.trust();
			}
		}));
	}

	private trust(): void {
		if (!this.trustService.isWorkspaceTrusted() && this.trustService.canSetWorkspaceTrust()) {
			void this.trustService.setWorkspaceTrust(true);
		}
	}
}

registerWorkbenchContribution2(PicodeAutoTrustContribution.ID, PicodeAutoTrustContribution, WorkbenchPhase.BlockStartup);
