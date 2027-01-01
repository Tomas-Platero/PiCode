/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * PiCode's robot in a pose, for the header of a page: thinking (Memory), looking through a
 * bookshelf (Artifacts), snapping in a piece (Store), plugging in an app (Connectors) or
 * searching with a magnifying glass (Search). The same strokes as `picodeProductLogo.ts`, inlined so the body takes
 * the theme's colour and the parts can move (`media/picodeMascot.css`).
 */

import './media/picodeMascot.css';
import { $ } from '../../../../base/browser/dom.js';
import { drawPicodeSettingsScene, isPicodeSettingsScene, type PicodeSettingsScene } from './picodeMascotScenes.js';

export type PicodeMascotPose = 'thinking' | 'library' | 'searching' | 'repo' | 'phone' | 'debugging' | 'panel' | 'asking' | 'extensions' | 'connectors' | PicodeSettingsScene;

const SVG_NS = 'http://www.w3.org/2000/svg';
const ACCENT = '#3B9BFF';

function svgElement(parent: SVGElement, tag: string, attributes: Record<string, string | number>, className?: string): SVGElement {
	const element = parent.ownerDocument.createElementNS(SVG_NS, tag) as SVGElement;
	for (const [name, value] of Object.entries(attributes)) {
		element.setAttribute(name, String(value));
	}
	if (className) {
		element.classList.add(...className.split(' '));
	}
	parent.appendChild(element);
	return element;
}

