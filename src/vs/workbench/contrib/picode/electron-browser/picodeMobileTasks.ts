/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { onUnexpectedError } from '../../../../base/common/errors.js';
import { Disposable } from '../../../../base/common/lifecycle.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { taskSnapshotOf } from '../common/picodeMobileTasks.js';
import { MobileBridgeState } from '../common/picodeMobileState.js';
import { mobileState, onMobileState, setMobileTasks } from './picodeMobileIpc.js';

/**
 * Keeps the phone bridge's per-conversation tasks in step with what PiCode is running.
 *
 * The connector owns the running jobs, agents and chats (`picode.tasks.byTranscript`); this window
 * reads them every couple of seconds while the bridge runs and sends the plain snapshot only when
 * it changed. The phone reads only the board of the session it has open; it never wakes the
 * connector itself.
 */
const TASKS_COMMAND = 'picode.tasks.byTranscript';
const REPORT_EVERY_MS = 2_000;

export class PicodeMobileTasks extends Disposable implements IWorkbenchContribution {
	static readonly ID = 'workbench.contrib.picodeMobileTasks';

	private state: MobileBridgeState = { kind: 'off' };
	private timer: ReturnType<typeof setInterval> | undefined;
	private sent: string | undefined;
	private sending = false;

	constructor(@ICommandService private readonly commandService: ICommandService) {
		super();
		this._register(onMobileState(state => this.follow(state)));
		this._register({ dispose: () => this.stop() });
		mobileState().then(state => this.follow(state), onUnexpectedError);
	}

	private follow(state: MobileBridgeState): void {
		this.state = state;
		if (state.kind === 'running') {
			this.sent = undefined; // a bridge that just started knows nothing yet
			this.timer ??= setInterval(() => void this.report(), REPORT_EVERY_MS);
			void this.report();
		} else {
			this.stop();
		}
	}

	private stop(): void {
		if (this.timer !== undefined) {
			clearInterval(this.timer);
			this.timer = undefined;
		}
	}

	private async report(): Promise<void> {
		if (this.state.kind !== 'running' || this.sending) {
			return;
		}
		this.sending = true;
		try {
			const board = await this.commandService.executeCommand(TASKS_COMMAND);
			if (board === undefined || board === null) {
				return;
			}
			const snapshot = taskSnapshotOf(board);
			const serialized = JSON.stringify(snapshot);
			if (serialized === this.sent) {
				return;
			}
			if (await setMobileTasks(snapshot)) {
				this.sent = serialized;
			}
		} catch {
			// The connector or the bridge is not ready yet; the next round tries again.
		} finally {
			this.sending = false;
		}
	}
}

registerWorkbenchContribution2(PicodeMobileTasks.ID, PicodeMobileTasks, WorkbenchPhase.AfterRestored);
