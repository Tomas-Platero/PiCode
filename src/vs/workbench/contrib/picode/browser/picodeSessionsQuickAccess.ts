/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Codicon } from '../../../../base/common/codicons.js';
import { fromNow } from '../../../../base/common/date.js';
import { matchesFuzzy } from '../../../../base/common/filters.js';
import { localize } from '../../../../nls.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IInstantiationService } from '../../../../platform/instantiation/common/instantiation.js';
import { IPickerQuickAccessItem, PickerQuickAccessProvider } from '../../../../platform/quickinput/browser/pickerQuickAccess.js';
import { Extensions, IQuickAccessRegistry } from '../../../../platform/quickinput/common/quickAccess.js';
import { IQuickPickSeparator } from '../../../../platform/quickinput/common/quickInput.js';
import { Registry } from '../../../../platform/registry/common/platform.js';
import { ACTION_ID_NEW_CHAT } from '../../chat/browser/actions/chatActions.js';
import { openSession } from '../../chat/browser/agentSessions/agentSessionsOpener.js';
import { IAgentSessionsService } from '../../chat/browser/agentSessions/agentSessionsService.js';
import { ChatSessionStatus } from '../../chat/common/chatSessionsService.js';
import { lastActivity, listOpenSessions, needsAttention } from './picodeAgentSearch.js';

/**
 * Ctrl+P → "session ": the conversations, the same ones and in the same groups as the Agent
 * layout's Search window, so a conversation can be reached from the keyboard in both layouts.
 */
export class PicodeSessionsQuickAccessProvider extends PickerQuickAccessProvider<IPickerQuickAccessItem> {

	static readonly PREFIX = 'session ';

	constructor(
		@IAgentSessionsService private readonly agentSessionsService: IAgentSessionsService,
		@IInstantiationService private readonly instantiationService: IInstantiationService,
		@ICommandService private readonly commandService: ICommandService,
	) {
		super(PicodeSessionsQuickAccessProvider.PREFIX, {
			noResultsPick: {
				label: localize('picode.agent.search.none', "No sessions match"),
			},
		});
	}

	protected _getPicks(filter: string): Array<IPickerQuickAccessItem | IQuickPickSeparator> {
		const attention: IPickerQuickAccessItem[] = [];
		const recent: IPickerQuickAccessItem[] = [];
		for (const session of listOpenSessions(this.agentSessionsService)) {
			const highlights = matchesFuzzy(filter, session.label, true);
			if (filter && !highlights) {
				continue;
			}
			const icon = session.status === ChatSessionStatus.InProgress ? Codicon.loading : Codicon.commentDiscussion;
			(needsAttention(session) ? attention : recent).push({
				label: session.label,
				iconClass: `codicon codicon-${icon.id}`,
				description: fromNow(lastActivity(session), true),
				highlights: { label: highlights ?? undefined },
				accept: () => void this.instantiationService.invokeFunction(openSession, session),
			});
		}

		const picks: Array<IPickerQuickAccessItem | IQuickPickSeparator> = [];
		if (attention.length) {
			picks.push({ type: 'separator', label: localize('picode.agent.search.attention', "Needs attention") }, ...attention);
		}
		if (recent.length) {
			picks.push({ type: 'separator', label: localize('picode.agent.search.recent', "Recent") }, ...recent);
		}
		if (!filter) {
			picks.push(
				{ type: 'separator' },
				{
					label: localize('picode.agent.search.new', "New session"),
					iconClass: `codicon codicon-${Codicon.add.id}`,
					accept: () => void this.commandService.executeCommand(ACTION_ID_NEW_CHAT),
				},
			);
		}
		return picks;
	}
}

Registry.as<IQuickAccessRegistry>(Extensions.Quickaccess).registerQuickAccessProvider({
	ctor: PicodeSessionsQuickAccessProvider,
	prefix: PicodeSessionsQuickAccessProvider.PREFIX,
	contextKey: 'inPicodeSessionsPicker',
	placeholder: localize('picode.agent.search.placeholder', "Search your sessions"),
	helpEntries: [{
		description: localize('picode.sessionsQuickAccess.help', "Go to Session"),
		commandCenterOrder: 15,
	}],
});
