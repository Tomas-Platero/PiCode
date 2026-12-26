/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { disposableTimeout, RunOnceScheduler } from '../../../../base/common/async.js';
import { onUnexpectedError } from '../../../../base/common/errors.js';
import { Disposable, MutableDisposable } from '../../../../base/common/lifecycle.js';
import { autorun } from '../../../../base/common/observable.js';
import { dirname, isEqual, joinPath } from '../../../../base/common/resources.js';
import { URI } from '../../../../base/common/uri.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { IFileService } from '../../../../platform/files/common/files.js';
import { ILogService } from '../../../../platform/log/common/log.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { IPathService } from '../../../services/path/common/pathService.js';
import { isContributionEnabled } from '../../chat/common/enablement.js';
import { IAgentPlugin, IAgentPluginService } from '../../chat/common/plugins/agentPluginService.js';
import { IPicodeConnectorService } from '../browser/account/issues/picodeConnectorService.js';
import { buildAttachedIssue } from '../browser/account/issues/picodeIssuePrompt.js';
import { getConnectors } from '../browser/account/picodeConnectors.js';
import { IPicodeProEntitlement } from '../browser/account/picodeProEntitlement.js';
import { onDidReadPluginAccounts, personPlugins } from '../browser/picodePlugins.js';
import { displayNameOf } from '../browser/picodeServiceLogo.js';
import { appState, MobileConnector, mobileIssuesOf, scopeOfIssue, toolPrefixOf } from '../common/picodeMobileConnectors.js';
import { MobileBridgeState } from '../common/picodeMobileState.js';
import { MobileIssuesCall, mobileIssuesResult, mobileState, onMobileIssuesRequest, onMobileState, setMobileConnectors } from './picodeMobileIpc.js';

const ACCOUNTS_COMMAND = 'picode.plugins.accounts';
const RETRY_MS = 5_000;
const MAX_RETRIES = 6;

/**
 * PiCode's connectors on the phone: says which apps and issue trackers there are and how they
 * stand, and reads GitHub and Jira issues when the phone asks. Signing in, the tokens and the Pro
 * check stay here and on PiCode's server.
 *
 * Reading the sign-ins starts a process and asks each server, so it happens only when something
 * changed, never on a clock.
 */
export class PicodeMobileConnectors extends Disposable implements IWorkbenchContribution {
	static readonly ID = 'workbench.contrib.picodeMobileConnectors';

	private state: MobileBridgeState = { kind: 'off' };
	private accounts: Readonly<Record<string, string>> | undefined;
	private sent: string | undefined;
	private look = 0;
	private retries = 0;
	private readonly retry = this._register(new MutableDisposable());
	/** Look at the sign-ins again, then report. */
	private readonly refreshSoon = this._register(new RunOnceScheduler(() => void this.refresh(), 500));
	/** Report with the sign-ins already known. */
	private readonly reportSoon = this._register(new RunOnceScheduler(() => void this.report(), 200));

	constructor(
		@ICommandService private readonly commandService: ICommandService,
		@IConfigurationService private readonly configurationService: IConfigurationService,
		@IPathService private readonly pathService: IPathService,
		@IFileService private readonly fileService: IFileService,
		@ILogService private readonly logService: ILogService,
		@IAgentPluginService private readonly pluginService: IAgentPluginService,
		@IPicodeConnectorService private readonly connectorService: IPicodeConnectorService,
		@IPicodeProEntitlement private readonly entitlement: IPicodeProEntitlement,
	) {
		super();
		this._register(onMobileState(state => this.follow(state)));
		this._register(onMobileIssuesRequest(request => {
			this.answer(request.call).catch(error => {
				this.logService.warn('picode mobile: the issues could not be read', error);
				return { state: 'offline' };
			}).then(result => mobileIssuesResult(request.id, result));
		}));
		this._register(this.connectorService.onDidChange(() => this.reportSoon.schedule()));
		this._register(this.entitlement.onDidChange(() => this.reportSoon.schedule()));
		// The Connectors page has just read them (after a sign-in, for instance): no need to read them twice.
		this._register(onDidReadPluginAccounts(accounts => {
			this.look++;
			this.accounts = accounts;
			this.refreshSoon.cancel();
			this.reportSoon.schedule();
		}));
		this._register(autorun(reader => {
			for (const plugin of this.pluginService.plugins.read(reader)) {
				plugin.mcpServerDefinitions.read(reader);
				plugin.enablement.read(reader);
			}
			this.refreshSoon.schedule();
		}));
		mobileState().then(state => this.follow(state), onUnexpectedError);
	}

