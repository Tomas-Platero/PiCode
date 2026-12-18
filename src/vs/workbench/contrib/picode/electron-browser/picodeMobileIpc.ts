/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { IDisposable, toDisposable } from '../../../../base/common/lifecycle.js';
import { ipcRenderer } from '../../../../base/parts/sandbox/electron-browser/globals.js';
import { MobileAddress, MobileBridgeState } from '../common/picodeMobileState.js';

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
