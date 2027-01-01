/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The drawings of the Store. On the big slides, what the piece leaves done (a page, a week, a text, a
 * fixed error, some notes) with PiCode's robot next to it; on each goal, a small one of the same kind;
 * and a theme as a small window in its own colours. Drawn here so they stay sharp at any size.
 */

import { $ } from '../../../../base/browser/dom.js';
import { StoreGoal, StorePalette, StoreScene } from './picodeStoreData.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const WHITE = '#fff';
const GREY = '#C9D2E0';
const YELLOW = '#FFC94D';
const RED = '#F2555A';
const GREEN = '#22B573';
const BLUE = '#3B82F6';
const VIOLET = '#8B5CF6';
const INK = '#1B2233';
const PAPER = '#F4F6FA';

type Attributes = Record<string, string | number>;

function add(parent: Element, tag: string, attributes: Attributes): SVGElement {
	const element = parent.ownerDocument.createElementNS(SVG_NS, tag) as SVGElement;
	for (const [name, value] of Object.entries(attributes)) {
		element.setAttribute(name, String(value));
	}
	parent.appendChild(element);
	return element;
}

const line = (parent: Element, d: string, color = WHITE, width = 78) =>
	add(parent, 'path', { d, fill: 'none', stroke: color, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
const dot = (parent: Element, cx: number, cy: number, r: number, fill: string) => add(parent, 'circle', { cx, cy, r, fill });
const box = (parent: Element, x: number, y: number, width: number, height: number, rx: number, fill: string) => add(parent, 'rect', { x, y, width, height, rx, fill });
const shape = (parent: Element, d: string, fill: string) => add(parent, 'path', { d, fill });

/** A sheet that floats over what is behind it. */
function card(parent: Element, x: number, y: number, width: number, height: number, turn = 0, rx = 26, fill = WHITE): SVGElement {
	const group = add(parent, 'g', { class: 'lift', transform: `translate(${x} ${y}) rotate(${turn} ${width / 2} ${height / 2})` });
	box(group, 0, 0, width, height, rx, fill);
	return group;
}

/** The top of a window, with its three buttons. */
function titleBar(parent: Element, width: number, fill: string, height = 46): void {
	shape(parent, `M0 26 Q0 0 26 0 H${width - 26} Q${width} 0 ${width} 26 V${height} H0Z`, fill);
	[RED, YELLOW, GREEN].forEach((color, index) => dot(parent, 28 + index * 24, height / 2, 7, color));
}

/** A round mark that says it is done. */
function done(parent: Element, cx: number, cy: number, r: number): void {
	dot(parent, cx, cy, r, GREEN);
	line(parent, `M${cx - r * 0.42} ${cy + r * 0.04} L${cx - r * 0.1} ${cy + r * 0.36} L${cx + r * 0.44} ${cy - r * 0.34}`, WHITE, r * 0.22);
}

/** PiCode's mark with a dark face, standing at the left of the scene. */
function robot(parent: Element, accent: string, light: string): void {
	const body = add(parent, 'g', { class: 'lift robot', transform: 'translate(-52 178) scale(0.56)' });
	shape(body, 'M360 660 V262 Q360 200 422 200 H602 Q664 200 664 262 V660Z', accent);
	line(body, 'M512 190 V140', WHITE, 40);
	dot(body, 512, 104, 42, light);
	line(body, 'M360 660 V262 Q360 200 422 200 H602 Q664 200 664 262 V660', WHITE, 60);
	line(body, 'M284 452 H740', WHITE, 60);
	const eyes = add(body, 'g', { class: 'eyes' });
	dot(eyes, 456, 322, 32, light);
	dot(eyes, 568, 322, 32, light);
	line(body, 'M436 560 L392 612 L436 664', light, 44);
	line(body, 'M588 560 L632 612 L588 664', light, 44);
}

const SCENES: Readonly<Record<StoreScene, (svg: Element, accent: string) => void>> = {
	web(svg, accent) {
		const page = card(svg, 250, 60, 620, 470, 2);
		titleBar(page, 620, '#E6EAF2');
		box(page, 120, 12, 380, 22, 11, WHITE);
		box(page, 30, 74, 560, 196, 18, '#FFD9B8');
		dot(page, 470, 140, 34, YELLOW);
		shape(page, 'M250 270 L360 148 L432 222 L486 172 L590 262 V252 Q590 270 572 270Z', '#F0713F');
		shape(page, 'M250 270 L360 148 L400 190 L330 270Z', accent);
		box(page, 58, 112, 190, 26, 13, accent);
		box(page, 58, 152, 140, 16, 8, '#B8674A');
		box(page, 58, 196, 110, 40, 20, accent);
		[BLUE, GREEN, VIOLET].forEach((color, index) => {
			const x = 30 + index * 192;
			box(page, x, 294, 176, 144, 16, PAPER);
			box(page, x + 18, 312, 42, 42, 12, color);
			box(page, x + 18, 372, 120, 14, 7, INK);
			box(page, x + 18, 398, 88, 12, 6, GREY);
		});
		const score = card(svg, 784, 22, 172, 172, 6, 40);
		add(score, 'circle', { cx: 86, cy: 86, r: 54, fill: 'none', stroke: '#DDF3E7', 'stroke-width': 18 });
		add(score, 'circle', { cx: 86, cy: 86, r: 54, fill: 'none', stroke: GREEN, 'stroke-width': 18, 'stroke-linecap': 'round', 'stroke-dasharray': '300 340', transform: 'rotate(-90 86 86)' });
		line(score, 'M64 88 L80 104 L110 70', INK, 12);
		const colors = card(svg, 742, 452, 226, 82, -5, 24);
		[accent, '#F0713F', YELLOW, BLUE].forEach((color, index) => dot(colors, 42 + index * 47, 41, 18, color));
		robot(svg, accent, YELLOW);
	},
	calendar(svg, accent) {
		const week = card(svg, 244, 74, 640, 460, 2);
		shape(week, 'M0 26 Q0 0 26 0 H614 Q640 0 640 26 V74 H0Z', '#E3ECFB');
		box(week, 30, 26, 150, 22, 11, accent);
		[0, 1, 2, 3, 4].forEach(day => {
			box(week, 30 + day * 120, 94, 60, 12, 6, day === 2 ? BLUE : GREY);
			if (day > 0) {
				box(week, 18 + day * 120, 92, 2, 350, 1, '#E6EAF2');
			}
		});
		const events: readonly (readonly [number, number, number, string])[] = [
			[0, 124, 90, '#A9C8F5'], [0, 300, 120, '#FFE0A3'], [1, 176, 132, '#BFEAD4'], [2, 124, 70, '#FFC9C4'], [2, 212, 150, BLUE], [3, 150, 96, '#D9CBFA'], [3, 320, 100, '#A9C8F5'], [4, 200, 150, '#FFE0A3'],
		];
		for (const [day, y, height, color] of events) {
			box(week, 28 + day * 120, y, 100, height, 14, color);
			box(week, 42 + day * 120, y + 16, 58, 11, 5.5, color === BLUE ? WHITE : accent);
			box(week, 42 + day * 120, y + 36, 38, 9, 4.5, color === BLUE ? '#BFD6FF' : 'rgba(10, 42, 102, 0.35)');
		}
		const tasks = card(svg, 720, 26, 250, 190, 6, 28);
		[40, 92, 144].forEach((y, index) => {
			if (index < 2) {
				done(tasks, 46, y + 6, 17);
			} else {
				add(tasks, 'circle', { cx: 46, cy: y + 6, r: 15, fill: 'none', stroke: GREY, 'stroke-width': 5 });
			}
			box(tasks, 80, y, [130, 96, 116][index], 13, 6.5, index < 2 ? GREY : INK);
		});
		robot(svg, accent, '#7FB2FF');
	},
	write(svg, accent) {
		card(svg, 356, 56, 440, 520, 9, 26, '#F6D5E8');
		const page = card(svg, 316, 56, 460, 530, 2);
		box(page, 44, 48, 220, 28, 14, accent);
		[[108, 370], [140, 330], [172, 356]].forEach(([y, width]) => box(page, 44, y, width, 14, 7, GREY));
		box(page, 34, 212, 392, 62, 14, '#FDE3E4');
		[[226, 340], [250, 250]].forEach(([y, width]) => box(page, 48, y, width, 12, 6, '#F2A3A6'));
		line(page, 'M42 244 H412', RED, 6);
		box(page, 34, 290, 392, 84, 14, '#DDF3E7');
		[[306, 350], [330, 300], [354, 190]].forEach(([y, width]) => box(page, 48, y, width, 12, 6, '#1E8F5C'));
		[[404, 370], [436, 300], [468, 340]].forEach(([y, width]) => box(page, 44, y, width, 14, 7, GREY));
		const pencil = add(svg, 'g', { class: 'lift', transform: 'translate(806 316) rotate(34)' });
		box(pencil, -26, -240, 52, 40, 14, '#FF9FB0');
		box(pencil, -26, -208, 52, 22, 0, '#DDE3EE');
		box(pencil, -26, -188, 52, 190, 0, YELLOW);
		box(pencil, -9, -188, 18, 190, 0, '#F2B32E');
		shape(pencil, 'M-26 2 H26 L0 62Z', '#FFE3C2');
		shape(pencil, 'M-10 39 H10 L0 62Z', INK);
		const mark = card(svg, 842, 430, 104, 104, 8, 32);
		done(mark, 52, 52, 30);
		robot(svg, accent, '#FF9BD0');
	},
	bug(svg, accent) {
		const code = card(svg, 250, 66, 620, 470, 2, 26, '#172033');
		titleBar(code, 620, '#222D45');
		const rows: readonly (readonly (readonly [number, number, string])[])[] = [
			[[40, 90, VIOLET], [142, 150, '#7FB2FF']], [[72, 130, '#7FE0B5'], [214, 80, GREY]], [[72, 70, VIOLET], [154, 180, YELLOW]], [[104, 150, '#7FB2FF'], [266, 110, GREY]],
			[[104, 90, '#7FE0B5'], [206, 60, YELLOW]], [[72, 120, GREY]], [[40, 60, VIOLET]],
		];
		box(code, 20, 222, 580, 44, 10, 'rgba(242, 85, 90, 0.28)');
		rows.forEach((row, index) => row.forEach(([x, width, color]) => box(code, x, 80 + index * 52, width, 16, 8, color)));
		const lens = add(svg, 'g', { class: 'lift' });
		line(lens, 'M830 378 L918 470', '#DDE3EE', 40);
		dot(lens, 742, 288, 126, WHITE);
		for (const [x, y] of [[-76, -42], [-86, 4], [-74, 52], [76, -42], [86, 4], [74, 52]]) {
			line(lens, `M742 ${294 + y / 3} L${742 + x} ${294 + y}`, '#7A1F23', 11);
		}
		add(lens, 'ellipse', { cx: 742, cy: 302, rx: 46, ry: 58, fill: RED });
		dot(lens, 742, 236, 28, '#7A1F23');
		line(lens, 'M742 252 V352', '#7A1F23', 8);
		[[722, 290], [764, 290], [724, 326], [762, 326]].forEach(([x, y]) => dot(lens, x, y, 7, '#7A1F23'));
		add(lens, 'circle', { cx: 742, cy: 288, r: 126, fill: 'none', stroke: '#DDE3EE', 'stroke-width': 24 });
		const fixed = card(svg, 690, 474, 270, 84, -4, 42);
		done(fixed, 44, 42, 24);
		box(fixed, 86, 26, 140, 13, 6.5, INK);
		box(fixed, 86, 48, 96, 11, 5.5, GREY);
		robot(svg, accent, '#7FE0B5');
	},
	shelf(svg, accent) {
		card(svg, 420, 54, 430, 480, 8, 26, '#FFF3D0');
		const note = card(svg, 262, 62, 560, 480, 2);
		shape(note, 'M0 26 Q0 0 26 0 H534 Q560 0 560 26 V120 H0Z', '#CFE3FF');
		shape(note, 'M0 120 L150 48 L270 104 L380 40 L560 116 V120Z', BLUE);
		box(note, 40, 86, 68, 68, 18, YELLOW);
		line(note, 'M58 108 H90 M58 122 H90 M58 136 H78', INK, 6);
		box(note, 40, 178, 250, 26, 13, INK);
		[[228, GREEN], [284, VIOLET], [340, RED], [396, BLUE]].forEach(([y, color], index) => {
			box(note, 40, Number(y), 480, 44, 12, PAPER);
			box(note, 56, Number(y) + 13, 18, 18, 6, String(color));
			box(note, 90, Number(y) + 16, [190, 150, 210, 130][index], 12, 6, INK);
			box(note, 404, Number(y) + 13, 96, 18, 9, `${color}44`);
		});
		const books = add(svg, 'g', { class: 'lift' });
		[[720, 500, 240, RED], [736, 456, 210, GREEN], [712, 412, 226, VIOLET]].forEach(([x, y, width, color]) => {
			box(books, Number(x), Number(y), Number(width), 46, 12, String(color));
			box(books, Number(x) + 26, Number(y) + 18, 78, 10, 5, 'rgba(255, 255, 255, 0.7)');
		});
		robot(svg, accent, YELLOW);
	},
};

/** What each goal leaves done, small and in its own colour. */
const GOALS: Readonly<Record<StoreGoal, (svg: Element, color: string, tint: string) => void>> = {
	web(svg, color, tint) {
		const page = card(svg, 34, 22, 210, 150, -4, 14);
		shape(page, 'M0 14 Q0 0 14 0 H196 Q210 0 210 14 V24 H0Z', color);
		[14, 26, 38].forEach(x => dot(page, x, 12, 3.5, WHITE));
		box(page, 12, 36, 186, 54, 8, '#FFE3D3');
		box(page, 24, 50, 70, 9, 4.5, color);
		box(page, 24, 66, 46, 7, 3.5, tint);
		dot(page, 168, 62, 16, tint);
		[0, 1, 2].forEach(index => box(page, 12 + index * 64, 100, 58, 36, 7, PAPER));
		shape(svg, 'M214 118 L250 134 L234 141 L228 157Z', INK);
	},
	docs(svg, color, tint) {
		card(svg, 96, 18, 128, 168, 10, 12, '#F6D5E8');
		const page = card(svg, 64, 16, 134, 172, -4, 12);
		box(page, 16, 18, 70, 11, 5.5, color);
		[42, 56, 70].forEach((y, index) => box(page, 16, y, [102, 90, 98][index], 6, 3, GREY));
		[[16, 30], [38, 44], [60, 24], [82, 54], [104, 38]].forEach(([x, height], index) => box(page, x, 156 - height, 14, height, 4, index === 3 ? color : tint));
	},
	week(svg, color, tint) {
		const month = card(svg, 50, 20, 176, 152, -4, 16);
		shape(month, 'M0 16 Q0 0 16 0 H160 Q176 0 176 16 V34 H0Z', color);
		line(month, 'M46 -8 V12 M130 -8 V12', tint, 9);
		for (let row = 0; row < 3; row++) {
			for (let column = 0; column < 5; column++) {
				box(month, 14 + column * 31, 48 + row * 33, 24, 24, 7, row === 1 && column === 2 ? color : row === 0 && column > 2 ? '#BFD6FF' : PAPER);
			}
		}
		done(svg, 222, 148, 21);
	},
	code(svg, color) {
		const code = card(svg, 34, 24, 208, 148, -4, 14, '#172033');
		[16, 30, 44].forEach((x, index) => dot(code, x, 15, 4, [RED, YELLOW, GREEN][index]));
		const rows: readonly (readonly [number, number, number, string])[] = [
			[16, 36, 40, VIOLET], [64, 36, 66, '#7FB2FF'], [30, 56, 58, '#7FE0B5'], [96, 56, 36, GREY], [30, 76, 30, VIOLET], [68, 76, 84, YELLOW], [30, 96, 74, '#7FB2FF'], [16, 116, 30, VIOLET],
		];
		rows.forEach(([x, y, width, fill]) => box(code, x, y, width, 8, 4, fill));
		const chip = card(svg, 172, 112, 72, 52, 6, 16, color);
		line(chip, 'M26 16 L15 26 L26 36 M46 16 L57 26 L46 36', WHITE, 6);
	},
	design(svg, color, tint) {
		const board = card(svg, 40, 22, 200, 148, -4, 14);
		dot(board, 62, 64, 34, tint);
		box(board, 84, 52, 68, 68, 14, YELLOW);
		shape(board, 'M128 30 L172 104 H84Z', color);
		add(board, 'rect', { x: 78, y: 24, width: 100, height: 86, rx: 2, fill: 'none', stroke: BLUE, 'stroke-width': 3 });
		[[78, 24], [178, 24], [78, 110], [178, 110]].forEach(([x, y]) => add(board, 'rect', { x: x - 5, y: y - 5, width: 10, height: 10, rx: 2, fill: WHITE, stroke: BLUE, 'stroke-width': 3 }));
		const colors = card(svg, 62, 146, 124, 34, 3, 17);
		[color, tint, YELLOW, GREEN].forEach((fill, index) => dot(colors, 20 + index * 28, 17, 9, fill));
	},
	look(svg, color, tint) {
		const themes: readonly (readonly [number, number, number, string, string, string, string])[] = [
			[86, 14, 7, '#1F2335', '#16161E', '#7AA2F7', '#BB9AF7'], [36, 40, -5, '#FFF8E7', '#F3E5C3', color, tint],
		];
		for (const [x, y, turn, editor, side, first, second] of themes) {
			const window = card(svg, x, y, 158, 116, turn, 13, editor);
			shape(window, 'M0 13 Q0 0 13 0 H42 V116 H13 Q0 116 0 103Z', side);
			[18, 34, 50].forEach((at, index) => box(window, 10, at, [22, 16, 20][index], 5, 2.5, second));
			[[54, 20, 40, first], [100, 20, 30, second], [64, 38, 62, second], [64, 56, 36, first], [106, 56, 28, second], [54, 74, 54, first]].forEach(([left, top, width, fill]) => box(window, Number(left), Number(top), Number(width), 7, 3.5, String(fill)));
		}
	},
};

function drawing(viewBox: string, fit: string): { host: HTMLElement; svg: SVGElement } {
	const host = $('span.picode-store-drawing', { 'aria-hidden': 'true' });
	return { host, svg: add(host, 'svg', { viewBox, preserveAspectRatio: fit, focusable: 'false' }) };
}

export function buildStoreScene(scene: StoreScene, accent: string): HTMLElement {
	const { host, svg } = drawing('60 -6 960 606', 'xMaxYMax meet');
	SCENES[scene](svg, accent);
	return host;
}

export function buildStoreGoal(goal: StoreGoal, color: string, tint: string): HTMLElement {
	const { host, svg } = drawing('0 0 270 180', 'xMaxYMid meet');
	GOALS[goal](svg, color, tint);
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
