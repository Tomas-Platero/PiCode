/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// PiCode's icons drawn in parts, so that each one can play its own little scene under the pointer
// (the sliders' knobs slide, the brush paints the palette, the pages turn, the side bar slides
// in…). The Settings side list draws them itself; `picodeIconSwap.ts` puts them in place of the
// matching codicons of the title bar, the view tabs and the sessions column. The motion lives in
// `media/picodeIcons.css`, keyed on `data-picode-icon` and the part classes below.

import './media/picodeIcons.css';

type Attrs = Readonly<Record<string, string | number>>;
type Node = readonly [tag: string, attrs: Attrs, children?: readonly Node[]];

const SVG_NS = 'http://www.w3.org/2000/svg';

const g = (cls: string, children: readonly Node[], attrs: Attrs = {}): Node => ['g', { class: cls, ...attrs }, children];
const path = (d: string, cls?: string, attrs: Attrs = {}): Node => ['path', { d, ...(cls ? { class: cls } : {}), ...attrs }];
const dot = (cx: number, cy: number, r: number, cls?: string): Node => ['circle', { cx, cy, r, ...(cls ? { class: cls } : {}), fill: 'currentColor', stroke: 'none' }];
const ring = (cx: number, cy: number, r: number, cls?: string): Node => ['circle', { cx, cy, r, ...(cls ? { class: cls } : {}) }];
const box = (x: number, y: number, width: number, height: number, rx: number, cls?: string): Node => ['rect', { x, y, width, height, rx, ...(cls ? { class: cls } : {}) }];
const solid = (x: number, y: number, width: number, height: number, rx: number, cls: string): Node => ['rect', { x, y, width, height, rx, class: cls, fill: 'currentColor', stroke: 'none' }];

const robot: readonly Node[] = [
	g('head', [
		box(3, 5.5, 10, 8, 2),
		dot(6, 9.5, 0.95, 'eye'), dot(10, 9.5, 0.95, 'eye'),
		g('antenna', [path('M8 5.5V3.6'), dot(8, 2.8, 0.85)]),
		path('M1.8 8.5v2.5M14.2 8.5v2.5'),
	]),
];

const enhanceStars: readonly Node[] = [
	path('M7 .5v1M7 11.8v1M.9 6.4h1M12.1 6.4h1', 'burst'),
	path('M7 2.2c.4 2.7 1.5 3.8 4.2 4.2-2.7.4-3.8 1.5-4.2 4.2-.4-2.7-1.5-3.8-4.2-4.2 2.7-.4 3.8-1.5 4.2-4.2z', 'star'),
	path('M12.4 9.7c.2 1.2.8 1.8 2 2-1.2.2-1.8.8-2 2-.2-1.2-.8-1.8-2-2 1.2-.2 1.8-.8 2-2z', 'twinkle t1'),
	dot(3.3, 12.7, 0.75, 'twinkle t2'),
];

const pages: readonly Node[] = [
	path('M6 2.5h5l2.5 2.5V11', 'back-corner'),
	path('M6 2.5h5l2.5 2.5v8.5H6z', 'back-full'),
	g('front', [path('M3 4.5h5l2.5 2.5v6.5H3z'), path('M5 9h3.5M5 11h3.5', 'lines')]),
];

const prompt: readonly Node[] = [
	box(1.5, 2.5, 13, 11, 1.8),
	path('M4.5 6l2 2-2 2', 'prompt'),
	path('M8.2 10.5h3.3', 'cursor'),
];

const gauge: readonly Node[] = [
	path('M2.5 11.5a5.5 5.5 0 1 1 11 0'),
	path('M4.1 7.6l.8.6M8 5.4v1M11.9 7.6l-.8.6'),
	path('M8 11.5 5.6 8.6', 'needle'),
	dot(8, 11.5, 1.1),
];

