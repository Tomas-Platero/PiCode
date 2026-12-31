'use strict';

/*
 * The setup window's page.
 *
 * One page, four jobs: the first run, the run after a version upgrade, "PiCode: Setup" from inside
 * the editor, and the Import view on its own. The difference is `mode`, and what the page does with
 * the state it is given — the editor's current pi, model and theme arrive already filled in, so the
 * page never asks for something that is configured, and never writes over it without a click.
 *
 * The page decides nothing about disk. Every write is a named command the main process runs
 * through the connector's own backend (`host.cjs`), and every answer carries a fresh snapshot so
 * the page repaints from what is actually recorded rather than from what it hoped it wrote.
 *
 * Painting: every change of state calls `render()`, which builds the step again as plain elements
 * and *patches* them onto what is on screen (`patch`). Nodes that are still there are kept, so a
 * field keeps its focus and its caret, and a list keeps its scroll; only what changed is touched.
 */

/* ------------------------------------------------------------------ *
 * Words
 * ------------------------------------------------------------------ */

/**
 * One table per language, loaded from l10n/<code>.js (see index.html). English is the source and
 * the fallback for any key a language lacks.
 *
 * A list stays a list: spreading English's arrays over the translation's would turn them into plain
 * objects. A language that left an item out gets the English one in its place.
 */
const STRINGS = window.PICODE_L10N;
for (const [code, table] of Object.entries(STRINGS)) {
	if (code === 'en') continue;
	for (const [key, value] of Object.entries(STRINGS.en)) {
		if (Array.isArray(value)) {
			const mine = Array.isArray(table[key]) ? table[key] : [];
			table[key] = value.map((item, index) => mine[index] ?? item);
		} else if (value && typeof value === 'object') {
			table[key] = { ...value, ...table[key] };
		}
	}
}

let language = 'en';
let languagePreparation = Promise.resolve();

/** One word, from the current language; `{0}`, `{1}`… are filled from the extra arguments. */
function t(key, ...args) {
	const table = STRINGS[language] ?? STRINGS.en;
	const value = table[key] ?? STRINGS.en[key] ?? key;
	return typeof value === 'string' && args.length > 0 ? value.replace(/\{(\d+)\}/g, (whole, index) => String(args[Number(index)] ?? whole)) : value;
}

/**
 * The language the window opens in: the first of the system's languages that has a table
 * (`pt-BR` before `pt`, `zh-Hant-TW` as `zh-tw`), English when none does.
 */
function initialLanguage(languages = navigator.languages ?? [navigator.language]) {
	for (const raw of languages) {
		const parts = String(raw).toLowerCase().split('-');
		const region = parts.find((part, index) => index > 0 && part.length === 2);
		const script = parts.find((part, index) => index > 0 && part.length === 4);
		const candidates = [region && `${parts[0]}-${region}`, script === 'hant' ? 'zh-tw' : script === 'hans' ? 'zh-cn' : undefined, parts[0]];
		const match = candidates.find(code => code && STRINGS[code]);
		if (match) {
			return match;
		}
	}
	return 'en';
}

/* ------------------------------------------------------------------ *
 * Fixed data
 * ------------------------------------------------------------------ */

/**
 * The themes the cards show, with a palette measured from each theme's own colours.
 *
 * These are previews, not the theme engine: the editor paints the real thing when it opens. The
 * preview pane beside the grid uses the same handful of colours, so picking one is not a guess.
 */
const THEMES = [
	// PiCode's own family first: these are the product's colours, and the editor defaults to
	// PiCode Dark when nobody has chosen (ThemeSettingDefaults in workbenchThemeService.ts).
	{ id: 'PiCode Dark', label: 'PiCode Dark', featured: true, dark: true, palette: { bg: '#050811', panel: '#080C17', fg: '#F3F4F6', line: '#111827', keyword: '#ff7b72', string: '#a5d6ff', comment: '#8b949e', accent: '#3B82F6' } },
	{ id: 'PiCode Light', label: 'PiCode Light', featured: true, dark: false, palette: { bg: '#F8FAFC', panel: '#F1F5F9', fg: '#0F172A', line: '#E2E8F0', keyword: '#cf222e', string: '#0a3069', comment: '#6e7781', accent: '#0284C7' } },
	{ id: 'PiCode Neon Minimal', label: 'PiCode Neon Minimal', featured: true, dark: true, palette: { bg: '#05070B', panel: '#090D14', fg: '#E2E8F0', line: '#121A29', keyword: '#ff7b72', string: '#a5d6ff', comment: '#8b949e', accent: '#00F0FF' } },
	{ id: 'PiCode Slate', label: 'PiCode Slate', featured: true, dark: true, palette: { bg: '#15181D', panel: '#1A1F26', fg: '#E5E7EB', line: '#2A313B', keyword: '#ff7b72', string: '#a5d6ff', comment: '#8b949e', accent: '#38BDF8' } },
	{ id: 'PiCode Sepia', label: 'PiCode Sepia', featured: true, dark: false, palette: { bg: '#FBF7F0', panel: '#F5EFE4', fg: '#3B342B', line: '#E3D9C6', keyword: '#cf222e', string: '#0a3069', comment: '#6e7781', accent: '#B45309' } },
	{ id: 'PiCode Synthwave', label: 'PiCode Synthwave', featured: false, dark: true, palette: { bg: '#14111E', panel: '#1A1628', fg: '#F8F8F2', line: '#2C2240', keyword: '#FF7EDB', string: '#FFCC66', comment: '#7B7BA8', accent: '#FF79C6' } },
	{ id: 'Dark Modern', label: 'Dark Modern', featured: true, dark: true, palette: { bg: '#1f1f1f', panel: '#262626', fg: '#cccccc', line: '#3c3c3c', keyword: '#569cd6', string: '#ce9178', comment: '#6a9955', accent: '#0078d4' } },
	{ id: 'Monokai', label: 'Monokai', featured: true, dark: true, palette: { bg: '#272822', panel: '#2f302a', fg: '#f8f8f2', line: '#464741', keyword: '#f92672', string: '#e6db74', comment: '#75715e', accent: '#a6e22e' } },
	{ id: 'Quiet Light', label: 'Quiet Light', featured: true, dark: false, palette: { bg: '#f5f5f5', panel: '#ffffff', fg: '#333333', line: '#dcdcdc', keyword: '#4b83cd', string: '#448c27', comment: '#aaaaaa', accent: '#9760c4' } },
	{ id: 'Abyss', label: 'Abyss', featured: false, dark: true, palette: { bg: '#000c18', panel: '#0b1a2a', fg: '#6688cc', line: '#1d3a57', keyword: '#225588', string: '#22aa44', comment: '#384887', accent: '#4f9bd9' } },
	{ id: 'Dark+', label: 'Dark+', featured: false, dark: true, palette: { bg: '#1e1e1e', panel: '#252526', fg: '#d4d4d4', line: '#3c3c3c', keyword: '#569cd6', string: '#ce9178', comment: '#6a9955', accent: '#0e639c' } },
	{ id: 'Solarized Dark', label: 'Solarized Dark', featured: false, dark: true, palette: { bg: '#002b36', panel: '#073642', fg: '#839496', line: '#0f4a58', keyword: '#859900', string: '#2aa198', comment: '#586e75', accent: '#268bd2' } },
	{ id: 'Tomorrow Night Blue', label: 'Tomorrow Night Blue', featured: false, dark: true, palette: { bg: '#002451', panel: '#00346e', fg: '#ffffff', line: '#0d4a86', keyword: '#ffeead', string: '#d1f1a9', comment: '#7285b7', accent: '#bbdaff' } },
	{ id: 'Light Modern', label: 'Light Modern', featured: false, dark: false, palette: { bg: '#ffffff', panel: '#f8f8f8', fg: '#3b3b3b', line: '#e5e5e5', keyword: '#0000ff', string: '#a31515', comment: '#008000', accent: '#005fb8' } },
	{ id: 'Light+', label: 'Light+', featured: false, dark: false, palette: { bg: '#ffffff', panel: '#f3f3f3', fg: '#000000', line: '#e5e5e5', keyword: '#0000ff', string: '#a31515', comment: '#008000', accent: '#007acc' } },
	{ id: 'Solarized Light', label: 'Solarized Light', featured: false, dark: false, palette: { bg: '#fdf6e3', panel: '#f7efdb', fg: '#657b83', line: '#e6ddc6', keyword: '#859900', string: '#2aa198', comment: '#93a1a1', accent: '#268bd2' } },
	{ id: 'Kimbie Dark', label: 'Kimbie Dark', featured: false, dark: true, palette: { bg: '#221a0f', panel: '#2b2115', fg: '#d3af86', line: '#42362a', keyword: '#98676a', string: '#889b4a', comment: '#a57a4c', accent: '#f06431' } },
	{ id: 'Red', label: 'Red', featured: false, dark: true, palette: { bg: '#390000', panel: '#440000', fg: '#f8f8f8', line: '#5a1010', keyword: '#ff9d00', string: '#a8ff60', comment: '#827c77', accent: '#ff2b2b' } },
	{ id: 'Default High Contrast', label: 'High Contrast', featured: false, dark: true, palette: { bg: '#000000', panel: '#0c0c0c', fg: '#ffffff', line: '#6fc3df', keyword: '#569cd6', string: '#ce9178', comment: '#7ca668', accent: '#1aebff' } },
	{ id: 'Default High Contrast Light', label: 'High Contrast Light', featured: false, dark: false, palette: { bg: '#ffffff', panel: '#f2f2f2', fg: '#292929', line: '#0f4a85', keyword: '#0f4a85', string: '#811f3f', comment: '#515151', accent: '#0f4a85' } },
];

/** The API-key presets: addresses that answer, and the dialect each one speaks. */
const PROVIDER_PRESETS = [
	{ id: 'openrouter', label: 'OpenRouter', endpoint: 'https://openrouter.ai/api/v1', api: 'openai-completions', keyUrl: 'https://openrouter.ai/keys' },
	{ id: 'deepseek', label: 'DeepSeek', endpoint: 'https://api.deepseek.com/v1', api: 'openai-completions', keyUrl: 'https://platform.deepseek.com/api_keys' },
	{ id: 'groq', label: 'Groq', endpoint: 'https://api.groq.com/openai/v1', api: 'openai-completions', keyUrl: 'https://console.groq.com/keys' },
];

/** The dialects pi can speak to an address (`ProviderRequest.api` in onboarding-host.ts). */
const PROVIDER_APIS = ['openai-completions', 'openai-responses', 'anthropic-messages', 'google-generative-ai'];

/** Where each provider's mark comes from; anything else gets its initials on a colour. */
const PROVIDER_DOMAINS = {
	'openai-codex': 'openai.com',
	openai: 'openai.com',
	anthropic: 'anthropic.com',
	'github-copilot': 'github.com',
	xai: 'x.ai',
	'kimi-coding': 'moonshot.ai',
	openrouter: 'openrouter.ai',
	deepseek: 'deepseek.com',
	groq: 'groq.com',
	meta: 'meta.com',
	radius: 'radius.dev',
};

/** Marks drawn in dark ink, which disappear on the dark setup unless inverted. */
const DARK_INK = new Set(['github.com', 'radius.dev']);

/**
 * The theme a new install starts in, and the one the editor falls back to when nothing is set
 * (`ThemeSettingDefaults` in workbenchThemeService.ts). The setup records it so the choice is
 * visible in the cards and in settings.json instead of being an implicit default.
 */
const DEFAULT_THEME = 'PiCode Dark';

/** Where the plans are explained: the free account and what Pro adds. */
const PLANS_URL = 'https://www.getpicode.app/pricing';

/** How long the browser gets to come back by itself before pasting is offered. */
const PASTE_FALLBACK_MS = 30000;
const SIGN_IN_OPEN_TIMEOUT_MS = 30000;

const STEPS = ['welcome', 'layout', 'provider', 'agent', 'gentle', 'memory', 'you', 'packages', 'extensions', 'look', 'mobile', 'done'];
/** Steps shown under a heading of their own in the rail: the heading's name and its steps. */
const STEP_GROUPS = [
	{ name: 'agentGroup', steps: ['provider', 'agent'] },
	{ name: 'gentleGroup', steps: ['gentle', 'memory'] },
	{ name: 'addons', steps: ['packages', 'extensions'] },
];

/* ------------------------------------------------------------------ *
 * State
 * ------------------------------------------------------------------ */

const state = {
	mode: 'first-run',
	version: '',
	snapshot: undefined,
	step: 0,
	/** The steps already shown, which the rail marks as seen. */
	visited: new Set([0]),
	/** Which pi runs (`picode.pi.runtime`), as the choice on screen. */
	piChoice: 'internal',
	piAdvancedOpen: false,
	/** What pi reports as able to run models; `undefined` until it answers. */
	liveProviders: undefined,
	liveProvidersLoading: false,
	subscriptions: undefined,
	subscriptionsLoading: false,
	providerCatalogFailed: false,
	providerCatalogRevision: 0,
	subscriptionError: undefined,
	/** The subscription sign-in in progress, if any. */
	signIn: undefined,
	pasteTimer: undefined,
	/** What the provider search holds. */
	providerQuery: '',
	/** The provider row that is open: `live:<id>`, `sub:<id>` or `key:<id>` (`key:custom` for an address). */
	openProvider: undefined,
	/** The API-key form of the open row. */
	provider: { id: '', endpoint: '', api: 'openai-completions', key: '' },
	providerAdvanced: false,
	probe: undefined,
	probeRunning: false,
	connecting: false,
	providerError: undefined,
	/** One line saying what the last action on the model changed. */
	modelNote: undefined,
	/** The model picked in each provider's row, before it is saved. */
	pickedModel: {},
	theme: undefined,
	/** The theme under the pointer (or the keyboard), shown in the preview pane. */
	previewTheme: undefined,
	showAllThemes: false,
	/** How PiCode is laid out (`picode.appearance.layout`). */
	layout: 'editor',
	/** The switches, as the editor has them in force; the backend says. */
	extras: { mcp: true, context: true, voice: false, privacy: true, memory: true, memoryConfirm: false, mobile: false },
	/** The phone connection as last told, the code on screen and the phone that just paired. */
	phone: { info: undefined, code: undefined, asking: false, failed: false, paired: undefined, known: undefined },
	voiceAvailable: false,
	/** How much of the editor travels with a message (`picode.context.mode`). */
	contextMode: 'project',
	gentle: undefined,
	gentleLoading: false,
	advancedOpen: false,
	/** The owner's instructions as they stand in the profile; undefined until read. */
	instructions: undefined,
	/** The Model step's filter. */
	modelQuery: '',
	/** Walk only the steps still to do (chosen on the "already set" screen). */
	fastTrack: false,
	/** The furthest step reached: what lies before it was passed, even after going back. */
	furthest: 0,
	/** Steps the person came back to after leaving them behind, until they move on from them. */
	backtracked: new Set(),
	/** The "already set" screen is offered once, when leaving the welcome. */
	readyOffered: false,
	/** What an earlier setup left unfinished (from onboarding.json). */
	savedPending: [],
	/** What an earlier setup saw and left as it came, and the step it was closed on. */
	savedSeen: [],
	savedKept: [],
	savedAt: undefined,
	/** The last unfinished list sent to the window, so it is sent only when it changes. */
	reportedPending: undefined,
	/** The Model table's provider filter ('' = all) and sort column. */
	modelProvider: '',
	modelSort: 'model',
	/** Add-ons: which gallery, the query, its rows and what is already added. */
	addonsKind: 'package',
	addonsFilter: '',
	addonsQuery: '',
	addonsRows: undefined,
	addonsSearching: false,
	addonsTimer: undefined,
	addonsSeq: 0,
	addons: undefined,
	instructionsLoading: false,
	instructionsTimer: undefined,
	folder: undefined,
	/** How the editor will start: a folder, a clone, or nothing. */
	startKind: undefined,
	cloneUrl: '',
	/** The account card: idle, waiting in the browser, signed in, signed out, or failed. */
	account: { state: 'idle', email: undefined, error: undefined },
	welcomeStage: 'account',
	syncAvailable: false,
	sync: { phase: 'idle', conflicts: [], error: undefined },
	importSource: 'pi',
	foundAssistants: [],
	accountCancelled: false,
	/** How the editor's own language went: `ready`, `offline`… (the backend's word), until it is known. */
	languageOutcome: undefined,
	busy: '',
	notice: undefined,
};

/* ------------------------------------------------------------------ *
 * Elements, and patching them onto the page
 * ------------------------------------------------------------------ */

const $ = id => document.getElementById(id);

const HANDLERS = Symbol('handlers');
const BOUND = Symbol('bound');

/**
 * Binds one dispatcher per event type and node; the handler it calls lives in `node[HANDLERS]`, so
 * a patch can hand an existing node the handlers of the node that replaced it.
 */
function bind(node, type) {
	node[BOUND] ??= new Set();
	if (!node[BOUND].has(type)) {
		node[BOUND].add(type);
		node.addEventListener(type, event => node[HANDLERS]?.[type]?.(event));
	}
}

/**
 * One element, with attributes and children, without a template engine.
 *
 * `key` names a node among its siblings so a patch finds it again; `value` and `checked` are
 * properties, not attributes; `html` sets the markup (only ever built here, from our own data).
 */
/** The PiCode mark drawn in parts, as in the editor's greeting: the right end of the bar is an arm that waves. */
const ROBOT_SVG = '<svg viewBox="0 0 1024 1024" focusable="false"><g class="logo-float"><g transform="translate(0,92)" fill="none" stroke="#C5C5C5" stroke-width="84" stroke-linecap="round" stroke-linejoin="round"><g class="logo-body">'
	+ '<path d="M512 200 V152" stroke-width="60"/><circle class="logo-antenna" cx="512" cy="112" r="48" fill="#3B9BFF" stroke="none"/>'
	+ '<path d="M360 640 V262 Q360 200 422 200 H602 Q664 200 664 262 V640"/><path d="M268 432 H664"/>'
	+ '<g class="logo-arm"><path d="M664 432 H756"/><g class="logo-forearm"><path d="M756 432 H852"/></g></g>'
	+ '<circle class="logo-eye" cx="452" cy="316" r="34" fill="#3B9BFF" stroke="none"/><circle class="logo-eye" cx="572" cy="316" r="34" fill="#3B9BFF" stroke="none"/>'
	+ '<path class="logo-happy-eye" d="M424 332 Q452 290 480 332" stroke="#3B9BFF" stroke-width="36"/><path class="logo-happy-eye" d="M544 332 Q572 290 600 332" stroke="#3B9BFF" stroke-width="36"/>'
	+ '<ellipse class="logo-mouth" cx="512" cy="378" rx="34" ry="16" fill="#3B9BFF" stroke="none"/>'
	+ '<g class="logo-wave-lines" stroke="#3B9BFF" stroke-width="30"><path d="M852 250 Q884 286 866 332"/><path d="M902 214 Q952 276 926 352"/></g>'
	+ '<path d="M424 590 L360 660 L424 730" stroke="#3B9BFF"/><path d="M600 590 L664 660 L600 730" stroke="#3B9BFF"/></g></g></g></svg>';

/** The mark greets once when it appears and again each time the pointer reaches it. */
function robotMark() {
	const mark = el('span', { class: 'welcome-mark', 'aria-hidden': 'true' });
	mark.innerHTML = ROBOT_SVG;
	const wave = () => {
		if (mark.classList.contains('waving')) { return; }
		mark.classList.add('waving');
		setTimeout(() => mark.classList.remove('waving'), 1950);
	};
	mark.addEventListener('mouseenter', wave);
	setTimeout(wave, 450);
	return mark;
}

function el(tag, attributes, ...children) {
	const node = document.createElement(tag);
	for (const [name, value] of Object.entries(attributes ?? {})) {
		if (value === undefined || value === false || value === null) {
			continue;
		}
		if (name === 'class') {
			node.className = value;
		} else if (name === 'text') {
			node.textContent = String(value);
		} else if (name === 'html') {
			node.innerHTML = value;
		} else if (name === 'key') {
			node.setAttribute('data-key', String(value));
		} else if (name === 'value') {
			node.__value = String(value);
		} else if (name === 'checked') {
			node.__checked = Boolean(value);
			node.checked = Boolean(value);
		} else if (name.startsWith('on') && typeof value === 'function') {
			const type = name.slice(2).toLowerCase();
			node[HANDLERS] ??= {};
			node[HANDLERS][type] = value;
			bind(node, type);
		} else if (value === true) {
			node.setAttribute(name, '');
		} else {
			node.setAttribute(name, String(value));
		}
	}
	for (const child of children.flat(Infinity)) {
		if (child === undefined || child === null || child === false) {
			continue;
		}
		node.append(typeof child === 'string' ? document.createTextNode(child) : child);
	}
	if (node.__value !== undefined) {
		node.value = node.__value;
	}
	return node;
}

