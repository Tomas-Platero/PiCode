/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { JsonObject } from './protocol.js';

/** The largest image a phone may send in one prompt; the app shrinks bigger ones first. */
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_IMAGES = 8;
/** Files that are not images: uploaded to the computer and handed to pi as a path. */
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_FILES = 4;
/**
 * All images and files of one prompt together. The phone sends them in one WebSocket text
 * frame and OkHttp refuses frames over 16 MiB, so base64 must stay well below that:
 * 10 MiB of raw bytes are about 13.4 MiB in base64.
 */
export const MAX_TOTAL_FILE_BYTES = 10 * 1024 * 1024;

export interface PreparedCommand {
	readonly command: JsonObject;
	/** The text the person typed (without the attachment notes), for naming a new chat. */
	readonly originalMessage: string;
}

function decodeBase64(value: unknown): Buffer | undefined {
	if (typeof value !== 'string' || value.length === 0 || value.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
		return undefined;
	}
	return Buffer.from(value, 'base64');
}

/** The image type from its first and last bytes, only for whole PNG, JPEG, WebP or GIF files. */
export function sniffImage(bytes: Buffer): string | undefined {
	if (bytes.length < 16 || bytes.length > MAX_IMAGE_BYTES) {
		return undefined;
	}
	const starts = (...signature: number[]) => signature.every((byte, index) => bytes[index] === byte);
	if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) {
		const end = bytes.length - 8;
		return bytes[end] === 0x49 && bytes[end + 1] === 0x45 && bytes[end + 2] === 0x4e && bytes[end + 3] === 0x44 ? 'image/png' : undefined;
	}
	if (starts(0xff, 0xd8, 0xff)) {
		return bytes[bytes.length - 2] === 0xff && bytes[bytes.length - 1] === 0xd9 ? 'image/jpeg' : undefined;
	}
	if (starts(0x47, 0x49, 0x46, 0x38)) {
		return bytes[bytes.length - 1] === 0x3b ? 'image/gif' : undefined;
	}
	if (starts(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
		return 'image/webp';
	}
	return undefined;
}

