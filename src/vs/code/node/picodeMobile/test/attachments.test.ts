/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { preparePromptCommand, safeAttachmentName, sniffImage } from '../attachments.js';

function png(): Buffer {
	return Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0, 0, 0, 0]);
}

function b64(bytes: Buffer): string { return bytes.toString('base64'); }

test('an image is accepted only when it is a whole PNG, JPEG, WebP or GIF of reasonable size', () => {
	assert.equal(sniffImage(png()), 'image/png');
	assert.equal(sniffImage(Buffer.from([0xff, 0xd8, 0xff, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 0xff, 0xd9])), 'image/jpeg');
	assert.equal(sniffImage(Buffer.from('GIF89a0000000000000;')), 'image/gif');
	assert.equal(sniffImage(Buffer.from('RIFF0000WEBP0000000000000000')), 'image/webp');
	const cut = png().subarray(0, png().length - 1);
	assert.equal(sniffImage(cut), undefined, 'a truncated png is refused');
	assert.equal(sniffImage(Buffer.from('not an image at all, definitely not')), undefined);
});

test('a prompt with images keeps only clean images and their sniffed type', () => {
	const prepared = preparePromptCommand({ type: 'prompt', message: 'look', images: [{ type: 'image', data: b64(png()), mimeType: 'image/jpeg' }] }, undefined);
	assert.ok(typeof prepared !== 'string');
	if (typeof prepared === 'string') return;
	assert.equal(prepared.originalMessage, 'look');
	assert.equal(prepared.command['message'], 'look');
	const images = prepared.command['images'] as Array<Record<string, unknown>>;
	assert.equal(images[0]['mimeType'], 'image/png');
	assert.equal(prepared.command['attachments'], undefined);
});

test('for a PiCode chat that owns the conversation, images are saved as files and named in the prompt', () => {
	const dir = mkdtempSync(join(tmpdir(), 'attachments-test-'));
	try {
		const prepared = preparePromptCommand({ type: 'prompt', message: 'look', images: [{ type: 'image', data: b64(png()), mimeType: 'image/png' }] }, dir, true);
		assert.ok(typeof prepared !== 'string');
		if (typeof prepared === 'string') return;
		const message = String(prepared.command['message']);
		assert.equal(prepared.command['images'], undefined);
		assert.match(message, /\[File attached: image-1\.png\]/);
		const folder = readdirSync(dir)[0];
		assert.ok(readFileSync(join(dir, folder, 'image-1.png')).length > 0);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('bad images are refused before reaching pi', () => {
	for (const images of [
		[{ type: 'image', data: 'not base64', mimeType: 'image/png' }],
		[{ type: 'image', data: b64(png().subarray(0, 20)), mimeType: 'image/png' }],
		Array.from({ length: 9 }, () => ({ type: 'image', data: b64(png()), mimeType: 'image/png' })),
	]) {
		const result = preparePromptCommand({ type: 'prompt', message: 'x', images }, undefined);
		assert.equal(typeof result, 'string', JSON.stringify(result).slice(0, 100));
	}
});

test('an attached file is saved under the uploads folder and its path is added to the prompt', () => {
	const dir = mkdtempSync(join(tmpdir(), 'attachments-test-'));
	try {
		const prepared = preparePromptCommand(
			{ type: 'prompt', message: 'read this', attachments: [{ name: '..\\notas.txt', mime: 'text/plain', data: b64(Buffer.from('hola')) }] },
			dir,
		);
		assert.ok(typeof prepared !== 'string');
		if (typeof prepared === 'string') return;
		const message = String(prepared.command['message']);
		assert.ok(message.startsWith('read this'));
		assert.match(message, /\[File attached: notas\.txt\]/);
		assert.equal(prepared.originalMessage, 'read this');
		const folders = readdirSync(dir);
		assert.equal(folders.length, 1);
		const saved = join(dir, folders[0], 'notas.txt');
		assert.equal(readFileSync(saved, 'utf8'), 'hola');
		assert.ok(message.includes(saved), 'the prompt names the file on the computer');
		assert.equal(prepared.command['attachments'], undefined);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('files are bounded, need a folder to be saved in, and unsafe names are cleaned', () => {
	const dir = mkdtempSync(join(tmpdir(), 'attachments-test-'));
	try {
		assert.equal(safeAttachmentName('../../evil?.txt'), 'evil_.txt');
		assert.equal(safeAttachmentName('a/b/..'), 'file');
		assert.equal(typeof preparePromptCommand({ type: 'prompt', message: 'x', attachments: [{ name: 'a.txt', data: b64(Buffer.from('a')) }] }, undefined), 'string');
		assert.equal(typeof preparePromptCommand({ type: 'prompt', message: 'x', attachments: [{ name: 'a.txt', data: 'bad' }] }, dir), 'string');
		assert.equal(typeof preparePromptCommand({ type: 'prompt', message: 'x', attachments: Array.from({ length: 5 }, () => ({ name: 'a.txt', data: b64(Buffer.from('a')) })) }, dir), 'string');
		const one = preparePromptCommand({ type: 'prompt', message: 'x', attachments: [{ name: 'a.txt', data: b64(Buffer.from('a')) }] }, dir);
		assert.ok(typeof one !== 'string');
		if (typeof one !== 'string') {
			const folder = readdirSync(dir)[0];
			assert.ok(statSync(join(dir, folder, 'a.txt')).isFile());
		}
		// A command that carries no attachments is handed to pi exactly as it came.
		const plain = preparePromptCommand({ type: 'prompt', message: 'hello' }, undefined);
		assert.ok(typeof plain !== 'string');
		if (typeof plain !== 'string') {
			assert.deepEqual(plain.command, { type: 'prompt', message: 'hello' });
		}
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
