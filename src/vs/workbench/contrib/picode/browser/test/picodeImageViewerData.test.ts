/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The image viewer's arithmetic, run on its own: zoom steps, fitting the picture on screen,
 * resizing with or without keeping the proportions, cropping inside the picture, and the format
 * a saved copy gets from its name.
 */

import assert from 'assert';
import { test } from 'node:test';
import { cropFromPoints, editedFileName, fitScale, MAX_ZOOM, MIN_ZOOM, resizeTo, rotatedSize, saveFormat, scaleBy, zoomIn, zoomOut } from '../picodeImageViewerData.js';

test('zoom moves to the next step and stops at the ends', () => {
	assert.strictEqual(zoomIn(1), 1.25);
	assert.strictEqual(zoomOut(1), 0.75);
	assert.strictEqual(zoomIn(0.8), 1);
	assert.strictEqual(zoomOut(0.8), 0.75);
	assert.strictEqual(zoomIn(MAX_ZOOM), MAX_ZOOM);
	assert.strictEqual(zoomOut(MIN_ZOOM), MIN_ZOOM);
});

test('fitting shrinks a big picture to the screen and never blows up a small one', () => {
	assert.strictEqual(fitScale(2000, 1000, 1000, 1000), 0.5);
	assert.strictEqual(fitScale(1000, 2000, 1000, 1000), 0.5);
	assert.strictEqual(fitScale(200, 100, 1000, 1000), 1);
	assert.strictEqual(fitScale(0, 0, 1000, 1000), 1);
});

test('resizing keeps the proportions when locked and only the edited side when not', () => {
	assert.deepStrictEqual(resizeTo({ width: 1024, height: 768 }, 'width', 512, true), { width: 512, height: 384 });
	assert.deepStrictEqual(resizeTo({ width: 1024, height: 768 }, 'height', 384, true), { width: 512, height: 384 });
	assert.deepStrictEqual(resizeTo({ width: 1024, height: 768 }, 'width', 500, false), { width: 500, height: 768 });
	assert.deepStrictEqual(resizeTo({ width: 1024, height: 768 }, 'width', 0, true), { width: 1, height: 1 });
	assert.deepStrictEqual(resizeTo({ width: 100, height: 100 }, 'width', 99999, false), { width: 16384, height: 100 });
	assert.deepStrictEqual(resizeTo({ width: 100, height: 100 }, 'width', Number.NaN, true), { width: 100, height: 100 });
});

test('a percentage scales both sides', () => {
	assert.deepStrictEqual(scaleBy({ width: 1024, height: 768 }, 50), { width: 512, height: 384 });
	assert.deepStrictEqual(scaleBy({ width: 3, height: 3 }, 10), { width: 1, height: 1 });
});

test('a quarter turn swaps the sides, a half turn does not', () => {
	assert.deepStrictEqual(rotatedSize({ width: 1024, height: 768 }, 1), { width: 768, height: 1024 });
	assert.deepStrictEqual(rotatedSize({ width: 1024, height: 768 }, -1), { width: 768, height: 1024 });
	assert.deepStrictEqual(rotatedSize({ width: 1024, height: 768 }, 2), { width: 1024, height: 768 });
});

test('a crop is the box between the two points, inside the picture', () => {
	const size = { width: 100, height: 80 };
	assert.deepStrictEqual(cropFromPoints({ x: 10, y: 20 }, { x: 60, y: 50 }, size), { x: 10, y: 20, width: 50, height: 30 });
	assert.deepStrictEqual(cropFromPoints({ x: 60, y: 50 }, { x: 10, y: 20 }, size), { x: 10, y: 20, width: 50, height: 30 });
	assert.deepStrictEqual(cropFromPoints({ x: -20, y: -5 }, { x: 50, y: 500 }, size), { x: 0, y: 0, width: 50, height: 80 });
	assert.strictEqual(cropFromPoints({ x: 10, y: 10 }, { x: 11, y: 40 }, size), undefined);
	assert.strictEqual(cropFromPoints({ x: 0, y: 0 }, { x: 100, y: 80 }, size), undefined, 'the whole picture is not a crop');
});

test('a saved copy keeps the format its name asks for', () => {
	assert.deepStrictEqual(saveFormat('cat.jpg'), { mimeType: 'image/jpeg', quality: 0.92 });
	assert.deepStrictEqual(saveFormat('cat.JPEG'), { mimeType: 'image/jpeg', quality: 0.92 });
	assert.deepStrictEqual(saveFormat('cat.webp'), { mimeType: 'image/webp', quality: 0.92 });
	assert.deepStrictEqual(saveFormat('cat.png'), { mimeType: 'image/png', quality: undefined });
	assert.deepStrictEqual(saveFormat('cat'), { mimeType: 'image/png', quality: undefined });
});

test('an edited copy is named after the original', () => {
	assert.strictEqual(editedFileName('imagen-aleatoria.jpg', false), 'imagen-aleatoria.jpg');
	assert.strictEqual(editedFileName('imagen-aleatoria.jpg', true), 'imagen-aleatoria-edited.jpg');
	assert.strictEqual(editedFileName('noext', true), 'noext-edited.png');
});
