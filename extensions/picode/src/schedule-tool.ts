/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * `schedule_message`: pi schedules a message for later, or an automation, when the person asks for
 * it in plain words ("check the build in 10 minutes", "every morning, summarise the open issues").
 * The editor keeps and sends it (`picodeScheduler.ts`); this module only describes the tool and
 * hands the request over. No `vscode` import, so `node --test` runs this file directly.
 */

import type { PiToolDefinition, PiToolResult } from './mcp';
import type { PiTextPart } from './mcpTools';

export const SCHEDULE_TOOL = 'schedule_message';

export interface ScheduleArguments {
	readonly message?: unknown;
	readonly inMinutes?: unknown;
	readonly at?: unknown;
	readonly repeatEveryMinutes?: unknown;
	readonly newChat?: unknown;
}

function result(text: string): PiToolResult<PiTextPart> {
	return { content: [{ type: 'text', text }], details: undefined };
}

/** The tool, as pi's `customTools` read it; `schedule` asks the editor and answers in words. */
export function scheduleMessageTool(schedule: (request: ScheduleArguments) => Promise<string | undefined>): PiToolDefinition<PiTextPart> {
	const description = 'Schedule a message for yourself to be sent later in this chat, or repeatedly (an automation), when the user asks for something to happen at a later time or on a schedule. The message is sent while PiCode is open, as if the user had typed it.';
	return {
		name: SCHEDULE_TOOL,
		label: 'Schedule message',
		description,
		promptSnippet: `${SCHEDULE_TOOL}: ${description}`,
		parameters: {
			type: 'object',
			properties: {
				message: { type: 'string', description: 'What to send, written as the instruction you will act on then.' },
				inMinutes: { type: 'number', description: 'How many minutes from now. Use this or at.' },
				at: { type: 'string', description: 'When, as an ISO 8601 date and time with its time zone. Use this or inMinutes.' },
				repeatEveryMinutes: { type: 'number', description: 'For an automation: minutes between runs (at least 5). Leave out for a single message.' },
				newChat: { type: 'boolean', description: 'Send it in a new chat each time instead of this one. Good for automations.' },
			},
			required: ['message'],
		},
		execute: async (_id, params) => {
			const input = (params ?? {}) as ScheduleArguments;
			try {
				return result(await schedule(input) ?? 'Not scheduled: the editor did not answer.');
			} catch (error) {
				return result(`Not scheduled: ${error instanceof Error ? error.message : String(error)}`);
			}
		},
	};
}
