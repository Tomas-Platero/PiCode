/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/**
 * Which microphone dictation listens to.
 *
 * The one the system uses, unless the person chose another. A chosen microphone that is not
 * connected is an error, never a silent switch: somebody who picked the headset does not expect
 * the laptop to listen instead.
 */

/** The part of an audio device of node-cpal this needs. */
export interface InputDevice {
	id(): unknown;
	description(): { name(): string };
}

export interface InputHost<D extends InputDevice> {
	inputDevices(): Iterable<D>;
	defaultInputDevice(): D | null | undefined;
}

export interface Microphone {
	readonly id: string;
	readonly name: string;
}

/** A failure the editor puts into the person's language; the worker itself only speaks English. */
export class MicrophoneError extends Error {
	readonly code: 'no-microphone' | 'microphone-missing';
	constructor(code: 'no-microphone' | 'microphone-missing', message: string) {
		super(message);
		this.code = code;
	}
}

/** The microphones connected now. One that cannot be read is left out rather than hiding the others. */
export function listMicrophones<D extends InputDevice>(host: InputHost<D>): Microphone[] {
	const found = new Map<string, Microphone>();
	for (const device of host.inputDevices()) {
		try {
			const id = String(device.id());
			const name = device.description().name().trim();
			if (id !== '' && name !== '' && !found.has(id)) {
				found.set(id, { id, name });
			}
		} catch {
			// Unplugged while the list was being read.
		}
	}
	return [...found.values()];
}

/** The microphone to open: the chosen one, or the system's when `chosen` is empty. */
export function pickMicrophone<D extends InputDevice>(host: InputHost<D>, chosen: string): D {
	if (chosen === '') {
		const device = host.defaultInputDevice();
		if (!device) {
			throw new MicrophoneError('no-microphone', 'No microphone was found.');
		}
		return device;
	}
	for (const device of host.inputDevices()) {
		try {
			if (String(device.id()) === chosen) {
				return device;
			}
		} catch {
			// Same as above: a device that cannot say who it is, is not the chosen one.
		}
	}
	throw new MicrophoneError('microphone-missing', 'The chosen microphone is not connected.');
}
