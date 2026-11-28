/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import './media/picodeImageViewer.css';
import { $, addDisposableListener, append, clearNode, EventType, getWindow } from '../../../../base/browser/dom.js';
import { StandardKeyboardEvent } from '../../../../base/browser/keyboardEvent.js';
import { VSBuffer } from '../../../../base/common/buffer.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { KeyCode, KeyMod } from '../../../../base/common/keyCodes.js';
import { DisposableStore } from '../../../../base/common/lifecycle.js';
import { Schemas } from '../../../../base/common/network.js';
import { basename, joinPath } from '../../../../base/common/resources.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { URI } from '../../../../base/common/uri.js';
import { generateUuid } from '../../../../base/common/uuid.js';
import { localize, localize2 } from '../../../../nls.js';
import { Action2, registerAction2 } from '../../../../platform/actions/common/actions.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IFileDialogService } from '../../../../platform/dialogs/common/dialogs.js';
import { IFileService } from '../../../../platform/files/common/files.js';
import { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { IOpenerService } from '../../../../platform/opener/common/opener.js';
import { IWorkbenchLayoutService } from '../../../services/layout/browser/layoutService.js';
import { IChatWidgetService } from '../../chat/browser/chat.js';
import { clampZoom, cropFromPoints, editedFileName, fitScale, type IPoint, type IRect, type ISize, resizeTo, saveFormat, scaleBy, zoomIn, zoomOut } from './picodeImageViewerData.js';

/**
 * The chat's image preview: clicking a picture in an answer opens it in a window over the dimmed
 * workbench, where it can be zoomed and moved, turned, flipped, cropped and resized, then copied,
 * saved, added back to the chat or opened where it lives. Edits never touch the original: they
 * only go somewhere when the copy is saved, copied or attached.
 */
export const PICODE_OPEN_IMAGE_COMMAND_ID = 'picode.chat.openImage';

export interface IPicodeImageViewerEntry {
	/** The file behind the picture, when there is one (`file:` or another scheme the editor reads). */
	readonly resource?: string;
	/** What the chat shows, used when the file cannot be read. */
	readonly src: string;
}

export interface IPicodeImageViewerArgs {
	readonly images: readonly IPicodeImageViewerEntry[];
	readonly index: number;
}

type Mode = 'view' | 'crop' | 'resize';

const SVG_NS = 'http://www.w3.org/2000/svg';
/** Drawn icons for what codicons do not have: turning, flipping and cropping. */
const DRAWN_ICONS: Readonly<Record<string, readonly string[]>> = {
	rotateLeft: ['M3 8a5 5 0 1 0 1.5-3.5', 'M3 2v3.2h3.2'],
	rotateRight: ['M13 8a5 5 0 1 1-1.5-3.5', 'M13 2v3.2H9.8'],
	flipHorizontal: ['M8 1.5v13', 'M6 4 2 12h4z', 'M10 4l4 8h-4z'],
	flipVertical: ['M1.5 8h13', 'M4 6l8-4v4z', 'M4 10l8 4v-4z'],
	crop: ['M4 1v11h11', 'M1 4h11v11'],
};

function drawnIcon(name: keyof typeof DRAWN_ICONS): SVGElement {
	const svg = document.createElementNS(SVG_NS, 'svg');
	svg.setAttribute('viewBox', '0 0 16 16');
	svg.setAttribute('aria-hidden', 'true');
	for (const d of DRAWN_ICONS[name]) {
		const path = document.createElementNS(SVG_NS, 'path');
		path.setAttribute('d', d);
		svg.appendChild(path);
	}
	return svg;
}

function newCanvas(win: Window, size: ISize): HTMLCanvasElement {
	const canvas = win.document.createElement('canvas');
	canvas.width = size.width;
	canvas.height = size.height;
	return canvas;
}

function context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
	const ctx = canvas.getContext('2d');
	if (!ctx) {
		throw new Error('No 2D canvas');
	}
	ctx.imageSmoothingEnabled = true;
	ctx.imageSmoothingQuality = 'high';
	return ctx;
}