const magnifier: readonly Node[] = [
	g('lens', [ring(6.8, 6.8, 4.2), path('M9.9 9.9 14 14', undefined, { 'stroke-width': 1.5 }), path('M4.8 5.6a2.2 2.2 0 0 1 1.6-1.4', 'glint')]),
];

/** A window frame with one of its areas: the side bars, the bottom panel; filled when it is shown. */
function pane(side: 'left' | 'right' | 'bottom', shown: boolean): readonly Node[] {
	const area = side === 'left' ? [2.3, 3.3, 3.2, 9.4] : side === 'right' ? [10.5, 3.3, 3.2, 9.4] : [2.3, 9.8, 11.4, 2.9];
	const divider = side === 'left' ? 'M6 2.5v11' : side === 'right' ? 'M10 2.5v11' : 'M1.5 9.3h13';
	return [
		box(1.5, 2.5, 13, 11, 1.5),
		path(divider, 'divider'),
		solid(area[0], area[1], area[2], area[3], 0.6, `pn-area pn-area-${side}${shown ? '' : ' ghost'}`),
	];
}

/** The drawings, by key: the Settings pages use their page id, the rest a name of their own. */
const ICONS: Readonly<Record<string, readonly Node[]>> = {
	// ---- Settings pages ----
	// Three sliders whose knobs move along their bars.
	general: [
		path('M2 4H14M2 8H14M2 12H14'),
		dot(5, 4, 1.7, 'k1'), dot(11, 8, 1.7, 'k2'), dot(7, 12, 1.7, 'k3'),
	],
	// A palette; the brush dabs each well and it takes its colour.
	themes: [
		path('M8 2.2C4.6 2.2 2 4.7 2 7.8c0 3 2.4 5.6 5.2 5.6.9 0 1.3-.5 1.3-1.1 0-.9-.8-1.1-.8-2 0-.7.5-1.1 1.2-1.1h1.6c2.2 0 3.5-1.4 3.5-3.2C14 4.2 11.3 2.2 8 2.2z'),
		dot(5, 7, 0.95, 'well w1'), dot(7.4, 4.8, 0.95, 'well w2'), dot(10.4, 5.3, 0.95, 'well w3'),
		g('brush', [path('M14.6 14.6 11.6 11.6', undefined, { 'stroke-width': 1.6 }), dot(11.1, 11.1, 1, 'brush-tip')]),
	],
	// Two sheets; the front one turns over like a page.
	files: pages,
	// The chat's robot: its eyes blink and its antenna bobs.
	chatAgent: robot,
	// A bubble that gets written, with its three dots.
	chatPreferences: [
		path('M3.5 2.5h9a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5H8L4.8 14v-2.5H3.5A1.5 1.5 0 0 1 2 10V4a1.5 1.5 0 0 1 1.5-1.5z', 'bubble', { pathLength: 1 }),
		dot(5.2, 7, 0.75, 'd1'), dot(8, 7, 0.75, 'd2'), dot(10.8, 7, 0.75, 'd3'),
	],
	// A prompt that nudges forward and a cursor that types and blinks.
	terminal: prompt,
	// A database whose discs light up one after another.
	memory: [
		['ellipse', { cx: 8, cy: 4, rx: 5, ry: 1.8, class: 'disc d1' }],
		path('M3 4v8c0 1 2.2 1.8 5 1.8s5-.8 5-1.8V4'),
		path('M3 8c0 1 2.2 1.8 5 1.8s5-.8 5-1.8', 'disc d2'),
		path('M3 12c0 1 2.2 1.8 5 1.8s5-.8 5-1.8', 'disc d3'),
	],
	// A cloud letting an arrow drop.
	updates: [
		path('M4.6 10.5A3 3 0 0 1 4.4 4.6 4 4 0 0 1 12 5.2a2.7 2.7 0 0 1 .3 5.3', 'cloud'),
		g('arrow', [path('M8 7v7M5.8 11.8 8 14l2.2-2.2')]),
	],
	// An eye that looks around, then blinks.
	accessibility: [
		g('lid', [
			path('M1.5 8S3.9 3.5 8 3.5 14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8z'),
			ring(8, 8, 2, 'pupil'),
		]),
	],
	// Keys pressed one after another, then the space bar.
	keyboard: [
		box(1.5, 4, 13, 8.5, 1.6),
		path('M4.2 6.8h.1', 'key k1'), path('M6.7 6.8h.1', 'key k2'), path('M9.2 6.8h.1', 'key k3'), path('M11.7 6.8h.1', 'key k4'),
		path('M5 9.8h6', 'key space'),
	],
	// A heart that beats and sends out a pulse.
	wellbeing: [
		path('M8 13.5S2 10 2 6a3 3 0 0 1 6-1 3 3 0 0 1 6 1c0 4-6 7.5-6 7.5z', 'echo'),
		path('M8 13.5S2 10 2 6a3 3 0 0 1 6-1 3 3 0 0 1 6 1c0 4-6 7.5-6 7.5z', 'heart'),
	],
	// An arrow that comes in from the side into a box.
	import: [
		path('M7 3.5V2.5h6.5v11H7v-1', 'box'),
		g('arrow', [path('M1.5 8h7.5M7 5.5 9.5 8 7 10.5')]),
	],
	// A person who nods.
	account: [
		g('person-head', [ring(8, 5.3, 2.6)]),
		path('M2.8 14c0-2.9 2.3-4.6 5.2-4.6s5.2 1.7 5.2 4.6'),
	],
	// A cloud whose sync arrows turn.
	cloudSync: [
		path('M4.5 13.5A3.2 3.2 0 0 1 4.2 7.1 4.2 4.2 0 0 1 12.3 7.5a3 3 0 0 1 .2 6z'),
		g('spin', [
			path('M6.4 10.3a1.9 1.9 0 0 1 3.4-1.2M10.2 10.7a1.9 1.9 0 0 1-3.4 1.2'),
			path('M9.9 8.1v1.1H8.8M6.7 12.9v-1.1h1.1'),
		]),
	],
	// A plug and a socket that meet with a spark.
	connections: [
		g('plug', [path('M1.5 8H3.8M3.8 5.5h1.7a2.5 2.5 0 0 1 0 5H3.8zM8 6.5h1M8 9.5h1')]),
		g('socket', [path('M14.5 8h-1.3M13.2 5.5h-.7a2.5 2.5 0 0 0 0 5h.7z')]),
		path('M9.8 3.4V2M8 3.8l-.7-1M11.6 3.8l.7-1', 'spark'),
	],
	// A shield whose tick is drawn again.
	privacy: [
		path('M8 1.8 13 3.8v4c0 3.1-2.1 5.4-5 6.4-2.9-1-5-3.3-5-6.4v-4z', 'shield'),
		path('M5.6 8.1l1.7 1.7 3.2-3.4', 'tick', { pathLength: 1 }),
	],
	// A gauge whose needle sweeps across.
	status: gauge,
	// A screen where a model writes its lines.
	providersModels: [
		box(1.5, 2.5, 13, 9, 1.6),
		path('M6 14h4M8 11.5V14'),
		path('M4 5.5h5', 'line l1'), path('M4 7.5h7', 'line l2'), path('M4 9.5h3', 'line l3'),
	],
	// Two robots taking turns to hop.
	agents: [
		g('bot b1', [box(1.5, 5.5, 7, 6.5, 1.6), dot(3.8, 8.6, 0.7), dot(6.2, 8.6, 0.7), path('M5 5.5V4'), dot(5, 3.3, 0.65)]),
		g('bot b2', [box(10, 8, 4.5, 4.2, 1.2), dot(11.5, 10, 0.55), dot(13, 10, 0.55), path('M12.25 8V7'), dot(12.25, 6.4, 0.55)]),
	],
	// A star that turns while two small ones twinkle.
	gentle: [
		path('M7 2.2c.4 2.7 1.5 3.8 4.2 4.2-2.7.4-3.8 1.5-4.2 4.2-.4-2.7-1.5-3.8-4.2-4.2 2.7-.4 3.8-1.5 4.2-4.2z', 'star'),
		path('M12.4 9.7c.2 1.2.8 1.8 2 2-1.2.2-1.8.8-2 2-.2-1.2-.8-1.8-2-2 1.2-.2 1.8-.8 2-2z', 'twinkle t1'),
		dot(3.3, 12.7, 0.75, 'twinkle t2'),
	],
	// The chat's Improve button: under the pointer the big star whirls and bursts into light; while it
	// improves a message it keeps turning and breathing, its small stars twinkling in turn.
	enhance: enhanceStars,
	enhanceWorking: enhanceStars,
	// A bulb that switches on and shines.
	skills: [
		path('M5.6 10.5a4.2 4.2 0 1 1 4.8 0c-.6.5-.9 1-.9 1.7h-3c0-.7-.3-1.2-.9-1.7z', 'bulb'),
		path('M6.5 14.2h3'),
		path('M8 .6v1.1M2.9 2.6l.8.8M13.1 2.6l-.8.8M1.3 6.9h1.1M13.6 6.9h1.1', 'rays'),
	],
	// Two servers whose lights blink in turn.
	mcpServers: [
		box(2, 2.5, 12, 4.5, 1.1), box(2, 9, 12, 4.5, 1.1),
		dot(4.6, 4.75, 0.8, 'led led1'), dot(4.6, 11.25, 0.8, 'led led2'),
		path('M7.2 4.75h4.5M7.2 11.25h4.5'),
	],
	// A box whose lid opens to show something new.
	plugins: [
		path('M2.5 6.5h11V14h-11zM8 6.5V14'),
		g('lid', [box(1.8, 4, 12.4, 2.5, 0.6)]),
		path('M8 2.4V.9M5.9 2.9l-.7-.9M10.1 2.9l.7-.9', 'sparkle'),
	],
	// A wrench turning a bolt.
	tools: [
		g('wrench', [path('M10.5 1.8a3.3 3.3 0 0 0-3.1 4.4l-5.2 5.2a1.3 1.3 0 0 0 1.9 1.9l5.2-5.2a3.3 3.3 0 0 0 4.4-3.1l-1.9 1.9-1.6-.4-.4-1.6z')]),
	],
	// Bars that grow one after another.
	usageLimits: [
		path('M1.5 14.2h13'),
		box(3, 9, 2.2, 5.2, 0.5, 'bar bar1'), box(6.9, 6, 2.2, 8.2, 0.5, 'bar bar2'), box(10.8, 3, 2.2, 11.2, 0.5, 'bar bar3'),
	],
	// A list whose lines slide in.
	all: [
		dot(2.6, 4, 0.9), dot(2.6, 8, 0.9), dot(2.6, 12, 0.9),
		path('M5.5 4h8.5', 'item i1'), path('M5.5 8h8.5', 'item i2'), path('M5.5 12h8.5', 'item i3'),
	],

	// ---- Title bar ----
	// The layout switch: the robot blinks, the code brackets open.
	layoutAgent: robot,
	layoutEditor: [
		path('M5 4.5 1.5 8 5 11.5', 'bracket-l'),
		path('M11 4.5 14.5 8 11 11.5', 'bracket-r'),
		path('M9.5 3 6.5 13', 'slash'),
	],
	// The side bars and the bottom panel slide in (shown) or peek out (hidden).
	paneLeft: pane('left', true),
	paneLeftOff: pane('left', false),
	paneRight: pane('right', true),
	paneRightOff: pane('right', false),
	paneBottom: pane('bottom', true),
	paneBottomOff: pane('bottom', false),
	// "Customize layout": the areas rearrange.
	layoutGrid: [
		box(1.5, 2.5, 13, 11, 1.5),
		path('M6 2.5v11', 'col'),
		path('M6 8h8.5', 'row'),
	],

	// ---- View tabs ----
	explorer: pages,
	search: magnifier,
	// A branch is drawn again and its commits pop.
	sourceControl: [
		path('M4.5 5v6', 'trunk'),
		path('M11.5 6.5c0 2.8-4.5 2-6.6 4.6', 'branch', { pathLength: 1 }),
		ring(4.5, 3.5, 1.5, 'node n1'), ring(4.5, 12.5, 1.5, 'node n2'), ring(11.5, 5, 1.5, 'node n3'),
	],
	terminalView: prompt,
	// A warning triangle that shakes while its mark bounces.
	problems: [
		path('M8 2 14.5 13.5h-13z', 'triangle'),
		g('mark', [path('M8 6.2v3.6'), dot(8, 11.6, 0.8)]),
	],
	// New output lines scroll in.
	output: [
		box(2, 2, 12, 12, 1.5),
		g('scroll', [path('M4.5 5h7M4.5 8h5M4.5 11h6')]),
	],
	debugConsole: prompt,
	// A bug scurrying on its legs.
	debug: [
		g('bug', [
			path('M5 7.5a3 3 0 0 1 6 0v3a3 3 0 0 1-6 0z'),
			path('M6.3 4.8a1.7 1.7 0 0 1 3.4 0'),
			path('M8 7v6'),
			g('legs-l', [path('M5 8H2.6M5 10.5H2.8M5.4 12.6l-1.7 1.3')]),
			g('legs-r', [path('M11 8h2.4M11 10.5h2.2M10.6 12.6l1.7 1.3')]),
		]),
	],
	// The loose block slots into place.
	extensions: [
		box(2, 9, 4.5, 4.5, 0.7), box(6.5, 9, 4.5, 4.5, 0.7), box(2, 4.5, 4.5, 4.5, 0.7),
		box(9.3, 1.8, 4.5, 4.5, 0.7, 'piece'),
	],

	// ---- Sessions column ----
	// A plus that ducks and springs back.
	add: [path('M8 3v10M3 8h10', 'plus')],
	// New session: the speech bubble draws itself and a plus pops up inside it.
	newSession: [
		path('M4 2.5h8a2 2 0 0 1 2 2V9a2 2 0 0 1-2 2H7.5l-3 2.5V11H4a2 2 0 0 1-2-2V4.5a2 2 0 0 1 2-2z', 'bubble', { pathLength: 1 }),
		path('M8 4.9v3.7M6.15 6.75h3.7', 'plus'),
	],
	// Books: two hop, the leaning one stands up.
	library: [
		box(2, 2.5, 2.4, 11, 0.5, 'book b1'), box(5.4, 2.5, 2.4, 11, 0.5, 'book b2'),
		path('M9 3.6l2.3-.6 2.9 10.4-2.3.6z', 'book b3'),
	],
	// A gear that turns.
	gear: [
		g('cog', [
			ring(8, 8, 4.3),
			ring(8, 8, 1.8),
			path('M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4'),
		]),
	],
	// A folder with a sheet that peeks out.
	folder: [
		path('M4.5 8.5V4.5h6.5v4', 'paper'),
		path('M1.5 4.5v8a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1H8L6.5 3.5h-4a1 1 0 0 0-1 1z'),
	],
	// The arrow goes round.
	refresh: [g('spin-refresh', [path('M13 8a5 5 0 1 1-1.5-3.6'), path('M11.8 1.8v2.9H8.9')])],
	// The funnel squeezes and a drop falls out.
	filter: [
		path('M2 3h12l-4.6 5.4V13l-2.8-1.4V8.4z', 'funnel'),
		dot(8, 13.4, 0.75, 'drop'),
	],

	// ---- Status column and chat ----
	// Two halves that step apart and back, the minus and the plus popping.
	diff: [
		g('half-l', [box(1.5, 2.5, 6, 11, 1.2), path('M3.3 8h2.4', 'sign')]),
		g('half-r', [box(8.5, 2.5, 6, 11, 1.2), path('M10.3 8h2.4M11.5 6.8v2.4', 'sign')]),
	],
	// A heartbeat line that draws itself.
	pulse: [path('M1.5 8.5h3l1.5-4 2.5 8 2-5.5 1 1.5h3', 'beat', { pathLength: 1 })],
	// A list whose boxes get ticked one after another.
	checklist: [
		path('M2 4.3l1 1 1.8-2', 'tick c1', { pathLength: 1 }),
		path('M2 8.3l1 1 1.8-2', 'tick c2', { pathLength: 1 }),
		path('M2 12.3l1 1 1.8-2', 'tick c3', { pathLength: 1 }),
		path('M7 4.5h7M7 8.5h7M7 12.5h7'),
	],
	// A clock whose hands go round.
	clock: [ring(8, 8, 6), g('hand-m', [path('M8 8V4.2')]), g('hand-h', [path('M8 8h2.6')])],
	// A microphone that picks up sound waves.
	mic: [
		g('capsule', [box(5.5, 1.5, 5, 8, 2.5)]),
		path('M3.5 7.5a4.5 4.5 0 0 0 9 0M8 12v2.5M5.8 14.5h4.4'),
		path('M1.5 5.5v3M14.5 5.5v3', 'waves'),
	],
	// An arrow that flies off the top and comes back from below.
	send: [g('arrow-up', [path('M8 13.5V3M3.8 7.2 8 3l4.2 4.2')])],

	// ---- View and title toolbars ----
	// Three dots that hop one after another.
	more: [dot(3.5, 8, 1.05, 'dot3 d1'), dot(8, 8, 1.05, 'dot3 d2'), dot(12.5, 8, 1.05, 'dot3 d3')],
	// Four corners that reach outwards.
	maximize: [g('corners', [path('M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10')])],
	// A cross that ducks and springs back.
	close: [path('M4 4l8 8M12 4l-8 8', 'plus')],
	// Arrows that step the way they point.
	back: [g('arrow-l', [path('M13 8H3M7 4 3 8l4 4')])],
	forward: [g('arrow-r', [path('M3 8h10M9 4l4 4-4 4')])],
	// A page that gets a plus.
	newFile: [path('M3.5 1.5h6l3 3v10h-9z'), path('M8 7.2v4.6M5.7 9.5h4.6', 'plus-in')],
	// A card that tucks behind another.
	collapse: [
		path('M4.5 4.5V3A1.5 1.5 0 0 1 6 1.5h7A1.5 1.5 0 0 1 14.5 3v7a1.5 1.5 0 0 1-1.5 1.5h-1.5', 'back-card'),
		box(1.5, 4.5, 10, 10, 1.3), path('M4 9.5h5'),
	],
};

