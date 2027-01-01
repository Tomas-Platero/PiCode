/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The drawings of the Store: panes of lit glass over a glow of the piece's own colour. On the big
 * slides, what the piece leaves done (a page, a week, a text, a fixed error, some notes) with PiCode's
 * robot next to it, and the real logos of the apps it is about; on each goal, a small one of the same kind; and a theme as a small window in its
 * own colours. What belongs to the glass and the ink takes the editor theme's colours through the
 * classes of `media/picodeStore.css`, so one drawing serves light and dark.
 */

import { $ } from '../../../../base/browser/dom.js';
import { createServiceLogo } from './picodeServiceLogo.js';
import { StoreGoal, StorePalette, StoreScene } from './picodeStoreData.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const WHITE = '#fff';
const RED = '#f2555a';
const YELLOW = '#f5b83d';
const GREEN = '#2fbf78';
const BLUE = '#3b9bff';
const VIOLET = '#8b5cf6';
const ORANGE = '#ff6a3d';
/** The colour the drawing stands on, which its page sets. */
const GLOW = 'var(--picode-store-color)';

/** What a shape is made of: the theme's ink in three strengths, or the glow in two. */
type Tone = 'ink' | 'muted' | 'soft' | 'glow' | 'glow-soft';
type Attributes = Record<string, string | number>;

function add(parent: Element, tag: string, attributes: Attributes): SVGElement {
	const element = parent.ownerDocument.createElementNS(SVG_NS, tag) as SVGElement;
	for (const [name, value] of Object.entries(attributes)) {
		element.setAttribute(name, String(value));
	}
	parent.appendChild(element);
	return element;
}

