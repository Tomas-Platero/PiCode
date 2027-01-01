/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { localize } from '../../../../nls.js';
import { IDialogService, IFileDialogService } from '../../../../platform/dialogs/common/dialogs.js';
import { IFileService } from '../../../../platform/files/common/files.js';
import { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';

const SIZE = 96;
const MAX_BYTES = 10 * 1024 * 1024;

const TYPES: Readonly<Record<string, string>> = {
	png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml',
};

/** What `squarePicture` makes: nothing else is ever drawn from storage. */
export function isSquarePicture(value: unknown): value is string {
	return typeof value === 'string' && value.startsWith('data:image/png;base64,');
}

/**
 * A picture as a small square PNG: cropped to its centre and shrunk to 96 px, so it stays light in
 * the profile and in the cloud copy, and draws the same everywhere. With `logo`, one with a
 * transparent background keeps its whole shape, on white or on dark, whichever it reads better on.
 */
async function squarePicture(content: Blob, logo: boolean): Promise<string | undefined> {
	const blobUrl = URL.createObjectURL(content);
	try {
		const image = new Image();
		image.src = blobUrl;
		await image.decode();
		const canvas = document.createElement('canvas');
		canvas.width = SIZE;
		canvas.height = SIZE;
		const context = canvas.getContext('2d');
		if (!context) {
			return undefined;
		}
		const width = image.naturalWidth || SIZE;
		const height = image.naturalHeight || SIZE;
		const side = Math.min(width, height);
		context.imageSmoothingQuality = 'high';
		context.drawImage(image, (width - side) / 2, (height - side) / 2, side, side, 0, 0, SIZE, SIZE);
		const ground = logo ? groundFor(context.getImageData(0, 0, SIZE, SIZE).data) : undefined;
		if (ground) {
			const scale = SIZE * 0.78 / Math.max(width, height);
			context.fillStyle = ground;
			context.fillRect(0, 0, SIZE, SIZE);
			context.drawImage(image, (SIZE - width * scale) / 2, (SIZE - height * scale) / 2, width * scale, height * scale);
		}
		return canvas.toDataURL('image/png');
	} finally {
		URL.revokeObjectURL(blobUrl);
	}
}

/** The background a picture with transparent parts needs; nothing when it fills its square. */
function groundFor(pixels: Uint8ClampedArray): string | undefined {
	let clear = 0;
	let solid = 0;
	let light = 0;
	for (let i = 0; i < pixels.length; i += 4) {
		const alpha = pixels[i + 3] / 255;
		clear += 1 - alpha;
		solid += alpha;
		light += alpha * (0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]) / 255;
	}
	if (clear < pixels.length / 4 * 0.02) {
		return undefined;
	}
	return solid > 0 && light / solid > 0.8 ? '#1b2130' : '#ffffff';
}

function typeOf(name: string): string | undefined {
	return TYPES[name.split('.').pop()?.toLowerCase() ?? ''];
}

async function readPicture(dialogService: IDialogService, read: () => Promise<Blob>, logo: boolean): Promise<string | undefined> {
	try {
		return await squarePicture(await read(), logo);
	} catch {
		void dialogService.info(localize('picodePm.imageFailed', "That picture couldn't be opened. Try a PNG or JPG."));
		return undefined;
	}
}

/** Asks for a picture on this computer. */
export async function pickSquarePicture(accessor: ServicesAccessor, logo = false): Promise<string | undefined> {
	const fileDialogService = accessor.get(IFileDialogService);
	const fileService = accessor.get(IFileService);
	const dialogService = accessor.get(IDialogService);
	const picked = await fileDialogService.showOpenDialog({
		title: localize('picodePm.pickImage', "Choose a picture"),
		canSelectFiles: true,
		canSelectFolders: false,
		canSelectMany: false,
		filters: [{ name: localize('picodePm.images', "Images"), extensions: Object.keys(TYPES) }],
	});
	const resource = picked?.[0];
	if (resource === undefined) {
		return undefined;
	}
	return readPicture(dialogService, async () => {
		const content = await fileService.readFile(resource, { limits: { size: MAX_BYTES } });
		return new Blob([content.value.buffer as BlobPart], { type: typeOf(resource.path) ?? 'image/png' });
	}, logo);
}

/** A picture dropped on the window. */
export function dropSquarePicture(accessor: ServicesAccessor, file: File, logo = false): Promise<string | undefined> {
	return readPicture(accessor.get(IDialogService), async () => {
		const type = typeOf(file.name);
		if (!type || file.size > MAX_BYTES) {
			throw new Error('Not a picture this can open');
		}
		return new Blob([await file.arrayBuffer()], { type });
	}, logo);
}