/** Which drawing replaces which codicon, outside the Settings window. */
export const PICODE_DRAWN_CODICONS: Readonly<Record<string, string>> = {
	// The PiCode status button: a heartbeat, so it never reads as a second robot beside the layout switch.
	'picode-startup': 'pulse',
	'picode-layout-agent': 'layoutAgent',
	'picode-layout-editor': 'layoutEditor',
	'panel-left': 'paneLeft',
	'panel-left-off': 'paneLeftOff',
	'auxiliarybar-left-layout-icon': 'paneLeft',
	'auxiliarybar-left-off-layout-icon': 'paneLeftOff',
	'layout-sidebar-left': 'paneLeft',
	'layout-sidebar-left-off': 'paneLeftOff',
	'panel-right': 'paneRight',
	'panel-right-off': 'paneRightOff',
	'auxiliarybar-right-layout-icon': 'paneRight',
	'auxiliarybar-right-off-layout-icon': 'paneRightOff',
	'layout-sidebar-right': 'paneRight',
	'layout-sidebar-right-off': 'paneRightOff',
	'panel-layout-icon': 'paneBottom',
	'panel-layout-icon-off': 'paneBottomOff',
	'configure-layout-icon': 'layoutGrid',
	'dashboard': 'status',
	'explorer-view-icon': 'explorer',
	'search-view-icon': 'search',
	'source-control-view-icon': 'sourceControl',
	'terminal-view-icon': 'terminalView',
	'markers-view-icon': 'problems',
	'output-view-icon': 'output',
	'debug-console-view-icon': 'debugConsole',
	'run-view-icon': 'debug',
	'extensions-view-icon': 'extensions',
	'add': 'add',
	'search': 'search',
	'library': 'library',
	'settings-gear': 'gear',
	'folder': 'folder',
	'refresh': 'refresh',
	'filter': 'filter',
	'vm': 'providersModels',
	'diff': 'diff',
	'plug': 'connections',
	'database': 'memory',
	'pulse': 'pulse',
	'bug': 'debug',
	'add-compact': 'add',
	'sparkle': 'gentle',
	'picode-enhance': 'enhance',
	'picode-enhance-working': 'enhanceWorking',
	'chat-model-provider-generic': 'providersModels',
	'chat-thinking-level': 'skills',
	'checklist': 'checklist',
	'clock': 'clock',
	'mic': 'mic',
	'arrow-up-compact': 'send',
	'plus': 'add',
	'gear': 'gear',
	'toolbar-more': 'more',
	'menubar-more': 'more',
	'more': 'more',
	'ellipsis': 'more',
	'auxiliarybar-maximize': 'maximize',
	'screen-full': 'maximize',
	'auxiliarybar-close': 'close',
	'close': 'close',
	'arrow-left': 'back',
	'arrow-right': 'forward',
	'new-file': 'newFile',
	'new-folder': 'folder',
	'collapse-all': 'collapse',
};