const line = (parent: Element, d: string, color: string, width: number) =>
	add(parent, 'path', { d, fill: 'none', stroke: color, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
const dot = (parent: Element, cx: number, cy: number, r: number, fill: string, opacity = 1) => add(parent, 'circle', { cx, cy, r, fill, opacity });
const box = (parent: Element, x: number, y: number, width: number, height: number, rx: number, fill: string, opacity = 1) => add(parent, 'rect', { x, y, width, height, rx, fill, opacity });
const shape = (parent: Element, d: string, fill: string, opacity = 1) => add(parent, 'path', { d, fill, opacity });
/** A bar in the theme's ink or in the glow, rounded at its ends unless it says otherwise. */
const bar = (parent: Element, x: number, y: number, width: number, height: number, tone: Tone, rx = height / 2) =>
	add(parent, 'rect', { x, y, width, height, rx, class: `tone-${tone}` });
const INK = 'var(--vscode-foreground)';

/** One drawing: where its panes go and the gradients they share. */
interface ICanvas {
	readonly svg: SVGElement;
	/** The fill of a picture inside the drawing. */
	readonly picture: string;
	readonly sheen: string;
	readonly edge: string;
	/** The apps the slide is about, by id. */
	readonly apps: readonly string[];
}

let canvases = 0;

function createCanvas(svg: SVGElement, apps: readonly string[] = []): ICanvas {
	const id = `picode-store-${canvases++}`;
	const defs = add(svg, 'defs', {});
	const gradient = (name: string, x2: number, stops: readonly Attributes[]) => {
		const element = add(defs, 'linearGradient', { id: `${id}-${name}`, x1: 0, y1: 0, x2, y2: 1 });
		stops.forEach(stop => add(element, 'stop', stop));
		return `url(#${id}-${name})`;
	};
	return {
		svg,
		apps,
		sheen: gradient('sheen', 0.55, [{ offset: 0, class: 'sheen-start' }, { offset: 1, class: 'sheen-end' }]),
		edge: gradient('edge', 0.7, [{ offset: 0, class: 'edge-start' }, { offset: 0.55, class: 'edge-end' }]),
		picture: gradient('picture', 1, [{ offset: 0, 'stop-color': BLUE, 'stop-opacity': 0.8 }, { offset: 0.55, 'stop-color': VIOLET, 'stop-opacity': 0.75 }, { offset: 1, class: 'picture-end' }]),
	};
}

/** A sheet of glass that floats over what is behind it, with a light edge. */
function pane(canvas: ICanvas, x: number, y: number, width: number, height: number, turn = 0, rx = 24): SVGElement {
	const group = add(canvas.svg, 'g', { class: 'lift', transform: `translate(${x} ${y}) rotate(${turn} ${width / 2} ${height / 2})` });
	add(group, 'rect', { width, height, rx, class: 'pane' });
	add(group, 'rect', { width, height, rx, fill: canvas.sheen });
	add(group, 'rect', { width, height, rx, fill: 'none', stroke: canvas.edge, class: 'edge' });
	return group;
}

/** An app's real logo on a white tile, like its icon in the lists. */
function appLogo({ svg, apps }: ICanvas, index: number, x: number, y: number, size: number, turn = 0): void {
	if (!apps[index]) {
		return;
	}
	const tile = add(svg, 'g', { class: 'lift', transform: `translate(${x} ${y}) rotate(${turn} ${size / 2} ${size / 2})` });
	box(tile, 0, 0, size, size, size * 0.25, WHITE);
	const inset = size * 0.18;
	const logo = createServiceLogo(apps[index]);
	logo.removeAttribute('title');
	add(tile, 'foreignObject', { x: inset, y: inset, width: size - inset * 2, height: size - inset * 2 }).appendChild(logo);
}

const rule = (parent: Element, d: string) => add(parent, 'path', { d, class: 'rule' });

/** The top of a window, with its three buttons. */
function titleBar(parent: Element, width: number, height: number): void {
	[0, 1, 2].forEach(index => add(parent, 'circle', { cx: height * (0.55 + index * 0.42), cy: height / 2, r: height * 0.12, class: 'tone-muted' }));
	rule(parent, `M0 ${height} H${width}`);
}

/** A round mark that says it is done. */
function done(parent: Element, cx: number, cy: number, r: number): void {
	dot(parent, cx, cy, r, GREEN);
	line(parent, `M${cx - r * 0.42} ${cy + r * 0.04} L${cx - r * 0.1} ${cy + r * 0.36} L${cx + r * 0.44} ${cy - r * 0.34}`, WHITE, r * 0.22);
}

/** PiCode's robot, in the colours it has on every page, standing at the left of the scene. */
function robot({ svg }: ICanvas): void {
	const body = add(svg, 'g', { class: 'lift robot', transform: 'translate(-30 196) scale(0.52)' });
	line(body, 'M512 200 V152', INK, 60);
	dot(body, 512, 112, 48, BLUE);
	shape(body, 'M360 640 V262 Q360 200 422 200 H602 Q664 200 664 262 V640Z', 'var(--vscode-editor-background)');
	line(body, 'M360 640 V262 Q360 200 422 200 H602 Q664 200 664 262 V640', INK, 84);
	line(body, 'M268 432 H760', INK, 72);
	line(body, 'M424 590 L360 660 L424 730', BLUE, 84);
	line(body, 'M600 590 L664 660 L600 730', BLUE, 84);
	const eyes = add(body, 'g', { class: 'eyes' });
	dot(eyes, 452, 316, 34, BLUE);
	dot(eyes, 572, 316, 34, BLUE);
}

const SCENES: Readonly<Record<StoreScene, (canvas: ICanvas) => void>> = {
	web(canvas) {
		const page = pane(canvas, 290, 52, 620, 500);
		titleBar(page, 620, 46);
		bar(page, 200, 13, 220, 20, 'soft');
		box(page, 28, 72, 564, 214, 16, canvas.picture);
		shape(page, 'M250 286 L372 168 L440 236 L492 190 L592 270 Q592 286 576 286Z', WHITE, 0.22);
		dot(page, 500, 134, 28, WHITE, 0.75);
		box(page, 58, 108, 214, 24, 12, WHITE, 0.95);
		box(page, 58, 148, 150, 12, 6, WHITE, 0.55);
		box(page, 58, 200, 104, 36, 18, WHITE, 0.95);
		[BLUE, VIOLET, ORANGE].forEach((color, index) => {
			const x = 28 + index * 193;
			bar(page, x, 308, 178, 150, 'soft', 16);
			box(page, x + 18, 326, 36, 36, 11, color, 0.9);
			bar(page, x + 18, 384, 118, 11, 'muted');
			bar(page, x + 18, 408, 84, 9, 'soft');
		});
		const score = pane(canvas, 812, 6, 164, 164, 0, 34);
		add(score, 'circle', { cx: 82, cy: 82, r: 50, fill: 'none', stroke: INK, 'stroke-opacity': 0.12, 'stroke-width': 12 });
		add(score, 'circle', { cx: 82, cy: 82, r: 50, fill: 'none', stroke: GREEN, 'stroke-width': 12, 'stroke-linecap': 'round', 'stroke-dasharray': '270 320', transform: 'rotate(-90 82 82)' });
		line(score, 'M62 84 L77 99 L104 68', INK, 9);
		const colors = pane(canvas, 800, 446, 206, 72, 0, 22);
		[BLUE, VIOLET, ORANGE, YELLOW].forEach((color, index) => dot(colors, 38 + index * 43, 36, 14, color));
		robot(canvas);
	},
	calendar(canvas) {
		const week = pane(canvas, 270, 66, 640, 480);
		bar(week, 30, 28, 150, 18, 'ink');
		rule(week, 'M0 74 H640');
		[0, 1, 2, 3, 4].forEach(day => {
			bar(week, 30 + day * 122, 94, 56, 10, day === 2 ? 'glow' : 'muted');
			if (day > 0) {
				rule(week, `M${18 + day * 122} 90 V456`);
			}
		});
		const events: readonly (readonly [number, number, number, string])[] = [
			[0, 124, 90, BLUE], [0, 300, 120, YELLOW], [1, 176, 132, GREEN], [2, 124, 70, ORANGE], [3, 150, 96, VIOLET], [3, 320, 100, BLUE], [4, 200, 150, YELLOW],
		];
		for (const [day, y, height, color] of events) {
			box(week, 28 + day * 122, y, 100, height, 14, color, 0.26);
			box(week, 28 + day * 122, y + 12, 4, height - 24, 2, color);
			bar(week, 42 + day * 122, y + 16, 58, 10, 'ink');
			bar(week, 42 + day * 122, y + 36, 38, 8, 'muted');
		}
		box(week, 272, 212, 100, 150, 14, canvas.picture);
		box(week, 286, 228, 58, 10, 5, WHITE, 0.95);
		box(week, 286, 248, 38, 8, 4, WHITE, 0.6);
		appLogo(canvas, 0, 690, 2, 118, -5);
		appLogo(canvas, 1, 826, 24, 118, 4);
		appLogo(canvas, 2, 874, 162, 118, -3);
		robot(canvas);
	},
	write(canvas) {
		pane(canvas, 420, 46, 430, 520, 8);
		const page = pane(canvas, 340, 46, 480, 530);
		bar(page, 44, 48, 220, 24, 'ink');
		[[106, 380], [136, 340], [166, 364]].forEach(([y, width]) => bar(page, 44, y, width, 11, 'muted'));
		box(page, 30, 208, 420, 64, 14, RED, 0.16);
		[[224, 350], [246, 260]].forEach(([y, width]) => box(page, 48, y, width, 10, 5, RED, 0.5));
		line(page, 'M44 240 H424', RED, 4);
		box(page, 30, 288, 420, 88, 14, GREEN, 0.18);
		[[306, 360], [328, 310], [350, 200]].forEach(([y, width]) => box(page, 48, y, width, 10, 5, GREEN));
		[[406, 380], [436, 310], [466, 350]].forEach(([y, width]) => bar(page, 44, y, width, 11, 'muted'));
		// The same sentence, said like a person: a bubble over the page.
		const bubble = pane(canvas, 716, 108, 262, 118, 0, 34);
		shape(bubble, 'M34 41 Q34 30 45 30 H77 Q88 30 88 41 V77 Q88 88 77 88 H45 Q34 88 34 77Z', canvas.picture);
		line(bubble, 'M50 68 L54 54 L68 42 L76 50 L64 64Z', WHITE, 4);
		bar(bubble, 108, 42, 116, 11, 'ink');
		bar(bubble, 108, 66, 82, 10, 'muted');
		const mark = pane(canvas, 866, 438, 100, 100, 0, 30);
		done(mark, 50, 50, 27);
		robot(canvas);
	},
	bug(canvas) {
		const code = pane(canvas, 280, 56, 620, 490);
		titleBar(code, 620, 46);
		const rows: readonly (readonly (readonly [number, number, Tone])[])[] = [
			[[40, 90, 'glow'], [142, 150, 'muted']], [[72, 130, 'glow-soft'], [214, 80, 'muted']], [[72, 70, 'glow'], [154, 180, 'muted']], [[104, 150, 'ink'], [266, 110, 'muted']],
			[[104, 90, 'glow-soft'], [206, 60, 'muted']], [[72, 120, 'muted']], [[40, 60, 'glow']],
		];
		box(code, 20, 222, 580, 44, 12, RED, 0.24);
		box(code, 20, 222, 4, 44, 2, RED);
		rows.forEach((row, index) => row.forEach(([x, width, tone]) => bar(code, x, 82 + index * 54, width, 12, tone)));
		const lens = add(canvas.svg, 'g', { class: 'lift' });
		line(lens, 'M836 366 L912 442', INK, 26);
		add(lens, 'circle', { cx: 756, cy: 286, r: 112, class: 'pane' });
		dot(lens, 756, 286, 112, canvas.sheen);
		for (const [x, y] of [[-66, -36], [-74, 4], [-64, 46], [66, -36], [74, 4], [64, 46]]) {
			line(lens, `M756 ${292 + y / 3} L${756 + x} ${292 + y}`, RED, 7);
		}
		add(lens, 'ellipse', { cx: 756, cy: 300, rx: 38, ry: 50, fill: RED });
		dot(lens, 756, 242, 22, RED);
		line(lens, 'M756 262 V344', WHITE, 5);
		add(lens, 'circle', { cx: 756, cy: 286, r: 112, fill: 'none', stroke: INK, 'stroke-width': 12 });
		appLogo(canvas, 0, 690, 0, 118, -5);
		appLogo(canvas, 1, 826, 20, 118, 4);
		const fixed = pane(canvas, 706, 480, 270, 80, 0, 40);
		done(fixed, 42, 40, 21);
		bar(fixed, 82, 26, 140, 11, 'ink');
		bar(fixed, 82, 46, 96, 9, 'muted');
		robot(canvas);
	},
	/** The app itself: its pages at the side, and one open with a table. */
	app(canvas) {
		const app = pane(canvas, 210, 56, 700, 494);
		shape(app, 'M0 24 Q0 0 24 0 H186 V494 H24 Q0 494 0 470Z', INK, 0.05);
		rule(app, 'M186 0 V494');
		[0, 1, 2, 3, 4, 5].forEach(index => {
			if (index === 1) {
				bar(app, 12, 72, 162, 36, 'soft', 9);
			}
			bar(app, 24, 32 + index * 50, 16, 16, index === 1 ? 'glow' : 'muted', 5);
			bar(app, 52, 36 + index * 50, [92, 84, 104, 70, 96, 62][index], 9, index === 1 ? 'ink' : 'muted');
		});
		shape(app, 'M186 0 H676 Q700 0 700 24 V104 H186Z', canvas.picture);
		shape(app, 'M186 104 L330 44 L440 92 L540 36 L700 100 V104Z', WHITE, 0.2);
		bar(app, 222, 134, 236, 24, 'ink');
		bar(app, 222, 172, 320, 10, 'muted');
		rule(app, 'M222 212 H668');
		[GREEN, VIOLET, RED, BLUE].forEach((color, index) => {
			const y = 212 + index * 62;
			bar(app, 222, y + 23, 16, 16, 'muted', 5);
			bar(app, 252, y + 26, [170, 128, 188, 112][index], 10, 'ink');
			box(app, 476, y + 20, [84, 104, 72, 94][index], 22, 11, color, 0.34);
			dot(app, 640, y + 31, 12, color, 0.75);
			rule(app, `M222 ${y + 62} H668`);
		});
		appLogo(canvas, 0, 830, 4, 164, 5);
		robot(canvas);
	},
};

const GOALS: Readonly<Record<StoreGoal, (canvas: ICanvas) => void>> = {
	web(canvas) {
		const page = pane(canvas, 10, 20, 240, 170, 0, 14);
		titleBar(page, 240, 20);
		box(page, 12, 32, 216, 72, 9, canvas.picture);
		box(page, 26, 48, 78, 10, 5, WHITE, 0.95);
		box(page, 26, 64, 52, 6, 3, WHITE, 0.6);
		shape(page, 'M110 104 L154 62 L178 86 L196 70 L228 100 Q226 104 220 104Z', WHITE, 0.22);
		[0, 1, 2].forEach(index => {
			bar(page, 12 + index * 74, 114, 68, 50, 'soft', 8);
			bar(page, 22 + index * 74, 126, 34, 6, 'muted');
		});
		const visits = pane(canvas, -38, 74, 92, 62, 0, 12);
		line(visits, 'M12 44 L30 30 L46 38 L78 14', GLOW, 4);
		dot(visits, 78, 14, 5, GLOW);
	},
	docs(canvas) {
		pane(canvas, 128, 10, 112, 150, 9, 10);
		const page = pane(canvas, 84, 6, 124, 170, 0, 11);
		bar(page, 14, 18, 62, 9, 'glow');
		[[38, 96], [50, 88], [62, 70]].forEach(([y, width]) => bar(page, 14, y, width, 5, 'muted'));
		[26, 42, 32, 58, 48].forEach((height, index) => bar(page, 14 + index * 18, 138 - height, 12, height, index === 3 ? 'glow' : 'glow-soft', 3.5));
	},
	week(canvas) {
		const month = pane(canvas, 58, 8, 186, 168, 0, 13);
		bar(month, 14, 14, 56, 8, 'ink');
		rule(month, 'M0 34 H186');
		for (let row = 0; row < 4; row++) {
			for (let day = 0; day < 6; day++) {
				bar(month, 14 + day * 27.5, 46 + row * 27, 20, 20, row === 1 && day === 3 ? 'glow' : (row + day) % 4 === 1 ? 'glow-soft' : 'soft', 6);
			}
		}
		const task = pane(canvas, 20, 92, 92, 50, 0, 12);
		done(task, 22, 25, 10);
		bar(task, 40, 18, 40, 5, 'muted');
		bar(task, 40, 28, 28, 5, 'muted');
	},
	code(canvas) {
		const code = pane(canvas, 36, 10, 210, 168, 0, 13);
		titleBar(code, 210, 20);
		const pieces: readonly (readonly [number, number, number, Tone])[] = [
			[14, 36, 24, 'glow'], [44, 36, 52, 'muted'], [26, 52, 40, 'glow-soft'], [72, 52, 64, 'muted'], [26, 68, 30, 'muted'], [62, 68, 46, 'glow'], [26, 84, 70, 'muted'], [14, 100, 20, 'glow'], [40, 100, 58, 'muted'],
		];
		pieces.forEach(([x, y, width, tone]) => bar(code, x, y, width, 6, tone));
		const sign = pane(canvas, 148, 78, 86, 38, 0, 11);
		line(sign, 'M30 11 L21 19 L30 27', GLOW, 4);
		line(sign, 'M56 11 L65 19 L56 27', GLOW, 4);
		line(sign, 'M47 9 L39 29', INK, 3);
	},
	design(canvas) {
		const board = pane(canvas, 42, 8, 204, 168, 0, 13);
		for (let column = 1; column < 8; column++) {
			for (let row = 1; row < 7; row++) {
				add(board, 'circle', { cx: column * 25.5, cy: row * 23, r: 1, class: 'tone-muted' });
			}
		}
		dot(board, 74, 62, 32, GLOW, 0.5);
		box(board, 82, 58, 64, 56, 12, BLUE, 0.55);
		shape(board, 'M118 30 L158 98 H78Z', canvas.picture);
		add(board, 'path', { d: 'M74 26 H162 V102 H74Z', fill: 'none', stroke: BLUE, 'stroke-width': 1.6 });
		[[74, 26], [162, 26], [74, 102], [162, 102]].forEach(([x, y]) => add(board, 'rect', { x: x - 3.5, y: y - 3.5, width: 7, height: 7, rx: 1.5, fill: 'var(--vscode-editor-background)', stroke: BLUE, 'stroke-width': 1.6 }));
	},
	look(canvas) {
		const themes: readonly (readonly [number, number, string, string, string])[] = [
			[88, 4, '#14182a', '#dfe7ff', '#a78bfa'], [44, 34, '#fff8e8', '#4b3a12', '#d08a00'], [0, 64, '#0d2b2a', '#d6fff4', '#34d3a6'],
		];
		for (const [x, y, background, ink, color] of themes) {
			const theme = add(canvas.svg, 'g', { class: 'lift', transform: `translate(${x} ${y})` });
			box(theme, 0, 0, 176, 120, 13, background);
			add(theme, 'rect', { width: 176, height: 120, rx: 13, fill: 'none', stroke: canvas.edge, class: 'edge' });
			box(theme, 10, 12, 30, 96, 7, ink, 0.08);
			[[52, 18, 34, 1], [92, 18, 48, 0], [62, 34, 52, 0], [62, 50, 28, 1], [96, 50, 40, 0], [52, 66, 62, 0], [52, 82, 24, 1]].forEach(([left, top, width, lit]) => box(theme, left, top, width, 6, 3, lit ? color : ink, lit ? 1 : 0.35));
		}
	},
};

function drawing(viewBox: string, fit: string): { host: HTMLElement; svg: SVGElement } {
	const host = $('span.picode-store-drawing', { 'aria-hidden': 'true' });
	return { host, svg: add(host, 'svg', { viewBox, preserveAspectRatio: fit, focusable: 'false' }) };
}

/** `apps` are the ids of the apps the slide is about, whose logos it carries. */
export function buildStoreScene(scene: StoreScene, apps: readonly string[] = []): HTMLElement {
	const { host, svg } = drawing('60 -6 960 606', 'xMaxYMax meet');
	SCENES[scene](createCanvas(svg, apps));
	return host;
}

export function buildStoreGoal(goal: StoreGoal): HTMLElement {
	const { host, svg } = drawing('0 0 260 180', 'xMaxYMid meet');
	GOALS[goal](createCanvas(svg));
	return host;
}

/** A small editor window in the theme's own colours. */
export function buildThemeWindow([editor, side, first, second, third]: StorePalette): HTMLElement {
	const { host, svg } = drawing('0 0 200 120', 'xMidYMid slice');
	box(svg, 0, 0, 200, 120, 0, editor);
	box(svg, 0, 0, 48, 120, 0, side);
	[[18, 26], [32, 20], [46, 28], [60, 16]].forEach(([y, width], index) => add(svg, 'rect', { x: 10, y, width, height: 5, rx: 2.5, fill: index === 1 ? first : second, opacity: index === 1 ? 1 : 0.45 }));
	const code: readonly (readonly [number, number, number, string])[] = [
		[62, 20, 30, first], [98, 20, 46, second], [72, 36, 52, third], [130, 36, 28, first], [72, 52, 38, second], [116, 52, 56, third], [62, 68, 22, first], [62, 90, 70, second],
	];
	code.forEach(([x, y, width, color]) => box(svg, x, y, width, 6, 3, color));
	return host;
}
