/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { disposableTimeout, RunOnceScheduler } from '../../../../base/common/async.js';
import { Disposable, MutableDisposable } from '../../../../base/common/lifecycle.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { ILogService } from '../../../../platform/log/common/log.js';
import { IStorageService, StorageScope, StorageTarget } from '../../../../platform/storage/common/storage.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { IAgentSessionsService } from '../../chat/browser/agentSessions/agentSessionsService.js';
import { IChatService } from '../../chat/common/chatService/chatService.js';
import { ChatSessionStatus } from '../../chat/common/chatSessionsService.js';
import { AUTO_ARCHIVE_SETTING, chatsToArchive, chatsToBringBack, quietlyArchived, readChatDates } from '../common/picodeAutoArchiveData.js';
import { isListedSession, lastActivity, openChatTabs } from './picodeAgentSearch.js';

const BROUGHT_BACK_KEY = 'picode.sessions.broughtBack';
const AUTO_ARCHIVED_KEY = 'picode.sessions.autoArchived';
/** The connector's answer to which listed sessions some open chats are (`agent.ts`). */
const SESSIONS_OF_CHATS_COMMAND = 'picode.session.ofChats';
/** The list settles first: its dates and read marks arrive after its rows. */
const SETTLE_MS = 5_000;
const CHECK_EVERY_MS = 60 * 60_000;

/**
 * Archives the chats nobody has touched for a while (`picode.sessions.archiveAfter`). Archiving only
 * moves them in the list: nothing is deleted, one the person brings back starts counting again, and
 * one they write in comes back by itself.
 */
class PicodeAutoArchive extends Disposable implements IWorkbenchContribution {
	static readonly ID = 'workbench.contrib.picodeAutoArchive';

	private readonly check = this._register(new RunOnceScheduler(() => void this.archive(), SETTLE_MS));
	private readonly next = this._register(new MutableDisposable());

	constructor(
		@IAgentSessionsService private readonly agentSessionsService: IAgentSessionsService,
		@IChatService private readonly chatService: IChatService,
		@ICommandService private readonly commandService: ICommandService,
		@IConfigurationService private readonly configurationService: IConfigurationService,
		@IStorageService private readonly storageService: IStorageService,
		@ILogService private readonly logService: ILogService,
	) {
		super();
		this._register(agentSessionsService.model.onDidChangeSessions(() => this.check.schedule()));
		this._register(agentSessionsService.model.onDidChangeSessionArchivedState(session => {
			const key = session.resource.toString();
			this.remember(BROUGHT_BACK_KEY, key, session.isArchived() ? undefined : Date.now());
			if (!session.isArchived()) {
				this.remember(AUTO_ARCHIVED_KEY, key, undefined);
			}
		}));
		this._register(configurationService.onDidChangeConfiguration(e => {
			if (e.affectsConfiguration(AUTO_ARCHIVE_SETTING)) {
				this.check.schedule();
			}
		}));
		this.check.schedule();
	}

	private dates(record: string): Map<string, number> {
		return readChatDates(this.storageService.get(record, StorageScope.WORKSPACE));
	}

	private remember(record: string, key: string, date: number | undefined): void {
		const dates = this.dates(record);
		if (date === undefined ? dates.delete(key) : dates.set(key, date)) {
			this.storageService.store(record, JSON.stringify(Object.fromEntries(dates)), StorageScope.WORKSPACE, StorageTarget.MACHINE);
		}
	}

	private async archive(): Promise<void> {
		this.next.value = disposableTimeout(() => this.check.schedule(), CHECK_EVERY_MS);
		const { model } = this.agentSessionsService;
		const archived = model.sessions.filter(session => session.isArchived()).map(session => ({ key: session.resource.toString(), lastActivity: lastActivity(session), session }));
		const moved = new Set(chatsToBringBack(archived, this.dates(AUTO_ARCHIVED_KEY)));
		archived.filter(chat => moved.has(chat.key)).forEach(chat => chat.session.setArchived(false));

		if (!this.configurationService.getValue(AUTO_ARCHIVE_SETTING)) {
			return;
		}
		// A chat on screen and its row in the list have different names; only the connector knows both.
		const chats = [...openChatTabs(), ...[...this.chatService.chatModels.get()].map(chat => chat.sessionResource.toString())];
		let open: Set<string>;
		try {
			open = new Set([...chats, ...await this.commandService.executeCommand<string[]>(SESSIONS_OF_CHATS_COMMAND, chats) ?? []]);
		} catch {
			return; // the connector is not running: nobody can say which chats are open
		}
		const days = this.configurationService.getValue(AUTO_ARCHIVE_SETTING);
		const sessions = new Map(model.sessions.filter(isListedSession).map(session => [session.resource.toString(), session]));
		const old = chatsToArchive([...sessions].map(([key, session]) => ({
			key,
			lastActivity: lastActivity(session),
			pinned: session.isPinned(),
			// Not `isRead()`: a chat answered without opening it from the list counts as unread for good.
			needsAttention: session.status === ChatSessionStatus.NeedsInput || session.status === ChatSessionStatus.InProgress || session.isMarkedUnread(),
			open: open.has(key),
		})), days, this.dates(BROUGHT_BACK_KEY), Date.now());
		for (const key of old) {
			quietlyArchived.add(key);
			const session = sessions.get(key)!;
			session.setArchived(true);
			// The date it stopped at, not today's: the list rounds dates down, and any later one is news.
			this.remember(AUTO_ARCHIVED_KEY, key, lastActivity(session));
		}
		if (old.length > 0) {
			this.logService.info(`[picode] archived ${old.length} chats without activity for ${days} days`);
		}
	}
}

registerWorkbenchContribution2(PicodeAutoArchive.ID, PicodeAutoArchive, WorkbenchPhase.Eventually);
