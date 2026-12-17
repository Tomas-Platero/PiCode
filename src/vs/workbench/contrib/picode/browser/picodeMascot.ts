/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * PiCode's robot in a pose, for the header of a page: thinking (Memory) or looking through a
 * bookshelf (Artifacts). The same strokes as `picodeProductLogo.ts`, inlined so the body takes
 * the theme's colour and the parts can move (`media/picodeMascot.css`).
 */

import './media/picodeMascot.css';
import { $ } from '../../../../base/browser/dom.js';

export type PicodeMascotPose = 'thinking' | 'library';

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

/** Head, legs and antenna: what both poses share. The arms are each pose's own. */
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

export function buildPicodeMascot(pose: PicodeMascotPose): HTMLElement {
	const container = $(`div.picode-mascot.${pose}`, { 'aria-hidden': 'true' });
	const svg = container.ownerDocument.createElementNS(SVG_NS, 'svg') as SVGSVGElement;
	svg.setAttribute('viewBox', pose === 'thinking' ? '220 -90 1000 930' : '220 0 1060 880');
	const scene = svgElement(svg, 'g', { transform: 'translate(0,70)' });
	if (pose === 'thinking') {
		thinking(scene);
	} else {
		library(scene);
	}
	container.appendChild(svg);
	return container;
}