function keyOf(node) {
	return node.nodeType === 1 ? (node.getAttribute('data-key') ?? undefined) : undefined;
}

function sameKind(a, b) {
	if (a.nodeType !== b.nodeType) {
		return false;
	}
	if (a.nodeType !== 1) {
		return true;
	}
	return a.nodeName === b.nodeName && a.getAttribute('type') === b.getAttribute('type') && keyOf(a) === keyOf(b);
}

/** Brings an existing node in line with a freshly built one, keeping its identity. */
function update(old, next) {
	if (old.nodeType !== 1) {
		if (old.nodeValue !== next.nodeValue) {
			old.nodeValue = next.nodeValue;
		}
		return;
	}
	for (const { name, value } of [...next.attributes]) {
		if (old.getAttribute(name) !== value) {
			old.setAttribute(name, value);
		}
	}
	for (const { name } of [...old.attributes]) {
		if (!next.hasAttribute(name)) {
			old.removeAttribute(name);
		}
	}
	old[HANDLERS] = next[HANDLERS];
	for (const type of Object.keys(next[HANDLERS] ?? {})) {
		bind(old, type);
	}
	patch(old, [...next.childNodes]);
	if (next.__checked !== undefined && old.checked !== next.__checked) {
		old.checked = next.__checked;
	}
	old.__value = next.__value;
	// A field being typed in is its own truth: its `oninput` already wrote the state it came from.
	if (next.__value !== undefined && old.value !== next.__value && document.activeElement !== old) {
		old.value = next.__value;
	}
}

/**
 * Puts `next` inside `parent`, reusing what is already there.
 *
 * Keyed children are matched by key, the rest in order by tag; a matched node is updated in place
 * (so focus, caret, scroll and loaded images survive), anything new is inserted, and what is left
 * over is removed.
 */
function patch(parent, next) {
	const wanted = next.flat(Infinity)
		.filter(child => child !== undefined && child !== null && child !== false)
		.map(child => (typeof child === 'string' ? document.createTextNode(child) : child));
	const byKey = new Map();
	const loose = [];
	for (const node of parent.childNodes) {
		const key = keyOf(node);
		if (key === undefined) {
			loose.push(node);
		} else {
			byKey.set(key, node);
		}
	}
	let cursor = 0;
	const result = wanted.map(node => {
		const key = keyOf(node);
		let match;
		if (key !== undefined) {
			match = byKey.get(key);
			byKey.delete(key);
		} else {
			for (let index = cursor; index < loose.length; index++) {
				if (sameKind(loose[index], node)) {
					match = loose[index];
					cursor = index + 1;
					break;
				}
			}
		}
		if (match !== undefined && sameKind(match, node)) {
			update(match, node);
			return match;
		}
		return node;
	});
	result.forEach((node, index) => {
		const at = parent.childNodes[index];
		if (at !== node) {
			parent.insertBefore(node, at ?? null);
		}
	});
	while (parent.childNodes.length > result.length) {
		parent.lastChild.remove();
	}
}

/** Replaces a container's contents (the Import view and the language list paint with this). */
function fill(node, ...children) {
	if (node) {
		patch(node, children);
	}
}

/* ------------------------------------------------------------------ *
 * Talking to the backend
 * ------------------------------------------------------------------ */

/** The snapshot, or an empty shape so the page can paint before the first answer. */
function snapshot() {
	return state.snapshot ?? { providers: [], packages: [], runtime: 'internal', orphanCredentials: [] };
}

function hasModel() {
	return typeof snapshot().defaultModel === 'string' && snapshot().defaultModel.length > 0;
}

/** One backend command, with the answer's error turned into a sentence. */
async function command(name, payload) {
	const answer = await window.picode.command(name, payload);
	if (!answer || answer.ok !== true) {
		throw new Error(answer?.error ?? 'the setup could not complete that');
	}
	if (answer.snapshot) {
		adopt(answer.snapshot);
	}
	return answer;
}

/** Takes a fresh snapshot from disk as the truth. */
function adopt(next) {
	if (next === undefined || next === null) {
		return;
	}
	state.snapshot = next;
	state.theme = typeof next.theme === 'string' && next.theme.trim().length > 0 ? next.theme : DEFAULT_THEME;
	state.layout = next.layout === 'agent' ? 'agent' : 'editor';
	state.piChoice = next.runtime === 'external' ? 'external' : 'internal';
	if (next.extras) {
		state.extras = { ...state.extras, ...next.extras };
		state.extrasRead = true;
	}
	state.voiceAvailable = next.voiceAvailable === true;
	if (typeof next.contextMode === 'string') {
		state.contextMode = next.contextMode;
	}
}

let noticeTimer;

/**
 * Says something that went wrong — once. It has a close button, it leaves on its own (errors
 * stay until closed), and moving to another step takes it away.
 */
function setNotice(text, kind) {
	state.notice = text === undefined ? undefined : { text, kind: kind ?? 'info' };
	clearTimeout(noticeTimer);
	if (state.notice !== undefined && state.notice.kind !== 'error') {
		noticeTimer = setTimeout(() => setNotice(undefined), 9000);
	}
	renderNotice();
}

/** Runs an operation with the busy line on, and reports a failure instead of throwing. */
async function withBusy(label, operation) {
	state.busy = label;
	renderBusy();
	try {
		return await operation();
	} catch (error) {
		setNotice(`${t('errorTitle')}: ${messageOf(error)}`, 'error');
		return undefined;
	} finally {
		state.busy = '';
		renderBusy();
	}
}

function messageOf(error) {
	return error instanceof Error ? error.message : String(error);
}

/* ------------------------------------------------------------------ *
 * The frame: rail, notice, footer
 * ------------------------------------------------------------------ */

/** What each step holds right now, in a few words, and whether it wants a look. */
function stepStatus(step) {
	if (step === 'welcome') {
		// Who is signed in, or plainly no account: PiCode works whole without one, so it is never a warning.
		return { text: state.account.state === 'signed-in' ? (state.account.email ?? t('accountSignedInShort')) : t('railNoAccount') };
	}
	if (step === 'layout') {
		return { text: state.layout === 'agent' ? t('layoutAgent') : t('layoutEditor') };
	}
	if (step === 'provider') {
		const connected = providerList().filter(provider => provider.models.length > 0).length;
		return connected > 0 ? { text: t('railProviders', connected) } : { text: t('railNoProvider'), attention: true };
	}
	if (step === 'agent') {
		if (!hasModel()) {
			return { text: t('railNoModel'), attention: true };
		}
		const ref = snapshot().defaultModel;
		return { text: ref.slice(ref.lastIndexOf('/') + 1) };
	}
	if (step === 'gentle') {
		const titleOf = (list, value) => list.find(option => option.value === value)?.title;
		return { text: state.gentle ? [titleOf(PERSONAS(), state.gentle.persona), titleOf(PERMISSIONS(), state.gentle.permissions)].filter(Boolean).join(' · ') : '' };
	}
	if (step === 'memory') {
		return { text: state.extras.memory ? t('memoryOnShort') : t('memoryOffShort') };
	}
	if (step === 'packages' || step === 'extensions') {
		const count = step === 'packages' ? (state.addons?.addedPackages.length ?? 0) : (state.addons?.queuedExtensions.length ?? 0);
		return { text: count > 0 ? t('addonsAdded', count) : t('railNoneAdded') };
	}
	if (step === 'you') {
		return { text: (state.instructions ?? '').trim() ? t('railYouSet') : t('railYouNone') };
	}
	if (step === 'mobile') {
		return { text: state.extras.mobile ? (state.phone.info?.phones[0]?.name ?? t('on')) : t('mobileOff') };
	}
	if (step === 'look') {
		return { text: themeById(state.theme)?.label ?? state.theme };
	}
	return { text: undefined };
}

function renderRail() {
	const rows = [];
	let number = 0;
	for (const [index, step] of STEPS.entries()) {
		const group = STEP_GROUPS.find(g => g.steps.includes(step));
		if (group === undefined) {
			number += 1;
			rows.push(railStep(step, index, String(number), false));
			continue;
		}
		if (group.steps[0] === step) {
			number += 1;
			rows.push(railCategory(group, String(number)));
		}
		if (!railFolded(group)) {
			rows.push(railStep(step, index, '', true));
		}
	}
	patch($('steps'), rows);
	$('close').title = t('closeSetup');
	$('close').setAttribute('aria-label', t('closeSetup'));
	$('rail-subtitle').textContent = t('railSubtitle');
	$('steps').setAttribute('aria-label', t('railSubtitle'));
}

/**
 * A category whose steps are all already set folds into its one row, so the list shows what is left.
 * Opening one of its steps unfolds it.
 */
function railFolded(group) {
	const indexes = group.steps.map(step => STEPS.indexOf(step));
	return state.mode === 'first-run' && !indexes.includes(state.step) && group.steps.every(readyStep);
}

/** A category: a numbered row like any step, opening its first step; its steps sit under it. */
function railCategory(group, number) {
	const indexes = group.steps.map(step => STEPS.indexOf(step));
	const current = indexes.includes(state.step);
	const done = index => state.visited.has(index) || readyStep(STEPS[index]);
	const folded = railFolded(group);
	// A step the chat needs is missing: amber; otherwise a step left behind: red.
	const attention = !current && group.steps.some(step => railNeeds(step, STEPS.indexOf(step)));
	const skipped = !current && !attention && group.steps.some(step => leftBehind(step, STEPS.indexOf(step)));
	const seen = !current && !attention && indexes.every(done);
	// Every step of it left as it came: the category says so too.
	const kept = seen && !skipped && group.steps.every(keptAsCame);
	return el('button', {
		type: 'button',
		disabled: state.sync.phase !== 'idle' && state.sync.phase !== 'complete',
		key: `group-${group.name}`,
		class: `step-link category${current ? ' open' : ''}${seen ? ' seen' : ''}${skipped ? ' skipped' : ''}${(folded || indexes.some(index => state.visited.has(index))) && !current ? ' entered' : ''}${attention ? ' attention' : ''}${kept ? ' kept' : ''}${folded ? ' folded' : ''}`,
		'aria-expanded': String(!folded),
		onclick: () => go(indexes[0]),
	},
		el('span', { class: 'step-index', 'aria-hidden': 'true', text: skipped ? '✕' : attention ? '!' : seen ? '✓' : number }),
		el('span', { class: 'step-text' },
			el('span', { class: 'step-name', text: t('steps')[group.name] ?? group.name }),
			folded ? el('span', { class: 'step-state', text: t('railAlreadySet') }) : undefined,
		),
	);
}

function railStep(step, index, number, inGroup) {
	{
		const current = index === state.step;
		const configured = stepConfigured(step);
		// A step the chat needs, still empty: amber, opened or not.
		const attention = railNeeds(step, index);
		const seen = (state.visited.has(index) || configured) && !current && !attention;
		const skipped = leftBehind(step, index);
		const kept = seen && !skipped && keptAsCame(step);
		const status = skipped ? { text: t('railSkipped') } : stepStatus(step);
		return el('button', {
			type: 'button',
			disabled: state.sync.phase !== 'idle' && state.sync.phase !== 'complete',
			key: step,
			class: `step-link${current ? ' current' : ''}${seen ? ' seen' : ''}${attention ? ' attention' : ''}${skipped ? ' skipped' : ''}${kept ? ' kept' : ''}${inGroup ? ' sub' : ''}`,
			'aria-current': current ? 'step' : undefined,
			onclick: () => go(index),
		},
			el('span', { class: 'step-index', 'aria-hidden': 'true', text: inGroup ? '' : skipped ? '✕' : attention ? '!' : seen ? '✓' : number }),
			el('span', { class: 'step-text' },
				el('span', { class: 'step-name', text: t('steps')[step] ?? step }),
				// The value first; "default" after it, quieter, so the list keeps one rhythm.
				status.text ? el('span', { class: 'step-state' }, status.text, !skipped && onDefault(step) ? defaultTag() : undefined) : undefined,
			),
		);
	}
}

function renderNotice() {
	const node = $('notice');
	node.hidden = state.notice === undefined;
	node.className = `notice ${state.notice?.kind ?? ''}`;
	$('notice-text').textContent = state.notice?.text ?? '';
	$('notice-close').title = t('dismiss');
}

function renderBusy() {
	$('busy').hidden = state.busy.length === 0;
	$('busy-text').textContent = state.busy;
}

/** One meaning for Skip: open the editor now, keeping whatever has been chosen. */
function renderFooter() {
	const last = state.step === STEPS.length - 1;
	const choosingStart = state.mode === 'first-run' && state.step === 0 && (state.welcomeStage !== 'account' || (snapshot().accountAvailable === true && state.account.state !== 'signed-in'));
	$('back').textContent = t('back');
	$('back').hidden = state.step === 0;
	$('next').hidden = choosingStart;
	$('next').textContent = last ? t('startCoding') : state.step === 0 ? t('getStarted') : t('next');
	$('skip').hidden = last;
	$('skip').disabled = state.sync.phase !== 'idle' && state.sync.phase !== 'complete';
	$('skip').textContent = t('skip');
	$('skip').title = t('skipWhy');
}

/** The step last painted: only arriving at another one starts at the top and moves the focus. */
let shownStep = -1;

/* ------------------------------------------------------------------ *
 * The coach: PiCode explains each screen in a speech bubble
 * ------------------------------------------------------------------ */

const coach = { key: undefined, lines: [], reaction: undefined, arrival: undefined, greeting: undefined, text: '', timer: undefined, quiet: false, pending: undefined, model: undefined, parts: undefined };

/** What PiCode says on each screen: the sentence that matters and, if it helps, a quieter one under it. */
const COACH_SCENES = {
	coachWelcome: ['coachWelcome', 'coachWelcome2'],
	coachSignedIn: ['coachSignedIn'],
	coachReady: ['coachReady', 'coachReady2'],
	coachCloud: ['coachCloud', 'coachCloud2'],
	coachConflicts: ['coachConflicts'],
	coachImport: ['coachImport'],
	coachLayout: ['coachLayout'],
	coachAgent: ['coachAgent', 'coachAgent2'],
	coachModel: ['coachModel', 'coachModel2'],
	coachGentle: ['coachGentle'],
	coachMemory: ['coachMemory', 'coachMemory2'],
	coachYou: ['coachYou', 'coachYou2'],
	coachAddons: ['coachAddons'],
	coachAddonsExt: ['coachAddonsExt', 'coachAddonsExt2'],
	coachLook: ['coachLook', 'coachLook2'],
	coachMobile: ['coachMobile', 'coachMobile2'],
	coachDone: ['coachDone'],
	coachDoneMissing: ['coachDoneMissing'],
};

/** Which conversation fits the screen the person is looking at. */
function coachKey() {
	const name = STEPS[state.step];
	if (name !== 'welcome') {
		return { layout: 'coachLayout', provider: 'coachAgent', agent: 'coachModel', gentle: 'coachGentle', memory: 'coachMemory', you: 'coachYou', packages: 'coachAddons', extensions: 'coachAddonsExt', look: 'coachLook', mobile: 'coachMobile', done: pendingSteps().length > 0 ? 'coachDoneMissing' : 'coachDone' }[name];
	}
	const signedIn = state.account.state === 'signed-in';
	if (state.mode === 'first-run' && state.syncAvailable && state.welcomeStage === 'cloud' && signedIn && state.account.plan === 'pro') {
		return state.sync?.conflicts?.length ? 'coachConflicts' : 'coachCloud';
	}
	if (state.mode === 'first-run' && state.welcomeStage === 'local') {
		return 'coachImport';
	}
	if (state.welcomeStage === 'ready') {
		return 'coachReady';
	}
	return signedIn ? 'coachSignedIn' : 'coachWelcome';
}

/** A few ways to say the same thing, so coming back does not sound like a recording. */
const COACH_ARRIVALS = {
	skipped: ['coachBackSkipped1', 'coachBackSkipped2', 'coachBackSkipped3'],
	needed: ['coachBackNeeded1', 'coachBackNeeded2'],
	resume: ['coachResume1', 'coachResume2'],
	oneLess: ['coachOneLess1', 'coachOneLess2'],
	oneLessNext: ['coachOneLessNext'],
	chain: ['coachChain1', 'coachChain2', 'coachChain3'],
	lastOne: ['coachLastOne'],
	allDone: ['coachAllDone'],
};

/** Picks one of the ways to say it: each one once before any is said again. */
function arrivalLine(kind) {
	coach.said ??= new Map();
	const options = COACH_ARRIVALS[kind];
	const least = Math.min(...options.map(key => coach.said.get(key) ?? 0));
	const fresh = options.filter(key => (coach.said.get(key) ?? 0) === least);
	const key = fresh[Math.floor(Math.random() * fresh.length)];
	coach.said.set(key, least + 1);
	return key;
}

/**
 * What PiCode notices about the move from one screen to another, said before the screen's own
 * lines. Called before the move, while the old state still says why.
 */
function noticeArrival(from, to) {
	const step = STEPS[to];
	const fromStep = STEPS[from];
	// Leaving a step that had been left behind, now done, straight into another one: both at once.
	// Only a step really done counts: leaving the model step without a model is not "one less".
	const finished = state.backtracked.has(fromStep) && to > from && !missingRequired(fromStep);
	if (finished) { state.backtracked.delete(fromStep); }
	// Arriving at a step that was left behind, or that the chat still needs and was already passed.
	if (railNeeds(step, to)) { state.backtracked.add(step); return arrivalLine('needed'); }
	if (leftBehind(step, to)) {
		state.backtracked.add(step);
		if (!finished) { return arrivalLine('skipped'); }
		// Going through the left-behind steps one after another: "one less" once, then shorter
		// lines that change, and the last one said as such.
		const left = skippedSteps().filter(other => other !== fromStep);
		if (left.length === 1 && left[0] === step) { return arrivalLine('lastOne'); }
		if (!coach.saidOneLess) { coach.saidOneLess = true; return arrivalLine('oneLessNext'); }
		return arrivalLine('chain');
	}
	// Leaving a step that had been left behind, now done: one less, or nothing left at all.
	if (finished) {
		const still = pendingSteps().filter(other => other !== fromStep);
		if (still.length === 0) { return arrivalLine('allDone'); }
		// "One less" was said already on the way: the screen's own lines are enough.
		return coach.saidOneLess ? undefined : arrivalLine('oneLess');
	}
	return undefined;
}

/** Asks PiCode to answer what the person just picked; the next paint says it. */
function coachReact(key) {
	coach.pending = key;
}

/** A short reply to what the person did on this screen: a choice they made, or a model that just became ready. */
function coachReaction() {
	const model = hasModel();
	const ready = STEPS[state.step] === 'agent' && model && coach.model === false;
	coach.model = model;
	const pending = coach.pending;
	coach.pending = undefined;
	return pending ?? (ready ? 'coachModelReady' : undefined);
}

/** Built once and kept outside the steps, so repainting a step never restarts what PiCode is saying. */
function buildCoach(host) {
	const mark = robotMark();
	const spoken = el('span', { class: 'coach-spoken', 'aria-live': 'polite' });
	const words = el('div', { class: 'coach-words', 'aria-hidden': 'true' });
	const close = el('button', { type: 'button', class: 'coach-close', text: '×' });
	const bubble = el('div', { class: 'coach-bubble' }, words, spoken, close);
	const face = el('button', { type: 'button', class: 'coach-face' }, mark);
	bubble.addEventListener('click', event => {
		if (!event.target.closest('button')) { finishTalking(); }
	});
	close.addEventListener('click', () => {
		finishTalking();
		coach.quiet = true;
		host.classList.add('quiet');
	});
	face.addEventListener('click', () => {
		coach.quiet = false;
		host.classList.remove('quiet');
		speak();
	});
	host.append(face, bubble);
	return { host, mark, bubble, spoken, words, close, face };
}

/** What is on the bubble: a reply to what was just done, a greeting and the screen's line, or the screen's lines. */
function coachLines() {
	if (coach.reaction !== undefined) { return [coach.reaction]; }
	return (coach.greeting !== undefined ? [coach.greeting, coach.lines[0]] : coach.lines);
}

/** How long after one word the next one shows. */
const WORD_MS = 45;

