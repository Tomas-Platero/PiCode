/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * One scene for each page of the Settings window: the robot turns a gear on General, paints on
 * Themes, types on Editor, and so on. Each scene draws its own props next to the robot; the moving
 * parts carry classes that `media/picodeMascotScenes.css` animates. Memory and Remote Mobile keep
 * the poses they already have elsewhere (thinking and phone).
 */

import './media/picodeMascotScenes.css';

export type PicodeSettingsScene =
	| 'general' | 'themes' | 'editor' | 'files' | 'chat' | 'terminal' | 'updates' | 'accessibility'
	| 'keyboard' | 'wellbeing' | 'import' | 'account' | 'cloud' | 'connections' | 'privacy' | 'status'
	| 'instructions' | 'models' | 'agents' | 'gentle' | 'skills' | 'servers' | 'packages' | 'tools' | 'limits';

const SVG_NS = 'http://www.w3.org/2000/svg';
const ACCENT = '#3B9BFF';
const NAVY = '#16345F';
const INK = '#0B1B33';
const PAPER = '#E8EAF0';
const GREEN = '#22c55e';
const ORANGE = '#f59e0b';
const PURPLE = '#a855f7';
const RED = '#F2555A';

type Attrs = Record<string, string | number>;

function el(parent: SVGElement, tag: string, attributes: Attrs, className?: string): SVGElement {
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

const g = (parent: SVGElement, className?: string) => el(parent, 'g', {}, className);
const line = (parent: SVGElement, d: string, width: number, color = 'currentColor', className?: string) =>
	el(parent, 'path', { d, fill: 'none', stroke: color, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, className);
const dot = (parent: SVGElement, cx: number, cy: number, r: number, color: string, className?: string) =>
	el(parent, 'circle', { cx, cy, r, fill: color }, className);
const box = (parent: SVGElement, x: number, y: number, width: number, height: number, radius: number, fill: string, className?: string, edge?: [string, number]) =>
	el(parent, 'rect', { x, y, width, height, rx: radius, fill, ...(edge ? { stroke: edge[0], 'stroke-width': edge[1] } : {}) }, className);

/** The robot as the logo draws it, with the arm bar; each scene adds its own hand. */
function robot(parent: SVGElement): SVGElement {
	const body = g(parent, 'mascot-body');
	line(body, 'M512 200 V152', 60);
	dot(body, 512, 112, 48, ACCENT, 'mascot-antenna');
	line(body, 'M360 640 V262 Q360 200 422 200 H602 Q664 200 664 262 V640', 84);
	line(body, 'M424 590 L360 660 L424 730', 84, ACCENT);
	line(body, 'M600 590 L664 660 L600 730', 84, ACCENT);
	const eyes = g(body, 'mascot-eyes');
	dot(eyes, 452, 316, 34, ACCENT);
	dot(eyes, 572, 316, 34, ACCENT);
	line(body, 'M268 432 H664', 84);
	return body;
}

/** An arm from the shoulder to a point, with a hand; `className` lets the scene move it. */
function arm(body: SVGElement, d: string, hand: [number, number] | undefined, className = 'mascot-hand'): SVGElement {
	const group = g(body, className);
	line(group, d, 72);
	if (hand) {
		dot(group, hand[0], hand[1], 44, 'currentColor');
	}
	return group;
}

/** A window with a title bar, for the editor and the terminal. */
function windowFrame(parent: SVGElement, fill: string): void {
	box(parent, 790, 200, 400, 320, 34, fill, undefined, [ACCENT, 24]);
	for (const [index, color] of [RED, ORANGE, GREEN].entries()) {
		dot(parent, 836 + index * 40, 244, 13, color);
	}
}

const SCENES: Record<PicodeSettingsScene, (scene: SVGElement) => void> = {
	/** General: the robot turns a big gear, and a small one turns the other way. */
	general: scene => {
		const big = g(scene, 'mascot-gear');
		el(big, 'circle', { cx: 1000, cy: 380, r: 128, fill: 'none', stroke: ACCENT, 'stroke-width': 56, 'stroke-dasharray': '44 56' });
		dot(big, 1000, 380, 104, ACCENT);
		dot(big, 1000, 380, 38, NAVY);
		const small = g(scene, 'mascot-gear small');
		el(small, 'circle', { cx: 1160, cy: 580, r: 66, fill: 'none', stroke: ORANGE, 'stroke-width': 36, 'stroke-dasharray': '28 34' });
		dot(small, 1160, 580, 54, ORANGE);
		dot(small, 1160, 580, 20, NAVY);
		arm(robot(scene), 'M664 432 L820 420', [842, 418]);
	},
	/** Themes: a canvas that changes colour as the brush dabs it, and the stroke paints itself. */
	themes: scene => {
		line(scene, 'M960 520 L910 700 M1080 520 L1130 700', 26, '#8a6a4a');
		box(scene, 880, 190, 280, 330, 26, PAPER, 'mascot-canvas');
		line(scene, 'M930 420 Q990 330 1050 410 T1120 360', 30, ACCENT, 'mascot-paint');
		const brush = arm(robot(scene), 'M664 432 L790 410', undefined, 'mascot-brush');
		line(brush, 'M786 414 L890 320', 28, '#c48a4a');
		dot(brush, 900, 310, 26, ACCENT, 'mascot-tip');
	},
	/** Editor: code lines type themselves in and the caret blinks, while the hand taps. */
	editor: scene => {
		windowFrame(scene, NAVY);
		const widths = [220, 160, 260, 120];
		const colors = [ACCENT, PURPLE, GREEN, ORANGE];
		widths.forEach((width, index) => box(scene, 840, 300 + index * 50, width, 24, 12, colors[index], `mascot-code line-${index + 1}`));
		box(scene, 976, 446, 14, 40, 6, PAPER, 'mascot-caret');
		arm(robot(scene), 'M664 432 L770 540', [780, 552], 'mascot-tap');
	},
	/** Files: pages slide up out of a folder one after another. */
	files: scene => {
		el(scene, 'path', { d: 'M830 640 V330 q0-24 24-24 h96 l40 44 h170 q24 0 24 24 v266 z', fill: '#B86E1E' });
		box(scene, 880, 300, 220, 270, 18, PAPER, 'mascot-page page-1');
		box(scene, 900, 320, 220, 270, 18, '#cfd6e4', 'mascot-page page-2');
		el(scene, 'path', { d: 'M830 640 V430 q0-22 22-22 h308 q22 0 22 22 v210 z', fill: '#F0932B' });
		arm(robot(scene), 'M664 432 L800 500', [814, 506]);
	},
	/** Chat and agent: the robot asks, a typing bubble answers. */
	chat: scene => {
		const ask = g(scene, 'mascot-say ask');
		box(ask, 760, 140, 250, 150, 64, ACCENT);
		el(ask, 'path', { d: 'M790 270 L740 340 L850 286 Z', fill: ACCENT });
		for (const [index, x] of [835, 885, 935].entries()) {
			dot(ask, x, 215, 18, '#fff', `mascot-typing dot-${index + 1}`);
		}
		const reply = g(scene, 'mascot-say reply');
		box(reply, 930, 360, 260, 150, 64, GREEN);
		el(reply, 'path', { d: 'M1160 490 L1210 560 L1100 506 Z', fill: GREEN });
		line(reply, 'M990 415 H1130 M990 458 H1080', 22, '#fff');
		arm(robot(scene), 'M664 432 L770 380', [782, 374], 'mascot-wave');
	},
	/** Terminal: a prompt, lines of output scrolling in, and the cursor blinking. */
	terminal: scene => {
		windowFrame(scene, INK);
		line(scene, 'M840 300 L876 330 L840 360', 20, GREEN);
		box(scene, 896, 346, 52, 16, 6, PAPER, 'mascot-caret');
		for (const [index, width] of [240, 180, 280].entries()) {
			box(scene, 840, 390 + index * 40, width, 18, 9, '#5B6B85', `mascot-output out-${index + 1}`);
		}
		arm(robot(scene), 'M664 432 L770 540', [780, 552], 'mascot-tap');
	},
	/** Updates: the ring fills while the arrow bounces into it. */
	updates: scene => {
		el(scene, 'circle', { cx: 1000, cy: 400, r: 140, fill: 'none', stroke: ACCENT, 'stroke-width': 34, 'stroke-opacity': 0.22 });
		el(scene, 'circle', { cx: 1000, cy: 400, r: 140, fill: 'none', stroke: ACCENT, 'stroke-width': 34, 'stroke-linecap': 'round', 'stroke-dasharray': '880', transform: 'rotate(-90 1000 400)' }, 'mascot-progress');
		const arrow = g(scene, 'mascot-arrow');
		line(arrow, 'M1000 320 V460 M946 410 L1000 466 L1054 410', 40, GREEN);
		arm(robot(scene), 'M664 432 L800 400', [818, 394], 'mascot-wave');
	},
	/** Accessibility: the glass passes over the text and the letters grow behind it. */
	accessibility: scene => {
		const letters = g(scene, 'mascot-letters');
		const text = el(letters, 'text', { x: 870, y: 520, 'font-size': 260, 'font-weight': 700, 'font-family': 'Segoe UI, Arial, sans-serif', fill: 'currentColor' });
		text.textContent = 'Aa';
		const glass = g(scene, 'mascot-lens');
		el(glass, 'circle', { cx: 960, cy: 420, r: 96, fill: ACCENT, 'fill-opacity': 0.16, stroke: ACCENT, 'stroke-width': 36 });
		line(glass, 'M890 490 L800 590', 46, ACCENT);
		arm(robot(scene), 'M664 432 L790 600', [800, 600]);
	},
	/** Keyboard: keys press down one after another under the robot's hand. */
	keyboard: scene => {
		box(scene, 780, 430, 420, 230, 34, NAVY, undefined, [ACCENT, 20]);
		let index = 0;
		for (let row = 0; row < 3; row++) {
			for (let column = 0; column < 6; column++) {
				const pressed = [3, 8, 13, 16].indexOf(index);
				box(scene, 812 + column * 64, 462 + row * 62, 50, 44, 10, '#2c4f80', pressed >= 0 ? `mascot-key key-${pressed + 1}` : undefined);
				index++;
			}
		}
		arm(robot(scene), 'M664 432 L790 470', [806, 474], 'mascot-tap');
	},
	/** Wellbeing: a heart beats slowly over a cup of tea that steams. */
	wellbeing: scene => {
		el(g(scene, 'mascot-heart'), 'path', { d: 'M1000 220 C940 160 860 200 880 270 C900 330 1000 380 1000 380 C1000 380 1100 330 1120 270 C1140 200 1060 160 1000 220 Z', fill: RED });
		box(scene, 900, 470, 180, 170, 30, PAPER);
		line(scene, 'M1080 510 Q1140 520 1130 570 Q1120 610 1080 610', 24, PAPER);
		for (const [index, x] of [950, 990, 1030].entries()) {
			line(scene, `M${x} 440 Q${x - 20} 410 ${x} 380 Q${x + 20} 350 ${x} 320`, 14, '#9aa7bd', `mascot-steam steam-${index + 1}`);
		}
		arm(robot(scene), 'M664 432 L860 560', [876, 566]);
	},
	/** Import: pieces drop into an open box. */
	import: scene => {
		for (const [index, color] of [ACCENT, PURPLE, GREEN].entries()) {
			box(scene, 870 + index * 90, 470, 70, 70, 16, color, `mascot-drop drop-${index + 1}`);
		}
		el(scene, 'path', { d: 'M820 540 H1180 L1150 700 H850 Z', fill: NAVY, stroke: ACCENT, 'stroke-width': 24, 'stroke-linejoin': 'round' });
		arm(robot(scene), 'M664 432 L820 520', [834, 526]);
	},
	/** Account: the robot holds up its badge, which swings and catches the light. */
	account: scene => {
		const badge = g(scene, 'mascot-badge');
		line(badge, 'M965 130 V210', 16, ACCENT);
		box(badge, 820, 200, 290, 400, 40, NAVY, undefined, [ACCENT, 24]);
		box(badge, 925, 226, 80, 22, 11, INK);
		dot(badge, 965, 360, 66, ACCENT);
		el(badge, 'path', { d: 'M880 520 Q880 440 965 440 Q1050 440 1050 520 Z', fill: ACCENT });
		line(badge, 'M880 560 H1050', 18, '#5B6B85');
		line(badge, 'M850 230 L870 210', 18, '#fff', 'mascot-shine');
		arm(robot(scene), 'M664 432 L820 480', [836, 484]);
	},
	/** Cloud sync: one file goes up into the cloud while another comes down. */
	cloud: scene => {
		const cloud = g(scene, 'mascot-cloud');
		dot(cloud, 930, 330, 90, ACCENT);
		dot(cloud, 1040, 290, 110, ACCENT);
		dot(cloud, 1130, 350, 74, ACCENT);
		box(cloud, 850, 330, 350, 110, 55, ACCENT);
		box(scene, 880, 560, 60, 76, 12, PAPER, 'mascot-file up');
		box(scene, 1100, 440, 60, 76, 12, GREEN, 'mascot-file down');
		line(scene, 'M910 520 V480 M890 500 L910 478 L930 500', 14, ACCENT, 'mascot-hint up');
		arm(robot(scene), 'M664 432 L820 400', [836, 396], 'mascot-wave');
	},
	/** Connections: three apps linked by lines, with a signal running from one to the next. */
	connections: scene => {
		line(scene, 'M850 250 L1130 560 M850 250 L1140 240 M1140 240 L1130 560', 14, ACCENT).setAttribute('stroke-opacity', '0.45');
		dot(scene, 850, 250, 62, PURPLE, 'mascot-node node-1');
		dot(scene, 1140, 240, 52, ORANGE, 'mascot-node node-2');
		dot(scene, 1130, 560, 66, GREEN, 'mascot-node node-3');
		dot(scene, 850, 250, 20, '#fff', 'mascot-signal-dot leg-1');
		dot(scene, 1140, 240, 20, '#fff', 'mascot-signal-dot leg-2');
		arm(robot(scene), 'M664 432 L780 300', [790, 286]);
	},
	/** Privacy: the shackle of the lock closes and the shield shines. */
	privacy: scene => {
		el(scene, 'path', { d: 'M1000 180 L1160 244 V380 Q1160 530 1000 620 Q840 530 840 380 V244 Z', fill: NAVY, stroke: ACCENT, 'stroke-width': 28, 'stroke-linejoin': 'round' });
		line(scene, 'M952 380 V336 A48 48 0 0 1 1048 336 V380', 26, PAPER, 'mascot-shackle');
		box(scene, 930, 372, 140, 116, 22, ACCENT);
		dot(scene, 1000, 420, 16, NAVY);
		line(scene, 'M1000 426 V456', 14, NAVY);
		line(scene, 'M880 270 L900 250', 18, '#fff', 'mascot-shine');
		arm(robot(scene), 'M664 432 L800 470', [816, 474]);
	},
	/** Status: a heartbeat line runs across a monitor and the light pulses green. */
	status: scene => {
		box(scene, 790, 230, 400, 280, 34, INK, undefined, [ACCENT, 24]);
		line(scene, 'M990 510 V590 M920 600 H1060', 26, ACCENT);
		line(scene, 'M820 380 H900 L930 310 L965 450 L995 350 L1015 380 H1160', 16, GREEN, 'mascot-ecg');
		dot(scene, 1140, 280, 16, GREEN, 'mascot-led');
		arm(robot(scene), 'M664 432 L780 470', [794, 474]);
	},
	/** Instructions: the robot writes on a notepad, a line at a time. */
	instructions: scene => {
		box(scene, 830, 190, 310, 420, 28, PAPER);
		for (const x of [890, 970, 1050]) {
			line(scene, `M${x} 170 V214`, 18, '#9aa7bd');
		}
		for (const [index, width] of [210, 170, 230, 140].entries()) {
			line(scene, `M880 ${290 + index * 70} H${880 + width}`, 20, ACCENT, `mascot-ink ink-${index + 1}`);
		}
		const pencil = arm(robot(scene), 'M664 432 L840 520', undefined, 'mascot-pencil');
		line(pencil, 'M836 524 L940 420', 36, ORANGE);
		line(pencil, 'M940 420 L962 398', 18, '#3b2a1a');
	},
	/** Providers and models: a chip whose core pulses as the light moves from one model to the next. */
	models: scene => {
		for (let i = 0; i < 4; i++) {
			const offset = 920 + i * 54;
			line(scene, `M${offset} 250 V290 M${offset} 530 V570 M860 ${offset - 610} H900 M1100 ${offset - 610} H1140`, 16, ACCENT);
		}
		box(scene, 880, 290, 240, 240, 36, NAVY, undefined, [ACCENT, 24]);
		box(scene, 950, 360, 100, 100, 20, ACCENT, 'mascot-core');
		for (const [index, color] of [PURPLE, ORANGE, GREEN].entries()) {
			dot(scene, 920 + index * 80, 650, 28, color, `mascot-model model-${index + 1}`);
		}
		arm(robot(scene), 'M664 432 L840 410', [856, 408]);
	},
	/** Agents: three small robots of the team nod one after another. */
	agents: scene => {
		for (const [index, color] of [ACCENT, ORANGE, GREEN].entries()) {
			const head = g(scene, `mascot-mate mate-${index + 1}`);
			const x = 800 + index * 140;
			line(head, `M${x + 55} 300 V270`, 18, 'currentColor');
			dot(head, x + 55, 258, 18, color);
			box(head, x, 300, 110, 100, 30, 'none', undefined, ['currentColor', 24]);
			dot(head, x + 36, 346, 13, color);
			dot(head, x + 74, 346, 13, color);
			line(head, `M${x + 20} 450 H${x + 90}`, 24, color);
		}
		arm(robot(scene), 'M664 432 L790 360', [802, 352], 'mascot-wave');
	},
	/** Gentle AI: a plant grows its stem and opens its leaves, calmly. */
	gentle: scene => {
		line(scene, 'M1020 560 C1010 470 1040 400 1020 300', 22, GREEN, 'mascot-stem');
		el(g(scene, 'mascot-leaf leaf-1'), 'ellipse', { cx: 960, cy: 430, rx: 64, ry: 30, fill: GREEN, transform: 'rotate(-30 960 430)' });
		el(g(scene, 'mascot-leaf leaf-2'), 'ellipse', { cx: 1084, cy: 370, rx: 64, ry: 30, fill: '#4ade80', transform: 'rotate(30 1084 370)' });
		dot(scene, 1020, 290, 30, '#f9a8d4', 'mascot-bud');
		el(scene, 'path', { d: 'M920 560 H1120 L1096 690 H944 Z', fill: '#F0932B' });
		box(scene, 906, 540, 228, 40, 14, '#B86E1E');
		arm(robot(scene), 'M664 432 L880 600', [896, 606]);
	},
	/** Skills: the robot tosses its graduation cap up and stars twinkle. */
	skills: scene => {
		const cap = g(scene, 'mascot-cap');
		el(cap, 'path', { d: 'M1000 230 L1160 300 L1000 370 L840 300 Z', fill: NAVY, stroke: ACCENT, 'stroke-width': 18, 'stroke-linejoin': 'round' });
		el(cap, 'path', { d: 'M900 330 V400 Q1000 450 1100 400 V330 L1000 370 Z', fill: NAVY, stroke: ACCENT, 'stroke-width': 18, 'stroke-linejoin': 'round' });
		line(cap, 'M1000 300 L1120 340 V420', 12, ORANGE);
		dot(cap, 1120, 430, 18, ORANGE);
		const star = (x: number, y: number, size: number, className: string) =>
			el(scene, 'path', { d: `M${x} ${y - size} L${x + size * 0.28} ${y - size * 0.28} L${x + size} ${y} L${x + size * 0.28} ${y + size * 0.28} L${x} ${y + size} L${x - size * 0.28} ${y + size * 0.28} L${x - size} ${y} L${x - size * 0.28} ${y - size * 0.28} Z`, fill: '#FACC15' }, className);
		star(830, 200, 34, 'mascot-star star-1');
		star(1170, 190, 26, 'mascot-star star-2');
		star(1160, 520, 30, 'mascot-star star-3');
		arm(robot(scene), 'M664 432 L800 360', [812, 350], 'mascot-toss');
	},
	/** MCP servers: a rack of servers whose lights blink. */
	servers: scene => {
		for (let index = 0; index < 3; index++) {
			const y = 220 + index * 140;
			box(scene, 820, y, 340, 112, 22, NAVY, undefined, [ACCENT, 20]);
			line(scene, `M860 ${y + 40} H1000 M860 ${y + 72} H960`, 14, '#5B6B85');
			dot(scene, 1080, y + 56, 16, GREEN, `mascot-light-led led-${index * 2 + 1}`);
			dot(scene, 1120, y + 56, 16, ACCENT, `mascot-light-led led-${index * 2 + 2}`);
		}
		arm(robot(scene), 'M664 432 L800 420', [816, 418]);
	},
	/** Packages: the lid of a parcel opens and something new peeks out. */
	packages: scene => {
		box(scene, 990, 380, 80, 80, 16, ACCENT, 'mascot-peek');
		box(scene, 850, 440, 300, 230, 22, '#B7793E');
		line(scene, 'M1000 440 V670', 34, '#E0B07A');
		const lid = g(scene, 'mascot-lid');
		box(lid, 830, 390, 340, 66, 18, '#C98A4C');
		line(lid, 'M1000 392 V454', 34, '#E0B07A');
		arm(robot(scene), 'M664 432 L840 520', [856, 524]);
	},
	/** Tools: the wrench turns the nut back and forth. */
	tools: scene => {
		const nut = g(scene, 'mascot-nut');
		el(nut, 'polygon', { points: '1040,300 1100,334 1100,404 1040,438 980,404 980,334', fill: '#5B6B85' });
		dot(nut, 1040, 369, 26, INK);
		line(nut, 'M1040 345 V393', 10, '#9aa7bd');
		const wrench = g(scene, 'mascot-wrench');
		line(wrench, 'M1010 400 L860 560', 50, '#9aa7bd');
		el(wrench, 'circle', { cx: 1040, cy: 369, r: 76, fill: 'none', stroke: '#9aa7bd', 'stroke-width': 40, 'stroke-dasharray': '360 120', transform: 'rotate(-60 1040 369)' });
		dot(wrench, 856, 566, 44, 'currentColor');
		line(robot(scene), 'M664 432 L840 560', 72);
	},
	/** Usage limits: the sand runs through the hourglass, which then turns over. */
	limits: scene => {
		const glass = g(scene, 'mascot-hourglass');
		line(glass, 'M870 200 H1130 M870 620 H1130', 34, ORANGE);
		el(glass, 'path', { d: 'M900 220 H1100 Q1100 330 1010 410 Q1100 490 1100 600 H900 Q900 490 990 410 Q900 330 900 220 Z', fill: 'none', stroke: ACCENT, 'stroke-width': 22, 'stroke-linejoin': 'round' });
		el(glass, 'path', { d: 'M930 250 H1070 Q1060 320 1000 380 Q940 320 930 250 Z', fill: '#FACC15' }, 'mascot-sand top');
		el(glass, 'path', { d: 'M930 580 H1070 Q1060 500 1000 450 Q940 500 930 580 Z', fill: '#FACC15' }, 'mascot-sand bottom');
		line(glass, 'M1000 400 V560', 8, '#FACC15', 'mascot-stream');
		arm(robot(scene), 'M664 432 L860 420', [876, 418]);
	},
};

export function isPicodeSettingsScene(pose: string): pose is PicodeSettingsScene {
	return Object.prototype.hasOwnProperty.call(SCENES, pose);
}

/** Draws a scene into the mascot's `<g>`; the caller made the SVG and its viewBox. */
export function drawPicodeSettingsScene(scene: SVGElement, pose: PicodeSettingsScene): void {
	SCENES[pose](scene);
}
