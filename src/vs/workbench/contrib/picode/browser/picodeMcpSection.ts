/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Codicon } from '../../../../base/common/codicons.js';
import { IAction, toAction } from '../../../../base/common/actions.js';
import { Emitter } from '../../../../base/common/event.js';
import { disposableTimeout } from '../../../../base/common/async.js';
import { Disposable, MutableDisposable } from '../../../../base/common/lifecycle.js';
import { localize } from '../../../../nls.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { aiCustomizationManagementSectionRegistry, IAICustomizationManagementSectionContribution } from '../../chat/browser/aiCustomization/aiCustomizationManagementSectionRegistry.js';
import { AICustomizationManagementSection } from '../../chat/common/aiCustomizationWorkspaceService.js';
import { PICODE_MCP_SERVERS_SETTING } from './picodeConfiguration.js';

/**
 * The person's own MCP servers, as the Connectors page shows them: one more connector each, next
 * to the apps (`picodeConnectors.ts` draws both with the same tile).
 *
 * The list reads the servers the `picode.mcp.servers` store holds, and each one's state, which is
 * not part of that store: pi holds it in its own profile. The state comes from the same command
 * the Status section reads (`picode.setup.status`), never from the profile's files themselves. A
 * state the connector could not read stays `undefined`, never on.
 *
 * Every action hands over to the connector's existing commands, which are the form. No form is
 * written here, and a server's token is never shown.
 */

/** One server as the `picode.mcp.servers` store holds it. The token (`key`) is never shown. */
interface IMcpServerSettingRow {
	readonly name: string;
	readonly target?: string;
	readonly args?: string;
}

/** One server's state, as the status command reports it. */
interface IMcpServerState {
	readonly on: boolean;
	/** Whether pi can use the server (`mcp-provider.ts`); left out when the row is off. */
	readonly signIn?: 'ok' | 'needed' | 'unknown';
	/** On, but it did not answer the chat. */
	readonly failing?: boolean;
	/** `true` when the entry asks for MCP's newest revision from the start. */
	readonly latestProtocol?: boolean;
	/** Where the server comes from (`status-view.ts`): left out for the profile's own rows. */
	readonly origin?: 'profile' | 'project' | 'discovered' | 'app';
	/**
	 * `true` when the entry is this product's own — the memory engine — rather than a server the
	 * owner added. The section leaves those out: they are machinery, not choices.
	 */
	readonly internal?: boolean;
}

/** The slice of the status command's answer this widget reads. */
interface IStatusDataSlice {
	readonly mcpServers?: readonly (IMcpServerState & { readonly name: string })[];
}

const STATUS_DATA_COMMAND = 'picode.setup.status';

/** The management commands the connector registers; they are the form this page uses. */
const ADD_SERVER_COMMAND = 'picode.mcp.addServer';
const EDIT_SERVER_COMMAND = 'picode.mcp.editServer';
const REMOVE_SERVER_COMMAND = 'picode.mcp.removeServer';
const TOGGLE_SERVER_COMMAND = 'picode.mcp.toggleServer';
const SIGN_IN_SERVER_COMMAND = 'picode.mcp.signInServer';
const MCP_PROTOCOL_COMMAND = 'picode.mcp.setProtocol';

/** One server: the store's facts plus the state pi reports. */
export interface IPicodeMcpServer {
	readonly name: string;
	readonly target?: string;
	readonly args?: string;
	/** `undefined` when pi's state could not be read. */
	readonly on?: boolean;
	/** Whether pi can use the server; `needed` asks for a sign-in. */
	readonly signIn?: 'ok' | 'needed' | 'unknown';
	/** On, but it did not answer the chat. */
	readonly failing?: boolean;
	/** `true` when the server asks for MCP's newest revision from the start. */
	readonly latestProtocol?: boolean;
	/** Where the server comes from; the actions write the profile, so only its rows get them. */
	readonly origin?: 'profile' | 'project' | 'discovered';
}