/** A safe file name for the upload folder and for the note pi reads. */
export function safeAttachmentName(value: unknown): string {
	if (typeof value !== 'string') return 'file';
	const last = basename(value.replace(/\\/g, '/'));
	const cleaned = last.replace(/[\u0000-\u001f<>:"|?*[\]]/g, '_').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '');
	const name = cleaned.length === 0 || cleaned === '.' || cleaned === '..' ? 'file' : cleaned;
	if (name.length <= 120) return name;
	const dot = name.lastIndexOf('.');
	const ext = dot > 0 && name.length - dot <= 12 ? name.slice(dot) : '';
	return name.slice(0, 120 - ext.length) + ext;
}

function imagesOf(raw: unknown): { images: { bytes: Buffer; mimeType: string }[]; totalBytes: number; error?: string } {
	if (raw === undefined) return { images: [], totalBytes: 0 };
	if (!Array.isArray(raw) || raw.length > MAX_IMAGES) {
		return { images: [], totalBytes: 0, error: `At most ${MAX_IMAGES} images can be sent at once.` };
	}
	const images: { bytes: Buffer; mimeType: string }[] = [];
	let total = 0;
	for (const item of raw) {
		if (typeof item !== 'object' || item === null) return { images: [], totalBytes: 0, error: 'An image is not valid.' };
		const value = item as Record<string, unknown>;
		const bytes = decodeBase64(value['data']);
		if (bytes === undefined) return { images: [], totalBytes: 0, error: 'An image is not valid base64.' };
		if (bytes.length > MAX_IMAGE_BYTES) return { images: [], totalBytes: 0, error: 'An image is larger than 8 MB.' };
		total += bytes.length;
		if (total > MAX_TOTAL_FILE_BYTES) return { images: [], totalBytes: 0, error: 'The attachments are larger than 10 MB together.' };
		const mimeType = sniffImage(bytes);
		if (mimeType === undefined) return { images: [], totalBytes: 0, error: 'Only complete PNG, JPEG, WebP or GIF images can be sent.' };
		images.push({ bytes, mimeType });
	}
	return { images, totalBytes: total };
}

function extensionOf(mimeType: string): string {
	return mimeType === 'image/png' ? 'png' : mimeType === 'image/jpeg' ? 'jpg' : mimeType === 'image/webp' ? 'webp' : 'gif';
}

function noteFor(name: string, path: string): string {
	return `\n\n[File attached: ${name}]\nPath on this computer: ${path}`;
}

/**
 * Validates the attachments of a `prompt`/`steer`/`follow_up` command, saves uploaded files under
 * `uploadsDir`, and returns the command pi should receive: clean images plus a text note naming
 * each saved file's path so pi's tools can read it. `issues` are the already framed texts of the
 * issues the person attached: they go last. Non-attachment commands pass through unchanged.
 */
export function preparePromptCommand(command: JsonObject, uploadsDir: string | undefined, saveImagesAsFiles = false, issues: readonly { readonly key: string; readonly text: string }[] = []): PreparedCommand | string {
	const type = typeof command['type'] === 'string' ? command['type'] : '';
	const originalMessage = typeof command['message'] === 'string' ? command['message'] : '';
	if (type !== 'prompt' && type !== 'steer' && type !== 'follow_up') {
		return { command, originalMessage };
	}
	if (command['message'] !== undefined && typeof command['message'] !== 'string') {
		return 'The message must be text.';
	}
	const imageResult = imagesOf(command['images']);
	if (imageResult.error !== undefined) return imageResult.error;
	const rawAttachments = command['attachments'];
	const notes: string[] = [];
	const savedNames: string[] = [];
	if (rawAttachments !== undefined) {
		if (!Array.isArray(rawAttachments) || rawAttachments.length > MAX_FILES) {
			return `At most ${MAX_FILES} files can be sent at once.`;
		}
		if (rawAttachments.length > 0 && uploadsDir === undefined) {
			return 'Files cannot be sent to this bridge right now.';
		}
		let total = imageResult.totalBytes;
		const saved: { name: string; data: Buffer }[] = [];
		for (const item of rawAttachments) {
			if (typeof item !== 'object' || item === null) return 'An attached file is not valid.';
			const value = item as Record<string, unknown>;
			const bytes = decodeBase64(value['data']);
			if (bytes === undefined) return 'An attached file is not valid base64.';
			if (bytes.length > MAX_FILE_BYTES) return 'An attached file is larger than 10 MB.';
			total += bytes.length;
			if (total > MAX_TOTAL_FILE_BYTES) return 'The attachments are larger than 10 MB together.';
			const safeName = safeAttachmentName(value['name']);
			saved.push({ name: safeName, data: bytes });
			savedNames.push(safeName);
		}
		if (saved.length > 0 && uploadsDir !== undefined) {
			const folder = join(uploadsDir, randomUUID());
			try {
				mkdirSync(folder, { recursive: true });
				for (const file of saved) {
					const path = join(folder, file.name);
					writeFileSync(path, file.data);
					notes.push(noteFor(file.name, path));
				}
			} catch {
				return 'The attached files could not be saved on the computer.';
			}
		}
	}
	let message = originalMessage + notes.join('');
	let forwardedImages: JsonObject[] = [];
	if (imageResult.images.length > 0 && saveImagesAsFiles) {
		if (uploadsDir === undefined) {
			return 'Files cannot be sent to this bridge right now.';
		}
		const folder = join(uploadsDir, randomUUID());
		try {
			mkdirSync(folder, { recursive: true });
			imageResult.images.forEach((image, index) => {
				const name = `image-${index + 1}.${extensionOf(image.mimeType)}`;
				const path = join(folder, name);
				writeFileSync(path, image.bytes);
				notes.push(noteFor(name, path));
				savedNames.push(name);
			});
		} catch {
			return 'The attached images could not be saved on the computer.';
		}
		message = originalMessage + notes.join('');
	} else if (imageResult.images.length > 0) {
		forwardedImages = imageResult.images.map(image => ({ type: 'image', data: image.bytes.toString('base64'), mimeType: image.mimeType }));
	}
	if (message.trim().length === 0 && imageResult.images.length > 0) {
		message = 'See the attached image.';
	}
	if (issues.length > 0) {
		message = [message, ...issues.map(issue => issue.text)].filter(part => part.trim().length > 0).join('\n\n');
		savedNames.push(...issues.map(issue => issue.key));
	}
	const forwarded: JsonObject = {
		type,
		message,
		...(forwardedImages.length > 0 ? { images: forwardedImages } : {}),
		...(typeof command['streamingBehavior'] === 'string' ? { streamingBehavior: command['streamingBehavior'] } : {}),
	};
	const named = originalMessage.trim().length > 0
		? originalMessage
		: savedNames.length > 0 ? savedNames.join(', ') : imageResult.images.length > 0 ? 'Image' : message.trim();
	return { command: forwarded, originalMessage: named };
}
