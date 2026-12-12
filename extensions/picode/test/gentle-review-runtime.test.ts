/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved. Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { bundledGentleAiVersion, hasUnmanagedGentleRuntime, isolateGentleReviewSource, prepareGentleReview } from '../src/gentle-review-runtime.ts';

test('unrecognized review source is never adapted', () => {
	assert.equal(isolateGentleReviewSource('unrecognized source'), undefined);
});

test('a package-local runtime is considered unmanaged', () => {
	const root = mkdtempSync(path.join(os.tmpdir(), 'picode-review-test-'));
	const prior = process.env.GENTLE_PI_GENTLE_AI_DEV_BINARY;
	try {
		delete process.env.GENTLE_PI_GENTLE_AI_DEV_BINARY;
		assert.equal(hasUnmanagedGentleRuntime(root), false);
		mkdirSync(path.join(root, 'npm', 'node_modules', 'gentle-pi', '.gentle-ai'), { recursive: true });
		assert.equal(hasUnmanagedGentleRuntime(root), true);
	} finally {
		if (prior === undefined) { delete process.env.GENTLE_PI_GENTLE_AI_DEV_BINARY; } else { process.env.GENTLE_PI_GENTLE_AI_DEV_BINARY = prior; }
		rmSync(root, { recursive: true, force: true });
	}
});

test('review preparation refuses absent or incompatible runtime pins', () => {
	const root = mkdtempSync(path.join(os.tmpdir(), 'picode-review-test-'));
	try {
		const runtime = path.join(root, 'pi-runtime');
		const profile = path.join(root, 'profile');
		assert.equal(prepareGentleReview(runtime, profile), false);
		mkdirSync(path.join(root, 'gentle-ai'));
		writeFileSync(path.join(root, 'gentle-ai', 'pin.json'), JSON.stringify({ gentlePiVersion: '99.0.0', gentleAiVersion: '5.0.0' }));
		assert.equal(prepareGentleReview(runtime, profile), false);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test('the bundled Gentle AI version is read from its pin, and no bundle is told apart from an unreadable one', () => {
	const root = mkdtempSync(path.join(os.tmpdir(), 'picode-review-test-'));
	try {
		const runtime = path.join(root, 'pi-runtime');
		const pin = path.join(root, 'gentle-ai', 'pin.json');
		assert.equal(bundledGentleAiVersion(runtime), null);
		mkdirSync(path.dirname(pin));
		writeFileSync(pin, '{');
		assert.equal(bundledGentleAiVersion(runtime), undefined);
		writeFileSync(pin, JSON.stringify({ gentleAiVersion: '5.3.0' }));
		assert.equal(bundledGentleAiVersion(runtime), '5.3.0');
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test('a gentle-pi that asks for another Gentle AI version is not prepared', () => {
	const root = mkdtempSync(path.join(os.tmpdir(), 'picode-review-test-'));
	try {
		const profile = path.join(root, 'profile');
		const packageDir = path.join(profile, 'npm', 'node_modules', 'gentle-pi');
		mkdirSync(path.join(root, 'gentle-ai'));
		mkdirSync(path.join(packageDir, 'lib'), { recursive: true });
		mkdirSync(path.join(packageDir, 'scripts'));
		writeFileSync(path.join(root, 'gentle-ai', 'pin.json'), JSON.stringify({ gentleAiVersion: '5.3.0' }));
		writeFileSync(path.join(packageDir, 'lib', 'gentle-ai-binary.ts'), 'unrecognized source');
		writeFileSync(path.join(packageDir, 'scripts', 'gentle-ai-installer.mjs'), 'export const INSTALLER_VERSION = "5.4.0";\n');
		// The bundle has no program: getting as far as reading it would throw.
		assert.equal(prepareGentleReview(path.join(root, 'pi-runtime'), profile), false);
		writeFileSync(path.join(packageDir, 'scripts', 'gentle-ai-installer.mjs'), 'export const INSTALLER_VERSION = "5.3.0";\n');
		assert.throws(() => prepareGentleReview(path.join(root, 'pi-runtime'), profile));
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