function rotate(win: Window, source: HTMLCanvasElement, clockwise: boolean): HTMLCanvasElement {
	const canvas = newCanvas(win, { width: source.height, height: source.width });
	const ctx = context(canvas);
	ctx.translate(canvas.width / 2, canvas.height / 2);
	ctx.rotate((clockwise ? 1 : -1) * Math.PI / 2);
	ctx.drawImage(source, -source.width / 2, -source.height / 2);
	return canvas;
}

function flip(win: Window, source: HTMLCanvasElement, horizontal: boolean): HTMLCanvasElement {
	const canvas = newCanvas(win, source);
	const ctx = context(canvas);
	ctx.translate(horizontal ? canvas.width : 0, horizontal ? 0 : canvas.height);
	ctx.scale(horizontal ? -1 : 1, horizontal ? 1 : -1);
	ctx.drawImage(source, 0, 0);
	return canvas;
}

function crop(win: Window, source: HTMLCanvasElement, rect: IRect): HTMLCanvasElement {
	const canvas = newCanvas(win, rect);
	context(canvas).drawImage(source, rect.x, rect.y, rect.width, rect.height, 0, 0, rect.width, rect.height);
	return canvas;
}

/** Scales in halves first when shrinking a lot, so the result stays sharp instead of grainy. */
function resize(win: Window, source: HTMLCanvasElement, size: ISize): HTMLCanvasElement {
	let current = source;
	while (current.width / 2 >= size.width && current.height / 2 >= size.height) {
		const half = newCanvas(win, { width: Math.round(current.width / 2), height: Math.round(current.height / 2) });
		context(half).drawImage(current, 0, 0, half.width, half.height);
		current = half;
	}
	const canvas = newCanvas(win, size);
	context(canvas).drawImage(current, 0, 0, size.width, size.height);
	return canvas;
}

function toBlob(canvas: HTMLCanvasElement, mimeType: string, quality?: number): Promise<Blob> {
	return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not encode the image')), mimeType, quality));
}

