/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * What the PiCode status card says under the parts that start: whether everything needed to work is
 * in place. Pure, so each answer can be tested; the card puts the words and draws it.
 */

export type StatusFactId = 'model' | 'usage' | 'mcp' | 'sync' | 'updates';
/** `ok` is fine as it is, `attention` is waiting for the person, `quiet` is off or not known yet. */
export type StatusTone = 'ok' | 'attention' | 'quiet';
export type StatusFactKind =
	| 'model' | 'modelMissing'
	| 'used' | 'limitReached'
	| 'servers' | 'serversSignIn' | 'serversFailing' | 'none'
	| 'syncOff' | 'syncing' | 'synced' | 'syncAttention'
	| 'upToDate' | 'available' | 'restart' | 'notChecked';

export interface IStatusFact {
	readonly id: StatusFactId;
	readonly tone: StatusTone;
	readonly kind: StatusFactKind;
	readonly count?: number;
	readonly text?: string;
}

/** The part of the connector's `picode.setup.status` answer the card reads (`status-contract.ts`). */
export interface IStatusReading {
	readonly runtime?: string;
	readonly model?: string;
	readonly defaultModel?: string;
	readonly mcpServers?: readonly { readonly on: boolean; readonly signIn?: string; readonly failing?: boolean; readonly internal?: boolean }[];
	readonly subscription?: { readonly windows: readonly { readonly usedPercent: number }[]; readonly limitReached: boolean };
	readonly updates?: { readonly targets: readonly unknown[] };
}

export interface IStatusSources {
	readonly reading: IStatusReading;
	/** Pro apps signed in through PiCode's account: the connector does not know them. */
	readonly proApps?: number;
	/** The model the chat has picked, by the name the chat shows. */
	readonly chatModel?: string;
	readonly sync: 'off' | 'syncing' | 'synced' | 'attention';
	/** What the editor's own updater says, already read by `editorPartState`. */
	readonly editor: string;
	readonly outdatedExtensions: number;
}

/** A connection the agent can use now: on, signed in, answering, and not one of PiCode's own. The one rule every count follows. */
export function isConnectorWorking(row: { readonly on?: boolean; readonly signIn?: string; readonly failing?: boolean; readonly internal?: boolean }): boolean {
	return row.on !== false && row.signIn !== 'needed' && row.failing !== true && row.internal !== true;
}

/** `omni/deepseek/deepseek-v4` is read as `deepseek-v4`: the provider is on the page the row opens. */
export function shortModelName(model: string): string {
	return model.slice(model.lastIndexOf('/') + 1) || model;
}

export function statusFacts({ reading, proApps = 0, chatModel, sync, editor, outdatedExtensions }: IStatusSources): IStatusFact[] {
	const facts: IStatusFact[] = [];

	const saved = reading.model ?? reading.defaultModel;
	const model = chatModel ?? (saved && shortModelName(saved));
	facts.push(model ? { id: 'model', tone: 'ok', kind: 'model', text: model } : { id: 'model', tone: 'attention', kind: 'modelMissing' });

	// Only plans with a meter have a figure; without one there is no row.
	const usage = reading.subscription;
	if (usage?.limitReached) {
		facts.push({ id: 'usage', tone: 'attention', kind: 'limitReached' });
	} else if (usage && usage.windows.length > 0) {
		const used = Math.round(Math.max(...usage.windows.map(window => window.usedPercent)));
		facts.push({ id: 'usage', tone: used >= 90 ? 'attention' : 'ok', kind: 'used', count: used });
	}

	const servers = (reading.mcpServers ?? []).filter(server => server.on && !server.internal);
	const working = servers.filter(isConnectorWorking).length + proApps;
	const signIn = servers.filter(server => server.signIn === 'needed').length;
	const failing = servers.filter(server => server.failing).length;
	facts.push(signIn > 0 ? { id: 'mcp', tone: 'attention', kind: 'serversSignIn', count: signIn }
		: failing > 0 ? { id: 'mcp', tone: 'attention', kind: 'serversFailing', count: failing }
		: working > 0 ? { id: 'mcp', tone: 'ok', kind: 'servers', count: working }
			: { id: 'mcp', tone: 'quiet', kind: 'none' });

	facts.push(sync === 'off' ? { id: 'sync', tone: 'quiet', kind: 'syncOff' }
		: sync === 'attention' ? { id: 'sync', tone: 'attention', kind: 'syncAttention' }
			: { id: 'sync', tone: 'ok', kind: sync === 'syncing' ? 'syncing' : 'synced' });

	const agentUpdates = reading.runtime === 'external' ? 0 : reading.updates?.targets.length ?? 0;
	const pending = agentUpdates + outdatedExtensions + (editor === 'available' ? 1 : 0);
	facts.push(editor === 'restart' ? { id: 'updates', tone: 'attention', kind: 'restart' }
		: pending > 0 ? { id: 'updates', tone: 'attention', kind: 'available', count: pending }
			: reading.updates || editor === 'current' ? { id: 'updates', tone: 'ok', kind: 'upToDate' }
				: { id: 'updates', tone: 'quiet', kind: 'notChecked' });
	return facts;
}
