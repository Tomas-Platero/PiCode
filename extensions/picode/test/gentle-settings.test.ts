/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *  See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Gentle's persona and default permissions, run on their own against a throwaway profile folder.
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { gentleSettings, keepBackgroundChoice, setGentleSetting } from '../src/gentle-settings.ts';

function profile(): string {
	return fs.mkdtempSync(path.join(os.tmpdir(), 'picode-gentle-'));
}

const home = (dir: string, file: string): string => path.join(dir, 'gentle-ai', file);

test('a profile with nothing saved starts on the default persona and normal permissions', () => {
	assert.deepEqual(gentleSettings(profile()), { persona: 'gentleman', permissions: 'normal', permissionsBroken: false, background: true });
});

test('the persona is written the way gentle writes it, and read back', () => {
	const dir = profile();
	assert.equal(setGentleSetting(dir, { key: 'persona', value: 'neutral' }).persona, 'neutral');
	assert.deepEqual(JSON.parse(fs.readFileSync(home(dir, 'persona.json'), 'utf8')), { mode: 'neutral' });
	assert.equal(setGentleSetting(dir, { key: 'persona', value: 'gentleman' }).persona, 'gentleman');
});

test('anything that is not neutral reads as the default persona, as gentle reads it', () => {
	const dir = profile();
	fs.mkdirSync(path.dirname(home(dir, 'persona.json')), { recursive: true });
	for (const text of ['{ nope', '[]', '{"mode":"loud"}']) {
		fs.writeFileSync(home(dir, 'persona.json'), text);
		assert.equal(gentleSettings(dir).persona, 'gentleman');
	}
});

test('the permissions are written with the schema line gentle insists on, and nothing else', () => {
	const dir = profile();
	assert.equal(setGentleSetting(dir, { key: 'permissions', value: 'auto' }).permissions, 'auto');
	assert.deepEqual(JSON.parse(fs.readFileSync(home(dir, 'permission-mode.json'), 'utf8')), { schema: 'gentle-pi.permission-mode/v1', mode: 'auto' });
	assert.deepEqual(fs.readdirSync(path.dirname(home(dir, 'x'))).sort(), ['permission-mode.json']);
});

test('a permissions file gentle could not read is reported and never replaced', () => {
	const dir = profile();
	fs.mkdirSync(path.dirname(home(dir, 'x')), { recursive: true });
	for (const text of ['{ nope', '{"mode":"yolo"}', '{"schema":"gentle-pi.permission-mode/v1","mode":"yolo","extra":1}']) {
		fs.writeFileSync(home(dir, 'permission-mode.json'), text);
		assert.equal(gentleSettings(dir).permissionsBroken, true);
		assert.throws(() => setGentleSetting(dir, { key: 'permissions', value: 'normal' }));
		assert.equal(fs.readFileSync(home(dir, 'permission-mode.json'), 'utf8'), text);
	}
});

test('a request for anything else is refused and writes nothing', () => {
	const dir = profile();
	for (const bad of [undefined, 'persona', { key: 'persona', value: 'loud' }, { key: 'permissions', value: 'god' }, { key: 'review', value: 'on' }, { value: 'neutral' }]) {
		assert.throws(() => setGentleSetting(dir, bad), () => true, JSON.stringify(bad));
	}
	assert.equal(fs.existsSync(path.join(dir, 'gentle-ai')), false);
});

test('background jobs are written in the shape gentle decodes, and start on', () => {
	const dir = profile();
	assert.equal(gentleSettings(dir).background, true);
	assert.equal(setGentleSetting(dir, { key: 'background', value: 'on' }).background, true);
	assert.deepEqual(JSON.parse(fs.readFileSync(home(dir, 'background-subagents.json'), 'utf8')), { schema: 'gentle-pi.background-subagents/v1', policy: 'on' });
	assert.equal(setGentleSetting(dir, { key: 'background', value: 'off' }).background, false);
});

test('background work stays off for whoever turned it off', () => {
	// gentle-pi 5.3 turns a saved `off` on once unless this note says it was a choice.
	const note = { schema: 'gentle-pi.background-subagents-default-on/v1' };
	const chosen = profile();
	setGentleSetting(chosen, { key: 'background', value: 'off' });
	assert.deepEqual(JSON.parse(fs.readFileSync(home(chosen, 'background-subagents-default-on.json'), 'utf8')), note);
	// Turned off with an earlier PiCode, which left no note.
	const before = profile();
	fs.mkdirSync(path.dirname(home(before, 'x')), { recursive: true });
	fs.writeFileSync(home(before, 'background-subagents.json'), '{"schema":"gentle-pi.background-subagents/v1","policy":"off"}');
	keepBackgroundChoice(before);
	assert.deepEqual(JSON.parse(fs.readFileSync(home(before, 'background-subagents-default-on.json'), 'utf8')), note);
	assert.equal(gentleSettings(before).background, false);
	// Nothing chosen, or on: nothing to keep.
	const untouched = profile();
	keepBackgroundChoice(untouched);
	assert.equal(fs.existsSync(path.join(untouched, 'gentle-ai')), false);
});

test('a background file gentle would not accept reads as off, as gentle fails closed', () => {
	const dir = profile();
	fs.mkdirSync(path.dirname(home(dir, 'x')), { recursive: true });
	for (const text of ['{ nope', '{"policy":"on"}', '{"schema":"gentle-pi.background-subagents/v1","policy":"on","extra":1}', '{"schema":"gentle-pi.background-subagents/v1","policy":"yes"}']) {
		fs.writeFileSync(home(dir, 'background-subagents.json'), text);
		assert.equal(gentleSettings(dir).background, false, text);
	}
	assert.throws(() => setGentleSetting(dir, { key: 'background', value: true }));
});

test('super YOLO is saved and read back in the shape gentle writes with /gentle:mode default super-yolo', () => {
	const dir = profile();
	assert.equal(setGentleSetting(dir, { key: 'permissions', value: 'super-yolo' }).permissions, 'super-yolo');
	assert.deepEqual(JSON.parse(fs.readFileSync(home(dir, 'permission-mode.json'), 'utf8')), { schema: 'gentle-pi.permission-mode/v1', mode: 'super-yolo' });
	assert.equal(gentleSettings(dir).permissions, 'super-yolo');
	assert.equal(gentleSettings(dir).permissionsBroken, false);
});
