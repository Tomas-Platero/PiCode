/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import './media/picodeMcpSection.css';
import { $ } from '../../../../base/browser/dom.js';
import * as DOM from '../../../../base/browser/dom.js';
import { Button } from '../../../../base/browser/ui/button/button.js';
import { skeletonBlock } from './picodeSkeleton.js';
import { createServiceLogo, displayNameOf } from './picodeServiceLogo.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { Action } from '../../../../base/common/actions.js';
import { IContextMenuService } from '../../../../platform/contextview/browser/contextView.js';
import { Emitter } from '../../../../base/common/event.js';
import { disposableTimeout } from '../../../../base/common/async.js';
import { Disposable, DisposableStore, MutableDisposable } from '../../../../base/common/lifecycle.js';
import { localize } from '../../../../nls.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { defaultButtonStyles } from '../../../../platform/theme/browser/defaultStyles.js';
import { aiCustomizationManagementSectionRegistry, IAICustomizationManagementSectionContribution } from '../../chat/browser/aiCustomization/aiCustomizationManagementSectionRegistry.js';
import { AICustomizationManagementSection } from '../../chat/common/aiCustomizationWorkspaceService.js';
import { isConnectorWorking } from '../common/picodeStatusFacts.js';
import { PICODE_MCP_SERVERS_SETTING } from './picodeConfiguration.js';

/**
 * The person's own MCP servers, the part of the Connectors page below their apps.
 *
 * This is the one place pi's MCP servers are configured. The list reads the servers the
 * `picode.mcp.servers` store holds — name, where the server runs, its address or command —
 * and each row's state, which is not part of that store: pi holds it in its own profile. The
 * state comes from the same command the Status section reads (`picode.setup.status`), never
 * from the profile's files themselves — those belong to the connector, not to the core. It
 * tells three facts apart (`mcp-provider.ts`): `On` — pi will start it and can use it;
 * `Needs sign-in` — pi will start it but has no credential for it; `Off` — pi will not
 * start it. A state the connector could not read is shown as unknown, never as `On`.
 *
 * Every action hands over to the connector's existing commands, which are the form:
 * `picode.mcp.addServer`, `editServer`, `removeServer`, `toggleServer` and `signInServer`. No
 * form is written here, and a server's token is never shown.
 */

/** One server as the `picode.mcp.servers` store holds it. The token (`key`) is never shown. */
interface IMcpServerSettingRow {
	readonly name: string;
	readonly transport?: string;
	readonly target?: string;
	readonly args?: string;
}

/** One server's state, as the status command reports it. */
interface IMcpServerState {
	readonly on: boolean;
	/** Whether pi can use the server (`mcp-provider.ts`); left out when the row is off. */
	readonly signIn?: 'ok' | 'needed' | 'unknown';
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

/** One row of the table: the store's facts plus the state pi reports. */
interface IServerRow {
	readonly name: string;
	readonly transport?: string;
	readonly target?: string;
	readonly args?: string;
	/** `undefined` when pi's state could not be read; the row then shows no switch. */
	readonly on?: boolean;
	/** Whether pi can use the server; `needed` is the row that says "Needs sign-in". */
	readonly signIn?: 'ok' | 'needed' | 'unknown';
	/** `true` when the server asks for MCP's newest revision from the start. */
	readonly latestProtocol?: boolean;
	/** A server pi runs that the store does not spell out (added through the connector). */
	readonly undeclared?: boolean;
	/** Where the server comes from; the actions write the profile, so only its rows get them. */
	readonly origin?: 'profile' | 'project' | 'discovered';
}

export class PicodeMcpServersWidget extends Disposable {

	private readonly _onDidChange = this._register(new Emitter<void>());
	/** The list or a state changed: the page counts again. */
	readonly onDidChange = this._onDidChange.event;

	private readonly root: HTMLElement;
	private readonly count: HTMLElement;
	private readonly rowsContainer: HTMLElement;
	/** The agent has said which servers there are; until then, none on screen does not mean none. */
	private answered = false;
	private retries = 0;
	private readonly retry = this._register(new MutableDisposable());
	/** The buttons of the rows on screen; cleared and refilled on every render. */
	private readonly rowDisposables = this._register(new DisposableStore());
	/** Guards a slow status answer against a newer render. */
	private renderSequence = 0;
	/** What the page's search and filter leave: the words typed, and whether only the working ones show. */
	private query = '';
	private onlyWorking = false;
	/**
	 * What the last reading left on screen: the store's rows and pi's on/off state.
	 *
	 * Kept so a switch can repaint its row with what it just wrote instead of asking for the
	 * whole status again — that command reads git for the Project row, which is nothing this
	 * page draws and seconds this page waits.
	 */
	private declared: readonly IMcpServerSettingRow[] = [];
	private states = new Map<string, IMcpServerState>();

