/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The image viewer's arithmetic, kept apart from the window so it can be tested on its own:
 * zoom steps, fitting the picture on screen, resizing, cropping, and the format of a saved copy.
 */

export interface ISize {
	readonly width: number;
	readonly height: number;
}

export interface IPoint {
	readonly x: number;
	readonly y: number;
}

export interface IRect extends IPoint, ISize { }

/** The largest side a resized picture may have: big enough for any screen, small enough for a canvas. */
export const MAX_SIDE = 16384;

const ZOOM_STEPS = [0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8];
export const MIN_ZOOM = ZOOM_STEPS[0];
export const MAX_ZOOM = ZOOM_STEPS[ZOOM_STEPS.length - 1];

export function zoomIn(zoom: number): number {
	return ZOOM_STEPS.find(step => step > zoom + 1e-6) ?? MAX_ZOOM;
}

export function zoomOut(zoom: number): number {
	return [...ZOOM_STEPS].reverse().find(step => step < zoom - 1e-6) ?? MIN_ZOOM;
}

export function clampZoom(zoom: number): number {
	return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

/** The zoom that shows the whole picture in the box, never larger than its real size. */
export function fitScale(width: number, height: number, boxWidth: number, boxHeight: number): number {
	if (width <= 0 || height <= 0 || boxWidth <= 0 || boxHeight <= 0) {
		return 1;
	}
	return Math.min(1, boxWidth / width, boxHeight / height);
}

function side(value: number): number {
	return Math.min(MAX_SIDE, Math.max(1, Math.round(value)));
}

/** The new size when one side is typed in; with the lock on, the other side follows. */
export function resizeTo(size: ISize, changed: 'width' | 'height', value: number, keepRatio: boolean): ISize {
	if (!Number.isFinite(value)) {
		return size;
	}
	const typed = side(value);
	if (changed === 'width') {
		return { width: typed, height: keepRatio ? side(typed * size.height / size.width) : size.height };
	}
	return { width: keepRatio ? side(typed * size.width / size.height) : size.width, height: typed };
}

export function scaleBy(size: ISize, percent: number): ISize {
	return { width: side(size.width * percent / 100), height: side(size.height * percent / 100) };
}

/** The size after turning the picture by quarter turns (negative turns go the other way). */
export function rotatedSize(size: ISize, quarterTurns: number): ISize {
	return Math.abs(quarterTurns) % 2 === 1 ? { width: size.height, height: size.width } : size;
}

/** The box between two points in picture pixels, kept inside it; nothing when too small or the whole picture. */
export function cropFromPoints(start: IPoint, end: IPoint, size: ISize): IRect | undefined {
	const clampX = (x: number) => Math.min(size.width, Math.max(0, Math.round(x)));
	const clampY = (y: number) => Math.min(size.height, Math.max(0, Math.round(y)));
	const x = Math.min(clampX(start.x), clampX(end.x));
	const y = Math.min(clampY(start.y), clampY(end.y));
	const width = Math.max(clampX(start.x), clampX(end.x)) - x;
	const height = Math.max(clampY(start.y), clampY(end.y)) - y;
	if (width < 2 || height < 2 || (width === size.width && height === size.height)) {
		return undefined;
	}
	return { x, y, width, height };
}

/** The format a saved copy is written in, from the name it is saved under. */
export function saveFormat(fileName: string): { readonly mimeType: string; readonly quality: number | undefined } {
	const extension = /\.([^.\\/]+)$/.exec(fileName)?.[1].toLowerCase();
	if (extension === 'jpg' || extension === 'jpeg') {
		return { mimeType: 'image/jpeg', quality: 0.92 };
	}
	if (extension === 'webp') {
		return { mimeType: 'image/webp', quality: 0.92 };
	}
	return { mimeType: 'image/png', quality: undefined };
}

/** The name offered when saving: the original's, marked as edited when it was changed. */
export function editedFileName(name: string, edited: boolean): string {
	if (!edited) {
		return name;
	}
	const match = /^(.*)(\.[^.\\/]+)$/.exec(name);
	return match ? `${match[1]}-edited${match[2]}` : `${name}-edited.png`;
}