function build(node: Node): SVGElement {
	const [tag, attrs, children] = node;
	const element = document.createElementNS(SVG_NS, tag);
	for (const [name, value] of Object.entries(attrs)) {
		element.setAttribute(name, String(value));
	}
	for (const child of children ?? []) {
		element.appendChild(build(child));
	}
	return element;
}

let gradients = 0;

/**
 * Paints a drawn icon with a gradient of its own, coloured by the CSS around it (`picodeIcons.css`).
 * The gradient uses the drawing's coordinates, as a box-relative one would not paint straight lines.
 */
export function paintPicodeIconGradient(icon: SVGElement): void {
	const id = `picode-gradient-${++gradients}`;
	const stops: Node[] = ['from', 'to'].map((end, offset) => ['stop', { offset, style: `stop-color: var(--picode-gradient-${end})` }]);
	icon.appendChild(build(['defs', {}, [['linearGradient', { id, gradientUnits: 'userSpaceOnUse', x1: 0, y1: 0, x2: 16, y2: 16 }, stops]]]));
	icon.style.setProperty('--picode-gradient', `url(#${id})`);
}

/** The drawn icon for a key, or `undefined` when there is no drawing for it. */
export function renderPicodeIcon(key: string): SVGElement | undefined {
	const parts = ICONS[key];
	if (!parts) {
		return undefined;
	}
	return build(['svg', {
		class: 'picode-icon',
		'data-picode-icon': key,
		viewBox: '0 0 16 16',
		width: 16,
		height: 16,
		fill: 'none',
		stroke: 'currentColor',
		'stroke-width': 1.15,
		'stroke-linecap': 'round',
		'stroke-linejoin': 'round',
		'aria-hidden': 'true',
	}, parts]);
}