	get element(): HTMLElement {
		return this.root;
	}

	constructor(
		container: HTMLElement,
		@ICommandService private readonly commandService: ICommandService,
		@IConfigurationService private readonly configurationService: IConfigurationService,
		@IContextMenuService private readonly contextMenuService: IContextMenuService,
	) {
		super();

		this.root = DOM.append(container, $('.picode-mcp-section'));

		const heading = DOM.append(this.root, $('h2.picode-connectors-section'));
		heading.textContent = localize('picodeSyncPartMcp', "MCP servers");
		this.count = DOM.append(heading, $('span.count'));

		const intro = DOM.append(this.root, $('.picode-mcp-intro'));
		DOM.append(intro, $('p')).textContent = localize('picode.connectors.serversHint', "Servers you add yourself, with their address or command. PiCode uses them on its own when a task needs them.");
		const addButton = this._register(new Button(intro, { ...defaultButtonStyles, secondary: true, supportIcons: true }));
		addButton.label = `$(${Codicon.add.id}) ${localize('picodeMcpSectionAdd', "Add MCP Server")}`;
		addButton.setTitle(localize('picodeMcpSectionAddTooltip', "Connect an MCP server to PiCode"));
		this._register(addButton.onDidClick(() => { void this.runCommand(ADD_SERVER_COMMAND); }));

		this.rowsContainer = DOM.append(this.root, $('.picode-mcp-rows'));

		// Added, imported or changed anywhere else while the page is open.
		this._register(this.configurationService.onDidChangeConfiguration(e => {
			if (e.affectsConfiguration(PICODE_MCP_SERVERS_SETTING)) {
				void this.refresh();
			}
		}));
		this.declared = this.readDeclared();
		this.render();
	}

	/** Whether the list is still on its way. */
	get loading(): boolean {
		return !this.answered && this.retries < 4;
	}

	/** How many servers there are, how many are working, and how many the page shows now. */
	get counts(): { readonly total: number; readonly working: number; readonly shown: number } {
		const rows = this.rows();
		return { total: rows.length, working: rows.filter(isConnectorWorking).length, shown: this.shown(rows).length };
	}

	/** Applies the page's search and filter. */
	filter(query: string, onlyWorking: boolean): void {
		if (query !== this.query || onlyWorking !== this.onlyWorking) {
			this.query = query;
			this.onlyWorking = onlyWorking;
			this.render();
		}
	}

	private readDeclared(): readonly IMcpServerSettingRow[] {
		const stored = this.configurationService.getValue<readonly IMcpServerSettingRow[]>(PICODE_MCP_SERVERS_SETTING);
		return Array.isArray(stored) ? stored : [];
	}

	async refresh(): Promise<void> {
		const sequence = ++this.renderSequence;

		const declared = this.readDeclared();

		// The on/off state is pi's, not the store's: the same command the Status section
		// reads answers it. Without it the rows still list, but show no switch.
		const states = new Map<string, IMcpServerState>();
		try {
			const data = await this.commandService.executeCommand<IStatusDataSlice>(STATUS_DATA_COMMAND);
			this.answered ||= data !== undefined;
			for (const server of data?.mcpServers ?? []) {
				// An app has its own card above.
				if (server.origin === 'app') {
					continue;
				}
				states.set(server.name, { on: server.on, signIn: server.signIn, origin: server.origin, ...(server.internal === true ? { internal: true } : {}), ...(server.latestProtocol === true ? { latestProtocol: true } : {}) });
			}
		} catch {
			// The connector is not answering; the rows stay honest about not knowing.
		}

		if (sequence !== this.renderSequence || this._store.isDisposed) {
			return;
		}
		this.declared = declared;
		this.states = states;
		// Usually the agent is still starting: look again a few times.
		if (!this.answered && this.retries++ < 3) {
			this.retry.value = disposableTimeout(() => void this.refresh(), 5000);
		}
		this.render();
		this._onDidChange.fire();
	}