/** The whole text is there from the start; its words show one after another while the mark talks. */
function speak() {
	const { mark, bubble, spoken, words } = coach.parts;
	const lines = coachLines().map(key => t(key));
	coach.text = lines.join(' ');
	clearTimeout(coach.timer);
	let count = 0;
	const splitter = new Intl.Segmenter(language, { granularity: 'word' });
	words.replaceChildren(...lines.map((line, index) => {
		// Punctuation and spaces go with the word before them, so a line never starts with a comma.
		const pieces = [];
		for (const { segment, isWordLike } of splitter.segment(line)) {
			if (isWordLike || pieces.length === 0) { pieces.push(segment); } else { pieces[pieces.length - 1] += segment; }
		}
		const row = el('p', { class: index === 0 ? 'coach-main' : 'coach-more' }, ...pieces.map(text => {
			const word = el('span', { class: 'coach-word', text });
			word.style.animationDelay = `${120 + count * WORD_MS}ms`;
			count++;
			return word;
		}));
		// A breath between the two sentences.
		count += 6;
		return row;
	}));
	spoken.textContent = coach.text;
	bubble.classList.remove('said', 'coach-pop');
	void bubble.offsetWidth;
	bubble.classList.add('coach-pop');
	if (coach.quiet || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
		finishTalking();
		return;
	}
	mark.classList.add('talking');
	coach.timer = setTimeout(finishTalking, 120 + count * WORD_MS);
}

/** Every word at once, and the mark stops talking. */
function finishTalking() {
	clearTimeout(coach.timer);
	coach.parts?.bubble.classList.add('said');
	coach.parts?.mark.classList.remove('talking');
}

function renderCoach() {
	const host = document.getElementById('coach');
	if (!host) { return; }
	coach.parts ??= buildCoach(host);
	coach.parts.close.setAttribute('aria-label', t('coachHide'));
	coach.parts.close.title = t('coachHide');
	coach.parts.face.setAttribute('aria-label', t('coachShow'));
	const reaction = coachReaction();
	const key = coachKey();
	if (key !== coach.key) {
		const moved = coach.key !== undefined;
		coach.key = key;
		coach.lines = COACH_SCENES[key];
		coach.reaction = undefined;
		// Arriving for a reason (a step jumped over, one the chat needs, where the last setup stopped):
		// PiCode says it first, with the screen's own line under it.
		coach.greeting = coach.arrival;
		coach.arrival = undefined;
		if (moved) { coach.parts.mark.dispatchEvent(new Event('mouseenter')); }
		speak();
		return;
	}
	if (reaction !== undefined) {
		coach.reaction = reaction;
		coach.parts.mark.dispatchEvent(new Event('mouseenter'));
		speak();
		return;
	}
	if (coachLines().map(line => t(line)).join(' ') !== coach.text) {
		speak();
	}
}

const VIEWS = {
	welcome: welcomeView,
	layout: layoutView,
	provider: providerView,
	agent: agentView,
	gentle: gentleView,
	memory: memoryView,
	you: youView,
	packages: addonsView,
	extensions: addonsView,
	look: lookView,
	mobile: mobileView,
	done: doneView,
};

/** Paints everything from `state`. Cheap: only what changed is touched. */
function render() {
	const name = STEPS[state.step];
	for (const section of document.querySelectorAll('.step')) {
		const active = section.dataset.step === name;
		section.classList.toggle('active', active);
		section.hidden = !active;
		if (active) {
			patch(section, VIEWS[name]());
		}
	}
	renderCoach();
	renderRail();
	renderFooter();
	reportPending();
	renderNotice();
	renderBusy();
	if (shownStep !== state.step) {
		const arrived = shownStep !== -1;
		shownStep = state.step;
		document.querySelector('.steps-scroll')?.scrollTo?.({ top: 0 });
		// The heading takes the focus, so a screen reader says where we are and Tab starts at the top.
		if (arrived) {
			document.querySelector('.step.active .step-title')?.focus({ preventScroll: true });
		}
	}
}

/* ------------------------------------------------------------------ *
 * "Already set": what this computer or the account brought, and the way to what is left
 * ------------------------------------------------------------------ */

const READY_MARKS = { layout: '🧭', provider: '🔌', agent: '🧠', gentle: '🤝', memory: '🗂️', you: '💬', packages: '📦', extensions: '🧩', look: '🎨' };

function readyView() {
	const ready = STEPS.filter((step, index) => index > 0 && index < STEPS.length - 1 && readyStep(step));
	const left = openSteps().filter(step => step !== 'done');
	return [el('div', { class: 'welcome ready-screen' },
		robotMark(),
		el('h1', { class: 'step-title', tabindex: '-1', text: t('readyTitle') }),
		el('p', { class: 'lead', text: t('readyLead') }),
		el('div', { class: 'ready-list', role: 'list' }, ready.map(step => el('div', { class: 'ready-item', role: 'listitem', key: step },
			el('span', { class: 'ready-mark', 'aria-hidden': 'true', text: READY_MARKS[step] ?? '✓' }),
			el('span', { class: 'ready-name', text: t('steps')[step] ?? step }),
			el('span', { class: 'ready-value', text: stepStatus(step).text ?? '' }),
			el('span', { class: 'ready-check', 'aria-hidden': 'true', text: '✓' }),
		))),
		el('p', { class: 'ready-left', text: left.length > 0 ? t('readyLeft', left.length) : t('readyNothingLeft') }),
		el('div', { class: 'setup-source-actions' },
			el('button', { type: 'button', class: 'primary', onclick: () => { state.fastTrack = true; go(stepFrom(0, 1)); } }, left.length > 0 ? t('readyContinue') : t('readyFinish')),
			el('button', { type: 'button', class: 'link quiet', onclick: () => { state.fastTrack = false; go(1); } }, t('readyReviewAll')),
		),
		el('button', { type: 'button', class: 'link quiet', onclick: () => setWelcomeStage('account') }, t('back')),
	)];
}

/* ------------------------------------------------------------------ *
 * Step 1: welcome
 * ------------------------------------------------------------------ */

function welcomeView() {
	if (state.welcomeStage === 'ready') {
		return readyView();
	}
	if (state.mode === 'first-run' && state.syncAvailable && state.welcomeStage === 'cloud' && state.account.state === 'signed-in' && state.account.plan === 'pro') {
		return cloudView();
	}
	if (state.mode === 'first-run' && state.welcomeStage === 'local') {
		return [el('div', { class: 'welcome' },
			robotMark(),
			el('h1', { class: 'step-title', tabindex: '-1', text: t('bringTitle') }),
			el('div', { class: `setup-sources${bringAssistants().length > 3 ? ' is-many' : ''}`, role: 'radiogroup', 'aria-label': t('impSources') },
				[
					{ id: 'pi', name: 'Pi', icon: 'media/source-pi.svg' },
					{ id: 'vscode:code', name: 'VS Code', icon: 'media/source-vscode.svg' },
					{ id: 'vscode:vscodium', name: 'VSCodium', icon: 'media/source-vscodium.svg' },
					...bringAssistants().map(id => ({ id, name: IMPORT_ASSISTANTS[id] })),
				].map(source => el('button', {
					type: 'button', key: source.id, role: 'radio', tabindex: state.importSource === source.id ? '0' : '-1', 'aria-checked': String(state.importSource === source.id),
					class: `setup-source${state.importSource === source.id ? ' selected' : ''}`,
					onclick: () => { state.importSource = source.id; render(); },
					onkeydown: event => {
						const direction = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
						if (direction === 0) { return; }
						event.preventDefault();
						const ids = ['pi', 'vscode:code', 'vscode:vscodium', ...bringAssistants()];
						state.importSource = ids[(ids.indexOf(source.id) + direction + ids.length) % ids.length];
						render();
						document.querySelector('.setup-source.selected')?.focus();
					},
				},
					state.importSource === source.id ? el('span', { class: 'setup-source-check', 'aria-hidden': 'true', text: '✓' }) : undefined,
					source.icon ? el('img', { class: `setup-source-icon${source.id === 'pi' ? ' source-pi' : ''}`, src: source.icon, alt: '' }) : assistantLogo(source.id, source.name, 'setup-source-icon'),
					el('span', { class: 'setup-source-name', text: source.name }),
				)),
			),
			el('div', { class: 'setup-source-actions' },
				el('button', { type: 'button', class: 'primary', onclick: () => void openImportView({ embedded: true, advanceOnDone: true, source: state.importSource }) }, t('next')),
				el('button', { type: 'button', class: 'secondary', onclick: () => go(1) }, t('bringFresh')),
			),
			el('button', { type: 'button', class: 'link quiet', onclick: () => setWelcomeStage('account') }, t('back')),
		)];
	}
	const line = state.mode === 'update' ? t('welcomeUpdateMode') : state.mode === 'setup' ? t('welcomeSetup') : t('welcomeFirst');
	return [
		el('div', { class: 'welcome' },
			robotMark(),
			el('h1', { class: 'step-title', tabindex: '-1', text: t('welcomeTitle') }),
			state.mode === 'first-run' && snapshot().accountAvailable === true ? undefined : el('p', { class: 'lead', text: line }),
			state.mode === 'first-run' && snapshot().accountAvailable !== true ? el('p', { class: 'lead-sub', text: t('welcomeHow') }) : undefined,
			accountCard(),
			// Importing fills PiCode's own profile, so it is offered only while that is the one in use.
			state.piChoice === 'internal' && !(state.mode === 'first-run' && state.account.state !== 'signed-in') ? el('button', {
				type: 'button',
				key: 'import',
				class: 'import-action',
				onclick: () => void openImportView({ embedded: true }),
			},
				el('span', { class: 'import-mark', 'aria-hidden': 'true', text: '📥' }),
				el('span', { class: 'import-text' },
					el('strong', { text: t('impOpenWelcome') }),
					el('span', { text: t('impWelcomeHint') }),
				),
				el('span', { class: 'import-go', 'aria-hidden': 'true', text: '→' }),
			) : undefined,
		),
	];
}

