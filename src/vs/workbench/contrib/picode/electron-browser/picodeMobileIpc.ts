/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { IDisposable, toDisposable } from '../../../../base/common/lifecycle.js';
import { ipcRenderer } from '../../../../base/parts/sandbox/electron-browser/globals.js';
import { MobileAddress, MobileBridgeState, MobileTranscriptionStatus } from '../common/picodeMobileState.js';

/** The window's side of the phone bridge's channels (`code/electron-main/picodeMobile/`). */
export interface MobileDevice {
	readonly id: string;
	readonly name: string;
	readonly createdAt: number;
	readonly lastSeen: number | null;
	readonly connected: boolean;
}

export async function mobileState(): Promise<MobileBridgeState> {
	return await ipcRenderer.invoke('vscode:picodeMobileGetState') as MobileBridgeState;
}

export async function mobileAddresses(): Promise<MobileAddress[]> {
	return await ipcRenderer.invoke('vscode:picodeMobileGetAddresses') as MobileAddress[];
}

export async function mobileDevices(): Promise<MobileDevice[]> {
	const reply = await ipcRenderer.invoke('vscode:picodeMobileGetDevices') as { devices?: MobileDevice[] };
	return reply.devices ?? [];
}

export async function revokeMobileDevice(deviceId: string): Promise<boolean> {
	const reply = await ipcRenderer.invoke('vscode:picodeMobileRevoke', deviceId) as { revoked?: boolean };
	return reply.revoked === true;
}

function listen(channel: string, listener: (...args: unknown[]) => void): IDisposable {
	const handler = (_event: unknown, ...args: unknown[]) => listener(...args);
	ipcRenderer.on(channel, handler);
	return toDisposable(() => ipcRenderer.removeListener(channel, handler));
}

export function onMobileState(listener: (state: MobileBridgeState) => void): IDisposable {
	return listen('vscode:picodeMobileState', state => listener(state as MobileBridgeState));
}

export function onMobileDevicesChanged(listener: () => void): IDisposable {
	return listen('vscode:picodeMobileDevicesChanged', () => listener());
}

/** Which transcription backend the bridge will use; read-only and never includes API keys. */
export async function mobileTranscriptionStatus(): Promise<MobileTranscriptionStatus> {
	try {
		const reply = await ipcRenderer.invoke('vscode:picodeMobileTranscriptionStatus') as Partial<MobileTranscriptionStatus> | undefined;
		const provider = reply?.provider === 'whisper' || reply?.provider === 'openai' || reply?.provider === 'deepgram' ? reply.provider : 'unknown';
		return {
			provider,
			ready: reply?.ready === true,
			...(typeof reply?.model === 'string' && reply.model.length > 0 ? { model: reply.model } : {}),
			...(typeof reply?.detail === 'string' && reply.detail.length > 0 ? { detail: reply.detail } : {}),
		};
	} catch {
		return { provider: 'unknown', ready: false };
	}
}

/** Sends the current workspace/project so the phone mirrors it; true when the main process took it. */
export async function setMobileWorkspaces(snapshot: unknown): Promise<boolean> {
	try {
		await ipcRenderer.invoke('vscode:picodeMobileSetWorkspaces', snapshot);
		return true;
	} catch {
		// controller not up yet; the caller retries
		return false;
	}
}

/** Sends the tasks list the phone's Tasks screen draws; true when the main process took it. */
export async function setMobileTasks(snapshot: unknown): Promise<boolean> {
	try {
		await ipcRenderer.invoke('vscode:picodeMobileSetTasks', snapshot);
		return true;
	} catch {
		// controller not up yet; the next report tries again
		return false;
	}
}

/** Sends PiCode's connectors, for the phone's Connectors page; true when the main process took it. */
export async function setMobileConnectors(snapshot: unknown): Promise<boolean> {
	try {
		await ipcRenderer.invoke('vscode:picodeMobileSetConnectors', snapshot);
		return true;
	} catch {
		return false;
	}
}

export type MobileIssuesCall =
	| { readonly kind: 'list'; readonly source: 'github' | 'jira'; readonly cwd?: string }
	| { readonly kind: 'texts'; readonly issues: readonly { readonly source: 'github' | 'jira'; readonly key: string }[] };