	private rows(): IServerRow[] {
		const { declared, states } = this;
		const rows: IServerRow[] = declared
			.filter(row => states.get(row.name)?.internal !== true)
			.map(row => ({
				name: row.name,
				transport: row.transport,
				target: row.target,
				args: row.args,
				on: states.get(row.name)?.on,
				signIn: states.get(row.name)?.signIn,
				latestProtocol: states.get(row.name)?.latestProtocol,
				origin: 'profile',
			}));
		for (const [name, state] of states) {
			if (!declared.some(row => row.name === name)) {
				// A server this product declares for itself is not the owner's to see or manage here.
				if (state.internal === true) {
					continue;
				}
				rows.push({ name, on: state.on, signIn: state.signIn, latestProtocol: state.latestProtocol, undeclared: true, origin: state.origin === 'app' ? undefined : state.origin });
			}
		}

		return rows;
	}

	private shown(rows: readonly IServerRow[]): readonly IServerRow[] {
		const query = this.query.trim().toLowerCase();
		return rows
			.filter(row => !this.onlyWorking || isConnectorWorking(row))
			.filter(row => `${displayNameOf(row.name)} ${row.name} ${row.target ?? ''} mcp`.toLowerCase().includes(query));
	}

	private render(): void {
		this.rowDisposables.clear();
		DOM.clearNode(this.rowsContainer);
		const rows = this.shown(this.rows());
		this.count.textContent = this.loading ? '' : String(rows.length);
		if (this.loading && rows.length === 0) {
			for (let index = 0; index < 3; index++) {
				skeletonBlock(this.rowsContainer, '50px');
			}
		}
		for (const row of rows) {
			this.rowsContainer.appendChild(this.renderRow(row));
		}
	}