const stroke = (parent: SVGElement, d: string, width = 84, color = 'currentColor', className?: string) =>
	svgElement(parent, 'path', { d, fill: 'none', stroke: color, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, className);
const dot = (parent: SVGElement, cx: number, cy: number, r: number, color = ACCENT, className?: string) =>
	svgElement(parent, 'circle', { cx, cy, r, fill: color }, className);

/** Head, legs and antenna: what the poses share. The arms are each pose's own. */
function robot(parent: SVGElement): { body: SVGElement; eyes: SVGElement } {
	const body = svgElement(parent, 'g', {}, 'mascot-body');
	stroke(body, 'M512 200 V152', 60);
	dot(body, 512, 112, 48, ACCENT, 'mascot-antenna');
	stroke(body, 'M360 640 V262 Q360 200 422 200 H602 Q664 200 664 262 V640');
	stroke(body, 'M424 590 L360 660 L424 730', 84, ACCENT);
	stroke(body, 'M600 590 L664 660 L600 730', 84, ACCENT);
	const eyes = svgElement(body, 'g', {}, 'mascot-eyes');
	dot(eyes, 452, 316, 34);
	dot(eyes, 572, 316, 34);
	return { body, eyes };
}

/** Scratching its head, eyes up, while the thought rises into a cloud. */
function thinking(scene: SVGElement): void {
	const { body } = robot(scene);
	stroke(body, 'M268 432 H664');
	const arm = svgElement(body, 'g', {}, 'mascot-arm');
	stroke(arm, 'M664 432 L812 372 L728 224', 72);
	dot(arm, 722, 212, 50, 'currentColor');
	dot(scene, 812, 150, 28, ACCENT, 'mascot-thought first');
	dot(scene, 872, 76, 42, ACCENT, 'mascot-thought second');
	const cloud = svgElement(scene, 'g', {}, 'mascot-thought cloud');
	const puff = (cx: number, cy: number, r: number) => dot(cloud, cx, cy, r);
	puff(950, -30, 66);
	puff(1040, -62, 84);
	puff(1130, -28, 66);
	svgElement(cloud, 'rect', { x: 884, y: -46, width: 312, height: 98, rx: 49, fill: ACCENT });
	for (const [index, x] of [970, 1040, 1110].entries()) {
		dot(cloud, x, -8, 23, '#fff', `mascot-idea idea-${index}`);
	}
}

/** Two shelves of books, one coming off them, and the robot reading along the spines. */
function library(scene: SVGElement): void {
	const books = svgElement(scene, 'g', {}, 'mascot-shelves');
	const book = (x: number, y: number, width: number, height: number, color: string, className?: string) =>
		svgElement(books, 'rect', { x, y: y - height, width, height, rx: 18, fill: color }, className);
	book(884, 330, 74, 250, '#3B9BFF');
	book(974, 330, 60, 200, '#f59e0b');
	book(1050, 330, 80, 270, '#a855f7', 'mascot-book');
	book(1146, 330, 62, 220, '#22c55e');
	book(884, 700, 60, 220, '#ef4444');
	book(960, 700, 84, 260, '#14b8a6');
	book(1060, 700, 62, 190, '#ec4899');
	book(1138, 700, 70, 240, '#6366f1');
	stroke(books, 'M850 352 H1250', 44);
	stroke(books, 'M850 722 H1250', 44);
	const { body } = robot(scene);
	stroke(body, 'M268 432 H664');
	const arm = svgElement(body, 'g', {}, 'mascot-arm');
	stroke(arm, 'M664 432 L820 350', 76);
}

/** A magnifying glass held up to one eye, then the other; the eye behind it looks twice as big. */
function searching(scene: SVGElement): void {
	const { body } = robot(scene);
	// The arm is the mark's own bar, a little longer; the glass lies across its end.
	stroke(body, 'M268 432 H868');
	const glass = svgElement(body, 'g', {}, 'mascot-glass');
	stroke(glass, 'M968 282 L800 488', 54, ACCENT);
	svgElement(glass, 'circle', { cx: 1032, cy: 202, r: 104, fill: ACCENT, 'fill-opacity': 0.16, stroke: ACCENT, 'stroke-width': 44 });
	stroke(glass, 'M984 170 Q1000 142 1032 140', 20, '#fff', 'mascot-glint');
}

/**
 * Debugging is hunting a bug: it scurries about and the glass goes after it. With the program paused
 * (`found`) the glass has it.
 */
function debugging(scene: SVGElement): void {
	const { body } = robot(scene);
	stroke(body, 'M268 432 H868');
	// Drawn before the glass, so it is seen through the lens.
	const bug = svgElement(body, 'g', {}, 'mascot-bug');
	for (const [dx, dy] of [[-58, -30], [-64, 4], [-56, 40], [58, -30], [64, 4], [56, 40]]) {
		stroke(bug, `M1032 ${206 + dy / 3} L${1032 + dx} ${206 + dy}`, 13, '#F2555A');
	}
	svgElement(bug, 'ellipse', { cx: 1032, cy: 212, rx: 34, ry: 44, fill: '#F2555A' });
	dot(bug, 1032, 158, 24, '#F2555A');
	stroke(bug, 'M1032 182 V254', 8, '#7A1F23');
	const glass = svgElement(body, 'g', {}, 'mascot-glass');
	stroke(glass, 'M968 282 L800 488', 54, ACCENT);
	svgElement(glass, 'circle', { cx: 1032, cy: 202, r: 104, fill: ACCENT, 'fill-opacity': 0.14, stroke: ACCENT, 'stroke-width': 44 });
	stroke(glass, 'M984 170 Q1000 142 1032 140', 20, '#fff', 'mascot-glint');
}

/** A repository is the project's filing cabinet: the robot files a folder into it, faster while git is working. */
function repo(scene: SVGElement): void {
	const { body } = robot(scene);
	stroke(body, 'M268 432 H664');
	const rect = (parent: SVGElement, x: number, y: number, width: number, height: number, radius: number, fill: string, edge: number) =>
		svgElement(parent, 'rect', { x, y, width, height, rx: radius, fill, stroke: ACCENT, 'stroke-width': edge });
	const drawer = (x: number, y: number, width: number, height: number) => {
		rect(body, x, y, width, height, 24, '#16345F', 30);
		stroke(body, `M${x + width / 2 - 48} ${y + height / 2} H${x + width / 2 + 48}`, 30, '#E8EAF0');
	};
	const folder = (parent: SVGElement, x: number, y: number, color: string) =>
		svgElement(parent, 'path', { d: `M${x} ${y + 150} V${y + 20} q0-20 20-20 h64 l30 34 h106 q20 0 20 20 v96 z`, fill: color, stroke: color, 'stroke-width': 20, 'stroke-linejoin': 'round' });
	rect(body, 780, 330, 360, 460, 36, 'none', 34);
	drawer(810, 520, 300, 110);
	drawer(810, 650, 300, 110);
	// Drawn behind the open drawer's front, so the folder goes into it.
	folder(body, 890, 280, '#4CC267');
	const filed = svgElement(body, 'g', {}, 'mascot-folder');
	folder(svgElement(filed, 'g', { transform: 'rotate(-8 930 240)' }), 850, 190, '#F0932B');
	drawer(742, 370, 350, 120);
	const arm = svgElement(body, 'g', {}, 'mascot-filing');
	stroke(arm, 'M664 432 Q720 432 756 340 L810 270');
	dot(arm, 820, 258, 54, 'currentColor');
}

/**
 * Holding up a phone and waving it while it waits to be paired (`.waiting`); a small hop when the
 * phone has paired (`.paired`). Both are classes the window sets, so the pose itself stays still.
 */
function phone(scene: SVGElement): void {
	const { body } = robot(scene);
	stroke(body, 'M268 432 H664');
	const arm = svgElement(body, 'g', {}, 'mascot-wave');
	stroke(arm, 'M664 432 L790 380 L790 250', 72);
	svgElement(arm, 'rect', { x: 700, y: 20, width: 190, height: 300, rx: 38, fill: '#16345F', stroke: ACCENT, 'stroke-width': 30 });
	svgElement(arm, 'rect', { x: 736, y: 70, width: 118, height: 190, rx: 14, fill: ACCENT, 'fill-opacity': 0.35 }, 'mascot-screen');
	dot(arm, 795, 288, 12, '#E8EAF0');
}

/** Asking: one hand up, and a speech bubble with a question mark that bobs while it waits. */
function asking(scene: SVGElement): void {
	const { body } = robot(scene);
	stroke(body, 'M268 432 H664');
	const arm = svgElement(body, 'g', {}, 'mascot-raise');
	stroke(arm, 'M664 432 L780 360 L790 240', 72);
	dot(arm, 792, 214, 50, 'currentColor');
	const bubble = svgElement(scene, 'g', {}, 'mascot-bubble');
	svgElement(bubble, 'rect', { x: 820, y: -40, width: 300, height: 240, rx: 70, fill: ACCENT });
	svgElement(bubble, 'path', { d: 'M860 180 L830 260 L930 190 Z', fill: ACCENT });
	const mark = svgElement(bubble, 'g', {}, 'mascot-question');
	stroke(mark, 'M920 40 Q920 -2 970 -2 Q1020 -2 1020 44 Q1020 80 970 96 V122', 44, '#fff');
	dot(mark, 970, 166, 24, '#fff');
}

/**
 * The control panel: the robot reads a dashboard (a gauge with a needle, and three bars) and taps it.
 * Resting, the needle idles low; working, it sweeps and the bars bounce; near a limit, it sits in the red.
 */
function panel(scene: SVGElement): void {
	const { body } = robot(scene);
	stroke(body, 'M268 432 H664');
	const board = svgElement(scene, 'g', {}, 'mascot-board');
	svgElement(board, 'rect', { x: 770, y: 300, width: 400, height: 440, rx: 40, fill: 'none', stroke: ACCENT, 'stroke-width': 34 });
	stroke(board, 'M850 520 A110 110 0 0 1 1070 520', 30, ACCENT).setAttribute('stroke-opacity', '0.3');
	stroke(board, 'M1038 442 A110 110 0 0 1 1070 520', 30, '#F2555A', 'mascot-redzone');
	svgElement(board, 'path', { d: 'M954 520 L960 428 L966 520 Z', fill: 'currentColor', stroke: 'currentColor', 'stroke-width': 10, 'stroke-linejoin': 'round' }, 'mascot-needle');
	dot(board, 960, 520, 28, 'currentColor');
	for (const [index, [x, height]] of ([[820, 110], [920, 170], [1020, 80]] as const).entries()) {
		svgElement(board, 'rect', { x, y: 700 - height, width: 64, height, rx: 18, fill: ACCENT }, `mascot-bar bar-${index + 1}`);
	}
	const arm = svgElement(body, 'g', {}, 'mascot-tap');
	stroke(arm, 'M664 432 Q712 432 746 468', 72);
	dot(arm, 756, 478, 42, 'currentColor');
}

/** Extensions: a grid of pieces with one gap; the robot points and the missing piece snaps into it. */
function extensions(scene: SVGElement): void {
	const grid = svgElement(scene, 'g', {}, 'mascot-grid');
	const tile = (parent: SVGElement, x: number, y: number, color: string, className?: string) =>
		svgElement(parent, 'rect', { x, y, width: 130, height: 130, rx: 30, fill: color }, className);
	tile(grid, 880, 230, '#3B9BFF');
	tile(grid, 1030, 230, '#a855f7');
	tile(grid, 880, 380, '#f59e0b');
	svgElement(grid, 'rect', { x: 1036, y: 386, width: 118, height: 118, rx: 26, fill: 'none', stroke: ACCENT, 'stroke-width': 14, 'stroke-dasharray': '30 22', 'stroke-opacity': 0.6 }, 'mascot-slot');
	const piece = svgElement(scene, 'g', {}, 'mascot-piece');
	tile(piece, 1030, 380, '#22c55e');
	stroke(piece, 'M1066 445 L1088 467 L1124 425', 22, '#fff');
	const { body } = robot(scene);
	stroke(body, 'M268 432 H664');
	const arm = svgElement(body, 'g', {}, 'mascot-point');
	stroke(arm, 'M664 432 L800 380', 72);
	dot(arm, 812, 374, 42, 'currentColor');
}

/** Connectors: the robot pushes a plug into an app; the app's light turns green and sends a signal out. */
function connectors(scene: SVGElement): void {
	const app = svgElement(scene, 'g', {}, 'mascot-app');
	svgElement(app, 'rect', { x: 960, y: 290, width: 230, height: 270, rx: 44, fill: '#16345F', stroke: ACCENT, 'stroke-width': 30 });
	svgElement(app, 'rect', { x: 946, y: 404, width: 46, height: 18, rx: 8, fill: '#0B1B33' });
	svgElement(app, 'rect', { x: 946, y: 446, width: 46, height: 18, rx: 8, fill: '#0B1B33' });
	dot(app, 1100, 370, 30, '#5B6B85', 'mascot-light');
	for (const [index, color] of ['#F2555A', '#f59e0b', '#22c55e'].entries()) {
		dot(app, 1048 + index * 54, 500, 16, color);
	}
	const signal = svgElement(scene, 'g', {}, 'mascot-signal');
	stroke(signal, 'M1150 250 A60 60 0 0 1 1210 310', 18, ACCENT);
	stroke(signal, 'M1160 190 A120 120 0 0 1 1270 300', 18, ACCENT, 'outer');
	const { body } = robot(scene);
	stroke(body, 'M268 432 H664');
	const reach = svgElement(body, 'g', {}, 'mascot-plug');
	stroke(reach, 'M664 434 H790', 60);
	svgElement(reach, 'rect', { x: 780, y: 384, width: 100, height: 100, rx: 22, fill: ACCENT });
	stroke(reach, 'M880 413 H912', 18, '#C9D6EA');
	stroke(reach, 'M880 455 H912', 18, '#C9D6EA');
}

/** PiCode's mark, standing still, beside what it answers in the chat. */
export function buildPicodeAnswerMark(): HTMLElement {
	const container = $('span.picode-answer-mark', { role: 'img', 'aria-label': 'PiCode' });
	const svg = container.ownerDocument.createElementNS(SVG_NS, 'svg') as SVGSVGElement;
	svg.setAttribute('viewBox', '118 116 788 788');
	const { body } = robot(svgElement(svg, 'g', { transform: 'translate(0,92)' }));
	stroke(body, 'M268 432 H756');
	container.appendChild(svg);
	return container;
}

export function buildPicodeMascot(pose: PicodeMascotPose): HTMLElement {
	const container = $(`div.picode-mascot.${pose}`, { 'aria-hidden': 'true' });
	const svg = container.ownerDocument.createElementNS(SVG_NS, 'svg') as SVGSVGElement;
	if (isPicodeSettingsScene(pose)) {
		container.classList.add('scene');
		svg.setAttribute('viewBox', '220 40 1000 840');
		drawPicodeSettingsScene(svgElement(svg, 'g', { transform: 'translate(0,70)' }), pose);
		container.appendChild(svg);
		return container;
	}
	svg.setAttribute('viewBox', pose === 'thinking' ? '220 -90 1000 930' : pose === 'library' ? '220 0 1060 880' : pose === 'repo' ? '230 40 940 870' : pose === 'phone' ? '220 0 760 880' : pose === 'debugging' ? '220 40 990 820' : pose === 'panel' ? '290 40 920 760' : pose === 'asking' ? '220 -110 940 920' : pose === 'extensions' ? '220 80 990 800' : pose === 'connectors' ? '220 80 1080 800' : '220 60 950 800');
	const scene = svgElement(svg, 'g', { transform: 'translate(0,70)' });
	if (pose === 'thinking') {
		thinking(scene);
	} else if (pose === 'library') {
		library(scene);
	} else if (pose === 'repo') {
		repo(scene);
	} else if (pose === 'phone') {
		phone(scene);
	} else if (pose === 'debugging') {
		debugging(scene);
	} else if (pose === 'panel') {
		panel(scene);
	} else if (pose === 'asking') {
		asking(scene);
	} else if (pose === 'extensions') {
		extensions(scene);
	} else if (pose === 'connectors') {
		connectors(scene);
	} else {
		searching(scene);
	}
	container.appendChild(svg);
	return container;
}