function showImageViewer(accessor: ServicesAccessor, args: IPicodeImageViewerArgs): void {
	const layoutService = accessor.get(IWorkbenchLayoutService);
	const fileService = accessor.get(IFileService);
	const fileDialogService = accessor.get(IFileDialogService);
	const chatWidgetService = accessor.get(IChatWidgetService);
	const commandService = accessor.get(ICommandService);
	const openerService = accessor.get(IOpenerService);

	const images = args.images.filter(image => typeof image?.src === 'string' || typeof image?.resource === 'string');
	if (images.length === 0) {
		return;
	}
	let index = Math.min(Math.max(0, args.index | 0), images.length - 1);

	const container = layoutService.activeContainer;
	const win = getWindow(container);
	const disposables = new DisposableStore();
	const objectUrls: string[] = [];
	disposables.add({ dispose: () => objectUrls.forEach(url => URL.revokeObjectURL(url)) });
	const previousFocus = win.document.activeElement as HTMLElement | null;
	const close = () => {
		disposables.dispose();
		previousFocus?.focus?.();
	};

	// The window: the dimmed backdrop, a bar on top, the picture, and the tools below.
	const backdrop = append(container, $('.picode-image-viewer', { role: 'dialog', 'aria-modal': 'true', 'aria-label': localize('picode.imageViewer.title', "Image preview"), tabindex: '-1' }));
	disposables.add({ dispose: () => backdrop.remove() });

	const top = append(backdrop, $('.picode-image-viewer-top'));
	const heading = append(top, $('.picode-image-viewer-heading'));
	append(heading, $(`span.picode-image-viewer-heading-icon${ThemeIcon.asCSSSelector(Codicon.fileMedia)}`));
	const nameLabel = append(heading, $('span.picode-image-viewer-name'));
	const detailLabel = append(heading, $('span.picode-image-viewer-detail'));
	const editedBadge = append(heading, $('span.picode-image-viewer-badge'));
	editedBadge.textContent = localize('picode.imageViewer.edited', "Edited");
	const topActions = append(top, $('.picode-image-viewer-actions'));

	const stage = append(backdrop, $('.picode-image-viewer-stage'));
	const frame = append(stage, $('.picode-image-viewer-frame'));
	const selection = append(stage, $('.picode-image-viewer-selection'));
	const message = append(stage, $('.picode-image-viewer-message'));
	const previous = append(backdrop, $(`button.picode-image-viewer-nav.previous${ThemeIcon.asCSSSelector(Codicon.chevronLeft)}`, { type: 'button', title: localize('picode.imageViewer.previous', "Previous image"), 'aria-label': localize('picode.imageViewer.previous', "Previous image") }));
	const next = append(backdrop, $(`button.picode-image-viewer-nav.next${ThemeIcon.asCSSSelector(Codicon.chevronRight)}`, { type: 'button', title: localize('picode.imageViewer.next', "Next image"), 'aria-label': localize('picode.imageViewer.next', "Next image") }));

	const bottom = append(backdrop, $('.picode-image-viewer-bottom'));
	const tools = append(bottom, $('.picode-image-viewer-tools'));
	const panel = append(bottom, $('.picode-image-viewer-panel'));
	const toast = append(backdrop, $('.picode-image-viewer-toast', { role: 'status', 'aria-live': 'polite' }));

	// What is on screen.
	let history: HTMLCanvasElement[] = [];
	let name = '';
	let resource: URI | undefined;
	let zoom = 1;
	let fitted = true;
	let pan: IPoint = { x: 0, y: 0 };
	let mode: Mode = 'view';
	let loading = 0;
	const current = () => history[history.length - 1] as HTMLCanvasElement | undefined;
	const edited = () => history.length > 1;

	let toastTimer: ReturnType<typeof setTimeout> | undefined;
	disposables.add({ dispose: () => clearTimeout(toastTimer) });
	const say = (text: string, error = false) => {
		toast.textContent = text;
		toast.classList.toggle('error', error);
		toast.classList.add('visible');
		clearTimeout(toastTimer);
		toastTimer = setTimeout(() => toast.classList.remove('visible'), 2200);
	};

	const button = (parent: HTMLElement, icon: ThemeIcon | keyof typeof DRAWN_ICONS, label: string, run: () => void, keys?: string, text?: string): HTMLButtonElement => {
		const element = append(parent, $('button.picode-image-viewer-button', { type: 'button', 'aria-label': label, title: keys ? `${label} (${keys})` : label })) as HTMLButtonElement;
		if (typeof icon === 'string') {
			element.appendChild(drawnIcon(icon));
		} else {
			append(element, $(`span${ThemeIcon.asCSSSelector(icon)}`));
		}
		if (text) {
			element.classList.add('labelled');
			append(element, $('span.picode-image-viewer-button-label')).textContent = text;
		}
		disposables.add(addDisposableListener(element, EventType.CLICK, e => {
			e.stopPropagation();
			run();
		}));
		return element;
	};
	const separator = (parent: HTMLElement) => append(parent, $('span.picode-image-viewer-separator'));

	// Layout: the picture centred, scaled by the zoom and moved by the pan.
	const stageSize = (): ISize => ({ width: Math.max(1, stage.clientWidth - 48), height: Math.max(1, stage.clientHeight - 48) });
	const clampPan = () => {
		const canvas = current();
		if (!canvas) {
			return;
		}
		const maxX = Math.max(0, (canvas.width * zoom - stage.clientWidth) / 2 + 24);
		const maxY = Math.max(0, (canvas.height * zoom - stage.clientHeight) / 2 + 24);
		pan = { x: Math.min(maxX, Math.max(-maxX, pan.x)), y: Math.min(maxY, Math.max(-maxY, pan.y)) };
	};
	const layout = () => {
		const canvas = current();
		if (!canvas) {
			return;
		}
		if (fitted) {
			const box = stageSize();
			zoom = fitScale(canvas.width, canvas.height, box.width, box.height);
			pan = { x: 0, y: 0 };
		}
		clampPan();
		canvas.style.width = `${canvas.width * zoom}px`;
		canvas.style.height = `${canvas.height * zoom}px`;
		frame.style.transform = `translate(${pan.x}px, ${pan.y}px)`;
		frame.classList.toggle('pannable', mode === 'view' && (canvas.width * zoom > stage.clientWidth || canvas.height * zoom > stage.clientHeight));
		zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
		detailLabel.textContent = images.length > 1
			? localize('picode.imageViewer.detailMany', "{0} of {1} · {2} × {3} px", index + 1, images.length, canvas.width, canvas.height)
			: localize('picode.imageViewer.detail', "{0} × {1} px", canvas.width, canvas.height);
		editedBadge.classList.toggle('visible', edited());
		undoButton.disabled = !edited();
		resetButton.disabled = !edited();
	};
	const setZoom = (value: number) => {
		const before = zoom;
		zoom = clampZoom(value);
		fitted = false;
		pan = { x: pan.x * zoom / before, y: pan.y * zoom / before };
		layout();
	};
	const show = () => {
		clearNode(frame);
		const canvas = current();
		if (canvas) {
			frame.appendChild(canvas);
		}
		layout();
	};
	const apply = (change: (source: HTMLCanvasElement) => HTMLCanvasElement) => {
		const canvas = current();
		if (!canvas) {
			return;
		}
		try {
			history.push(change(canvas));
			if (history.length > 30) {
				history.splice(1, 1);
			}
		} catch {
			say(localize('picode.imageViewer.editFailed', "That change didn't work on this image."), true);
			return;
		}
		fitted = true;
		show();
	};

	// Loading: the file's own bytes when it can be read, else what the chat already shows.
	const load = async () => {
		const ticket = ++loading;
		const entry = images[index];
		setMode('view');
		history = [];
		clearNode(frame);
		message.textContent = '';
		backdrop.classList.add('loading');
		previous.classList.toggle('visible', images.length > 1);
		next.classList.toggle('visible', images.length > 1);
		resource = undefined;
		try {
			resource = entry.resource ? URI.parse(entry.resource) : undefined;
		} catch {
			resource = undefined;
		}
		name = resource ? basename(resource) : decodeURIComponent(entry.src.split(/[\\/?#]/).filter(Boolean).pop() ?? 'image') || 'image';
		nameLabel.textContent = name;
		openButton.classList.toggle('hidden', !resource);
		revealButton.classList.toggle('hidden', resource?.scheme !== Schemas.file);
		let src = entry.src;
		if (resource) {
			try {
				const bytes = (await fileService.readFile(resource)).value.buffer;
				const url = URL.createObjectURL(new Blob([bytes.slice().buffer]));
				objectUrls.push(url);
				src = url;
			} catch {
				// The chat's own copy still shows.
			}
		}
		try {
			const picture = new win.Image();
			picture.src = src;
			await picture.decode();
			if (ticket !== loading || disposables.isDisposed) {
				return;
			}
			const canvas = newCanvas(win, { width: picture.naturalWidth, height: picture.naturalHeight });
			context(canvas).drawImage(picture, 0, 0);
			history = [canvas];
			fitted = true;
			show();
		} catch {
			if (ticket === loading) {
				message.textContent = localize('picode.imageViewer.loadFailed', "This image couldn't be opened. It may have been moved or deleted.");
			}
		} finally {
			if (ticket === loading) {
				backdrop.classList.remove('loading');
			}
		}
	};
	const go = (delta: number) => {
		if (images.length > 1) {
			index = (index + delta + images.length) % images.length;
			void load();
		}
	};

	// Copy, save, add to the chat, open where it lives.
	const encoded = async (mimeType: string, quality?: number): Promise<Uint8Array> => {
		const canvas = current();
		if (!canvas) {
			throw new Error('Nothing to encode');
		}
		return new Uint8Array(await (await toBlob(canvas, mimeType, quality)).arrayBuffer());
	};
	const copy = async () => {
		const canvas = current();
		if (!canvas) {
			return;
		}
		try {
			const blob = await toBlob(canvas, 'image/png');
			await win.navigator.clipboard.write([new win.ClipboardItem({ 'image/png': blob })]);
			say(localize('picode.imageViewer.copied', "Copied. Paste it wherever you like."));
		} catch {
			say(localize('picode.imageViewer.copyFailed', "The image couldn't be copied."), true);
		}
	};
	const save = async () => {
		if (!current()) {
			return;
		}
		const target = await fileDialogService.showSaveDialog({
			title: localize('picode.imageViewer.saveTitle', "Save image"),
			defaultUri: joinPath(await fileDialogService.defaultFilePath(), editedFileName(name, edited())),
			filters: [{ name: localize('picode.imageViewer.images', "Images"), extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
		});
		if (!target || disposables.isDisposed) {
			return;
		}
		try {
			const format = saveFormat(basename(target));
			await fileService.writeFile(target, VSBuffer.wrap(await encoded(format.mimeType, format.quality)));
			say(localize('picode.imageViewer.saved', "Saved as {0}.", basename(target)));
		} catch {
			say(localize('picode.imageViewer.saveFailed', "The image couldn't be saved there."), true);
		}
	};
	const attach = async () => {
		const widget = chatWidgetService.lastFocusedWidget;
		if (!widget) {
			say(localize('picode.imageViewer.noChat', "Open a chat first, then add the image to it."), true);
			return;
		}
		try {
			const value = await encoded('image/png');
			widget.attachmentModel.addContext({ kind: 'image', id: generateUuid(), name: editedFileName(name.replace(/\.[^.]+$/, '.png'), edited()), value, mimeType: 'image/png', isURL: false });
			close();
			widget.focusInput();
		} catch {
			say(localize('picode.imageViewer.attachFailed', "The image couldn't be added to the chat."), true);
		}
	};

	// The bar on top.
	button(topActions, Codicon.copy, localize('picode.imageViewer.copy', "Copy image"), () => void copy(), 'Ctrl+C');
	button(topActions, Codicon.saveAs, localize('picode.imageViewer.save', "Save as…"), () => void save(), 'Ctrl+S');
	button(topActions, Codicon.attach, localize('picode.imageViewer.attach', "Add to chat"), () => void attach(), undefined, localize('picode.imageViewer.attachShort', "Add to chat"));
	const openButton = button(topActions, Codicon.goToFile, localize('picode.imageViewer.open', "Open in editor"), () => {
		if (resource) {
			close();
			void openerService.open(resource, { openToSide: false });
		}
	});
	const revealButton = button(topActions, Codicon.folderOpened, localize('picode.imageViewer.reveal', "Show in folder"), () => {
		if (resource) {
			void commandService.executeCommand('revealFileInOS', resource);
		}
	});
	separator(topActions);
	button(topActions, Codicon.close, localize('picode.imageViewer.close', "Close"), close, 'Esc');

	// The tools below: view, then edits, then undo.
	button(tools, Codicon.zoomOut, localize('picode.imageViewer.zoomOut', "Zoom out"), () => setZoom(zoomOut(zoom)), '-');
	const zoomLabel = append(tools, $('button.picode-image-viewer-zoom', { type: 'button', title: localize('picode.imageViewer.fit', "Fit to window") + ' (0)' }));
	disposables.add(addDisposableListener(zoomLabel, EventType.CLICK, e => {
		e.stopPropagation();
		fitted = true;
		layout();
	}));
	button(tools, Codicon.zoomIn, localize('picode.imageViewer.zoomIn', "Zoom in"), () => setZoom(zoomIn(zoom)), '+');
	button(tools, Codicon.screenNormal, localize('picode.imageViewer.actualSize', "Actual size"), () => setZoom(1), '1');
	separator(tools);
	button(tools, 'rotateLeft', localize('picode.imageViewer.rotateLeft', "Rotate left"), () => apply(source => rotate(win, source, false)), 'Shift+R');
	button(tools, 'rotateRight', localize('picode.imageViewer.rotateRight', "Rotate right"), () => apply(source => rotate(win, source, true)), 'R');
	button(tools, 'flipHorizontal', localize('picode.imageViewer.flipHorizontal', "Flip horizontally"), () => apply(source => flip(win, source, true)), 'H');
	button(tools, 'flipVertical', localize('picode.imageViewer.flipVertical', "Flip vertically"), () => apply(source => flip(win, source, false)), 'V');
	const cropButton = button(tools, 'crop', localize('picode.imageViewer.crop', "Crop"), () => setMode(mode === 'crop' ? 'view' : 'crop'), 'C');
	const resizeButton = button(tools, Codicon.symbolRuler, localize('picode.imageViewer.resize', "Resize"), () => setMode(mode === 'resize' ? 'view' : 'resize'), 'S');
	separator(tools);
	const undoButton = button(tools, Codicon.discard, localize('picode.imageViewer.undo', "Undo"), () => {
		if (edited()) {
			history.pop();
			fitted = true;
			show();
		}
	}, 'Ctrl+Z');
	const resetButton = button(tools, Codicon.refresh, localize('picode.imageViewer.reset', "Back to the original"), () => {
		history = history.slice(0, 1);
		fitted = true;
		show();
	});

	// Crop: drag a box over the picture, then keep it.
	let cropStart: IPoint | undefined;
	let cropRect: IRect | undefined;
	const toPicture = (event: MouseEvent): IPoint => {
		const canvas = current()!;
		const box = canvas.getBoundingClientRect();
		return { x: (event.clientX - box.left) / zoom, y: (event.clientY - box.top) / zoom };
	};
	const drawSelection = () => {
		const canvas = current();
		selection.classList.toggle('visible', !!cropRect && !!canvas);
		if (!cropRect || !canvas) {
			return;
		}
		const box = canvas.getBoundingClientRect();
		const area = stage.getBoundingClientRect();
		selection.style.left = `${box.left - area.left + cropRect.x * zoom}px`;
		selection.style.top = `${box.top - area.top + cropRect.y * zoom}px`;
		selection.style.width = `${cropRect.width * zoom}px`;
		selection.style.height = `${cropRect.height * zoom}px`;
		selection.dataset.size = `${cropRect.width} × ${cropRect.height}`;
		cropApply.disabled = false;
	};

	// The panel under the tools, for crop and resize.
	let cropApply: HTMLButtonElement;
	let widthInput: HTMLInputElement | undefined;
	let heightInput: HTMLInputElement | undefined;
	let keepRatio = true;
	let target: ISize = { width: 1, height: 1 };
	const panelButton = (label: string, run: () => void, primary = false): HTMLButtonElement => {
		const element = append(panel, $(`button.picode-image-viewer-panel-button${primary ? '.primary' : ''}`, { type: 'button' })) as HTMLButtonElement;
		element.textContent = label;
		disposables.add(addDisposableListener(element, EventType.CLICK, e => {
			e.stopPropagation();
			run();
		}));
		return element;
	};
	const applyCrop = () => {
		const rect = cropRect;
		if (rect) {
			setMode('view');
			apply(source => crop(win, source, rect));
		}
	};
	const applyResize = () => {
		const size = target;
		const canvas = current();
		setMode('view');
		if (canvas && (size.width !== canvas.width || size.height !== canvas.height)) {
			apply(source => resize(win, source, size));
		}
	};
	const sizeField = (label: string, side: 'width' | 'height'): HTMLInputElement => {
		const field = append(panel, $('label.picode-image-viewer-field'));
		append(field, $('span')).textContent = label;
		const input = append(field, $('input', { type: 'number', min: '1', max: '16384', step: '1' })) as HTMLInputElement;
		input.value = String(target[side]);
		disposables.add(addDisposableListener(input, EventType.INPUT, () => {
			const canvas = current();
			if (!canvas) {
				return;
			}
			target = resizeTo(keepRatio ? canvas : target, side, Number(input.value), keepRatio);
			const other = side === 'width' ? heightInput : widthInput;
			if (other) {
				other.value = String(target[side === 'width' ? 'height' : 'width']);
			}
		}));
		disposables.add(addDisposableListener(input, EventType.KEY_DOWN, e => {
			if (e.key === 'Enter') {
				e.preventDefault();
				e.stopPropagation();
				applyResize();
			}
		}));
		return input;
	};
	function setMode(value: Mode): void {
		mode = value;
		backdrop.dataset.mode = value;
		cropButton.classList.toggle('active', value === 'crop');
		resizeButton.classList.toggle('active', value === 'resize');
		cropStart = undefined;
		cropRect = undefined;
		selection.classList.remove('visible');
		clearNode(panel);
		widthInput = heightInput = undefined;
		panel.classList.toggle('visible', value !== 'view');
		const canvas = current();
		if (value === 'crop' && canvas) {
			append(panel, $('span.picode-image-viewer-hint')).textContent = localize('picode.imageViewer.cropHint', "Drag over the image to choose the part you want to keep.");
			panelButton(localize('picode.imageViewer.cancel', "Cancel"), () => setMode('view'));
			cropApply = panelButton(localize('picode.imageViewer.cropApply', "Crop"), applyCrop, true);
			cropApply.disabled = true;
		} else if (value === 'resize' && canvas) {
			target = { width: canvas.width, height: canvas.height };
			widthInput = sizeField(localize('picode.imageViewer.width', "Width"), 'width');
			const lock = append(panel, $(`button.picode-image-viewer-lock${ThemeIcon.asCSSSelector(Codicon.lock)}`, { type: 'button', 'aria-pressed': 'true', title: localize('picode.imageViewer.keepRatio', "Keep proportions") }));
			disposables.add(addDisposableListener(lock, EventType.CLICK, e => {
				e.stopPropagation();
				keepRatio = !keepRatio;
				lock.setAttribute('aria-pressed', String(keepRatio));
				lock.className = `picode-image-viewer-lock ${ThemeIcon.asClassName(keepRatio ? Codicon.lock : Codicon.unlock)}`;
				if (keepRatio && current() && heightInput) {
					target = resizeTo(current()!, 'width', target.width, true);
					heightInput.value = String(target.height);
				}
			}));
			heightInput = sizeField(localize('picode.imageViewer.height', "Height"), 'height');
			for (const percent of [25, 50, 75, 200]) {
				const chip = panelButton(`${percent}%`, () => {
					const source = current();
					if (source) {
						target = scaleBy(source, percent);
						widthInput!.value = String(target.width);
						heightInput!.value = String(target.height);
					}
				});
				chip.classList.add('chip');
			}
			panelButton(localize('picode.imageViewer.cancel', "Cancel"), () => setMode('view'));
			panelButton(localize('picode.imageViewer.resizeApply', "Resize"), applyResize, true);
			widthInput.focus();
			widthInput.select();
		}
		if (current()) {
			layout();
		}
	}

	// Pointer: drag to move a big picture around, or to draw the crop box.
	let drag: { readonly x: number; readonly y: number; readonly pan: IPoint } | undefined;
	disposables.add(addDisposableListener(stage, EventType.POINTER_DOWN, (e: PointerEvent) => {
		const canvas = current();
		if (!canvas || e.button !== 0) {
			return;
		}
		if (mode === 'crop') {
			const box = canvas.getBoundingClientRect();
			if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) {
				return;
			}
			cropStart = toPicture(e);
			cropRect = undefined;
		} else if (frame.classList.contains('pannable')) {
			drag = { x: e.clientX, y: e.clientY, pan };
			frame.classList.add('dragging');
		} else {
			return;
		}
		stage.setPointerCapture(e.pointerId);
		e.preventDefault();
	}));
	disposables.add(addDisposableListener(stage, EventType.POINTER_MOVE, (e: PointerEvent) => {
		const canvas = current();
		if (cropStart && canvas) {
			cropRect = cropFromPoints(cropStart, toPicture(e), canvas);
			drawSelection();
			if (!cropRect) {
				cropApply.disabled = true;
			}
		} else if (drag) {
			pan = { x: drag.pan.x + e.clientX - drag.x, y: drag.pan.y + e.clientY - drag.y };
			layout();
		}
	}));
	const endPointer = () => {
		cropStart = undefined;
		drag = undefined;
		frame.classList.remove('dragging');
	};
	disposables.add(addDisposableListener(stage, EventType.POINTER_UP, endPointer));
	disposables.add(addDisposableListener(stage, 'pointercancel', endPointer));
	disposables.add(addDisposableListener(stage, EventType.MOUSE_WHEEL, (e: WheelEvent) => {
		if (!current() || mode === 'crop') {
			return;
		}
		e.preventDefault();
		setZoom(zoom * Math.exp(-e.deltaY * 0.0015));
	}, { passive: false }));
	disposables.add(addDisposableListener(stage, EventType.DBLCLICK, () => {
		if (mode === 'view' && current()) {
			if (fitted) {
				setZoom(1);
			} else {
				fitted = true;
				layout();
			}
		}
	}));
	// A click on the dark area around the picture closes, like the other windows.
	disposables.add(addDisposableListener(stage, EventType.CLICK, e => {
		if (mode === 'view' && (e.target === stage || e.target === message)) {
			close();
		}
	}));
	disposables.add(addDisposableListener(previous, EventType.CLICK, e => {
		e.stopPropagation();
		go(-1);
	}));
	disposables.add(addDisposableListener(next, EventType.CLICK, e => {
		e.stopPropagation();
		go(1);
	}));

	// Keyboard: the usual image-viewer keys.
	disposables.add(addDisposableListener(backdrop, EventType.KEY_DOWN, e => {
		const event = new StandardKeyboardEvent(e);
		if ((e.target as HTMLElement).tagName === 'INPUT' && !event.equals(KeyCode.Escape)) {
			return;
		}
		const handled = () => {
			event.preventDefault();
			event.stopPropagation();
		};
		if (event.equals(KeyCode.Escape)) {
			handled();
			if (mode !== 'view') {
				setMode('view');
			} else {
				close();
			}
		} else if (event.equals(KeyCode.Enter) && mode === 'crop') {
			handled();
			applyCrop();
		} else if (event.equals(KeyMod.CtrlCmd | KeyCode.KeyZ)) {
			handled();
			undoButton.click();
		} else if (event.equals(KeyMod.CtrlCmd | KeyCode.KeyC)) {
			handled();
			void copy();
		} else if (event.equals(KeyMod.CtrlCmd | KeyCode.KeyS)) {
			handled();
			void save();
		} else if (event.ctrlKey || event.metaKey || event.altKey) {
			return;
		} else if (event.equals(KeyCode.LeftArrow) && mode === 'view') {
			handled();
			go(-1);
		} else if (event.equals(KeyCode.RightArrow) && mode === 'view') {
			handled();
			go(1);
		} else if (e.key === '+' || e.key === '=') {
			handled();
			setZoom(zoomIn(zoom));
		} else if (e.key === '-') {
			handled();
			setZoom(zoomOut(zoom));
		} else if (e.key === '0') {
			handled();
			fitted = true;
			layout();
		} else if (e.key === '1') {
			handled();
			setZoom(1);
		} else if (e.key.toLowerCase() === 'r') {
			handled();
			apply(source => rotate(win, source, !e.shiftKey));
		} else if (e.key.toLowerCase() === 'h') {
			handled();
			apply(source => flip(win, source, true));
		} else if (e.key.toLowerCase() === 'v') {
			handled();
			apply(source => flip(win, source, false));
		} else if (e.key.toLowerCase() === 'c') {
			handled();
			setMode(mode === 'crop' ? 'view' : 'crop');
		} else if (e.key.toLowerCase() === 's') {
			handled();
			setMode(mode === 'resize' ? 'view' : 'resize');
		}
	}));
	const observer = new ResizeObserver(() => {
		if (current()) {
			layout();
			drawSelection();
		}
	});
	observer.observe(stage);
	disposables.add({ dispose: () => observer.disconnect() });

	backdrop.focus();
	void load();
}

registerAction2(class PicodeOpenImageAction extends Action2 {
	constructor() {
		super({
			id: PICODE_OPEN_IMAGE_COMMAND_ID,
			title: localize2('picode.imageViewer.command', "Open Image Preview"),
			category: localize2('picode.category', "PiCode"),
			f1: false,
		});
	}

	run(accessor: ServicesAccessor, args: IPicodeImageViewerArgs | undefined): void {
		if (args && Array.isArray(args.images)) {
			showImageViewer(accessor, args);
		}
	}
});