	/**
	 * One server, as a card.
	 *
	 * Left: what it is (a mark, its name in bold, and where it runs). Middle: its state as a
	 * badge. Right: **one** action — the sign-in when it needs one, otherwise the switch — and the
	 * rest behind a three-dot menu. The five buttons that sat here made every row a control panel,
	 * and the one thing the owner came to do was the hardest to find.
	 */
	private renderRow(row: IServerRow): HTMLElement {
		const card = $('.picode-mcp-card');
		card.classList.toggle('off', row.on === false);

		const main = DOM.append(card, $('.picode-mcp-card-main'));
		const mark = DOM.append(main, $('.picode-mcp-card-mark'));
		mark.appendChild(createServiceLogo(row.name));

		const text = DOM.append(main, $('.picode-mcp-card-text'));
		const name = DOM.append(text, $('.picode-mcp-card-name'));
		name.textContent = displayNameOf(row.name);

		const subtitleParts: string[] = [];
		if (row.origin === 'project') {
			subtitleParts.push(localize('picodeMcpSectionProject', "Project"));
		} else if (row.origin === 'discovered') {
			subtitleParts.push(localize('picodeMcpSectionDiscovered', "Discovered"));
		} else if (!row.undeclared && row.transport !== undefined) {
			subtitleParts.push(row.transport === 'http'
				? localize('picodeMcpSectionRemote', "Remote")
				: localize('picodeMcpSectionLocal', "Local"));
		}
		if (row.latestProtocol === true) {
			subtitleParts.push(localize('picodeMcpSectionLatestProtocol', "Newest MCP"));
		}
		if (row.target !== undefined) {
			subtitleParts.push(row.args ? `${row.target} ${row.args}` : row.target);
		}
		const subtitle = DOM.append(text, $('.picode-mcp-card-sub'));
		subtitle.textContent = subtitleParts.join(' · ');
		subtitle.title = row.origin === 'project'
			? localize('picodeMcpSectionProjectTooltip', 'This server comes with the project. Change it in the project\'s files, not here.')
			: row.origin === 'discovered'
				? localize('picodeMcpSectionDiscoveredTooltip', 'An extension or package added this server while the chat runs, so it can\'t be changed or removed here.')
				: subtitle.textContent;

		// The badge says one of three things, and nothing else.
		const badges = DOM.append(card, $('.picode-mcp-card-badges'));
		const badge = DOM.append(badges, $('.picode-mcp-badge'));
		if (row.on === undefined) {
			badge.classList.add('muted');
			badge.textContent = localize('picodeMcpSectionUnknown', "Unknown");
			badge.title = localize('picodeMcpSectionUnknownTooltip', 'PiCode couldn\'t check this server.');
		} else if (!row.on) {
			badge.classList.add('muted');
			badge.textContent = localize('picodeMcpSectionBadgeDisabled', "Disabled");
		} else if (row.signIn === 'needed') {
			badge.classList.add('warn');
			badge.textContent = localize('picodeMcpSectionBadgeSignIn', 'Needs sign-in');
			badge.title = localize('picodeMcpSectionNeedsSignInTooltip', 'Sign in so PiCode can use this server. A browser window opens, and the sign-in stays in PiCode.');
		} else if (row.signIn === 'unknown') {
			badge.classList.add('muted');
			badge.textContent = localize('picodeMcpSectionBadgeUnknownSignIn', "Active · sign-in unknown");
			badge.title = localize('picodeMcpSectionSignInUnknownTooltip', 'PiCode couldn\'t tell whether it can sign in to this server.');
		} else {
			badge.classList.add('ok');
			badge.textContent = localize('picodeMcpSectionBadgeActive', "Active");
		}

		// A row the profile does not own has nothing here to act on: the project's file is edited
		// in the project, and a discovered server has no entry anywhere.
		if (row.origin === 'project' || row.origin === 'discovered') {
			return card;
		}

		const actions = DOM.append(card, $('.picode-mcp-card-actions'));
		const disposables = this.rowDisposables;

		// One primary action per card: fix the sign-in if that is what is missing, otherwise the
		// switch. Everything else is behind the menu.
		if (row.on !== false && row.signIn === 'needed') {
			const signInButton = disposables.add(new Button(actions, defaultButtonStyles));
			signInButton.label = localize('picodeMcpSectionSignIn', "Sign in");
			signInButton.setTitle(localize('picodeMcpSectionSignInTooltip', 'Sign in to this server. A browser window opens, and the sign-in stays in PiCode.'));
			disposables.add(signInButton.onDidClick(() => { void this.runCommand(SIGN_IN_SERVER_COMMAND, row.name); }));
		} else if (row.on !== undefined) {
			const toggle = DOM.append(actions, $('label.picode-mcp-switch'));
			toggle.title = row.on
				? localize('picodeMcpSectionDisableTooltip', "PiCode stops starting this server. It stays in the list.")
				: localize('picodeMcpSectionEnableTooltip', "PiCode starts this server again.");
			const input = DOM.append(toggle, $('input')) as HTMLInputElement;
			input.type = 'checkbox';
			input.checked = row.on;
			disposables.add(DOM.addDisposableListener(input, 'change', () => { void this.runCommand(TOGGLE_SERVER_COMMAND, row.name); }));
			DOM.append(toggle, $('span.picode-mcp-switch-track'));
		}

		const menu = disposables.add(new Button(actions, { ...defaultButtonStyles, secondary: true, supportIcons: true }));
		menu.label = `$(${Codicon.kebabVertical.id})`;
		menu.setTitle(localize('picodeMcpSectionMore', "More actions"));
		disposables.add(menu.onDidClick(() => {
			const rect = menu.element.getBoundingClientRect();
			this.contextMenuService.showContextMenu({
				getAnchor: () => ({ x: rect.left, y: rect.bottom }),
				getActions: () => {
					const entries: Action[] = [
						new Action('picode.mcp.edit', localize('picodeMcpSectionEdit', "Edit configuration"), undefined, true, () => this.runCommand(EDIT_SERVER_COMMAND, row.name)),
					];
					if (row.on !== undefined) {
						entries.push(new Action(
							'picode.mcp.toggle',
							row.on ? localize('picodeMcpSectionDisable', "Disable server") : localize('picodeMcpSectionEnable', "Enable server"),
							undefined, true,
							() => this.runCommand(TOGGLE_SERVER_COMMAND, row.name),
						));
					}
					const protocol = new Action('picode.mcp.protocol', localize('picodeMcpSectionUseLatest', "Use the newest MCP version"), undefined, true, () => this.runCommand(MCP_PROTOCOL_COMMAND, row.name));
					protocol.checked = row.latestProtocol === true;
					protocol.tooltip = localize('picodeMcpSectionUseLatestTooltip', "Some newer servers only speak the latest version. PiCode already switches on its own; turn this on only if a server asks for it.");
					entries.push(protocol);
					entries.push(new Action('picode.mcp.remove', localize('picodeMcpSectionRemove', "Remove server"), undefined, true, () => this.runCommand(REMOVE_SERVER_COMMAND, row.name)));
					return entries;
				},
			});
		}));

		return card;
	}

	/** Runs one of the connector's commands — the form — and repaints what it changed. */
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
		// The switch answers with the state it just wrote, so the row moves now. Going through
		// `refresh` instead would ask for the whole status — git for the Project row — before
		// anything on this page changed.
		if (switched !== undefined) {
			// A flip changes only the switch; the sign-in fact stays what the last reading said.
			this.states.set(switched.name, { ...this.states.get(switched.name), on: switched.on });
			this.render();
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