/** The phone needs issues. The bridge has checked the request; the answer goes back with the same id. */
export function onMobileIssuesRequest(listener: (request: { readonly id: string; readonly call: MobileIssuesCall }) => void): IDisposable {
	return listen('vscode:picodeMobileIssues', request => listener(request as { id: string; call: MobileIssuesCall }));
}

export async function mobileIssuesResult(id: string, result: unknown): Promise<void> {
	try {
		await ipcRenderer.invoke('vscode:picodeMobileIssuesResult', id, result);
	} catch {
		// the bridge went away; nothing left to answer
	}
}

/** Transcripts the phone's own sessions are writing right now. */
export async function mobilePhoneFiles(): Promise<string[]> {
	try {
		const reply = await ipcRenderer.invoke('vscode:picodeMobilePhoneFiles') as unknown;
		return Array.isArray(reply) ? reply.filter((file): file is string => typeof file === 'string' && file.length > 0) : [];
	} catch {
		return [];
	}
}

/** Sends a message typed in PiCode to the phone session that owns that conversation. */
export async function mobilePromptPhoneSession(file: string, message: string): Promise<{ accepted: boolean; error?: string }> {
	try {
		const reply = await ipcRenderer.invoke('vscode:picodeMobilePhonePrompt', file, message) as { accepted?: unknown; error?: unknown } | undefined;
		return {
			accepted: reply?.accepted === true,
			...(typeof reply?.error === 'string' ? { error: reply.error } : {}),
		};
	} catch (error) {
		return { accepted: false, error: error instanceof Error ? error.message : String(error) };
	}
}

/** A message written on the phone for a conversation a PiCode chat owns. */
export function onMobileEditorPrompt(listener: (request: { readonly id: string; readonly file: string; readonly message: string }) => void): IDisposable {
	return listen('vscode:picodeMobileEditorPrompt', request => {
		if (typeof request !== 'object' || request === null) {
			return;
		}
		const value = request as { id?: unknown; file?: unknown; message?: unknown };
		if (typeof value.id === 'string' && typeof value.file === 'string' && typeof value.message === 'string') {
			listener({ id: value.id, file: value.file, message: value.message });
		}
	});
}

/** The phone toggled plan mode on a conversation a PiCode chat owns. */
export function onMobileEditorPlan(listener: (request: { readonly id: string; readonly file: string; readonly on: boolean }) => void): IDisposable {
	return listen('vscode:picodeMobileEditorPlan', request => {
		if (typeof request !== 'object' || request === null) {
			return;
		}
		const value = request as { id?: unknown; file?: unknown; on?: unknown };
		if (typeof value.id === 'string' && typeof value.file === 'string' && typeof value.on === 'boolean') {
			listener({ id: value.id, file: value.file, on: value.on });
		}
	});
}

/** The phone renamed a conversation a PiCode chat owns (`name`), or wants its usage (no `name`). */
export function onMobileEditorChat(listener: (request: { readonly id: string; readonly file: string; readonly name?: string }) => void): IDisposable {
	return listen('vscode:picodeMobileEditorChat', request => {
		if (typeof request !== 'object' || request === null) {
			return;
		}
		const value = request as { id?: unknown; file?: unknown; call?: { kind?: unknown; name?: unknown } };
		if (typeof value.id !== 'string' || typeof value.file !== 'string') {
			return;
		}
		if (value.call?.kind === 'stats') {
			listener({ id: value.id, file: value.file });
		} else if (value.call?.kind === 'rename' && typeof value.call.name === 'string') {
			listener({ id: value.id, file: value.file, name: value.call.name });
		}
	});
}

export async function mobileEditorChatResult(id: string, result: unknown): Promise<void> {
	try {
		await ipcRenderer.invoke('vscode:picodeMobileEditorChatResult', id, result);
	} catch {
		// the bridge went away; nothing left to answer
	}
}

/** Tells the bridge whether an open chat took the phone's message. */
export async function mobileEditorPromptResult(id: string, ok: boolean): Promise<void> {
	try {
		await ipcRenderer.invoke('vscode:picodeMobileEditorPromptResult', id, ok);
	} catch {
		// the bridge went away; nothing left to answer
	}
}