	private follow(state: MobileBridgeState): void {
		const started = state.kind === 'running' && this.state.kind !== 'running';
		this.state = state;
		if (started) {
			this.sent = undefined;
			this.retries = 0;
			this.refreshSoon.schedule();
		}
	}

	/** Reads how every app stands, then reports. Only the last look counts. */
	private async refresh(): Promise<void> {
		if (this.state.kind !== 'running') {
			return;
		}
		const look = ++this.look;
		try {
			const plugins = await this.plugins();
			const read = plugins.length > 0 ? await this.commandService.executeCommand<Record<string, string>>(ACCOUNTS_COMMAND) ?? {} : {};
			if (look !== this.look) {
				return;
			}
			this.accounts = { ...Object.fromEntries(plugins.map(plugin => [plugin.label, 'none'])), ...read };
			this.retries = 0;
			this.reportSoon.schedule();
		} catch (error) {
			// Usually the agent is still starting: look again a few times.
			this.logService.trace('picode mobile: the sign-ins could not be read yet', error);
			if (look === this.look && this.retries++ < MAX_RETRIES) {
				this.retry.value = disposableTimeout(() => void this.refresh(), RETRY_MS);
			}
		}
	}

	private plugins(): Promise<IAgentPlugin[]> {
		return personPlugins(this.pluginService.plugins.get(), this.configurationService, this.pathService);
	}

	private async report(): Promise<void> {
		const accounts = this.accounts;
		if (this.state.kind !== 'running' || accounts === undefined) {
			return;
		}
		const plugins = await this.plugins();
		if (plugins.some(plugin => accounts[plugin.label] === undefined)) {
			// An app installed a moment ago: say nothing about it until its sign-in is known.
			this.refreshSoon.schedule();
			return;
		}
		const items: MobileConnector[] = plugins.map(plugin => ({
			id: plugin.label,
			name: displayNameOf(plugin.label),
			kind: 'app',
			state: appState(isContributionEnabled(plugin.enablement.get()), accounts[plugin.label]),
			brand: plugin.label,
			toolPrefixes: plugin.mcpServerDefinitions.get().map(server => toolPrefixOf(server.name)),
		}));
		for (const connector of getConnectors()) {
			if (connector.issues) {
				const connected = this.entitlement.isPro && this.connectorService.isConnected(connector.issues);
				items.push({
					id: connector.issues === 'github' ? 'github' : 'jira',
					name: connector.label,
					kind: 'issues',
					state: !this.connectorService.isAvailable(connector.issues) ? 'unavailable' : connected ? 'connected' : 'signedOut',
					brand: connector.serviceId,
				});
			}
		}
		const snapshot = { available: true, items: items.sort((a, b) => a.name.localeCompare(b.name)) };
		const serialized = JSON.stringify(snapshot);
		if (serialized !== this.sent && await setMobileConnectors(snapshot)) {
			this.sent = serialized;
		}
	}

	private async answer(call: MobileIssuesCall): Promise<unknown> {
		if (call.kind === 'texts') {
			const texts: string[] = [];
			for (const { source, key } of call.issues) {
				const { state, issues } = await this.connectorService.listIssues(source, scopeOfIssue(source, key));
				const issue = state === 'ok' ? issues.find(candidate => candidate.key === key) : undefined;
				if (issue === undefined) {
					return { state: state === 'ok' ? 'notVisible' : state };
				}
				texts.push(buildAttachedIssue(issue));
			}
			return { state: 'ok', texts };
		}
		let repo: string | undefined;
		if (call.source === 'github' && call.cwd !== undefined && this.connectorService.isConnected('github')) {
			repo = await this.repositoryOf(URI.file(call.cwd));
			if (repo === undefined) {
				return { state: 'noRepository', stale: false, items: [] };
			}
		}
		const { state, stale, issues } = await this.connectorService.listIssues(call.source, repo === undefined ? {} : { repo });
		return { state, stale, items: mobileIssuesOf(issues) };
	}

	/** The GitHub repository a folder is part of. The nearest repository decides, on GitHub or not. */
	private async repositoryOf(folder: URI): Promise<string | undefined> {
		for (let current = folder; ; current = dirname(current)) {
			if (await this.fileService.exists(joinPath(current, '.git'))) {
				return (await this.connectorService.githubRepoOf(current))?.toLowerCase();
			}
			if (isEqual(current, dirname(current))) {
				return undefined;
			}
		}
	}
}

registerWorkbenchContribution2(PicodeMobileConnectors.ID, PicodeMobileConnectors, WorkbenchPhase.AfterRestored);