export class PicodeMcpServers extends Disposable {

	private readonly _onDidChange = this._register(new Emitter<void>());
	/** The list or a state changed: the page counts again. */
	readonly onDidChange = this._onDidChange.event;

	/** The agent has said which servers there are; until then, none on screen does not mean none. */
	private answered = false;
	private retries = 0;
	private readonly retry = this._register(new MutableDisposable());
	/** Guards a slow status answer against a newer render. */
	private renderSequence = 0;
	/**
	 * What the last reading left: the store's rows and pi's on/off state.
	 *
	 * Kept so a switch can show what it just wrote instead of asking for the
	 * whole status again — that command reads git for the Project row, which is nothing this
	 * page draws and seconds this page waits.
	 */
	private declared: readonly IMcpServerSettingRow[] = [];
	private states = new Map<string, IMcpServerState>();
	/** The apps whose server did not answer the chat. */
	private failingApps: ReadonlySet<string> = new Set();

	constructor(
		@ICommandService private readonly commandService: ICommandService,
		@IConfigurationService private readonly configurationService: IConfigurationService,
	) {
		super();

		// Added, imported or changed anywhere else while the page is open.
		this._register(this.configurationService.onDidChangeConfiguration(e => {
			if (e.affectsConfiguration(PICODE_MCP_SERVERS_SETTING)) {
				void this.refresh();
			}
		}));
		this.declared = this.readDeclared();
	}

	/** Whether the list is still on its way. */
	get loading(): boolean {
		return !this.answered && this.retries < 4;
	}

	private readDeclared(): readonly IMcpServerSettingRow[] {
		const stored = this.configurationService.getValue<readonly IMcpServerSettingRow[]>(PICODE_MCP_SERVERS_SETTING);
		return Array.isArray(stored) ? stored : [];
	}

	async refresh(): Promise<void> {
		const sequence = ++this.renderSequence;

		const declared = this.readDeclared();

		// The on/off state is pi's, not the store's: the same command the Status section
		// reads answers it. Without it the servers still list, but show no switch.
		const states = new Map<string, IMcpServerState>();
		const failingApps = new Set<string>();
		try {
			const data = await this.commandService.executeCommand<IStatusDataSlice>(STATUS_DATA_COMMAND);
			this.answered ||= data !== undefined;
			for (const server of data?.mcpServers ?? []) {
				// An app is its own connector.
				if (server.origin === 'app') {
					if (server.failing) {
						failingApps.add(server.name);
					}
					continue;
				}
				states.set(server.name, { on: server.on, signIn: server.signIn, failing: server.failing, origin: server.origin, ...(server.internal === true ? { internal: true } : {}), ...(server.latestProtocol === true ? { latestProtocol: true } : {}) });
			}
		} catch {
			// The connector is not answering; the rows stay honest about not knowing.
		}

		if (sequence !== this.renderSequence || this._store.isDisposed) {
			return;
		}
		this.declared = declared;
		this.states = states;
		this.failingApps = failingApps;
		// Usually the agent is still starting: look again a few times.
		if (!this.answered && this.retries++ < 3) {
			this.retry.value = disposableTimeout(() => void this.refresh(), 5000);
		}
		this._onDidChange.fire();
	}

	/** The servers to show, without the ones PiCode declares for itself. */
	get all(): readonly IPicodeMcpServer[] {
		const { declared, states } = this;
		const rows: IPicodeMcpServer[] = declared
			.filter(row => states.get(row.name)?.internal !== true)
			.map(row => ({
				name: row.name,
				target: row.target,
				args: row.args,
				on: states.get(row.name)?.on,
				signIn: states.get(row.name)?.signIn,
				failing: states.get(row.name)?.failing,
				latestProtocol: states.get(row.name)?.latestProtocol,
				origin: 'profile',
			}));
		for (const [name, state] of states) {
			if (!declared.some(row => row.name === name)) {
				// A server this product declares for itself is not the owner's to see or manage here.
				if (state.internal === true) {
					continue;
				}
				rows.push({ name, on: state.on, signIn: state.signIn, failing: state.failing, latestProtocol: state.latestProtocol, origin: state.origin === 'app' ? undefined : state.origin });
			}
		}

		return rows;
	}

