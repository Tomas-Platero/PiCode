/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { isAncestorOfActiveElement } from '../../../../base/browser/dom.js';
import { disposableTimeout } from '../../../../base/common/async.js';
import { Disposable, MutableDisposable } from '../../../../base/common/lifecycle.js';
import { isEqual } from '../../../../base/common/resources.js';
import { URI } from '../../../../base/common/uri.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { AgentSessionsControl } from '../../chat/browser/agentSessions/agentSessionsControl.js';
import { PI_TRANSCRIPT_SESSION_PROVIDER } from '../../chat/browser/agentSessions/agentSessionsFilter.js';

/** The list draws a new row a moment after it is told of it. */
const ROW_DRAWN_MS = 500;

/**
 * Marks, in a list of sessions, the chat in front.
 *
 * A chat is listed by the conversation it writes, which only the connector knows, and its row comes
 * with its first message: until then none is marked, least of all the chat seen before.
 */
export class PicodeSessionMark extends Disposable {

	private readonly retry = this._register(new MutableDisposable());

	constructor(
		private readonly control: AgentSessionsControl,
		private readonly list: HTMLElement,
		private readonly chatInFront: () => URI | undefined,
		@ICommandService private readonly commandService: ICommandService,
	) {
		super();
	}

	/** Another chat came to the front. */
	chatChanged(): void {
		void this.mark(true);
	}

	/** Rows came or went: the mark is checked, unless the keyboard is moving along the list. */
	rowsChanged(): void {
		if (!isAncestorOfActiveElement(this.list)) {
			void this.mark(true);
		}
	}

	private async mark(again: boolean): Promise<void> {
		this.retry.clear();
		const chat = this.chatInFront();
		if (!chat) {
			return; // between two chats: the next one marks its own
		}
		const row = await this.rowOf(chat);
		if (this._store.isDisposed || !isEqual(this.chatInFront(), chat)) {
			return;
		}
		const marked = this.control.getFocus();
		if (marked.length === 1 && isEqual(marked[0].resource, row)) {
			return; // already there: the list stays where the person scrolled it
		}
		if (this.control.reveal(row)) {
			return;
		}
		this.control.clearFocus();
		if (again) {
			this.retry.value = disposableTimeout(() => void this.mark(false), ROW_DRAWN_MS);
		}
	}

	private async rowOf(chat: URI): Promise<URI> {
		if (chat.scheme === PI_TRANSCRIPT_SESSION_PROVIDER) {
			return chat;
		}
		const id = await this.commandService.executeCommand<string | undefined>('picode.agent.conversationOf', chat.toString()).catch(() => undefined);
		return id ? URI.from({ scheme: PI_TRANSCRIPT_SESSION_PROVIDER, path: `/${id}` }) : chat;
	}
}
