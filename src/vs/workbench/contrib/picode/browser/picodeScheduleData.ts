/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Messages sent later and automations (messages that repeat), kept apart from the window so the
 * rules can be tested on their own: when one is due, what happens after it runs, and what pi may
 * ask for when it schedules one itself.
 */

const MINUTE = 60_000;
/** The shortest repeat an automation may have: often enough for a check, never a busy loop. */
export const MIN_REPEAT_MS = 5 * MINUTE;
/** The furthest ahead a message can be scheduled. */
const MAX_AHEAD_MS = 366 * 24 * 60 * MINUTE;

export type ScheduleTarget =
	/** The chat it was scheduled from. */
	| { readonly kind: 'chat'; readonly resource: string; readonly label?: string }
	/** A new chat each time it runs. */
	| { readonly kind: 'new' };

export interface IScheduledMessage {
	readonly id: string;
	readonly prompt: string;
	/** When it runs next (ms since epoch). */
	readonly at: number;
	readonly target: ScheduleTarget;
	/** Set on automations: how long between runs. */
	readonly repeatMs?: number;
	/** Set on automations that stop: after this, no more runs. */
	readonly endsAt?: number;
	readonly paused?: boolean;
	readonly createdAt: number;
}

export function dueMessages(messages: readonly IScheduledMessage[], now: number): IScheduledMessage[] {
	return messages.filter(message => !message.paused && message.at <= now);
}

/** What is left of a message after it ran at `now`: nothing, or the automation at its next time. */
export function afterRun(message: IScheduledMessage, now: number): IScheduledMessage | undefined {
	if (!message.repeatMs || message.repeatMs < MIN_REPEAT_MS) {
		return undefined;
	}
	// Runs missed while PiCode was closed are not made up: it goes on from the next slot.
	const missed = Math.floor(Math.max(0, now - message.at) / message.repeatMs);
	const at = message.at + (missed + 1) * message.repeatMs;
	if (message.endsAt !== undefined && at > message.endsAt) {
		return undefined;
	}
	return { ...message, at };
}

export interface IQuickTime {
	readonly id: 'tenMinutes' | 'hour' | 'tomorrow';
	readonly at: number;
}

export function quickTimes(now: number): IQuickTime[] {
	const tomorrow = new Date(now);
	tomorrow.setDate(tomorrow.getDate() + 1);
	tomorrow.setHours(9, 0, 0, 0);
	return [
		{ id: 'tenMinutes', at: now + 10 * MINUTE },
		{ id: 'hour', at: now + 60 * MINUTE },
		{ id: 'tomorrow', at: tomorrow.getTime() },
	];
}

/** What pi's `schedule_message` tool may ask for, checked; a string says what is wrong. */
export interface IScheduleRequest {
	readonly prompt: string;
	readonly at: number;
	readonly repeatMs?: number;
	readonly newChat?: boolean;
}

export function readScheduleRequest(raw: unknown, now: number): IScheduleRequest | string {
	const input = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
	const prompt = typeof input['message'] === 'string' ? input['message'].trim() : '';
	if (!prompt) {
		return 'Say what message to send.';
	}
	let at: number | undefined;
	if (typeof input['inMinutes'] === 'number' && Number.isFinite(input['inMinutes'])) {
		at = now + Math.round(input['inMinutes'] * MINUTE);
	} else if (typeof input['at'] === 'string') {
		const parsed = Date.parse(input['at']);
		at = Number.isNaN(parsed) ? undefined : parsed;
	}
	if (at === undefined) {
		return 'Say when: inMinutes, or at as a date and time.';
	}
	if (at <= now || at - now > MAX_AHEAD_MS) {
		return 'The time must be in the future and within a year.';
	}
	let repeatMs: number | undefined;
	if (input['repeatEveryMinutes'] !== undefined) {
		const minutes = input['repeatEveryMinutes'];
		if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes * MINUTE < MIN_REPEAT_MS) {
			return `Repeats must be at least ${MIN_REPEAT_MS / MINUTE} minutes apart.`;
		}
		repeatMs = Math.round(minutes) * MINUTE;
	}
	return { prompt, at, ...(repeatMs ? { repeatMs } : {}), ...(input['newChat'] === true ? { newChat: true } : {}) };
}

function isMessage(value: unknown): value is IScheduledMessage {
	const record = value as Partial<IScheduledMessage> | null;
	return typeof record === 'object' && record !== null
		&& typeof record.id === 'string' && typeof record.prompt === 'string' && typeof record.at === 'number'
		&& typeof record.createdAt === 'number' && typeof record.target === 'object' && record.target !== null
		&& (record.target.kind === 'new' || (record.target.kind === 'chat' && typeof record.target.resource === 'string'));
}

export function readStoredMessages(text: string | undefined): IScheduledMessage[] {
	try {
		const parsed: unknown = JSON.parse(text ?? '[]');
		return Array.isArray(parsed) ? parsed.filter(isMessage) : [];
	} catch {
		return [];
	}
}