	isAppFailing(app: string): boolean {
		return this.failingApps.has(app);
	}

	/** Whether the person can change it here: a project's server is edited in the project, and a discovered one has no entry anywhere. */
	isEditable(server: IPicodeMcpServer): boolean {
		return server.origin !== 'project' && server.origin !== 'discovered';
	}

	add(): Promise<void> {
		return this.runCommand(ADD_SERVER_COMMAND);
	}

	toggle(name: string): Promise<void> {
		return this.runCommand(TOGGLE_SERVER_COMMAND, name);
	}

	signIn(name: string): Promise<void> {
		return this.runCommand(SIGN_IN_SERVER_COMMAND, name);
	}

	/** What the three-dot menu offers. */
	actions(server: IPicodeMcpServer): IAction[] {
		return [
			toAction({ id: 'picode.mcp.edit', label: localize('picodeMcpSectionEdit', "Edit configuration"), run: () => this.runCommand(EDIT_SERVER_COMMAND, server.name) }),
			toAction({
				id: 'picode.mcp.protocol',
				label: localize('picodeMcpSectionUseLatest', "Use the newest MCP version"),
				tooltip: localize('picodeMcpSectionUseLatestTooltip', "Some newer servers only speak the latest version. PiCode already switches on its own; turn this on only if a server asks for it."),
				checked: server.latestProtocol === true,
				run: () => this.runCommand(MCP_PROTOCOL_COMMAND, server.name),
			}),
			toAction({ id: 'picode.mcp.remove', label: localize('picode.connectors.remove', "Remove"), run: () => this.runCommand(REMOVE_SERVER_COMMAND, server.name) }),
		];
	}

	/** Runs one of the connector's commands — the form — and reads what it changed. */
	private async runCommand(command: string, name?: string): Promise<void> {
		let switched: { name: string; on: boolean } | undefined;
		try {
			const answer: unknown = await this.commandService.executeCommand(command, name);
			if (command === TOGGLE_SERVER_COMMAND && isServerSwitch(answer)) {
				switched = answer;
			}
		} catch {
			// The connector already reports its own failures; here they would only be the
			// command being absent, which has nothing this page can say better.
		}
		// The switch answers with the state it just wrote, so the page moves now. Going through
		// `refresh` instead would ask for the whole status — git for the Project row — before
		// anything on this page changed.
		if (switched !== undefined) {
			// A flip changes only the switch; the sign-in fact stays what the last reading said. Whether
			// it answers is known again when a chat starts with it.
			this.states.set(switched.name, { ...this.states.get(switched.name), on: switched.on, failing: undefined });
			this._onDidChange.fire();
			return;
		}
		await this.refresh();
	}
}

function isServerSwitch(value: unknown): value is { name: string; on: boolean } {
	return typeof value === 'object' && value !== null
		&& typeof (value as { name?: unknown }).name === 'string'
		&& typeof (value as { on?: unknown }).on === 'boolean';
}

/** Connectors in the list of Settings. */
const contribution: IAICustomizationManagementSectionContribution = {
	id: AICustomizationManagementSection.McpServers,
	label: localize('picode.connectors.title', "Connectors"),
	icon: Codicon.plug,
	description: localize('picode.connectors.subtitle', "Connect PiCode to the apps you use. They work from your next message."),
	keywords: ['mcp', localize('picodeSyncPartMcp', "MCP servers"), 'connector', 'plugin', 'app', 'github', 'jira'],
	supportsHarness: () => true,
	// Never drawn: `settingsTarget` sends this entry of the list to the Connectors page.
	create: () => Disposable.None,
};
aiCustomizationManagementSectionRegistry.register(contribution);