/** Pro can recover from the cloud, or choose the independent local import path. */
function cloudView() {
	const sync = state.sync;
	const busy = sync.phase === 'busy';
	const starting = busy && sync.since !== undefined;
	const pending = sync.phase === 'ready';
	return [el('div', { class: 'welcome cloud-welcome' },
		robotMark(),
		el('h1', { class: 'step-title', tabindex: '-1', text: t('cloudTitle') }),
		el('div', { class: 'cloud-account' },
			state.account.picture ? el('img', { class: 'account-avatar', src: state.account.picture, alt: '' }) : el('span', { class: 'account-avatar', text: initialsOf(state.account.email) }),
			el('span', { text: state.account.email ?? t('accountTitle') }), el('span', { class: 'account-plan', text: 'Pro' }),
		),
		el('div', { class: 'panel cloud-card' },
			el('span', { class: 'cloud-icon', 'aria-hidden': 'true', html: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M19 48H15a11 11 0 0 1-1-22 18 18 0 0 1 35-2 12 12 0 0 1 1 24h-5"/><path d="M32 24v24m-8-16 8-8 8 8m-8 16-8-8m8 8 8-8"/></svg>' }),
			el('h2', { text: pending ? t('cloudConflicts') : t('cloudSync') }),
			el('p', { text: pending ? t('cloudChoose') : t('cloudDescription') }),
			// One choice for every difference: nobody can tell settings.json from mcp.json, nor should they have to.
			pending && sync.conflicts.length > 0 ? el('div', { class: 'cloud-choice' },
				el('button', { type: 'button', class: 'primary', onclick: () => void resolveAllCloud('remote') }, t('cloudUseRemote')),
				el('button', { type: 'button', class: 'secondary', onclick: () => void resolveAllCloud('local') }, t('cloudUseLocal')),
			) : undefined,
			sync.error ? el('p', { class: 'cloud-error', role: 'alert', text: sync.error }) : undefined,
			busy ? el('p', { class: 'account-line waiting', role: 'status' }, el('span', { class: 'spinner' }), t(state.sync.since !== undefined && Date.now() - state.sync.since > 10000 ? 'cloudSlow' : 'cloudWorking')) : undefined,
			pending && sync.conflicts.length === 0
				? el('button', { type: 'button', class: 'primary', onclick: () => void finishCloud() }, t('next'))
				: !pending && sync.phase !== 'failed' ? el('button', { type: 'button', class: 'primary', disabled: busy, onclick: () => void startCloud() }, sync.error ? t('cloudRetry') : t('cloudActivate')) : undefined,
			// While it connects and compares there is always a way out; only while it writes your
			// settings is there none, since stopping half way could leave them half written.
			el('button', { type: 'button', class: 'secondary', disabled: busy && !starting, onclick: () => void leaveCloud() }, t('cloudLater')),
		),
		el('button', { type: 'button', class: 'link cloud-import', disabled: busy && !starting, onclick: () => void leaveCloud() }, t('cloudImport')),
		el('button', { type: 'button', class: 'link quiet', disabled: busy || pending, onclick: () => void signOutOfAccount() }, t('accountSignOut')),
	)];
}

async function cloudCall(operation, ...args) {
	if (typeof window.picode.sync?.[operation] !== 'function') { throw new Error(t('cloudUnavailable')); }
	const answer = await window.picode.sync[operation](...args);
	if (answer?.ok !== true) {
		const error = new Error(answer?.error || t('cloudUnavailable'));
		error.terminal = answer?.terminal === true;
		throw error;
	}
	return answer;
}

async function startCloud() {
	if (state.sync.phase !== 'idle') { return; }
	// Left with "Not now" while this was still connecting: whatever it answers later is ignored.
	const attempt = state.syncAttempt = (state.syncAttempt ?? 0) + 1;
	state.sync = { phase: 'busy', conflicts: [], error: undefined, since: Date.now() };
	setTimeout(() => { if (state.sync.phase === 'busy') { render(); } }, 10500);
	render();
	try {
		const answer = await cloudCall('start');
		if (state.syncAttempt !== attempt) { return; }
		if (!Array.isArray(answer.conflicts)) { throw new Error(t('cloudUnavailable')); }
		state.sync = { phase: 'ready', conflicts: answer.conflicts, error: undefined };
		// A computer with only the defaults lets the cloud win without asking. One that already holds
		// something of the person's shows the choice instead, as it does when that fails.
		if (answer.conflicts.length > 0 && !state.hasOwnContent) { await resolveAllCloud('remote'); }
		if (state.sync.phase === 'ready' && state.sync.conflicts.length === 0 && !state.sync.error) { await finishCloud(); return; }
	} catch (error) {
		if (state.syncAttempt !== attempt) { return; }
		state.sync = { phase: error.terminal ? 'failed' : 'idle', conflicts: [], error: cloudProblem(error) };
	}
	render();
}

/** What went wrong, said plainly: the technical reason goes to the log, not the screen. */
function cloudProblem(error) {
	console.warn('[setup] cloud sync:', messageOf(error));
	return t('cloudFailed');
}

/** Keeps one side for every difference, one at a time, as the sync expects. */
async function resolveAllCloud(side) {
	if (state.sync.phase !== 'ready') { return; }
	const conflicts = state.sync.conflicts;
	state.sync = { phase: 'busy', conflicts, error: undefined };
	render();
	try {
		let left = conflicts;
		for (let round = 0; left.length > 0 && round < 100; round++) {
			const answer = await cloudCall('resolve', left[0].id, side);
			if (!Array.isArray(answer.conflicts)) { throw new Error(t('cloudUnavailable')); }
			left = answer.conflicts;
		}
		state.sync = { phase: 'ready', conflicts: left, error: undefined };
	} catch (error) {
		state.sync = { phase: 'ready', conflicts: state.sync.conflicts, error: cloudProblem(error) };
	}
	render();
}

async function finishCloud() {
	if (state.sync.phase !== 'ready' || state.sync.conflicts.length) { return; }
	state.sync.phase = 'busy';
	render();
	try {
		const answer = await cloudCall('finish');
		if (answer.snapshot) { adopt(answer.snapshot); }
		state.sync = { phase: 'complete', conflicts: [], error: undefined };
		state.welcomeStage = 'account';
		go(1);
	} catch (error) {
		state.sync = { phase: error.terminal ? 'failed' : 'ready', conflicts: [], error: cloudProblem(error) };
		render();
	}
}

async function leaveCloud() {
	if (state.sync.phase === 'busy') {
		// Still connecting: leave now. The main process closes that attempt behind the scenes,
		// and nothing it did is applied (applying only happens at the very end).
		if (state.sync.since === undefined) { return; }
		state.syncAttempt = (state.syncAttempt ?? 0) + 1;
		void window.picode.sync?.abort?.();
		state.sync = { phase: 'idle', conflicts: [], error: undefined };
		setWelcomeStage('local');
		return;
	}
	if (state.sync.phase === 'ready') {
		state.sync.phase = 'busy';
		render();
		try { await cloudCall('cancel'); }
		catch (error) { state.sync = { phase: 'ready', conflicts: state.sync.conflicts, error: cloudProblem(error) }; render(); return; }
	}
	state.sync = { phase: 'idle', conflicts: [], error: undefined };
	setWelcomeStage('local');
}

/** Changing the page inside Welcome should be announced just like changing a step. */
/** The agents to bring things from: the best known always, the others when they are on this computer. */
function bringAssistants() {
	return Object.keys(IMPORT_ASSISTANTS).filter((id, index) => index < 3 || state.foundAssistants.includes(id));
}

async function findMoreAssistants() {
	try {
		const answer = await command('importScan', {});
		state.foundAssistants = ((answer.data ?? answer).assistants ?? []).filter(entry => entry.found).map(entry => entry.source);
		if (state.welcomeStage === 'local' && bringAssistants().length > 3) {
			render();
		}
	} catch {
		// The best known ones are still there to choose.
	}
}

function setWelcomeStage(stage) {
	state.welcomeStage = stage;
	if (stage === 'local') {
		void findMoreAssistants();
	}
	render();
	document.querySelector('.step.active .step-title')?.focus({ preventScroll: true });
}

/** The account card: one line of status, one action, no repetition. */
function accountCard() {
	if (snapshot().accountAvailable !== true) {
		return undefined;
	}
	const account = state.account;
	const signedIn = account.state === 'signed-in';
	const waiting = account.state === 'waiting';
	const signedOut = !signedIn && !waiting && account.state !== 'signed-out';

	const avatar = account.picture === undefined
		? el('span', { class: 'account-avatar', text: initialsOf(account.email) })
		: el('img', {
			class: 'account-avatar',
			src: account.picture,
			alt: '',
			// A remote picture that does not arrive falls back to the initials, not a broken icon.
			onerror: () => {
				state.account = { ...state.account, picture: undefined };
				render();
			},
		});

	const status = account.state === 'signed-out'
		? el('p', { class: 'account-line', text: t('accountSignOutQueued') })
		: waiting
			? el('p', { class: 'account-line waiting' }, el('span', { class: 'spinner' }), t('accountWaiting'))
			: account.state === 'failed'
				? el('p', { class: 'account-line error', text: t('accountFailed', account.error ?? '?') })
				: undefined;

	const firstRunSignedOut = state.mode === 'first-run' && !signedIn && !waiting;
	const firstRunAccount = state.mode === 'first-run' && !signedIn;
	return el('div', { class: `panel account-card${firstRunAccount ? ' account-card-first-run' : ''}`, key: 'account' },
		el('div', { class: 'panel-head account-head' },
			el('span', { class: 'panel-title', text: t('accountTitle') }),
		),
		signedIn ? el('div', { class: 'account-profile' },
			avatar,
			el('div', { class: 'account-identity' },
				el('span', { class: 'account-name-line' },
					el('span', { class: 'account-name', text: account.email ?? t('accountTitle') }),
					account.plan === 'pro' ? el('span', { class: 'account-plan', text: 'Pro' }) : undefined,
				),
				el('span', { class: 'account-sub', text: t('accountSignedInShort') }),
			),
		) : firstRunAccount ? el('span', { class: 'account-welcome-avatar', 'aria-hidden': 'true', html: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-6 8-6s8 2 8 6z"/></svg>' }) : el('p', { class: 'account-line', text: t('accountWhy') }),
		status,
		signedOut && !firstRunSignedOut ? el('ul', { class: 'account-perks' },
			el('li', {}, el('span', { class: 'perk-mark', text: '🆓' }), el('span', { text: t('accountFree') })),
			el('li', {}, el('span', { class: 'perk-mark', text: '☁️' }), el('span', { text: t('accountPro') })),
		) : undefined,
		waiting ? el('p', { class: 'hint', text: t('accountWaitingWhy') }) : undefined,
		el('div', { class: 'account-actions' },
			waiting && typeof account.url === 'string'
				? el('button', { type: 'button', class: 'secondary compact', onclick: () => window.picode.openExternal(account.url) }, t('accountReopen'))
				: undefined,
			signedIn
				? el('button', { type: 'button', class: 'secondary compact', onclick: () => signOutOfAccount() }, t('accountSignOut'))
				: waiting
					? el('button', { type: 'button', class: 'link quiet', onclick: () => cancelAccountSignIn() }, t('accountCancel'))
					: el('button', { type: 'button', class: 'primary account-button', onclick: () => startAccountSignIn() },
						firstRunSignedOut ? undefined : el('span', { 'aria-hidden': 'true', text: '👤' }),
						el('span', { text: account.state === 'failed' ? t('accountRetry') : t('accountSignIn') }),
					),
			signedOut && !firstRunSignedOut ? el('button', { type: 'button', class: 'link quiet', onclick: () => window.picode.openExternal(PLANS_URL) }, t('accountPlans')) : undefined,
			state.mode === 'first-run' && !signedIn && !waiting ? el('button', { type: 'button', class: 'secondary', onclick: () => setWelcomeStage('local') }, t('accountContinueWithout')) : undefined,
		),
	);
}

/** Two letters for the avatar when the account carries no picture. */
function initialsOf(email) {
	const name = typeof email === 'string' && email.includes('@') ? email.slice(0, email.indexOf('@')) : (email ?? '');
	const parts = name.split(/[._-]/).filter(part => part.length > 0);
	const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : name.slice(0, 2);
	return (letters || '?').toUpperCase();
}

/** Signs in for real: the browser opens now, and the card says what is happening. */
async function startAccountSignIn() {
	state.accountCancelled = false;
	state.account = { state: 'waiting', email: undefined, error: undefined, url: undefined };
	render();
	// The main process says which address it opened; the card offers it again, so a browser that
	// opened behind everything is one click away instead of a second attempt.
	const stopListening = window.picode.account.onEvent(message => {
		if (message?.type === 'opening' && typeof message.url === 'string') {
			state.account = { ...state.account, url: message.url };
			render();
		}
	});
	setTimeout(() => stopListening(), 60000);
	const result = await window.picode.account.signIn();
	// Cancelled while waiting: the answer that comes back is the cancellation itself.
	if (state.accountCancelled === true) {
		return;
	}
	state.account = result?.ok === true
		? { state: 'signed-in', email: result.email, picture: result.picture, plan: typeof result.plan === 'string' ? result.plan.trim().toLowerCase() : undefined, error: undefined }
		: { state: 'failed', email: undefined, error: result?.error ?? t('errorTitle') };
	// Offered from the first step only: signing in from the summary stays on the summary.
	if (state.mode === 'first-run' && state.step === 0 && state.syncAvailable && state.account.state === 'signed-in' && state.account.plan === 'pro') {
		setWelcomeStage('cloud');
		return;
	}
	render();
}

async function cancelAccountSignIn() {
	state.accountCancelled = true;
	state.account = { state: 'idle', email: undefined, error: undefined };
	render();
	try {
		await window.picode.account.cancel();
	} catch {
		// Nothing to cancel is not a failure worth a sentence.
	}
}

/**
 * Signs out: the running editor drops its session now, and the next start finishes the job. The
 * session lives in the editor's secret storage, which this window cannot reach.
 */
async function signOutOfAccount() {
	state.welcomeStage = 'account';
	state.account = { state: 'signed-out', email: undefined, error: undefined };
	render();
	try {
		await window.picode.account.signOut();
		await command('clearPendingCode', {});
		await command('setAccountSignOut', {});
	} catch {
		// Nothing to clear is the same outcome.
	}
}

/* ------------------------------------------------------------------ *
 * Step 2: layout
 * ------------------------------------------------------------------ */

function escapeXml(text) {
	return String(text).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

/**
 * A drawing of each layout, with its zones named. Plain SVG painted with the window's own tokens
 * (`.lp-*` in onboarding.css), so it follows the palette and costs nothing to load.
 */
function layoutDrawing(layout) {
	const agent = layout === 'agent';
	const [left, centre, right] = t(agent ? 'layoutAgentZones' : 'layoutEditorZones').map(escapeXml);
	const label = (x, y, text) => `<text class="lp-label" x="${x}" y="${y}" text-anchor="middle">${text}</text>`;
	const lines = (x, y, widths, gap = 9) => widths.map((width, index) => `<rect class="lp-line" x="${x}" y="${y + index * gap}" width="${width}" height="4" rx="2"/>`).join('');
	const svg = agent
		? `<rect class="lp-window" x="1" y="1" width="318" height="178" rx="10"/>
			<rect class="lp-zone" x="10" y="12" width="70" height="158" rx="6"/>
			${lines(18, 34, [50, 42, 54, 38, 46])}
			<rect class="lp-pill" x="18" y="20" width="54" height="8" rx="4"/>
			<rect class="lp-zone lp-main" x="88" y="12" width="138" height="158" rx="6"/>
			<rect class="lp-bubble" x="140" y="28" width="76" height="14" rx="7"/>
			<rect class="lp-bubble lp-bubble-pi" x="98" y="50" width="96" height="28" rx="7"/>
			<rect class="lp-bubble" x="150" y="86" width="66" height="14" rx="7"/>
			<rect class="lp-input" x="98" y="146" width="118" height="16" rx="8"/>
			<rect class="lp-zone" x="234" y="12" width="76" height="158" rx="6"/>
			<rect class="lp-pill" x="242" y="20" width="18" height="6" rx="3"/><rect class="lp-pill" x="264" y="20" width="18" height="6" rx="3"/><rect class="lp-pill" x="286" y="20" width="16" height="6" rx="3"/>
			<rect class="lp-diff-add" x="242" y="36" width="56" height="4" rx="2"/><rect class="lp-diff-del" x="242" y="45" width="40" height="4" rx="2"/><rect class="lp-diff-add" x="242" y="54" width="48" height="4" rx="2"/>
			${label(45, 120, left)}${label(157, 126, centre)}${label(272, 120, right)}`
		: `<rect class="lp-window" x="1" y="1" width="318" height="178" rx="10"/>
			<rect class="lp-zone lp-bar" x="10" y="12" width="12" height="158" rx="4"/>
			<rect class="lp-zone" x="28" y="12" width="64" height="158" rx="6"/>
			${lines(36, 22, [44, 36, 48, 30, 40, 34])}
			<rect class="lp-zone lp-main" x="98" y="12" width="138" height="110" rx="6"/>
			${lines(108, 24, [70, 96, 58, 88, 64, 40], 10)}
			<rect class="lp-zone lp-bottom" x="98" y="128" width="138" height="42" rx="6"/>
			${lines(108, 140, [60, 84], 9)}
			<rect class="lp-zone" x="242" y="12" width="68" height="158" rx="6"/>
			<rect class="lp-bubble" x="256" y="26" width="46" height="12" rx="6"/>
			<rect class="lp-bubble lp-bubble-pi" x="250" y="44" width="52" height="22" rx="6"/>
			${label(60, 120, left)}${label(167, 96, centre)}${label(167, 160, escapeXml(t('layoutEditorBottom')))}${label(276, 120, right)}`;
	return el('div', {
		class: 'layout-preview',
		'aria-hidden': 'true',
		html: `<svg viewBox="0 0 320 180" xmlns="http://www.w3.org/2000/svg">${svg}</svg>`,
	});
}

function layoutView() {
	return [
		el('h2', { class: 'step-title', tabindex: '-1', text: t('layoutTitle') }),
		el('p', { class: 'lead', text: t('layoutLead') }),
		el('div', { class: 'layout-grid', role: 'radiogroup', 'aria-label': t('layoutTitle') }, ['agent', 'editor'].map(layoutCard)),
	];
}

function layoutCard(layout) {
	const chosen = state.layout === layout;
	const agent = layout === 'agent';
	return el('button', {
		type: 'button',
		key: layout,
		class: `layout-card${chosen ? ' chosen' : ''}`,
		role: 'radio',
		'aria-checked': chosen ? 'true' : 'false',
		onclick: () => chooseLayout(layout),
	},
		layoutDrawing(layout),
		el('div', { class: 'layout-head' },
			el('span', { class: 'layout-name', text: agent ? `🤖 ${t('layoutAgent')}` : `💻 ${t('layoutEditor')}` }),
			agent ? el('span', { class: 'badge new', text: t('layoutNew') }) : undefined,
			chosen ? el('span', { class: 'check', 'aria-hidden': 'true', text: '✓' }) : undefined,
		),
		el('span', { class: 'layout-note', text: agent ? t('layoutAgentNote') : t('layoutEditorNote') }),
		el('ul', { class: 'layout-points' }, t(agent ? 'layoutAgentPoints' : 'layoutEditorPoints').map(point => el('li', { text: point }))),
	);
}

async function chooseLayout(layout) {
	if (state.layout !== layout) { coachReact(layout === 'agent' ? 'coachPickAgent' : 'coachPickEditor'); }
	state.layout = layout;
	render();
	await withBusy('', async () => { await command('setLayout', { layout }); });
	render();
}

/* ------------------------------------------------------------------ *
 * Step 3: agent (which pi, and the model it talks to)
 * ------------------------------------------------------------------ */

/**
 * The providers that can run models: pi's own answer once it has loaded (it includes what a
 * package brings and what a subscription signed in), plus anything the profile declares that pi
 * did not list (a local router that needs no key).
 */
function providerList() {
	const declared = snapshot().providers.map(provider => ({ ...provider, name: provider.id, subscription: false }));
	if (state.liveProviders === undefined) {
		return declared;
	}
	const live = state.liveProviders.map(provider => ({
		id: provider.id,
		name: provider.name ?? provider.id,
		models: provider.models,
		hasKey: true,
		subscription: provider.subscription === true,
	}));
	const seen = new Set(live.map(provider => provider.id));
	return [...live, ...declared.filter(provider => !seen.has(provider.id))];
}

function refsOf(provider) {
	return provider.models.map(model => `${provider.id}/${model}`);
}

async function loadProviders() {
	if (state.liveProviders !== undefined || state.liveProvidersLoading || state.providerCatalogFailed) {
		return;
	}
	const revision = state.providerCatalogRevision;
	state.liveProvidersLoading = true;
	try {
		const { data } = await window.picode.command('providerCatalog', {}) ?? {};
		if (revision !== state.providerCatalogRevision) {
			return;
		}
		if (!Array.isArray(data?.providers) || !Array.isArray(data?.subscriptions)) {
			throw new Error('Invalid provider catalog');
		}
		state.liveProviders = data.providers;
		state.subscriptions = data.subscriptions;
		state.subscriptionError = undefined;
	} catch {
		if (revision === state.providerCatalogRevision) {
			state.providerCatalogFailed = true;
		}
	} finally {
		if (revision === state.providerCatalogRevision) {
			state.liveProvidersLoading = false;
			render();
		}
	}
}

/** Asks pi which providers can be signed in to, once. */
async function loadSubscriptions() {
	if (state.subscriptions !== undefined || state.subscriptionsLoading) {
		return;
	}
	const revision = state.providerCatalogRevision;
	state.subscriptionsLoading = true;
	try {
		const answer = await window.picode.command('subscriptions', {});
		if (!Array.isArray(answer?.data)) {
			throw new Error('Invalid subscription catalog');
		}
		if (revision === state.providerCatalogRevision && state.subscriptions === undefined) {
			state.subscriptions = answer.data;
		}
	} catch {
		if (revision === state.providerCatalogRevision && state.subscriptions === undefined) {
			state.subscriptions = [];
			state.subscriptionError = t('subLoadFailed');
		}
	} finally {
		if (revision === state.providerCatalogRevision) {
			state.subscriptionsLoading = false;
			render();
		}
	}
}

/** Logos already fetched (`ok`) or given up on (`failed`); a row paints the logo only once it has arrived. */
const LOGOS = new Map();

function logoUrl(domain) {
	return `https://icons.duckduckgo.com/ip3/${domain}.ico`;
}

/** The provider's mark: initials on a colour, the real logo once it has loaded. */
function providerMark(id) {
	const domain = PROVIDER_DOMAINS[id];
	const status = domain === undefined ? undefined : LOGOS.get(domain);
	if (status === 'ok') {
		return el('span', { class: `sub-mark logo${DARK_INK.has(domain) ? ' dark-ink' : ''}`, 'aria-hidden': 'true' }, el('img', { src: logoUrl(domain), alt: '' }));
	}
	if (domain !== undefined && status === undefined) {
		LOGOS.set(domain, 'loading');
		const image = new Image();
		image.onload = () => { LOGOS.set(domain, 'ok'); render(); };
		image.onerror = () => { LOGOS.set(domain, 'failed'); };
		image.src = logoUrl(domain);
	}
	let hash = 0;
	for (const char of id) {
		hash = (hash * 31 + char.charCodeAt(0)) % 360;
	}
	return el('span', {
		class: 'sub-mark',
		'aria-hidden': 'true',
		style: `background:hsl(${hash} 55% 32%)`,
		text: id.split(/[-_]/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || '?',
	});
}

/** `1 model` / `2 models`, in the language on screen. */
function countOf(models) {
	return `${models} ${models === 1 ? t('modelWord') : t('modelCount')}`;
}

/** First half of the agent: where the thinking comes from (an account or a key). */
function providerView() {
	void loadProviders();
	void loadSubscriptions();
	return [
		el('h2', { class: 'step-title', tabindex: '-1', text: t('providerTitle') }),
		el('p', { class: 'lead', text: t('providerLead') }),
		// Where what they write goes, said before anything is connected.
		el('p', { class: 'hint data-note', key: 'data-note', text: `🔒 ${t('providerData')}` }),
		piRow(),
		modelPanel(),
		piAdvanced(),
	];
}

/** Second half: one list with every model the connected providers offer, one click to use it. */
function agentView() {
	void loadProviders();
	const providers = providerList().filter(provider => provider.models.length > 0);
	const current = snapshot().defaultModel;
	const query = state.modelQuery.trim().toLowerCase();
	const head = [
		el('h2', { class: 'step-title', tabindex: '-1', text: t('modelTitle') }),
		el('p', { class: 'lead', text: t('modelLead') }),
	];
	if (providers.length === 0) {
		return [...head, el('div', { class: 'panel model-empty', key: 'model-empty' },
			el('p', { text: state.liveProviders === undefined ? t('addonsSearching') : t('modelNoProviders') }),
			el('button', { type: 'button', class: 'primary', onclick: () => go(STEPS.indexOf('provider')) }, t('modelConnectFirst')),
		)];
	}
	// A table, not cards: a provider can bring hundreds of models.
	// Each model splits into who makes it (the part before the last "/") and its name, so a list of
	// hundreds reads as a table: filter by provider when there are several, else by maker.
	const items = providers.flatMap(provider => refsOf(provider).map(ref => {
		const id = ref.slice(provider.id.length + 1);
		const cut = id.lastIndexOf('/');
		return { ref, provider, name: cut < 0 ? id : id.slice(cut + 1), maker: cut < 0 ? provider.name : id.slice(0, cut) };
	}));
	const matching = items.filter(item => query.length === 0 || item.ref.toLowerCase().includes(query) || item.provider.name.toLowerCase().includes(query));
	const byProvider = providers.length > 1;
	const facet = item => byProvider ? item.provider.id : item.maker;
	const facets = [...new Map(matching.map(item => [facet(item), byProvider ? item.provider.name : item.maker])).entries()]
		.map(([id, label]) => ({ id, label, count: matching.filter(item => facet(item) === id).length }))
		.toSorted((left, right) => right.count - left.count || left.label.localeCompare(right.label));
	if (state.modelProvider !== '' && !facets.some(f => f.id === state.modelProvider)) { state.modelProvider = ''; }
	const shown = matching
		.filter(item => state.modelProvider === '' || facet(item) === state.modelProvider)
		.toSorted((left, right) => state.modelSort === 'maker'
			? left.maker.localeCompare(right.maker) || left.name.localeCompare(right.name)
			: left.name.localeCompare(right.name, undefined, { sensitivity: 'base' }));
	const chip = (id, label, count, mark) => el('button', {
		type: 'button', key: `f-${id || 'all'}`, class: `chip model-filter${state.modelProvider === id ? ' on' : ''}`,
		'aria-pressed': state.modelProvider === id ? 'true' : 'false',
		onclick: () => { state.modelProvider = id; render(); },
	}, mark ? el('span', { class: 'model-mark' }, mark) : undefined, el('span', { text: label }), el('span', { class: 'model-count', text: String(count) }));
	const filters = facets.length < 2 ? undefined : el('div', { class: 'model-filters', key: 'filters' },
		chip('', t('modelAll'), matching.length),
		facets.map(f => chip(f.id, f.label, f.count, byProvider ? providerMark(f.id) : undefined)),
	);
	const sortHead = (key, label) => el('th', { 'aria-sort': state.modelSort === key ? 'ascending' : 'none' },
		el('button', { type: 'button', class: `model-sort${state.modelSort === key ? ' on' : ''}`, onclick: () => { state.modelSort = key; render(); } }, label, el('span', { class: 'model-arrow', 'aria-hidden': 'true', text: state.modelSort === key ? '↓' : '' })));
	const rows = shown.map(item => {
		const chosen = item.ref === current;
		return el('tr', {
			key: item.ref, class: `model-row${chosen ? ' chosen' : ''}`, role: 'radio', tabindex: '0', title: item.ref,
			'aria-checked': chosen ? 'true' : 'false',
			onclick: () => { if (!chosen) { void useModel(item.ref); } },
			onkeydown: event => { if ((event.key === 'Enter' || event.key === ' ') && !chosen) { event.preventDefault(); void useModel(item.ref); } },
		},
			el('td', { class: 'model-name' }, el('span', { class: 'model-check', 'aria-hidden': 'true', text: chosen ? '✓' : '' }), el('span', { text: item.name })),
			el('td', { class: 'model-maker', text: item.maker }),
			byProvider ? el('td', { class: 'model-provider' }, el('span', { class: 'model-mark' }, providerMark(item.provider.id)), el('span', { text: item.provider.name })) : undefined,
			el('td', { class: 'model-state' }, chosen ? el('span', { class: 'pill ok', text: t('inUse') }) : el('span', { class: 'model-use', text: t('modelUse') })),
		);
	});
	const groups = matching.length === 0 ? [] : [filters, el('div', { class: 'model-table-wrap', key: 'table' },
		el('table', { class: 'model-table', role: 'radiogroup', 'aria-label': t('modelTitle') },
			el('thead', {}, el('tr', {},
				sortHead('model', `${t('modelColModel')} · ${t('modelShown', rows.length)}`),
				sortHead('maker', t('modelColMaker')),
				byProvider ? el('th', { text: t('modelColProvider') }) : undefined,
				el('th', {}),
			)),
			el('tbody', {}, rows),
		),
	)];
	return [...head, el('div', { class: 'panel', key: 'models' },
		el('label', { class: 'search', key: 'search' },
			el('span', { class: 'search-mark', 'aria-hidden': 'true', text: '🔎' }),
			el('input', {
				type: 'search', value: state.modelQuery, placeholder: t('modelSearch'), 'aria-label': t('modelSearch'), spellcheck: 'false',
				oninput: event => { state.modelQuery = event.target.value; render(); },
			}),
		),
		groups.length > 0 ? groups : el('p', { class: 'hint', text: t('providerNoMatch', state.modelQuery.trim()) }),
		thinkingRow(),
		el('p', { class: 'hint', text: t('modelAgentsNote') }),
	)];
}

/** The pi in use, on one line: the built-in one is the default and needs no decision. */
function piRow() {
	const data = snapshot();
	const external = state.piChoice === 'external';
	const version = external ? data.externalPi?.version : data.internalPiVersion;
	return el('div', { class: 'pi-row', key: 'pi-row' },
		el('img', { class: 'pi-mark', src: 'media/picode.svg', alt: '' }),
		el('span', { class: 'pi-text' },
			el('strong', { text: external ? t('piExternal') : t('piInternal') }),
			el('span', { text: external ? t('piExternalWhy') : t('piInternalWhy') }),
		),
		version ? el('span', { class: 'pill', text: `v${version}` }) : undefined,
		el('span', { class: 'pill ok', text: t('inUse') }),
	);
}

/** Choosing the machine's own pi instead: rare, so it waits behind "Advanced". */
function piAdvanced() {
	const data = snapshot();
	const external = data.externalPi;
	const option = (key, title, why, detail, available) => {
		const chosen = state.piChoice === key;
		return el('button', {
			type: 'button',
			key,
			class: `card${chosen ? ' chosen' : ''}`,
			role: 'radio',
			'aria-checked': chosen ? 'true' : 'false',
			disabled: !available,
			onclick: () => choosePi(key),
		},
			el('span', { class: 'card-head' },
				el('span', { class: 'card-title', text: title }),
				chosen ? el('span', { class: 'check', 'aria-hidden': 'true', text: '✓' }) : undefined,
			),
			el('span', { class: 'card-why', text: why }),
			detail ? el('span', { class: 'card-detail', text: detail }) : undefined,
		);
	};
	return disclosure({
		key: 'pi-advanced',
		title: t('advanced'),
		summary: state.piChoice === 'external' ? t('piExternal') : t('piInternal'),
		open: state.piAdvancedOpen,
		toggle: () => { state.piAdvancedOpen = !state.piAdvancedOpen; render(); },
		body: [
			el('p', { class: 'hint', text: t('agentAdvancedLead') }),
			el('div', { class: 'cards', role: 'radiogroup', 'aria-label': t('agentAdvancedLead') },
				option('internal', t('piInternal'), t('piInternalWhy'), data.internalPiVersion ? `${t('piInternalVersion')} ${data.internalPiVersion}` : undefined, true),
				option('external', t('piExternal'), t('piExternalWhy'),
					external ? `${t('piExternalFound')}${external.version ? ` · v${external.version}` : ''}` : t('piExternalMissing'),
					external !== undefined && external.hasProfile),
			),
		],
	});
}

async function choosePi(key) {
	state.piChoice = key;
	render();
	await withBusy('', async () => { await command('setRuntime', { runtime: key }); });
	resetProviderCatalog();
	render();
}

/** A section that opens in place: a header button that says what is inside, and its body. */
function disclosure({ key, title, summary, open, toggle, body }) {
	return el('div', { class: `disclosure${open ? ' open' : ''}`, key },
		el('button', { type: 'button', class: 'disclosure-head', 'aria-expanded': open ? 'true' : 'false', onclick: toggle },
			el('span', { class: 'disclosure-caret', 'aria-hidden': 'true' }),
			el('span', { class: 'disclosure-title', text: title }),
			summary ? el('span', { class: 'disclosure-summary', text: summary }) : undefined,
		),
		open ? el('div', { class: 'disclosure-body' }, body) : undefined,
	);
}

/** The model: what is in force, then one searchable list of every way to get one. */
function modelPanel() {
	const providers = providerList();
	const current = snapshot().defaultModel;
	const allRefs = providers.flatMap(refsOf);
	// A default model no provider declares is one the editor cannot run; said once pi has answered.
	const stale = hasModel() && state.liveProviders !== undefined && !allRefs.includes(current);
	const orphans = snapshot().orphanCredentials ?? [];

	const status = stale
		? el('p', { class: 'model-status warn', key: 'status' }, el('span', { class: 'dot warn' }), t('modelStale', current))
		: hasModel()
			? el('p', { class: 'model-status ok', key: 'status' }, el('span', { class: 'dot ok' }), el('span', {}, `${t('modelNewConversations')}: `, el('strong', { text: current })))
			: el('p', { class: 'model-status', key: 'status' }, el('span', { class: 'dot' }), t('modelNone'));

	const query = state.providerQuery.trim().toLowerCase();
	const matches = (...texts) => query.length === 0 || texts.some(text => typeof text === 'string' && text.toLowerCase().includes(query));

	const connected = providers
		.filter(provider => provider.models.length > 0 && matches(provider.name, provider.id))
		.map(provider => connectedRow(provider, current));
	const subscriptionOptions = state.liveProviders === undefined && !state.subscriptions?.length
		? snapshot().featuredSubscriptions ?? []
		: state.subscriptions ?? [];
	const subscriptions = subscriptionOptions
		.filter(provider => matches(provider.name, provider.id, provider.note))
		.map(subscriptionRow);
	const keys = [...PROVIDER_PRESETS, { id: 'custom', label: t('providerCustom') }]
		.filter(preset => matches(preset.label, preset.id, preset.id === 'custom' ? t('providerCustomWhy') : undefined))
		.map(keyRow);

	const group = (key, title, rows, extra) => rows.length === 0 && extra === undefined ? undefined : el('section', { class: 'pgroup', key },
		el('h3', { class: 'pgroup-title', text: title }),
		extra,
		el('div', { class: 'prows' }, rows),
	);
	const nothing = connected.length + subscriptions.length + keys.length === 0;

	return el('div', { class: 'panel model-panel', key: 'model' },
		stale ? status : undefined,
		state.modelNote ? el('p', { class: 'model-status ok', key: 'note' }, el('span', { class: 'dot ok' }), state.modelNote) : undefined,
		orphans.length > 0 ? el('p', { class: 'hint', key: 'orphans', text: t('modelOrphanKey', orphans.join(', ')) }) : undefined,
		el('label', { class: 'search', key: 'search' },
			el('span', { class: 'search-mark', 'aria-hidden': 'true', text: '🔎' }),
			el('input', {
				type: 'search',
				value: state.providerQuery,
				placeholder: t('providerSearch'),
				'aria-label': t('providerSearch'),
				spellcheck: 'false',
				oninput: event => { state.providerQuery = event.target.value; render(); },
			}),
		),
		nothing ? el('p', { class: 'hint', key: 'none', text: t('providerNoMatch', state.providerQuery.trim()) }) : undefined,
		group('g-connected', t('groupConnected'), connected),
		group('g-subscriptions', t('groupSubscriptions'), subscriptions,
			state.providerCatalogFailed && state.subscriptionError ? el('p', { class: 'hint error', role: 'status', text: state.subscriptionError })
				: state.liveProviders !== undefined && subscriptionOptions.length === 0 && query.length === 0
					? el('p', { class: 'hint', text: t('subNone') }) : undefined),
		group('g-keys', t('groupKeys'), keys),
	);
}

/** One provider row: a header that opens it, and what it holds when open. */
function providerRow({ key, mark, name, note, chip, chipOk, open, onclick, disabled, body }) {
	return el('div', { class: `prow${open ? ' open' : ''}`, key },
		el('button', { type: 'button', class: 'prow-head', 'aria-expanded': open ? 'true' : 'false', disabled, onclick },
			mark,
			el('span', { class: 'prow-text' },
				el('span', { class: 'prow-name', text: name }),
				note ? el('span', { class: 'prow-note', text: note }) : undefined,
			),
			chip ? el('span', { class: `pill${chipOk ? ' ok' : ''}`, text: chip }) : undefined,
			el('span', { class: 'prow-caret', 'aria-hidden': 'true' }),
		),
		open && body ? el('div', { class: 'prow-body' }, body) : undefined,
	);
}

function toggleProvider(key, onOpen) {
	const opening = state.openProvider !== key;
	state.openProvider = opening ? key : undefined;
	state.modelNote = undefined;
	if (opening) {
		onOpen?.();
	}
	render();
}

/** A provider pi can run now: open it to pick the model new conversations use. */
function connectedRow(provider, current) {
	const key = `live:${provider.id}`;
	const refs = refsOf(provider).toSorted((left, right) => left.localeCompare(right));
	const holdsCurrent = refs.includes(current);
	const note = `${countOf(refs.length)}${provider.subscription ? ` · ${t('subSignedIn')}` : provider.hasKey === false ? ` · ${t('modelNoKey')}` : ''}`;
	// Its models are chosen on the Model step: the row takes you there, filtered to this provider.
	return providerRow({
		key,
		mark: providerMark(provider.id),
		name: provider.name,
		note,
		chip: holdsCurrent ? t('inUse') : t('connected'),
		chipOk: true,
		open: false,
		onclick: () => { state.modelQuery = provider.name; go(STEPS.indexOf('agent')); },
	});
}

async function useModel(ref) {
	await withBusy('', async () => { await command('setModel', { ref }); });
	state.modelNote = undefined;
	render();
}

/** An account pi can sign in to; clicking starts the sign-in, and the row carries it. */
function subscriptionRow(provider) {
	const key = `sub:${provider.id}`;
	const running = state.signIn !== undefined && state.signIn.providerId === provider.id ? state.signIn : undefined;
	const busyElsewhere = state.signIn !== undefined && state.signIn.running === true && running === undefined;
	return providerRow({
		key,
		mark: providerMark(provider.id),
		name: provider.name,
		note: provider.note ?? t('subYourAccount'),
		chip: provider.signedIn === true ? `✓ ${t('subSignedIn')}` : t('subSignIn'),
		chipOk: provider.signedIn === true,
		open: running !== undefined,
		disabled: busyElsewhere || running?.running === true,
		onclick: () => startSignIn(provider.id),
		body: running === undefined ? undefined : signInBody(provider, running),
	});
}

/** A network failure, said for a person rather than as `fetch failed`. */
function signInFailure(message) {
	return /fetch failed|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|UND_ERR|socket hang up|network/i.test(message ?? '')
		? t('subNetwork')
		: (message ?? '');
}

/** The row being signed in: where it stands, and the one thing that can be done next. */
function signInBody(provider, running) {
	const failed = running.running !== true && running.finished !== true && running.error !== undefined;
	const phase = running.finished === true ? 'done' : failed ? 'failed' : running.code !== undefined ? 'code' : 'browser';
	const note = phase === 'done' ? t('subDone')
		: phase === 'failed' ? t('subFailed')
			: phase === 'code' ? t('subEnterCode')
				: running.url === undefined ? t('subStarting') : t('subWaiting');

	const prompt = running.prompt;
	if (running.running && running.url === undefined && running.code === undefined && prompt === undefined) {
		return el('div', { class: 'sub-opening' },
			el('p', { class: 'hint', role: 'status' },
				el('span', { class: 'spinner', 'aria-hidden': 'true' }), note),
			el('button', { type: 'button', class: 'secondary', onclick: () => window.picode.signIn.cancel() }, t('subCancel')),
		);
	}
	// pi's "or paste the code here" waits behind the browser: shown only if it has not come back.
	const pasteReady = prompt?.type === 'manual_code' && running.pasteReady === true;
	const showPrompt = prompt !== undefined && (prompt.type !== 'manual_code' || pasteReady);

	const actions = [];
	if (phase === 'browser' || phase === 'code') {
		if (running.url !== undefined) {
			actions.push(el('button', { type: 'button', class: 'secondary', onclick: () => openSignInPage(running.url) }, t('subOpenAgain')));
		}
		actions.push(el('button', { type: 'button', class: 'secondary', onclick: () => window.picode.signIn.cancel() }, t('subCancel')));
	} else if (phase === 'failed') {
		actions.push(
			el('button', { type: 'button', class: 'primary', onclick: () => startSignIn(provider.id) }, t('subRetry')),
			el('button', { type: 'button', class: 'secondary', onclick: () => { state.signIn = undefined; render(); } }, t('subClose')),
		);
	}

	return el('div', { class: `sub-card phase-${phase}` },
		el('p', { class: 'sub-state' },
			phase === 'done' ? el('span', { class: 'sub-check', text: '✓' })
				: phase === 'failed' ? el('span', { class: 'sub-cross', text: '!' })
					: el('span', { class: 'spinner' }),
			note,
		),
		running.browserOpenFailed ? el('p', { class: 'hint error', role: 'status', text: t('subBrowserOpenFailed') })
			: phase === 'browser' && running.url !== undefined ? el('p', { class: 'hint', text: t('subBrowserHint') }) : undefined,
		phase === 'code' ? [
			el('button', {
				type: 'button',
				class: `sub-code${running.copied ? ' copied' : ''}`,
				title: t('subCopyCode'),
				onclick: () => {
					void navigator.clipboard.writeText(running.code);
					state.signIn = { ...state.signIn, copied: true };
					render();
				},
			}, el('span', { text: running.code }), el('span', { class: 'sub-copy', text: '⧉' })),
			el('p', { class: 'hint', text: t('subCodeHint') }),
		] : undefined,
		showPrompt ? (prompt.type === 'manual_code'
			? el('div', { class: 'sub-paste' }, el('p', { class: 'hint', text: t('subPasteHint') }), promptField(prompt))
			: promptField(prompt)) : undefined,
		showPrompt && running.answerFailed ? el('p', { class: 'hint error', role: 'status', text: t('subAnswerFailed') }) : undefined,
		phase === 'failed' ? el('p', { class: 'hint error', text: signInFailure(running.error) }) : undefined,
		actions.length > 0 ? el('div', { class: 'panel-actions' }, actions) : undefined,
	);
}

/** One of pi's questions, as a field the page can answer. */
function promptField(prompt) {
	const send = async value => {
		let answered = false;
		try {
			answered = (await window.picode.signIn.answer(prompt.id, value))?.ok === true;
		} catch {
			// Keep the same prompt available so the answer can be retried.
		}
		if (state.signIn?.prompt === prompt) {
			state.signIn = { ...state.signIn, prompt: answered ? undefined : prompt, answerFailed: !answered };
			render();
		}
	};
	if (prompt.type === 'select') {
		return el('label', { class: 'field', key: `prompt-${prompt.id}` },
			el('span', { class: 'field-label', text: prompt.message }),
			// A blank first entry keeps every real option one choice away from sending: a select that
			// already shows its first option never fires `change` when that same option is picked.
			el('select', { value: '', onchange: event => { if (event.target.value !== '') { send(event.target.value); } } },
				el('option', { value: '', text: t('subChoose'), disabled: true }),
				(prompt.options ?? []).map(option => el('option', { value: option.id, text: option.label }))),
		);
	}
	return el('div', { class: 'field', key: `prompt-${prompt.id}` },
		el('span', { class: 'field-label', text: prompt.message }),
		el('div', { class: 'inline' },
			el('input', {
				type: prompt.type === 'secret' ? 'password' : 'text',
				placeholder: prompt.placeholder ?? '',
				onkeydown: event => { if (event.key === 'Enter') { send(event.target.value); } },
			}),
			el('button', { type: 'button', class: 'secondary', onclick: event => send(event.target.closest('.inline').querySelector('input').value) }, t('next')),
		),
	);
}

async function openSignInPage(url) {
	let opened = false;
	try {
		opened = (await window.picode.openExternal(url))?.ok === true;
	} catch {
		// Keep the retry button available when the system cannot launch its browser.
	}
	if (state.signIn?.running && state.signIn.url === url) {
		state.signIn = { ...state.signIn, browserOpenFailed: !opened };
		render();
	}
}

/** Starts pi's own sign-in and follows it, event by event. */
async function startSignIn(providerId) {
	clearTimeout(state.pasteTimer);
	state.signIn = { running: true, providerId };
	state.openProvider = `sub:${providerId}`;
	state.subscriptionError = undefined;
	render();
	let run;
	let active = true;
	let openingTimer;
	const queuedEvents = [];
	const cleanup = () => {
		active = false;
		clearTimeout(openingTimer);
		clearTimeout(state.pasteTimer);
		unsubscribe();
	};
	const fail = (error = t('subOpenFailed')) => {
		if (!active) {
			return;
		}
		cleanup();
		state.signIn = { ...state.signIn, providerId, running: false, prompt: undefined, error };
		render();
	};
	const handleEvent = message => {
		if (!active || message.run !== run) {
			return;
		}
		const current = state.signIn ?? { running: true, providerId };
		if (message.type === 'event') {
			const event = message.event ?? {};
			// pi's own wording is its plumbing: the row says where things stand in the setup's words.
			if (event.type === 'auth_url') {
				clearTimeout(openingTimer);
				state.signIn = { ...current, url: event.url };
				void openSignInPage(event.url);
			} else if (event.type === 'device_code') {
				clearTimeout(openingTimer);
				state.signIn = { ...current, code: event.userCode, url: event.verificationUri };
				void navigator.clipboard.writeText(event.userCode).catch(() => undefined);
				void openSignInPage(event.verificationUri);
			} else {
				return;
			}
			render();
			return;
		}
		if (message.type === 'prompt') {
			clearTimeout(openingTimer);
			state.signIn = { ...current, prompt: { id: message.id, ...message.prompt }, pasteReady: false, answerFailed: false };
			if (message.prompt?.type === 'manual_code') {
				clearTimeout(state.pasteTimer);
				state.pasteTimer = setTimeout(() => {
					if (state.signIn?.prompt?.id === message.id) {
						state.signIn = { ...state.signIn, pasteReady: true };
						render();
					}
				}, PASTE_FALLBACK_MS);
			}
			render();
			return;
		}
		if (message.type === 'promptGone') {
			if (current.prompt?.id === message.id) {
				state.signIn = { ...current, prompt: undefined, pasteReady: false };
				render();
			}
			return;
		}
		if (message.type === 'done') {
			cleanup();
			state.signIn = { ...current, running: false, finished: true, prompt: undefined };
			// The tick shows for a moment, then the row goes back to saying it is signed in.
			setTimeout(() => {
				if (state.signIn?.finished === true && state.signIn.providerId === current.providerId) {
					state.signIn = undefined;
					render();
				}
			}, 1800);
			void refreshAfterSignIn();
			render();
			return;
		}
		if (message.type === 'cancelled') {
			cleanup();
			state.signIn = undefined;
			render();
			return;
		}
		if (message.type === 'error' || message.type === 'exit') {
			fail(message.message || undefined);
		}
	};
	const unsubscribe = window.picode.signIn.onEvent(message => {
		if (run === undefined) {
			queuedEvents.push(message);
		} else {
			handleEvent(message);
		}
	});
	openingTimer = setTimeout(() => {
		void window.picode.signIn.cancel().catch(() => undefined);
		fail();
	}, SIGN_IN_OPEN_TIMEOUT_MS);
	try {
		const started = await window.picode.signIn.start(providerId);
		if (started?.ok !== true || !Number.isSafeInteger(started.run)) {
			fail();
			return;
		}
		run = started.run;
		for (const message of queuedEvents) {
			handleEvent(message);
		}
	} catch {
		fail();
	}
}

function resetProviderCatalog() {
	state.providerCatalogRevision++;
	state.providerCatalogFailed = false;
	state.liveProvidersLoading = false;
	state.subscriptionsLoading = false;
	state.liveProviders = undefined;
	state.subscriptions = undefined;
	state.subscriptionError = undefined;
}

/** After a sign-in the profile has new models: ask again. */
async function refreshAfterSignIn() {
	resetProviderCatalog();
	await withBusy('', async () => {
		const answer = await window.picode.command('state', {});
		if (answer?.data) {
			adopt(answer.data);
		}
	});
	render();
}

/** A provider reached with a key: a preset fills the address, or any address for `custom`. */
function keyRow(preset) {
	const key = `key:${preset.id}`;
	const open = state.openProvider === key;
	const custom = preset.id === 'custom';
	return providerRow({
		key,
		mark: custom ? el('span', { class: 'sub-mark plain', 'aria-hidden': 'true', text: '🔗' }) : providerMark(preset.id),
		name: preset.label,
		note: custom ? t('providerCustomWhy') : t('providerKeyNote'),
		open,
		onclick: () => toggleProvider(key, () => {
			// A known provider fills its own address and dialect: asking for them is asking the owner
			// to type what the preset already knows.
			state.provider = { id: custom ? '' : preset.id, endpoint: custom ? '' : preset.endpoint, api: custom ? 'openai-completions' : preset.api, key: '' };
			state.providerAdvanced = custom;
			state.probe = undefined;
			state.providerError = undefined;
		}),
		body: open ? keyForm(preset) : undefined,
	});
}

function keyForm(preset) {
	const custom = preset.id === 'custom';
	const field = (key, label, input) => el('label', { class: 'field', key }, el('span', { class: 'field-label', text: label }), input);
	const text = (name, value) => el('input', {
		type: 'text', value, spellcheck: 'false',
		oninput: event => { state.provider[name] = event.target.value; },
	});
	return [
		field('f-key', t('providerKey'), el('input', {
			type: 'password', value: state.provider.key, spellcheck: 'false', autocomplete: 'off', placeholder: 'sk-…',
			oninput: event => { state.provider.key = event.target.value; },
			onkeydown: event => { if (event.key === 'Enter') { void connectProvider(); } },
		})),
		el('p', { class: 'hint', key: 'f-key-hint', text: t('providerKeyHint') }),
		state.providerAdvanced ? el('div', { class: 'fields', key: 'f-advanced' },
			field('f-name', t('providerName'), text('id', state.provider.id)),
			field('f-endpoint', t('providerEndpoint'), text('endpoint', state.provider.endpoint)),
			field('f-api', t('providerDialect'), el('select', {
				value: state.provider.api,
				onchange: event => { state.provider.api = event.target.value; },
			}, PROVIDER_APIS.map(api => el('option', { value: api, text: api })))),
		) : undefined,
		el('div', { class: 'form-links', key: 'f-links' },
			custom ? undefined : el('button', {
				type: 'button', class: 'link small',
				onclick: () => { state.providerAdvanced = !state.providerAdvanced; render(); },
			}, state.providerAdvanced ? t('providerAdvancedHide') : t('providerAdvancedShow')),
			custom ? undefined : el('button', {
				type: 'button', class: 'link small',
				onclick: async () => {
					const answer = await window.picode.openExternal(preset.keyUrl);
					if (answer?.ok !== true) {
						setNotice(answer?.error ?? t('errorTitle'), 'error');
					}
				},
			}, `${t('providerGetKey')} · ${preset.label} ↗`),
		),
		probeLine(),
		state.providerError ? el('p', { class: 'hint error', key: 'f-error', text: state.providerError }) : undefined,
		el('div', { class: 'panel-actions', key: 'f-actions' },
			el('span', { class: 'hint', text: t('providerWait') }),
			el('button', { type: 'button', class: 'secondary', disabled: state.probeRunning, onclick: () => testProvider() }, t('providerTest')),
			el('button', { type: 'button', class: 'primary', disabled: state.connecting, onclick: () => connectProvider() },
				state.connecting ? t('providerConnecting') : t('providerConnect')),
		),
	];
}

function probeLine() {
	if (state.probeRunning) {
		return el('p', { class: 'probe', key: 'f-probe' }, el('span', { class: 'spinner' }), t('providerTesting'));
	}
	if (state.probe === undefined) {
		return undefined;
	}
	return state.probe.ok
		? el('p', { class: 'probe ok', key: 'f-probe' }, el('span', { class: 'dot ok' }), t('providerProbeOk', state.probe.models?.length ?? 0, state.probe.latencyMs ?? 0))
		: el('p', { class: 'probe bad', key: 'f-probe' }, el('span', { class: 'dot bad' }), state.probe.error ?? t('providerFail'));
}

/** Asks the address what it has, with the key. Nothing is saved. */
async function testProvider() {
	state.probeRunning = true;
	state.probe = undefined;
	state.providerError = undefined;
	render();
	try {
		const answer = await command('testProvider', { endpoint: state.provider.endpoint.trim(), key: state.provider.key.trim() });
		state.probe = answer.data;
	} catch (error) {
		state.probe = { ok: false, error: messageOf(error) };
	} finally {
		state.probeRunning = false;
		render();
	}
}

/** Saves the provider: the backend asks the address first and refuses one that lists no models. */
async function connectProvider() {
	if (state.connecting) {
		return;
	}
	const request = {
		id: state.provider.id.trim(),
		endpoint: state.provider.endpoint.trim(),
		api: state.provider.api,
		key: state.provider.key.trim(),
		makeDefault: !hasModel(),
	};
	state.connecting = true;
	state.providerError = undefined;
	render();
	let connected = false;
	try {
		const answer = await command('addProvider', { request });
		const models = answer.data?.models?.length ?? 0;
		state.provider = { ...state.provider, key: '' };
		state.probe = undefined;
		resetProviderCatalog();
		state.openProvider = `live:${request.id}`;
		state.providerQuery = '';
		const label = PROVIDER_PRESETS.find(preset => preset.id === request.id && preset.endpoint === request.endpoint)?.label ?? request.id;
		state.modelNote = t('providerConnectedDone', label, models);
		connected = true;
	} catch (error) {
		state.providerError = messageOf(error);
	} finally {
		state.connecting = false;
		render();
	}
	if (connected) {
		// The new provider's row opened somewhere else in the list: bring it to where the eyes are.
		requestAnimationFrame(() => document.querySelector('.prow.open')?.scrollIntoView({ block: 'nearest' }));
	}
}

/* ------------------------------------------------------------------ *
 * Step 4: look
 * ------------------------------------------------------------------ */

function themeById(id) {
	return THEMES.find(theme => theme.id === id);
}

function lookView() {
	const shown = THEMES.filter(theme => state.showAllThemes || theme.featured || theme.id === state.theme);
	const previewed = themeById(state.previewTheme) ?? themeById(state.theme) ?? themeById(DEFAULT_THEME);
	return [
		el('h2', { class: 'step-title', tabindex: '-1', text: t('themeTitle') }),
		el('p', { class: 'lead', text: t('lookLead') }),
		el('div', { class: 'look', key: 'look' },
			el('div', { class: 'look-list' },
				el('div', { class: 'theme-grid', role: 'radiogroup', 'aria-label': t('themeTitle') }, shown.map(themeCard)),
				el('button', {
					type: 'button', class: 'link small',
					onclick: () => { state.showAllThemes = !state.showAllThemes; render(); },
				}, state.showAllThemes ? t('themeFewer') : t('themeAllCount', THEMES.length)),
			),
			themePreview(previewed),
		),
		comfortPanel(),
	];
}

/* ------------------------------------------------------------------ *
 * Comfort: text size, saving and motion, beside the theme
 * ------------------------------------------------------------------ */

const COMFORT = () => [
	{ name: 'fontSize', title: t('comfortFont'), options: [[12, t('comfortFontSmall')], [14, t('comfortFontNormal')], [16, t('comfortFontLarge')], [18, t('comfortFontLarger')]] },
	{ name: 'reduceMotion', title: t('comfortMotion'), why: t('comfortMotionWhy'), options: [['auto', t('off')], ['on', t('on')]] },
];

/** Three small choices people usually change in their first hour, so they can do it now. */
function comfortPanel() {
	return el('div', { class: 'panel comfort', key: 'comfort' },
		el('div', { class: 'panel-head' }, el('span', { class: 'panel-title', text: `🪄 ${t('comfortTitle')}` })),
		COMFORT().map(comfortRow),
	);
}

/** How hard PiCode thinks before answering, under the models it applies to. */
const THINKING_VALUES = ['default', 'low', 'medium', 'high', 'xhigh', 'max'];
function thinkingRow() {
	const labels = t('thinkingLevels');
	return comfortRow({ name: 'thinking', title: t('thinkingTitle'), why: t('thinkingWhy'), options: THINKING_VALUES.map((value, index) => [value, labels[index]]) });
}

/** One choice as a label and a small segmented control. */
function comfortRow(row) {
	const comfort = snapshot().comfort ?? { fontSize: 14, autoSave: 'off', reduceMotion: 'auto', thinking: 'default' };
	return el('div', { class: 'comfort-row', key: row.name },
		el('span', { class: 'switch-text' },
			el('strong', { text: row.title }),
			row.why ? el('span', { class: 'switch-why', text: row.why }) : undefined,
		),
		el('div', { class: 'seg', role: 'radiogroup', 'aria-label': row.title }, row.options.map(([value, label]) => {
			const chosen = comfort[row.name] === value;
			return el('button', {
				type: 'button', key: String(value), role: 'radio', class: `seg-option${chosen ? ' chosen' : ''}`,
				'aria-checked': chosen ? 'true' : 'false',
				onclick: () => void chooseComfort(row.name, value),
			}, label);
		})),
	);
}

async function chooseComfort(name, value) {
	const comfort = snapshot().comfort;
	if (comfort?.[name] === value) { return; }
	await withBusy('', async () => { await command('setComfort', { name, value }); });
	render();
}

/* ------------------------------------------------------------------ *
 * Add-ons: agent packages and editor extensions from their galleries
 * ------------------------------------------------------------------ */

function addonsCount() {
	return state.addons ? state.addons.addedPackages.length + state.addons.queuedExtensions.length : 0;
}

/** Asks the chosen gallery; a newer search wins over a slower older one. */
async function searchAddons() {
	const seq = ++state.addonsSeq;
	state.addonsSearching = true;
	render();
	let rows = [];
	try {
		const answer = await window.picode.command('searchAddons', { kind: state.addonsKind, query: state.addonsQuery, filter: state.addonsFilter ?? '' });
		rows = answer?.ok === true && Array.isArray(answer.data?.rows) ? answer.data.rows : [];
	} catch {
		rows = [];
	}
	if (seq !== state.addonsSeq) { return; }
	state.addonsRows = rows;
	state.addonsSearching = false;
	render();
}

async function loadAddons() {
	if (state.addons !== undefined) { return; }
	state.addons = { addedPackages: [], includedPackages: [], queuedExtensions: [], installedExtensions: [] };
	try {
		const answer = await window.picode.command('addons', {});
		if (answer?.ok === true && answer.data?.addons) { state.addons = answer.data.addons; }
	} catch {
		// Nothing known yet is the same as nothing added.
	}
	void searchAddons();
}

/** Each add-ons step shows one gallery; arriving at it starts a fresh search there. */
function switchAddons(kind) {
	if (state.addonsKind === kind) { return; }
	state.addonsKind = kind;
	state.addonsQuery = '';
	state.addonsFilter = '';
	state.addonsRows = undefined;
	if (state.addons !== undefined) { void searchAddons(); }
}

/** The quick filters over each gallery: the most used first, then what people usually look for. */
const ADDON_FILTERS = {
	package: [['', '⭐', 'addonsFilterPopular'], ['mcp', '🔌', 'addonsFilterMcp'], ['web', '🌐', 'addonsFilterWeb'], ['skills', '🎯', 'addonsFilterSkills'], ['git', '🌿', 'addonsFilterGit']],
	extension: [['', '⭐', 'addonsFilterPopular'], ['languages', '🗣️', 'addonsFilterLanguages'], ['linters', '🧹', 'addonsFilterLinters'], ['debuggers', '🐞', 'addonsFilterDebuggers'], ['formatters', '✨', 'addonsFilterFormatters'], ['snippets', '🧩', 'addonsFilterSnippets'], ['ai', '🤖', 'addonsFilterAi']],
};

function setAddonsFilter(id) {
	if ((state.addonsFilter ?? '') === id) { return; }
	state.addonsFilter = id;
	clearTimeout(state.addonsTimer);
	void searchAddons();
}

function addonsFilters() {
	const current = state.addonsFilter ?? '';
	return el('div', { class: 'model-filters addons-filters', key: `filters-${state.addonsKind}`, role: 'group', 'aria-label': t('addonsFilters') },
		ADDON_FILTERS[state.addonsKind].map(([id, mark, label]) => el('button', {
			type: 'button', key: `af-${id || 'all'}`, class: `chip model-filter${current === id ? ' on' : ''}`,
			'aria-pressed': current === id ? 'true' : 'false',
			onclick: () => setAddonsFilter(id),
		}, el('span', { class: 'model-mark', 'aria-hidden': 'true', text: mark }), el('span', { text: t(label) }))));
}

function onAddonsQuery(value) {
	state.addonsQuery = value;
	clearTimeout(state.addonsTimer);
	state.addonsTimer = setTimeout(() => void searchAddons(), 350);
}

/** What a row can do: added (removable), already there, or add. */
function addonMark(row) {
	const a = state.addons ?? { addedPackages: [], includedPackages: [], queuedExtensions: [], installedExtensions: [] };
	if (state.addonsKind === 'package') {
		if (a.addedPackages.includes(row.id)) { return 'added'; }
		if (a.includedPackages.includes(row.id)) { return 'included'; }
	} else {
		const id = row.id.toLowerCase();
		if (a.queuedExtensions.some(q => q.toLowerCase() === id)) { return 'added'; }
		if (a.installedExtensions.includes(id)) { return 'included'; }
	}
	return 'none';
}

async function toggleAddon(row, on) {
	try {
		const answer = await window.picode.command('setAddon', { kind: state.addonsKind, id: row.id, on });
		if (answer?.ok === true && answer.data?.addons) { state.addons = answer.data.addons; }
	} catch {
		return;
	}
	if (on) { coachReact('coachAddedOne'); }
	render();
}

function compactCount(value) {
	if (typeof value !== 'number' || value <= 0) { return undefined; }
	try {
		return new Intl.NumberFormat(document.documentElement.lang || undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(value);
	} catch {
		return String(value);
	}
}

function addonRow(row) {
	const mark = addonMark(row);
	const downloads = compactCount(row.downloads);
	const hue = [...row.id].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 360;
	return el('div', { class: 'addon', key: row.id },
		row.icon
			? el('img', { class: 'addon-icon', src: row.icon, alt: '', loading: 'lazy' })
			: el('span', { class: 'addon-icon letter', style: `background:hsl(${hue} 55% 38%)`, text: (row.name.replace(/^@[^/]+\//, '')[0] ?? '?').toUpperCase() }),
		el('span', { class: 'addon-text' },
			el('strong', { text: row.name }),
			el('span', { class: 'addon-meta', text: [row.publisher, downloads ? `⬇ ${downloads}` : undefined].filter(Boolean).join(' · ') }),
			row.description ? el('span', { class: 'addon-desc', text: row.description }) : undefined,
		),
		mark === 'included'
			? el('span', { class: 'addon-state', text: t('addonsIncluded') })
			: el('button', {
				type: 'button', class: mark === 'added' ? 'secondary compact added' : 'primary compact',
				'aria-pressed': mark === 'added' ? 'true' : 'false',
				onclick: () => void toggleAddon(row, mark !== 'added'),
			}, mark === 'added' ? `✓ ${t('addonsAddedOne')}` : `+ ${t('addonsAdd')}`),
	);
}

function addonsView() {
	void loadAddons();
	const rows = state.addonsRows;
	let body;
	if (rows === undefined || (state.addonsSearching && rows.length === 0)) {
		body = el('div', { class: 'addons-empty', text: t('addonsSearching') });
	} else if (rows.length === 0) {
		body = el('div', { class: 'addons-empty', text: state.addonsQuery.trim() ? t('addonsNothing') : t('addonsOffline') });
	} else {
		body = el('div', { class: `addons-list${state.addonsSearching ? ' searching' : ''}` }, rows.map(addonRow));
	}
	return [
		el('h2', { class: 'step-title', tabindex: '-1', text: state.addonsKind === 'package' ? `🧩 ${t('addonsPackages')}` : `🧰 ${t('addonsExtensions')}` }),
		el('p', { class: 'lead', text: t('addonsLead') }),
		el('div', { class: 'panel addons', key: 'addons' },
			el('div', { class: 'addons-top' },
				el('input', {
					type: 'search', class: 'addons-search', 'aria-label': t('addonsSearch'),
					placeholder: state.addonsKind === 'package' ? t('addonsSearchPackages') : t('addonsSearchExtensions'),
					value: state.addonsQuery,
					oninput: event => onAddonsQuery(event.target.value),
				}),
			),
			addonsFilters(),
			el('p', { class: 'hint', text: state.addonsKind === 'package' ? t('addonsPackagesWhy') : t('addonsExtensionsWhy') }),
			body,
		),
		el('p', { class: 'hint', text: t('addonsLater') }),
	];
}

/* ------------------------------------------------------------------ *
 * About you: the instructions PiCode keeps in mind in every chat
 * ------------------------------------------------------------------ */

const IDEAS = () => [
	{ label: t('youIdeaLanguageLabel'), line: t('youIdeaLanguage') },
	{ label: t('youIdeaShortLabel'), line: t('youIdeaShort') },
	{ label: t('youIdeaSimpleLabel'), line: t('youIdeaSimple') },
	{ label: t('youIdeaAskLabel'), line: t('youIdeaAsk') },
];

/** The same file as Settings › Instructions, read once. */
async function loadInstructions() {
	if (state.instructions !== undefined || state.instructionsLoading) { return; }
	state.instructionsLoading = true;
	try {
		const answer = await window.picode.command('instructions', {});
		state.instructions = answer?.ok === true && typeof answer.data?.text === 'string' ? answer.data.text : '';
	} catch {
		state.instructions = '';
	} finally {
		state.instructionsLoading = false;
	}
	render();
}

/** Saves a moment after the last keystroke, so typing never waits on the disk. */
function saveInstructionsSoon() {
	clearTimeout(state.instructionsTimer);
	state.instructionsTimer = setTimeout(() => void command('setInstructions', { text: state.instructions ?? '' }).catch(() => undefined), 600);
}

function addIdea(line) {
	const text = (state.instructions ?? '').replace(/\s+$/, '');
	if (text.split('\n').some(existing => existing.trim() === line)) { return; }
	state.instructions = text ? `${text}\n${line}` : line;
	coachReact('coachPickIdea');
	saveInstructionsSoon();
	render();
}

function youView() {
	void loadInstructions();
	const text = state.instructions ?? '';
	const has = line => text.split('\n').some(existing => existing.trim() === line);
	return [
		el('h2', { class: 'step-title', tabindex: '-1', text: t('youTitle') }),
		el('p', { class: 'lead', text: t('youLead') }),
		el('div', { class: 'panel you', key: 'you' },
			el('textarea', {
				class: 'you-text', rows: '7', spellcheck: 'true', 'aria-label': t('youTitle'),
				placeholder: t('youPlaceholder'), value: text, disabled: state.instructions === undefined,
				oninput: event => { state.instructions = event.target.value; saveInstructionsSoon(); renderRail(); },
			}),
			el('div', { class: 'you-ideas' },
				el('span', { class: 'hint', text: t('youIdeas') }),
				IDEAS().filter(idea => !has(idea.line)).map(idea => el('button', {
					type: 'button', key: idea.label, class: 'chip', onclick: () => addIdea(idea.line),
				}, `+ ${idea.label}`)),
			),
		),
		el('p', { class: 'hint', text: t('youLater') }),
		el('div', { class: 'panel comfort', key: 'habits' },
			el('div', { class: 'panel-head' }, el('span', { class: 'panel-title', text: `💾 ${t('habitsTitle')}` })),
			comfortRow({ name: 'autoSave', title: t('comfortAutoSave'), why: t('comfortAutoSaveWhy'), options: [['off', t('off')], ['afterDelay', t('on')]] }),
		),
	];
}

function themeCard(theme) {
	const chosen = state.theme === theme.id;
	const p = theme.palette;
	const show = () => { if (state.previewTheme !== theme.id) { state.previewTheme = theme.id; render(); } };
	const hide = () => { if (state.previewTheme === theme.id) { state.previewTheme = undefined; render(); } };
	return el('button', {
		type: 'button',
		key: theme.id,
		class: `theme-card${chosen ? ' chosen' : ''}`,
		role: 'radio',
		'aria-checked': chosen ? 'true' : 'false',
		onmouseenter: show,
		onfocus: show,
		onmouseleave: hide,
		onblur: hide,
		onclick: () => chooseTheme(theme),
	},
		el('span', { class: 'theme-swatch', 'aria-hidden': 'true', style: `background:${p.bg};border-color:${p.line}` },
			[p.keyword, p.string, p.accent].map(colour => el('i', { style: `background:${colour}` })),
		),
		el('span', { class: 'theme-name', text: theme.label }),
		chosen ? el('span', { class: 'check', 'aria-hidden': 'true', text: '✓' }) : undefined,
	);
}

/** Dark or light text, whichever reads on a colour (`#rrggbb`). */
function inkOn(hex) {
	const [r, g, b] = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255);
	return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.6 ? '#0B0F19' : '#FFFFFF';
}

/** A small editor and chat in the theme's own colours: what the grid's names cannot say. */
function themePreview(theme) {
	const p = theme.palette;
	const chosen = theme.id === state.theme;
	const span = (colour, text) => `<span style="color:${colour}">${escapeXml(text)}</span>`;
	const code = [
		span(p.comment, '// the agent wrote this'),
		`${span(p.keyword, 'export function')} ${span(p.fg, 'greet')}${span(p.comment, '(name) {')}`,
		`  ${span(p.keyword, 'return')} ${span(p.string, '`Hello, ${name}`')}`,
		span(p.comment, '}'),
	].join('<br>');
	const fileRow = (name, active) => el('span', {
		class: `tp-file${active ? ' active' : ''}`,
		style: active ? `color:${p.fg};background:color-mix(in srgb, ${p.accent} 22%, transparent)` : `color:${p.comment}`,
		text: name,
	});
	return el('aside', { class: 'theme-preview-pane', 'aria-label': t('previewLabel') },
		el('div', { class: 'tp', style: `background:${p.bg};color:${p.fg};border-color:${p.line}` },
			el('div', { class: 'tp-bar', style: `background:${p.panel};border-color:${p.line}` },
				el('i', {}), el('i', {}), el('i', {}),
				el('span', { class: 'tp-tab', style: `color:${p.fg};border-color:${p.accent}`, text: 'greet.ts' }),
			),
			el('div', { class: 'tp-body' },
				el('div', { class: 'tp-side', style: `background:${p.panel};border-color:${p.line}` },
					fileRow('src', false), fileRow('greet.ts', true), fileRow('app.ts', false), fileRow('README.md', false),
				),
				el('div', { class: 'tp-code', html: code }),
			),
			el('div', { class: 'tp-chat', style: `background:${p.panel};border-color:${p.line}` },
				el('span', { class: 'tp-msg you', style: `background:${p.accent};color:${inkOn(p.accent)}`, text: t('previewAsk') }),
				el('span', { class: 'tp-msg', style: `background:color-mix(in srgb, ${p.fg} 9%, transparent);color:${p.fg}`, text: t('previewAnswer') }),
			),
		),
		el('p', { class: 'tp-caption' },
			el('strong', { text: theme.label }),
			chosen ? el('span', { class: 'pill ok', text: t('inUse') }) : el('span', { class: 'hint', text: t('themeClickToUse') }),
		),
	);
}

async function chooseTheme(theme) {
	if (state.theme !== theme.id) { coachReact('coachPickTheme'); }
	state.theme = theme.id;
	render();
	await withBusy('', async () => { await command('setTheme', { id: theme.id }); });
	render();
}

/* ------------------------------------------------------------------ *
 * Step 5: ready
 * ------------------------------------------------------------------ */

/**
 * Still on what came preselected, untouched or chosen back: said as such, so "seen" and "picked"
 * read apart. Only steps that start with a value of their own.
 */
function onDefault(step) {
	switch (step) {
		case 'layout': return state.layout === 'agent' && (state.mode === 'first-run' || state.savedKept.includes('layout'));
		// Not read yet: what the last setup recorded stands until it is.
		case 'gentle': return state.gentle === undefined ? state.savedKept.includes('gentle') : state.gentle.persona === 'gentleman' && state.gentle.permissions === 'normal';
		case 'memory': return state.extras.memory === true && state.extras.memoryConfirm !== true;
		case 'look': return (state.theme ?? DEFAULT_THEME) === DEFAULT_THEME;
		default: return false;
	}
}

/**
 * Left as it came: a preselected value kept, or an optional step left empty. Seen and fine, but
 * not chosen, so it reads apart from what the person picked (violet, never a warning).
 */
function keptAsCame(step) {
	if (onDefault(step)) { return true; }
	switch (step) {
		case 'you': return (state.instructions ?? '').trim().length === 0;
		case 'packages': return (state.addons?.addedPackages.length ?? 0) === 0;
		case 'extensions': return (state.addons?.queuedExtensions.length ?? 0) === 0;
		case 'mobile': return state.extras.mobile !== true;
		default: return false;
	}
}

/** "· default" after a value, quieter than the value itself: the same everywhere. */
function defaultTag() {
	return el('span', { class: 'step-default', text: ` · ${t('defaultTag').toLowerCase()}` });
}

/** Steps that must hold something for the chat to answer. */
const REQUIRED_STEPS = ['provider', 'agent'];

/**
 * Whether a step already holds the person's own choice, wherever it was made (this setup, Settings,
 * the cloud). Such a step counts as done even if it was never opened here.
 */
function stepConfigured(step) {
	switch (step) {
		case 'provider': return providerList().some(provider => provider.models.length > 0);
		case 'agent': return hasModel();
		case 'you': return (state.instructions ?? '').trim().length > 0;
		case 'packages': return (state.addons?.addedPackages.length ?? 0) > 0;
		case 'extensions': return (state.addons?.queuedExtensions.length ?? 0) > 0;
		case 'mobile': return state.extras.mobile === true;
		default: return false;
	}
}

/** Steps a cloud restore brings back whole, even with nothing this page can count. */
const RESTORED_STEPS = ['layout', 'gentle', 'memory', 'look'];

/**
 * Already set: holding the person's own choice from this computer or the account, so the setup
 * can walk past it.
 */
function readyStep(step) {
	return stepConfigured(step) || (state.sync.phase === 'complete' && RESTORED_STEPS.includes(step));
}

/** The steps a first setup still has to show: neither the welcome nor already set. */
function openSteps() {
	return STEPS.filter((step, index) => index > 0 && !readyStep(step));
}

/** Next (or previous) screen: every step, or on the fast track only what is still to do. */
function stepFrom(index, direction) {
	let next = index + direction;
	while (state.fastTrack && next > 0 && next < STEPS.length - 1 && readyStep(STEPS[next])) {
		next += direction;
	}
	return next;
}

/** A first setup on a fresh profile: only there does "not opened" mean "not done". */
function freshFirstRun() {
	return state.mode === 'first-run' && state.sync.phase !== 'complete';
}

/**
 * Left behind: not opened, holding nothing, and either jumped past in a first setup or left
 * unfinished by an earlier one.
 */
function leftBehind(step, index) {
	// A step the chat needs is never "left behind": it is missing, said in amber (see railNeeds).
	if (index === state.step || state.visited.has(index) || readyStep(step) || missingRequired(step) || step === 'welcome' || step === 'done') {
		return false;
	}
	return (freshFirstRun() && index < state.furthest) || state.savedPending.includes(step);
}

/** Steps before this one that were left behind. */
function skippedSteps() {
	return STEPS.filter((step, index) => leftBehind(step, index));
}

/** A step the chat needs that still holds nothing, opened or not. */
function missingRequired(step) {
	return REQUIRED_STEPS.includes(step) && !stepConfigured(step);
}

/**
 * What stays unfinished if the setup closed now: the steps the chat needs and lack, plus those
 * neither opened nor configured (in a first setup) or still pending from an earlier one.
 */
function pendingSteps() {
	return STEPS.filter((step, index) => {
		if (step === 'welcome' || step === 'done') { return false; }
		if (missingRequired(step)) { return true; }
		if (state.visited.has(index) || readyStep(step)) { return false; }
		// A first setup, restored from the cloud or not: what it never opened is still to do.
		return state.mode === 'first-run' || state.savedPending.includes(step);
	});
}

/**
 * A step the chat needs, still empty, shown as such: always once the setup is past it or reopened,
 * so the same lack reads the same whether the step was opened or jumped over.
 */
function railNeeds(step, index) {
	return index !== state.step && missingRequired(step) && (state.visited.has(index) || index < state.furthest || !freshFirstRun());
}

/** Tells the window what is unfinished, so even a closed window leaves the right reminder. */
/** The steps opened, and those among them left as they came: remembered for the next time. */
function progressSteps() {
	const inner = step => step !== 'welcome' && step !== 'done';
	const opened = STEPS.filter((step, index) => inner(step) && state.visited.has(index));
	// Already in place (restored from the cloud or set up) counts as seen too; only what was opened
	// and left alone reads as "default".
	const seen = STEPS.filter((step, index) => inner(step) && (state.visited.has(index) || readyStep(step)));
	return { seen, kept: opened.filter(keptAsCame) };
}

function reportPending() {
	// Not before the window said how it was opened: a reopened setup must not report a first run's list.
	if (state.booted !== true) { return; }
	const steps = pendingSteps();
	const { seen, kept } = progressSteps();
	const at = STEPS[state.step];
	const key = [steps, seen, kept, at].join('|');
	if (key === state.reportedPending) { return; }
	state.reportedPending = key;
	void window.picode.command('setupPending', { steps, seen, kept, at }).catch(() => undefined);
}

/** Said once at the end when steps were left behind: PiCode recommends going back, one click away. */
/** "Leave the rest as it comes": every step jumped past counts as seen, its default kept. */
function keepDefaults() {
	for (const step of skippedSteps()) { state.visited.add(STEPS.indexOf(step)); }
	coachReact('coachKeepDefaults');
	render();
}

function missingNotice() {
	const required = STEPS.filter(missingRequired);
	// What the chat needs comes first, and so does the way back to it.
	const missing = [...required, ...skippedSteps().filter(step => !required.includes(step))];
	if (missing.length === 0) { return undefined; }
	const names = missing.map(step => t('steps')[step] ?? step);
	const blocking = required.length > 0;
	return el('div', { class: `missing-notice${blocking ? ' blocking' : ''}`, key: 'missing', role: 'status' },
		el('img', { class: 'missing-mark', src: 'media/picode.svg', alt: '' }),
		el('div', { class: 'missing-text' },
			el('strong', { text: blocking ? t('doneNeedsTitle') : t('doneMissingTitle') }),
			el('span', { text: blocking ? t('doneNeedsBody', names.join(', ')) : t('doneMissingBody', names.join(', ')) }),
			el('span', { class: 'missing-later', text: t('doneMissingLater') }),
		),
		el('div', { class: 'missing-actions' },
			el('button', { type: 'button', class: 'primary compact', onclick: () => go(STEPS.indexOf(missing[0])) }, t('doneMissingAction')),
			// Only when something optional was jumped past: what the chat needs cannot be defaulted.
			missing.length > required.length ? el('button', { type: 'button', class: 'secondary compact', onclick: keepDefaults }, t('doneKeepDefaults')) : undefined,
		),
	);
}

function doneView() {
	return [
		el('h2', { class: 'step-title', tabindex: '-1', text: t('doneTitle') }),
		el('p', { class: 'lead', text: t('doneLead') }),
		missingNotice(),
		summary(),
		startPanel(),
		privacyPanel(),
		advancedBlock(),
		el('p', { class: 'pro', text: t('proNote') }),
	];
}

/** What the editor starts with, each line with a way back to the step that decides it. */
function summary() {
	const data = snapshot();
	const external = data.runtime === 'external';
	const piValue = external
		? `${t('piExternal')}${data.externalPi?.version ? ` · ${data.externalPi.version}` : ''}`
		: `${t('piInternal')}${data.internalPiVersion ? ` · ${data.internalPiVersion}` : ''}`;
	const rows = [
		data.accountAvailable === true ? accountRow() : undefined,
		{ key: 'layout', mark: '🧭', label: t('layoutFact'), value: state.layout === 'agent' ? t('layoutAgent') : t('layoutEditor'), step: 'layout', byDefault: onDefault('layout') },
		{ key: 'pi', mark: '🤖', label: t('welcomeFactsPi'), value: piValue, step: 'provider' },
		{ key: 'model', mark: '🧠', label: t('welcomeFactsModel'), value: hasModel() ? data.defaultModel : t('modelNothingYet'), step: 'agent', attention: !hasModel() },
		(state.instructions ?? '').trim() ? { key: 'you', mark: '💬', label: t('youFact'), value: t('railYouSet'), step: 'you' } : undefined,
		addonsCount() > 0 ? { key: 'addons', mark: '🧩', label: t('addonsFact'), value: t('addonsAdded', addonsCount()), step: 'packages' } : undefined,
		{ key: 'theme', mark: '🎨', label: t('welcomeFactsTheme'), value: themeById(state.theme)?.label ?? state.theme ?? t('notSet'), step: 'look', byDefault: onDefault('look') },
		state.extras.mobile ? { key: 'mobile', mark: '📱', label: t('steps').mobile, value: stepStatus('mobile').text, step: 'mobile' } : undefined,
		languageRow(),
	].filter(Boolean);
	return el('div', { class: 'summary', key: 'summary' }, rows.map(row => el('div', { class: `summary-row${row.attention ? ' attention' : ''}`, key: row.key },
		el('span', { class: 'summary-mark', 'aria-hidden': 'true', text: row.mark }),
		el('span', { class: 'summary-label', text: row.label }),
		el('span', { class: 'summary-value' }, row.value, row.byDefault ? defaultTag() : undefined),
		row.action,
		row.step === undefined ? undefined : el('button', {
			type: 'button', class: 'link small',
			'aria-label': `${t('summaryChange')}: ${row.label}`,
			onclick: () => go(STEPS.indexOf(row.step)),
		}, t('summaryChange')),
	)));
}

/**
 * The summary's account row. Without an account it signs in right here, so reaching the end without
 * one never means going back to the start.
 */
function accountRow() {
	const signedIn = state.account.state === 'signed-in';
	const waiting = state.account.state === 'waiting';
	return {
		key: 'account', mark: '👤', label: t('accountFact'),
		value: signedIn ? (state.account.email ?? t('accountSignedInShort')) : waiting ? t('accountWaiting') : t('accountNone'),
		action: signedIn || waiting ? undefined : el('button', { type: 'button', class: 'secondary small', onclick: () => void startAccountSignIn() }, t('summarySignIn')),
		step: signedIn ? 'welcome' : undefined,
	};
}

/** The summary's language row: only while the editor still has to change, or could not get its pack. */
function languageRow() {
	const name = STRINGS[language]?.language ?? language;
	if (state.languageOutcome === 'ready') {
		return { key: 'language', mark: '🌐', label: t('languageFact'), value: state.mode === 'first-run' ? name : `${name} · ${t('languageReady')}` };
	}
	if (state.languageOutcome === 'offline') {
		return { key: 'language', mark: '🌐', label: t('languageFact'), value: `${name} · ${t('languageOffline')}` };
	}
	return undefined;
}

/** "Help Improve PiCode": in plain sight, with what is and is never sent (ADR-045). */
function privacyPanel() {
	return el('div', { class: 'panel', key: 'privacy' },
		el('div', { class: 'panel-head' }, el('span', { class: 'panel-title', text: `📊 ${t('privacyTitle')}` })),
		toggleRow('privacy', t('privacyShare'), t('privacyShareWhy')),
	);
}

/** One question, three answers. */
function startPanel() {
	const starts = [
		{ kind: 'folder', title: t('startFolder'), why: t('startFolderWhy'), mark: '📂' },
		{ kind: 'clone', title: t('startClone'), why: t('startCloneWhy'), mark: '🐙' },
		{ kind: 'blank', title: t('startBlank'), why: t('startBlankWhy'), mark: '⚡' },
	];
	const cloning = state.startKind === 'clone';
	return el('div', { class: 'panel', key: 'start' },
		el('div', { class: 'panel-head' }, el('span', { class: 'panel-title', text: t('startTitle') })),
		el('div', { class: 'cards start-cards', role: 'radiogroup', 'aria-label': t('startTitle') }, starts.map(start => {
			const chosen = state.startKind === start.kind;
			return el('button', {
				type: 'button',
				key: start.kind,
				class: `card start-card${chosen ? ' chosen' : ''}`,
				role: 'radio',
				'aria-checked': chosen ? 'true' : 'false',
				onclick: () => chooseStart(start.kind),
			},
				el('span', { class: 'card-head' },
					el('span', { class: 'start-mark', 'aria-hidden': 'true', text: start.mark }),
					el('span', { class: 'card-title', text: start.title }),
				),
				el('span', { class: 'card-why', text: start.why }),
			);
		})),
		cloning ? el('div', { class: 'inline', key: 'clone' },
			el('input', {
				type: 'text', spellcheck: 'false', placeholder: 'https://github.com/user/repo',
				value: state.cloneUrl, 'aria-label': t('startClone'),
				oninput: event => { state.cloneUrl = event.target.value; },
				onkeydown: event => { if (event.key === 'Enter') { void cloneRepository(); } },
			}),
			el('button', { type: 'button', class: 'secondary', onclick: () => cloneRepository() }, t('clone')),
		) : undefined,
		el('p', { class: 'hint', key: 'start-hint', text: state.folder !== undefined ? `${t('folderChosen')} ${state.folder}` : cloning ? '' : t('startHint') }),
	);
}

async function chooseStart(kind) {
	if (kind === 'folder') {
		const answer = await window.picode.chooseFolder();
		if (answer?.path) {
			state.folder = answer.path;
			state.startKind = 'folder';
		}
	} else if (kind === 'clone') {
		state.startKind = 'clone';
	} else {
		state.folder = undefined;
		state.startKind = 'blank';
	}
	render();
}

async function cloneRepository() {
	const url = state.cloneUrl.trim();
	if (url.length === 0) {
		return;
	}
	await withBusy(t('cloning'), async () => {
		const answer = await window.picode.clone(url);
		if (answer?.ok === true && answer.path) {
			state.folder = answer.path;
		} else if (answer?.error && answer.error !== 'cancelled') {
			setNotice(answer.error, 'error');
		}
	});
	render();
}

/** Gentle's two preferences, read once from the profile the editor will use. */
async function loadGentle() {
	if (state.gentle !== undefined || state.gentleLoading) {
		return;
	}
	state.gentleLoading = true;
	try {
		const answer = await window.picode.command('gentle', {});
		if (answer?.data) {
			state.gentle = answer.data;
		}
	} catch {
		// The section simply does not show: the preferences stay what Gentle has on disk.
	} finally {
		state.gentleLoading = false;
		render();
	}
}

const CONTEXT_MODES = () => [
	{ value: 'project', title: t('contextProject'), why: t('contextProjectWhy'), mark: '📂', badge: t('contextRecommended') },
	{ value: 'file', title: t('contextFile'), why: t('contextFileWhy'), mark: '📄' },
	{ value: 'selection', title: t('contextSelection'), why: t('contextSelectionWhy'), mark: '🔒' },
];
const PERSONAS = () => [
	{ value: 'gentleman', title: t('personaGentleman'), why: t('personaGentlemanWhy'), mark: '🎩' },
	{ value: 'neutral', title: t('personaNeutral'), why: t('personaNeutralWhy'), mark: '🧭' },
];
const PERMISSIONS = () => [
	{ value: 'normal', title: t('permissionsNormal'), why: t('permissionsNormalWhy'), mark: '🛡️' },
	{ value: 'auto', title: t('permissionsAuto'), why: t('permissionsAutoWhy'), mark: '⚙️' },
	{ value: 'yolo', title: t('permissionsYolo'), why: t('permissionsYoloWhy'), mark: '🚀' },
	{ value: 'super-yolo', title: t('permissionsSuperYolo'), why: t('permissionsSuperYoloWhy'), mark: '⚡' },
];

/** How the agents work (Settings › Gentle AI) and what they remember (Settings › Memory), on one step. */
function gentleView() {
	void loadGentle();
	return [
		el('h2', { class: 'step-title', tabindex: '-1', text: t('gentleStepTitle') }),
		el('p', { class: 'lead', text: t('gentleLead') }),
		state.gentle === undefined ? undefined : el('div', { class: 'panel', key: 'gentle' },
			el('div', { class: 'panel-head' }, el('span', { class: 'panel-title', text: `✨ ${t('gentleTitle')}` })),
			el('p', { class: 'hint', text: t('gentleWhat') }),
			choiceGroup('persona', t('gentlePersonaTitle'), undefined, state.gentle.persona, PERSONAS(), value => chooseGentle('persona', value)),
			choiceGroup('permissions', t('gentlePermissionsTitle'), undefined, state.gentle.permissions, PERMISSIONS(), value => chooseGentle('permissions', value),
				state.gentle.permissionsBroken ? t('gentlePermissionsBroken') : undefined),
			el('label', { class: 'switch', key: 'switch-background' },
				el('span', { class: 'switch-text' },
					el('strong', { text: t('gentleBackground') }),
					el('span', { class: 'switch-why', text: t('gentleBackgroundWhy') }),
				),
				el('input', {
					type: 'checkbox', role: 'switch', checked: state.gentle.background === true,
					onchange: event => void chooseGentle('background', event.target.checked ? 'on' : 'off'),
				}),
			),
		),
		// Credit where it is due: Gentle AI and Engram come from Gentleman Programming.
		el('p', { class: 'credit', key: 'credit' },
			`💛 ${t('gentleCreditBy')} `,
			el('button', { type: 'button', class: 'link', onclick: () => void window.picode.openExternal('https://github.com/Gentleman-Programming') }, 'Gentleman Programming'),
			`. ${t('gentleCreditThanks')}`,
		),
	];
}

/* ------------------------------------------------------------------ *
 * The phone (Settings › Remote Mobile)
 * ------------------------------------------------------------------ */

/** How long the connection gets to be ready for away from home before the code is given anyway. */
const PHONE_WAIT_MS = 30_000;
let phoneTimer;
let phoneSince = 0;

function qrPicture(key, qr) {
	// Only our own encoder's path and size reach the markup.
	return el('div', { class: 'phone-qr', key, 'aria-hidden': 'true', html: `<svg viewBox="0 0 ${Number(qr.size)} ${Number(qr.size)}" shape-rendering="crispEdges"><path d="${escapeXml(qr.path)}"/></svg>` });
}

/** Drops the code and starts over: on leaving the step, on switching off or on, and on trying again. */
function forgetPhoneCode() {
	phoneSince = Date.now();
	Object.assign(state.phone, { code: undefined, paired: undefined, failed: false });
}

/** Follows the connection while the step is on screen, and stops by itself on leaving it. */
function followPhone() {
	if (phoneTimer !== undefined) { return; }
	phoneSince = Date.now();
	const look = async () => {
		if (STEPS[state.step] !== 'mobile') {
			phoneTimer = undefined;
			return;
		}
		await readPhone().catch(() => undefined);
		phoneTimer = setTimeout(look, 1000);
	};
	phoneTimer = setTimeout(look, 0);
}

async function readPhone() {
	const phone = state.phone;
	const answer = await window.picode.phone.state();
	if (answer?.ok !== true) { return; }
	phone.info = answer;
	// Phones paired before are only listed while the connection runs: they are not new ones.
	phone.known = answer.kind === 'running' ? phone.known ?? new Set(answer.phones.map(device => device.id)) : undefined;
	const added = phone.known === undefined ? undefined : answer.phones.find(device => !phone.known.has(device.id));
	if (added !== undefined) {
		phone.known.add(added.id);
		phone.code = undefined;
		phone.paired = added.name;
		coachReact('coachMobilePaired');
	}
	const waited = Date.now() - phoneSince > PHONE_WAIT_MS;
	if (state.extras.mobile !== true) {
		phoneSince = Date.now();
		phone.code = undefined;
	} else if (answer.kind === 'error' || (answer.kind !== 'running' && waited)) {
		phone.failed = true;
	} else if (answer.kind === 'running' && (!answer.preparing || waited) && phone.code === undefined && phone.paired === undefined && !phone.failed && !phone.asking) {
		await askPhoneCode();
	}
	render();
}

async function askPhoneCode() {
	const phone = state.phone;
	phone.asking = true;
	try {
		const answer = await window.picode.phone.pair();
		// Left or switched off while asking: that code is not shown to anybody.
		if (state.extras.mobile !== true || STEPS[state.step] !== 'mobile') { return; }
		phone.failed = answer?.ok !== true;
		phone.code = answer?.ok === true ? answer : undefined;
	} catch {
		phone.failed = true;
	} finally {
		phone.asking = false;
		render();
	}
}

/** The right-hand card: getting ready, the code, paired, expired or failed. */
function phonePairing() {
	const phone = state.phone;
	const again = label => el('button', { type: 'button', class: 'secondary compact', key: 'again', onclick: async () => {
		if (phone.failed) { await window.picode.phone.state(true).catch(() => undefined); }
		forgetPhoneCode();
		render();
	} }, label);
	if (phone.paired !== undefined) {
		return [el('p', { class: 'phone-done', key: 'paired', role: 'status', text: `✓ ${t('mobilePaired', phone.paired)}` }), again(t('mobileAnother'))];
	}
	if (phone.failed) {
		return [el('p', { class: 'hint', key: 'failed', role: 'status', text: t('mobileFailed') }), again(t('subRetry'))];
	}
	if (phone.code === undefined) {
		return [el('div', { class: 'phone-qr waiting', key: 'wait', 'aria-hidden': 'true' }), el('p', { class: 'hint', key: 'preparing', role: 'status', text: t('mobilePreparing') })];
	}
	const left = Math.ceil((phone.code.expiresAt - Date.now()) / 1000);
	if (left <= 0) {
		return [el('p', { class: 'hint', key: 'expired', role: 'status', text: t('mobileExpired') }), again(t('mobileAgain'))];
	}
	return [
		qrPicture(`code-${phone.code.code}`, phone.code.qr),
		el('p', { class: 'hint', key: 'scan', text: t('mobilePairWhy') }),
		el('p', { class: 'phone-code', key: 'typed' }, el('span', { text: t('mobileCode') }), el('strong', { text: `${phone.code.code.slice(0, 5)} ${phone.code.code.slice(5)}` })),
		el('p', { class: 'phone-left', key: 'left', text: `${t('mobileWaiting')} ${t('mobileExpires', `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`)}` }),
		phone.code.viaTunnel ? undefined : el('p', { class: 'hint', key: 'local', text: t('mobileLocalOnly') }),
	];
}

function mobileView() {
	followPhone();
	const app = state.phone.info?.app;
	return [
		el('h2', { class: 'step-title', tabindex: '-1', text: `📱 ${t('mobileTitle')}` }),
		el('p', { class: 'lead', text: t('mobileLead') }),
		el('div', { class: 'panel', key: 'phone' },
			toggleRow('mobile', t('mobileOn'), t('mobileOnWhy')),
			el('ul', { class: 'phone-points' }, t('mobilePoints').map((point, index) => el('li', {}, el('span', { 'aria-hidden': 'true', text: ['💬', '📂', '💻', '🔒'][index] }), el('span', { text: point })))),
		),
		state.extras.mobile ? el('div', { class: 'phone-grid', key: 'phone-grid' },
			el('div', { class: 'panel', key: 'app' },
				el('div', { class: 'panel-title', text: t('mobileApp') }),
				app ? qrPicture('app-qr', app) : undefined,
				el('p', { class: 'hint', text: t('mobileAppWhy') }),
			),
			el('div', { class: 'panel', key: 'pair' },
				el('div', { class: 'panel-title', text: t('mobilePair') }),
				phonePairing(),
			),
		) : undefined,
	];
}

/** What PiCode remembers across chats (Settings › Memory). */
function memoryView() {
	return [
		el('h2', { class: 'step-title', tabindex: '-1', text: `🧠 ${t('memoryTitle')}` }),
		el('p', { class: 'lead', text: t('memoryLead') }),
		el('div', { class: 'panel', key: 'memory' },
			toggleRow('memory', t('memoryOn'), t('memoryOnWhy')),
			state.extras.memory ? toggleRow('memoryConfirm', t('memoryConfirm'), t('memoryConfirmWhy')) : undefined,
		),
	];
}

/**
 * Everything a first run does not have to decide, in one place that starts closed. Its header says
 * what is in force, so nobody has to open it to know.
 */
function advancedBlock() {
	const titleOf = (list, value) => list.find(option => option.value === value)?.title;
	const parts = [
		`${t('extraMcp')}: ${state.extras.mcp ? t('on') : t('off')}`,
		state.extras.context === false ? `${t('contextTitle')}: ${t('off')}` : titleOf(CONTEXT_MODES(), state.contextMode),
	].filter(Boolean);
	return disclosure({
		key: 'advanced',
		title: `⚙️ ${t('advanced')}`,
		summary: parts.join(' · '),
		open: state.advancedOpen,
		toggle: () => { state.advancedOpen = !state.advancedOpen; render(); },
		body: [
			el('p', { class: 'hint', text: t('advancedLead') }),
			toggleRow('mcp', t('extraMcp'), t('extraMcpWhy')),
			state.voiceAvailable ? toggleRow('voice', t('extraVoice'), t('extraVoiceWhy')) : undefined,
			choiceGroup('context', t('contextTitle'), t('contextLead'), state.extras.context === false ? undefined : state.contextMode, CONTEXT_MODES(), value => chooseContextMode(value),
				state.extras.context === false ? t('contextOffNote') : undefined),
		],
	});
}

function toggleRow(key, title, why) {
	return el('label', { class: 'switch', key: `switch-${key}` },
		el('span', { class: 'switch-text' },
			el('strong', { text: title }),
			el('span', { class: 'switch-why', text: why }),
		),
		el('input', {
			type: 'checkbox',
			role: 'switch',
			checked: state.extras[key] === true,
			onchange: async event => {
				state.extras[key] = event.target.checked;
				if (key === 'mobile') { forgetPhoneCode(); }
				render();
				await withBusy('', async () => { await command('setExtras', { values: { [key]: state.extras[key] } }); });
			},
		}),
	);
}

/** One preference as a row of cards, radio semantics. */
function choiceGroup(key, title, lead, current, options, choose, note) {
	return el('div', { class: 'choice', key: `choice-${key}` },
		el('div', { class: 'choice-title', text: title }),
		lead ? el('p', { class: 'hint', text: lead }) : undefined,
		el('div', { class: 'modes', role: 'radiogroup', 'aria-label': title }, options.map(option => {
			const chosen = current === option.value;
			return el('button', {
				type: 'button',
				key: option.value,
				class: `mode${chosen ? ' chosen' : ''}`,
				role: 'radio',
				'aria-checked': chosen ? 'true' : 'false',
				onclick: () => choose(option.value),
			},
				el('span', { class: 'mode-head' },
					el('span', { class: 'mode-mark', 'aria-hidden': 'true', text: option.mark }),
					el('strong', { text: option.title }),
					option.badge ? el('span', { class: 'pill ok', text: option.badge }) : undefined,
				),
				el('span', { class: 'mode-why', text: option.why }),
			);
		})),
		note ? el('p', { class: 'hint', text: note }) : undefined,
	);
}

/**
 * Picks how much context travels, and makes sure the context is **on**: the product keeps two
 * settings (whether, and how much) and this step shows only the second, so a card must never look
 * chosen while nothing is attached.
 */
async function chooseContextMode(mode) {
	const wasOff = state.extras.context !== true;
	state.contextMode = mode;
	state.extras.context = true;
	render();
	await withBusy('', async () => {
		await command('setContextMode', { mode });
		if (wasOff) {
			await command('setExtras', { values: { context: true } });
		}
	});
}

async function chooseGentle(key, value) {
	state.gentle = { ...state.gentle, [key]: key === 'background' ? value === 'on' : value };
	render();
	await withBusy('', async () => {
		const answer = await command('setGentle', { key, value });
		if (answer?.data) {
			state.gentle = answer.data;
		}
	});
	render();
}

/* ------------------------------------------------------------------ *
 * Navigation
 * ------------------------------------------------------------------ */

function go(index) {
	if (state.sync.phase === 'busy' || state.sync.phase === 'ready') { return; }
	if (index < 0 || index >= STEPS.length) {
		return;
	}
	// Leaving the welcome of a first setup with part of it already set: say so once, and offer the
	// short way through what is left.
	if (state.mode === 'first-run' && state.step === 0 && index > 0 && !state.readyOffered && state.welcomeStage !== 'ready'
		&& STEPS.some((step, at) => at > 0 && at < STEPS.length - 1 && readyStep(step))) {
		state.readyOffered = true;
		setWelcomeStage('ready');
		return;
	}
	coach.arrival = coach.arrival ?? noticeArrival(state.step, index);
	// Back on the first step from elsewhere: the account, not the "already set" screen.
	if (index === 0 && state.welcomeStage === 'ready') { state.welcomeStage = 'account'; }
	if (STEPS[index] === 'packages') { switchAddons('package'); }
	if (STEPS[index] === 'extensions') { switchAddons('extension'); }
	if (STEPS[state.step] === 'mobile' && STEPS[index] !== 'mobile') {
		// The code is only for the screen that shows it, so it does not stay in the hidden step either.
		forgetPhoneCode();
		document.querySelector('.step[data-step="mobile"]')?.replaceChildren();
	}
	state.step = index;
	state.furthest = Math.max(state.furthest, index);
	state.visited.add(index);
	state.previewTheme = undefined;
	// An alert belongs to the screen that raised it.
	setNotice(undefined);
	render();
	// A greeting is for this arrival only; one the paint did not use is dropped, never said later.
	coach.arrival = undefined;
}

/** Records the setup and lets the editor open. */
async function finish(skipped) {
	await withBusy('', async () => {
		// Whoever reached the last step saw the usage-sharing switch, so the choice is recorded even
		// when left as it was; the editor then does not ask again. A skipped setup is asked there.
		// Never read: the switch shows our default, not their choice, so it must not replace it.
		if (skipped !== true && state.extrasRead === true) {
			await command('setExtras', { values: { privacy: state.extras.privacy === true } });
		}
		if (state.mode === 'first-run') {
			let limit;
			try {
				await Promise.race([languagePreparation, new Promise(resolve => { limit = setTimeout(resolve, 1500); })]);
			} finally {
				clearTimeout(limit);
			}
		}
		document.body.classList.add('leaving');
		const answer = await window.picode.finish({ skipped: skipped === true, folder: state.folder, pending: pendingSteps(), ...progressSteps() });
		if (answer?.ok === false) {
			document.body.classList.remove('leaving');
		}
	});
}

$('next').addEventListener('click', async () => {
	if (state.mode === 'first-run' && state.step === 0 && state.welcomeStage === 'account' && state.account.state !== 'signed-in') {
		setWelcomeStage('local');
		return;
	}
	if (state.step === STEPS.length - 1) {
		await finish(false);
		return;
	}
	go(stepFrom(state.step, 1));
});
$('back').addEventListener('click', () => {
	// Back from the first open step of the short way returns to the "already set" screen.
	const previous = stepFrom(state.step, -1);
	if (previous === 0 && state.readyOffered) {
		state.step = 0;
		setWelcomeStage('ready');
		return;
	}
	go(previous);
});
// Skip has one meaning everywhere: open the editor now, with whatever is already chosen.
$('skip').addEventListener('click', () => void finish(true));
$('close').addEventListener('click', () => void finish(true));
$('notice-close').addEventListener('click', () => setNotice(undefined));

/*
 * Escape closes the thing on top — the Import view, a notice — and nothing else. It used to skip the
 * whole setup, which is the last thing a key pressed to dismiss a menu should do.
 */
document.addEventListener('keydown', event => {
	if (event.key !== 'Escape' || event.defaultPrevented) {
		return;
	}
	if (!$('import-view').hidden && importView.embedded) {
		closeImportView();
		event.preventDefault();
	} else if (state.notice !== undefined) {
		setNotice(undefined);
		event.preventDefault();
	}
});

/* ------------------------------------------------------------------ *
 * Language
 * ------------------------------------------------------------------ */

function setLanguage(next) {
	language = next;
	paintLanguage();
	document.documentElement.lang = next;
	$('language').setAttribute('aria-label', t('languageFact'));
	render();
}

/** The country's flag for a language, as a small vector image: emoji flags are only letters on Windows. */
function flagOf(code) {
	return el('span', { class: 'flag', 'aria-hidden': 'true', html: window.PICODE_FLAGS?.[code] ?? '' });
}

function paintLanguage() {
	fill($('language'),
		flagOf(language),
		el('span', { class: 'lang-name', text: STRINGS[language]?.language ?? language }),
		el('span', { class: 'lang-caret', 'aria-hidden': 'true', text: '▾' }),
	);
	for (const item of document.querySelectorAll('#language-list [role="option"]')) {
		item.setAttribute('aria-selected', String(item.dataset.code === language));
	}
}

/**
 * One entry per table, each with its flag and named in its own language so it can be found by
 * someone who cannot read the page. A list of our own rather than a `select`: the browser's list
 * cannot hold a picture, and it opens upward here, where the footer is.
 */
function fillLanguages() {
	const button = $('language');
	const list = $('language-list');
	const codes = Object.keys(STRINGS).sort((a, b) => (a === 'en' ? -1 : b === 'en' ? 1 : STRINGS[a].language.localeCompare(STRINGS[b].language)));
	const close = refocus => {
		list.hidden = true;
		button.setAttribute('aria-expanded', 'false');
		if (refocus) {
			button.focus();
		}
	};
	const choose = code => {
		close(true);
		if (typeof code === 'string' && code !== language) {
			setLanguage(code);
			queueLanguagePreparation(code);
		}
	};
	fill(list, codes.map(code => el('li', {
		role: 'option',
		'data-code': code,
		tabindex: '-1',
		onclick: () => choose(code),
	}, flagOf(code), el('span', { class: 'lang-name', text: STRINGS[code].language }))));
	const options = () => [...list.querySelectorAll('[role="option"]')];
	button.addEventListener('click', () => {
		if (!list.hidden) {
			close(false);
			return;
		}
		list.hidden = false;
		button.setAttribute('aria-expanded', 'true');
		(list.querySelector(`[data-code="${language}"]`) ?? options()[0])?.focus();
	});
	list.addEventListener('keydown', event => {
		const all = options();
		const at = all.indexOf(document.activeElement);
		const move = index => {
			all[Math.max(0, Math.min(all.length - 1, index))]?.focus();
			event.preventDefault();
		};
		if (event.key === 'ArrowDown') {
			move(at + 1);
		} else if (event.key === 'ArrowUp') {
			move(at - 1);
		} else if (event.key === 'Home') {
			move(0);
		} else if (event.key === 'End') {
			move(all.length - 1);
		} else if (event.key === 'Enter' || event.key === ' ') {
			choose(document.activeElement?.dataset?.code);
			event.preventDefault();
		} else if (event.key === 'Escape') {
			close(true);
			event.preventDefault();
		} else if (event.key === 'Tab') {
			close(false);
		}
	});
	document.addEventListener('click', event => {
		if (!list.hidden && !$('lang').contains(event.target)) {
			close(false);
		}
	});
	paintLanguage();
}

/**
 * Gets the editor's own language ready in the background: the language pack is downloaded while
 * the steps go by, and the editor installs it at its first start. Silent when it cannot.
 */
async function prepareLanguage(code) {
	state.languageOutcome = undefined;
	try {
		const answer = await command('prepareLanguage', { language: code, label: STRINGS[code]?.language ?? code, firstRun: state.mode === 'first-run' });
		if (code === language) {
			state.languageOutcome = answer.data?.language;
			render();
		}
	} catch {
		// Nothing to say: the editor still opens.
	}
}

function queueLanguagePreparation(code) {
	languagePreparation = languagePreparation.then(() => code === language ? prepareLanguage(code) : undefined);
}

/* ------------------------------------------------------------------ *
 * Start
 * ------------------------------------------------------------------ */

async function main() {
	fillLanguages();
	setLanguage(initialLanguage());

	// The setup follows the editor's shared session: a sign-in or a sign-out there shows here at once.
	window.picode.account.onState(message => {
		const email = typeof message?.email === 'string' ? message.email : '';
		// Ignore the echo of our own state while waiting: repainting would drop the spinner mid-flow.
		if (state.account.state === 'waiting') {
			return;
		}
		const signedIn = email.length > 0;
		const already = state.account.state === 'signed-in';
		const picture = typeof message?.picture === 'string' && message.picture.length > 0 ? message.picture : undefined;
		if (signedIn === already && (state.account.email ?? '') === email && (signedIn ? state.account.picture === picture || picture === undefined : true)) {
			return;
		}
		state.account = signedIn
			? { state: 'signed-in', email, picture, plan: state.account.email === email ? state.account.plan : undefined, error: undefined }
			: { state: 'idle', email: undefined, error: undefined };
		render();
		if (signedIn) {
			setNotice(t('accountEditorSignedIn', email), 'info');
		}
	});
	try {
		const boot = await window.picode.bootstrap();
		const known = list => Array.isArray(list) ? list.filter(step => STEPS.includes(step)) : [];
		state.savedPending = known(boot?.pending);
		state.savedSeen = known(boot?.seen);
		state.savedKept = known(boot?.kept);
		state.savedAt = STEPS.includes(boot?.at) ? boot.at : undefined;
		state.syncAvailable = boot.syncAvailable === true;
		state.hasOwnContent = boot.hasOwnContent === true;
		// The computer's language, from the system itself: the browser here speaks the editor's.
		if (Array.isArray(boot.systemLanguages) && boot.systemLanguages.length > 0) {
			const detected = initialLanguage(boot.systemLanguages);
			if (detected !== language) {
				setLanguage(detected);
			}
		}
		state.mode = boot.mode ?? 'first-run';
		// The phone connection only exists on Windows, so far.
		if (boot.platform !== 'win32') { STEPS.splice(STEPS.indexOf('mobile'), 1); }
		document.body.dataset.mode = state.mode;
		state.version = boot.version ?? '';
		if (typeof boot.accountEmail === 'string' && boot.accountEmail.length > 0) {
			state.account = { state: 'signed-in', email: boot.accountEmail, picture: boot.accountPicture || undefined, error: undefined };
		}
		if (boot.snapshot) {
			adopt(boot.snapshot);
			if (!boot.snapshot.theme) {
				// Nothing chosen yet: PiCode Dark is the product default, so record it now, which keeps
				// the editor on the brand palette instead of an unset setting.
				await command('setTheme', { id: DEFAULT_THEME }).catch(() => undefined);
			}
			if (state.mode === 'first-run' && boot.snapshot.layout !== 'agent') {
				// A first setup recommends the new layout: recorded now, so skipping keeps it. The
				// other modes keep whatever the person has.
				await command('setLayout', { layout: 'agent' }).catch(() => undefined);
			}
			state.piChoice = boot.snapshot.runtime === 'external' ? 'external' : 'internal';
			state.piAdvancedOpen = state.piChoice === 'external';
			if (boot.snapshot.extras) {
				state.extras = { ...state.extras, ...boot.snapshot.extras };
				state.extrasRead = true;
			}
			state.voiceAvailable = boot.snapshot.voiceAvailable === true;
			if (typeof boot.snapshot.contextMode === 'string') {
				state.contextMode = boot.snapshot.contextMode;
			}
		}
		if (boot.stateError) {
			setNotice(boot.stateError, 'error');
		}
	} catch (error) {
		setNotice(`${t('errorTitle')}: ${messageOf(error)}`, 'error');
	}

	state.booted = true;
	// Whether steps hold something is known up front, so the rail and the reminder are right from
	// the first paint, not only after each step is opened.
	void loadInstructions();
	void loadAddons();
	void loadProviders();
	void loadGentle();
	const reopened = state.mode !== 'first-run' && state.mode !== 'import';
	if (reopened) {
		// What was seen last time still counts as seen: its colour and "default" come back with it.
		for (const step of state.savedSeen) { state.visited.add(STEPS.indexOf(step)); }
	}
	// Closed half way: start where it stopped. Finished: start from the top, like any reopened setup.
	const resume = reopened && state.savedAt !== undefined ? STEPS.indexOf(state.savedAt) : -1;
	if (resume > 0) {
		// Reopened where the last setup stopped: PiCode remembers it, like a person would.
		coach.arrival = arrivalLine('resume');
		state.backtracked.add(STEPS[resume]);
	}
	go(resume > 0 ? resume : 0);
	document.body.classList.remove('booting');
	queueLanguagePreparation(language);
	// Opened by the editor's Import command: that view is the whole window.
	if (state.mode === 'import') {
		void openImportView({ embedded: false });
	}
}

main();

// Never hidden for good: if the start fails before it shows the steps, show them anyway.
setTimeout(() => document.body.classList.remove('booting'), 20000);
