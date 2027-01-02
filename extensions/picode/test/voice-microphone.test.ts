/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Choosing the microphone: the system's by default, the chosen one when there is a choice, and never
 * another in its place when that one is not connected.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listMicrophones, MicrophoneError, pickMicrophone, type InputDevice } from '../src/voice-microphone.ts';

const device = (id: string, name: string): InputDevice => ({ id: () => ({ toString: () => id }), description: () => ({ name: () => name }) });
const gone: InputDevice = { id: () => { throw new Error('gone'); }, description: () => { throw new Error('gone'); } };
const laptop = device('a', 'Laptop');
const headset = device('b', 'Headset');
const host = (devices: InputDevice[], byDefault: InputDevice | null = laptop) => ({ inputDevices: () => devices, defaultInputDevice: () => byDefault });

test('the list holds each connected microphone once, and one that fails does not hide the rest', () => {
	assert.deepEqual(listMicrophones(host([laptop, gone, headset, laptop, device('c', ' ')])), [{ id: 'a', name: 'Laptop' }, { id: 'b', name: 'Headset' }]);
});

test('without a choice it is the system\'s, and the chosen one otherwise', () => {
	assert.equal(pickMicrophone(host([laptop, headset]), ''), laptop);
	assert.equal(pickMicrophone(host([laptop, gone, headset]), 'b'), headset);
});

test('a chosen microphone that is not connected is an error, never another microphone', () => {
	assert.throws(() => pickMicrophone(host([laptop]), 'b'), (e: unknown) => e instanceof MicrophoneError && e.code === 'microphone-missing');
	assert.throws(() => pickMicrophone(host([], null), ''), (e: unknown) => e instanceof MicrophoneError && e.code === 'no-microphone');
});
