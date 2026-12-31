/*
 * The Import view: bring things from another pi, VS Code, Claude Code, Codex or Cursor, one item at a time.
 *
 * It is a layer of the setup window, not a window of its own. In the first-run wizard it opens
 * over the steps and "Done" goes back to them; when the editor opens the window just for this
 * (`import` mode) it is the only thing on screen and "Done" closes the window.
 *
 * Everything it knows comes from two host commands: `importScan` (what each source holds, item
 * by item) and `importApply` (the ids that were ticked). Nothing here reads a disk. This file
 * relies on the helpers `onboarding.js` defines (`t`, `el`, `$`, `command`), which are
 * available by the time anything here runs.
 */

'use strict';

/** Icon and wording of each category, in the order they are shown. */
const IMPORT_CATEGORIES = {
	instructions: { icon: '✨', title: 'impCatInstructions', hint: 'impHintInstructions' },
	packages: { icon: '📦', title: 'impCatPackages', hint: 'impHintPackages' },
	preferences: { icon: '⚙️', title: 'impCatPreferences', hint: 'impHintPreferences' },
	providers: { icon: '🔌', title: 'impCatProviders', hint: 'impHintProviders' },
	mcp: { icon: '🧰', title: 'impCatMcp', hint: 'impHintMcp' },
	skills: { icon: '🎯', title: 'impCatSkills', hint: 'impHintSkills' },
	agents: { icon: '🤖', title: 'impCatAgents', hint: 'impHintAgents' },
	commands: { icon: '⚡', title: 'impCatCommands', hint: 'impHintCommands' },
	memory: { icon: '🧠', title: 'impCatMemory', hint: 'impHintMemory' },
	sessions: { icon: '💬', title: 'impCatSessions', hint: 'impHintSessions' },
	logins: { icon: '🔑', title: 'impCatLogins', hint: 'impHintLogins' },
	themes: { icon: '🎨', title: 'impCatThemes', hint: 'impHintThemes' },
	extensions: { icon: '🧩', title: 'impCatExtensions', hint: 'impHintExtensions' },
	editorSettings: { icon: '🛠️', title: 'impCatEditorSettings', hint: 'impHintEditorSettings' },
	keybindings: { icon: '⌨️', title: 'impCatKeybindings', hint: 'impHintKeybindings' },
	snippets: { icon: '✂️', title: 'impCatSnippets', hint: 'impHintSnippets' },
};

/** The other agents, by the name each one goes by. */
const IMPORT_ASSISTANTS = { claude: 'Claude Code', codex: 'Codex', cursor: 'Cursor', hermes: 'Hermes', zed: 'Zed', opencode: 'OpenCode', gemini: 'Gemini CLI', windsurf: 'Windsurf', copilot: 'GitHub Copilot' };
/** Asked for from the first setup: whichever of the less common ones are on this computer. */
const IMPORT_OTHERS = 'others';
/** The programs with a logo of their own in `media/`; the rest show their initial. */
const IMPORT_LOGOS = new Set(['claude', 'codex', 'cursor', 'gemini', 'copilot']);

const importView = {
	/** `undefined` until the first scan answers. */
	catalog: undefined,
	/** The source card that is showing: `pi`, `vscode:<product>` or one of `IMPORT_ASSISTANTS`. */
	active: 'pi',
	/** Ticked ids per source key, then category: a Set of ids, or `true` for a bulk category. */
	picked: new Map(),
	/** The categories that are open. */
	open: new Set(),
	/** What each category's filter box holds. */
	filters: new Map(),
	busy: false,
	/** The outcome of the last import, while it is on screen. */
	result: undefined,
	/** Whether closing goes back to the wizard (true) or closes the window (false). */
	embedded: true,
	advanceOnDone: false,
	requested: undefined,
	returnFocus: undefined,
	scanGeneration: 0,
	/** The sources something was brought from, to mark them. */
	imported: new Set(),
	/** What was last drawn, so things only move in when they are new. */
	drawn: undefined,
	scanError: undefined,
};

function importSources() {
	const sources = [];
	if (importView.catalog) {
		if (importView.catalog.pi) {
			sources.push({ key: 'pi', source: 'pi', product: 'pi', name: t('impSourcePi'), catalog: importView.catalog.pi });
		}
		for (const entry of importView.catalog.vscode) {
			sources.push({ key: `vscode:${entry.product}`, source: 'vscode', product: entry.product, name: entry.name, catalog: entry });
		}
		if (importView.requested?.startsWith('vscode:') && !sources.some(source => source.key === importView.requested)) {
			const product = importView.requested.slice('vscode:'.length);
			sources.push({ key: importView.requested, source: 'vscode', product, name: product === 'vscodium' ? 'VSCodium' : 'VS Code', catalog: { found: false, categories: [] } });
		}
		// Only the programs on this computer, or the one that was asked for.
		for (const entry of importView.catalog.assistants.filter(entry => entry.found || entry.source === importView.requested)) {
			sources.push({ key: entry.source, source: entry.source, name: entry.name, catalog: entry });
		}
	}
	return sources;
}

function importActive() {
	return importSources().find(source => source.key === importView.active);
}

function importPickedFor(key) {
	if (!importView.picked.has(key)) {
		importView.picked.set(key, new Map());
	}
	return importView.picked.get(key);
}

/** How many things are ticked in one category (bulk counts as everything it holds). */
function importTicked(source, category) {
	const mine = importPickedFor(source.key).get(category.id);
	if (mine === true) {
		return category.count;
	}
	return mine instanceof Set ? mine.size : 0;
}

function importTotalTicked(source) {
	return source.catalog.categories.reduce((sum, category) => sum + importTicked(source, category), 0);
}

function importTotalFound(source) {
	return source.catalog.categories.reduce((sum, category) => sum + category.count, 0);
}

/** The ids as the host wants them: a list per category, `'all'` for a bulk one. */
function importChoiceFor(source) {
	const choice = {};
	for (const category of source.catalog.categories) {
		const mine = importPickedFor(source.key).get(category.id);
		if (mine === true) {
			choice[category.id] = category.bulk ? 'all' : category.items.map(item => item.id);
		} else if (mine instanceof Set && mine.size > 0) {
			choice[category.id] = [...mine];
		}
	}
	return choice;
}

function importSetAll(source, category, on) {
	const picked = importPickedFor(source.key);
	if (!on) {
		picked.delete(category.id);
	} else if (category.bulk) {
		picked.set(category.id, true);
	} else {
		picked.set(category.id, new Set(category.items.map(item => item.id)));
	}
}

function importToggleItem(source, category, id, on) {
	const picked = importPickedFor(source.key);
	const current = picked.get(category.id);
	const set = current instanceof Set ? current : new Set();
	if (on) {
		set.add(id);
	} else {
		set.delete(id);
	}
	if (set.size === 0) {
		picked.delete(category.id);
	} else {
		picked.set(category.id, set);
	}
}

/* ------------------------------------------------------------------ *
 * Opening and closing
 * ------------------------------------------------------------------ */

async function openImportView(options) {
	if (importView.busy) {
		return;
	}
	if ($('import-view').hidden) {
		importView.returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
	}
	importView.embedded = options?.embedded !== false;
	importView.advanceOnDone = options?.advanceOnDone === true;
	importView.requested = options?.source;
	importView.catalog = undefined;
	if (typeof importView.requested === 'string') {
		importView.active = importView.requested;
	}
	importView.result = undefined;
	$('import-view').hidden = false;
	document.body.classList.add('import-open');
	document.querySelector('.shell').inert = true;
	renderImportView();
	$('import-view').querySelector('.imp-heading h2')?.focus();
	await scanImport();
}

function closeImportView(done = false) {
	if (importView.busy) {
		return;
	}
	importView.scanGeneration++;
	if (importView.embedded) {
		$('import-view').hidden = true;
		document.body.classList.remove('import-open');
		document.querySelector('.shell').inert = false;
		if (done === true && importView.advanceOnDone) {
			go(1);
		} else {
			importView.returnFocus?.focus();
		}
		return;
	}
	void window.picode.finish({});
}

async function scanImport() {
	const generation = ++importView.scanGeneration;
	const requested = importView.requested;
	importView.scanError = undefined;
	try {
		// The host wraps every answer as `{ ok, data }`.
		const source = requested === 'pi' || requested in IMPORT_ASSISTANTS ? requested : requested?.startsWith('vscode:') ? 'vscode' : undefined;
		const product = source === 'vscode' ? requested.slice('vscode:'.length) : undefined;
		const answer = await command('importScan', source ? { source, ...(product ? { product } : {}) } : {});
		if (generation !== importView.scanGeneration || $('import-view').hidden) { return; }
		importView.catalog = { pi: (answer.data ?? answer).pi, vscode: (answer.data ?? answer).vscode ?? [], assistants: (answer.data ?? answer).assistants ?? [] };
		const sources = importSources();
		const withItems = sources.find(source => source.catalog.found && importTotalFound(source) > 0);
		if (!sources.some(source => source.key === importView.active) || (!importView.requested && importTotalFound(importActive()) === 0 && withItems)) {
			const others = importView.requested === IMPORT_OTHERS ? sources.find(source => source.source in IMPORT_ASSISTANTS && !['claude', 'codex', 'cursor'].includes(source.source)) : undefined;
			importView.active = (others ?? withItems ?? sources[0]).key;
		}
	} catch (error) {
		if (generation !== importView.scanGeneration || $('import-view').hidden) { return; }
		importView.scanError = error instanceof Error ? error.message : String(error);
	}
	const headingFocused = document.activeElement === $('import-view').querySelector('.imp-heading h2');
	renderImportView();
	if (headingFocused && !$('import-view').hidden) {
		$('import-view').querySelector('.imp-heading h2')?.focus();
	}
}

async function runImportView() {
	const source = importActive();
	if (!source || importView.busy) {
		return;
	}
	importView.busy = true;
	renderImportView();
	try {
		const answer = await command('importApply', {
			source: source.source,
			product: source.source === 'vscode' ? source.product : undefined,
			choice: importChoiceFor(source),
		});
		const outcome = answer.data ?? answer;
		importView.result = { source, categories: outcome.categories ?? [], queued: outcome.queuedExtensions ?? [] };
		importView.picked.delete(source.key);
		if ((outcome.categories ?? []).some(category => category.added > 0)) {
			importView.imported.add(source.key);
		}
	} catch (error) {
		importView.result = { source, error: error instanceof Error ? error.message : String(error), categories: [], queued: [] };
	}
	importView.busy = false;
	renderImportView();
	// What was brought across changes what there is left to bring.
	void scanImport();
}

/* ------------------------------------------------------------------ *
 * Rendering
 * ------------------------------------------------------------------ */

function renderImportView() {
	const root = $('import-view');
	if (root.hidden) {
		return;
	}
	const focused = root.contains(document.activeElement) && document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
	const focusPath = [];
	let current = focused;
	while (current && current !== root && current.parentElement) {
		focusPath.unshift(Array.prototype.indexOf.call(current.parentElement.children, current));
		current = current.parentElement;
	}
	const focusLabel = focused?.getAttribute('aria-label');
	const focusTag = focused?.tagName;
	// Ticking something draws the view again; each list stays where it was.
	const lists = ['.imp-sources', '.imp-main', '.imp-items'];
	const places = importView.drawn === importView.active ? lists.map(list => [...root.querySelectorAll(list)].map(node => [node.scrollTop, node.scrollLeft])) : [];
	root.replaceChildren(
		el('div', { class: 'imp-shell' },
			renderImportHeader(),
			importView.result ? renderImportResult() : renderImportBody(),
		),
	);
	lists.forEach((list, index) => root.querySelectorAll(list).forEach((node, at) => {
		[node.scrollTop, node.scrollLeft] = places[index]?.[at] ?? [0, 0];
	}));
	if (importView.busy) {
		for (const control of root.querySelectorAll('button, input, select, textarea')) {
			control.disabled = true;
		}
	}
	if (focused) {
		let replacement = root;
		for (const index of focusPath) {
			replacement = replacement?.children[index];
		}
		if (replacement instanceof HTMLElement && replacement.tagName === focusTag && replacement.getAttribute('aria-label') === focusLabel && !replacement.matches(':disabled')) {
			replacement.focus({ preventScroll: true });
		} else {
			root.querySelector('.imp-heading h2')?.focus({ preventScroll: true });
		}
	}
}

function renderImportHeader() {
	return el('header', { class: 'imp-header' },
		el('div', { class: 'imp-heading' },
			el('h2', { id: 'import-title', tabindex: '-1', text: t('impTitle') }),
			el('p', { class: 'imp-lead', text: t('impLead') }),
		),
		el('button', { class: 'imp-close', type: 'button', title: t('impClose'), 'aria-label': t('impClose'), disabled: importView.busy, text: '×', onclick: closeImportView }),
	);
}

function renderImportBody() {
	if (importView.scanError) {
		return el('div', { class: 'imp-empty' }, el('p', { text: `⚠️ ${t('impScanFailed')}` }), el('p', { class: 'imp-note', text: importView.scanError }), el('button', { class: 'imp-link', type: 'button', text: t('impRetry'), onclick: () => void scanImport() }));
	}
	if (!importView.catalog) {
		return el('div', { class: 'imp-body is-scanning', role: 'status', 'aria-label': t('impScanning') },
			el('div', { class: 'imp-sources', 'aria-hidden': 'true' }, [1, 2, 3, 4].map(() => el('span', { class: 'imp-ghost' }))),
			el('div', { class: 'imp-main' }, el('p', { class: 'imp-scanning', text: t('impScanning') }), [1, 2, 3].map(() => el('span', { class: 'imp-ghost is-tall', 'aria-hidden': 'true' }))),
		);
	}
	const source = importActive();
	return el('div', { class: 'imp-body', 'data-source': source?.source ?? '' },
		el('nav', { class: 'imp-sources', 'aria-label': t('impSources') }, importSources().map(renderImportSource)),
		el('section', { class: `imp-main${isNewOnScreen(source?.key) ? ' is-new' : ''}` }, source ? [renderImportRoute(source), renderImportCategories(source)] : null),
		renderImportFooter(source),
	);
}

/** Whether this is drawn for the first time: a tick redraws the view, and nothing should move then. */
function isNewOnScreen(key) {
	const isNew = importView.drawn !== key;
	importView.drawn = key;
	return isNew;
}

/** A program's logo, or its initial when there is none to show. */
function assistantLogo(id, name, className) {
	return IMPORT_LOGOS.has(id) ? el('img', { class: className, src: `media/source-${id}.svg`, alt: '' }) : el('span', { class: `${className} is-initial`, text: name[0] });
}

/** The tile with a source's logo, in its own color. */
function sourceTile(source) {
	const logo = source.source === 'pi'
		? el('img', { class: 'imp-source-logo is-light', src: 'media/source-pi.svg', alt: '' })
		: source.source === 'vscode'
			? el('img', { class: 'imp-source-logo', src: `media/source-${source.product === 'vscodium' ? 'vscodium' : 'vscode'}.svg`, alt: '' })
			: assistantLogo(source.source, source.name, 'imp-source-logo');
	return el('span', { class: 'imp-tile', 'data-source': source.source, 'aria-hidden': 'true' }, logo);
}

function renderImportSource(source) {
	const found = importTotalFound(source);
	const ticked = importTotalTicked(source);
	const active = source.key === importView.active;
	const imported = importView.imported.has(source.key);
	return el('button', {
		class: `imp-source${active ? ' is-active' : ''}${found === 0 ? ' is-empty' : ''}`,
		type: 'button',
		'data-source': source.source,
		'aria-pressed': String(active),
		onclick: () => { importView.active = source.key; importView.result = undefined; renderImportView(); },
	},
		sourceTile(source),
		el('span', { class: 'imp-source-text' },
			el('strong', { text: source.name }),
			found === 0 ? el('span', { text: imported ? t('impFinished') : t('impNothingHere') }) : null,
		),
		found === 0 ? (imported ? el('span', { class: 'imp-badge is-done', text: '✓', 'aria-hidden': 'true' }) : null) : el('span', { class: `imp-badge${ticked > 0 ? ' is-on' : ''}`, text: ticked > 0 ? `${ticked}/${found}` : String(found) }),
	);
}

/** Where things come from and where they go, with the way to tick them all. */
function renderImportRoute(source) {
	const total = importTotalFound(source);
	const all = total > 0 && importTotalTicked(source) >= total;
	return el('div', { class: 'imp-route', 'data-source': source.source },
		el('span', { class: 'imp-route-way', 'aria-hidden': 'true' },
			sourceTile(source),
			el('span', { class: 'imp-route-line' }),
			el('span', { class: 'imp-tile is-picode' }, el('img', { class: 'imp-source-logo', src: 'media/picode.svg', alt: '' })),
		),
		el('h3', { class: 'imp-route-name', text: source.name }),
		total > 0 ? el('button', { class: 'imp-all', type: 'button', text: all ? t('impClear') : t('impAll'), onclick: () => {
			for (const category of source.catalog.categories) {
				// Logins stay out of "select all": that one is always a deliberate tick.
				importSetAll(source, category, !all && !category.sensitive);
			}
			renderImportView();
		} }) : null,
	);
}

function renderImportCategories(source) {
	const categories = source.catalog.categories;
	if (categories.length === 0) {
		return el('div', { class: 'imp-empty' },
			el('p', { class: 'imp-empty-title', text: `🔎 ${source.catalog.found === false ? t('impNothingHere') : source.source === 'pi' ? t('impNoPi') : source.source === 'vscode' ? t('impNoVsCode') : t('impNoAssistant', source.name)}` }),
			el('button', { class: 'imp-link', type: 'button', text: t('impRescan'), onclick: () => void scanImport() }),
		);
	}
	return el('div', { class: 'imp-list' }, categories.map(category => renderImportCategory(source, category)));
}

function renderImportCategory(source, category) {
	const meta = IMPORT_CATEGORIES[category.id] ?? { icon: '📄', title: category.id, hint: '' };
	const ticked = importTicked(source, category);
	const state = ticked === 0 ? 'none' : ticked >= category.count ? 'all' : 'some';
	const expandable = !category.bulk && category.items.length > 0;
	const isOpen = expandable && importView.open.has(`${source.key}/${category.id}`);

	const master = el('input', { type: 'checkbox', class: 'imp-check', checked: state === 'all', 'aria-label': t(meta.title) });
	master.indeterminate = state === 'some';
	master.addEventListener('change', event => { importSetAll(source, category, event.target.checked); renderImportView(); });

	const head = el('div', { class: 'imp-cat-head' },
		master,
		el('button', {
			class: 'imp-cat-toggle', type: 'button', 'aria-expanded': String(isOpen),
			onclick: () => {
				if (!expandable) { importSetAll(source, category, state !== 'all'); renderImportView(); return; }
				const key = `${source.key}/${category.id}`;
				if (importView.open.has(key)) { importView.open.delete(key); } else { importView.open.add(key); }
				renderImportView();
			},
		},
			el('span', { class: 'imp-cat-icon', text: meta.icon, 'aria-hidden': 'true' }),
			el('span', { class: 'imp-cat-text' },
				el('strong', { text: t(meta.title) }),
				el('span', { text: t(meta.hint) }),
				expandable && !isOpen ? importPreview(category) : null,
			),
			el('span', { class: `imp-badge${state === 'none' ? '' : ' is-on'}`, text: category.bulk ? String(category.count) : `${ticked}/${category.count}` }),
			expandable ? el('span', { class: `imp-chevron${isOpen ? ' is-open' : ''}`, text: '›', 'aria-hidden': 'true' }) : null,
		),
	);
	return el('div', { 'data-category': category.id, class: `imp-cat${category.sensitive ? ' is-sensitive' : ''}${state === 'none' ? '' : ' is-picked'}` },
		head,
		category.sensitive && state !== 'none' ? el('p', { class: 'imp-warning', text: `🔒 ${t('impLoginsWarning')}` }) : null,
		isOpen ? renderImportItems(source, category) : null,
	);
}

/** The first names in a category, to know what it holds without opening it. */
function importPreview(category) {
	const names = category.items.slice(0, 3).map(item => el('span', { class: 'imp-chip', text: item.label }));
	return el('span', { class: 'imp-chips' }, names, category.items.length > 3 ? el('span', { class: 'imp-chip is-more', text: `+${category.items.length - 3}` }) : null);
}

function renderImportItems(source, category) {
	const filterKey = `${source.key}/${category.id}`;
	const query = (importView.filters.get(filterKey) ?? '').toLowerCase();
	const mine = importPickedFor(source.key).get(category.id);
	const items = category.items.filter(item => query === '' || item.label.toLowerCase().includes(query) || (item.description ?? '').toLowerCase().includes(query));
	const rows = items.slice(0, 200).map(item => {
		const box = el('input', { type: 'checkbox', class: 'imp-check', checked: mine instanceof Set && mine.has(item.id) });
		box.addEventListener('change', event => { importToggleItem(source, category, item.id, event.target.checked); renderImportView(); });
		return el('label', { class: 'imp-row' },
			box,
			item.icon ? el('img', { class: 'imp-row-icon', src: item.icon, alt: '' }) : null,
			item.description
				? el('span', { class: 'imp-row-text' }, el('span', { class: 'imp-row-label', text: item.label }), el('span', { class: 'imp-row-description', text: item.description }))
				: el('span', { class: 'imp-row-label', text: item.label }),
			item.secret ? el('span', { class: 'imp-pill', text: `🔑 ${t('impWithKey')}` }) : null,
			item.detail ? el('span', { class: 'imp-pill', text: item.detail }) : null,
		);
	});
	const search = category.items.length > 8
		? (() => {
			const input = el('input', { class: 'imp-search', type: 'search', placeholder: t('impSearch'), value: importView.filters.get(filterKey) ?? '' });
			input.addEventListener('input', event => {
				importView.filters.set(filterKey, event.target.value);
				renderImportView();
				const again = document.querySelector('.imp-search');
				if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
			});
			return input;
		})()
		: null;
	return el('div', { class: 'imp-items' },
		search,
		rows.length > 0 ? rows : el('p', { class: 'imp-none', text: t('impNoMatch') }),
		items.length > 200 ? el('p', { class: 'imp-none', text: t('impMore', items.length - 200) }) : null,
	);
}

function renderImportFooter(source) {
	const count = source ? importTotalTicked(source) : 0;
	return el('footer', { class: `imp-footer${count > 0 ? ' is-ready' : ''}` },
		el('span', { class: 'imp-count', text: count === 0 ? t('impNoneSelected') : t('impSelected', count) }),
		el('button', {
			class: 'primary', type: 'button', disabled: count === 0 || importView.busy,
			text: importView.busy ? t('impImporting') : t('impDo', count),
			onclick: () => void runImportView(),
		}),
	);
}

function renderImportResult() {
	const { result } = importView;
	const added = result.categories.reduce((sum, category) => sum + (category.added ?? 0), 0);
	const failed = result.categories.some(category => category.status === 'failed');
	const trouble = Boolean(result.error) || (failed && added === 0);
	return el('div', { class: `imp-result${isNewOnScreen(result) ? ' is-new' : ''}`, 'data-source': result.source.source },
		el('div', { class: 'imp-result-head' },
			el('span', { class: 'imp-route-way', 'aria-hidden': 'true' },
				sourceTile(result.source),
				el('span', { class: 'imp-route-line' }),
				el('span', { class: `imp-result-icon${trouble ? ' is-trouble' : ''}`, text: trouble ? '!' : '✓' }),
				el('span', { class: 'imp-route-line' }),
				el('span', { class: 'imp-tile is-picode' }, el('img', { class: 'imp-source-logo', src: 'media/picode.svg', alt: '' })),
			),
			el('h3', { text: trouble ? t('impFailed') : t('impFinished') }),
			el('p', { class: 'imp-lead', text: result.source.name }),
		),
		result.error ? el('p', { class: 'imp-lead', text: result.error }) : null,
		el('ul', { class: 'imp-result-list' }, result.categories.map(category => {
			const meta = IMPORT_CATEGORIES[category.category] ?? { icon: '📄', title: category.category };
			return el('li', { class: `is-${category.status}`, 'data-category': category.category },
				el('span', { class: 'imp-cat-icon', text: meta.icon, 'aria-hidden': 'true' }),
				el('strong', { text: t(meta.title) }),
				el('span', { class: 'imp-result-note', text: category.status === 'failed' ? t('impResultFailed') : category.skipped > 0 ? t('impKept', category.skipped) : category.added > 0 ? '' : t('impResultNothing') }),
				category.added > 0 ? el('span', { class: 'imp-badge is-done', text: `+${category.added}` }) : null,
			);
		})),
		result.queued.length > 0 ? el('p', { class: 'imp-note', text: `🧩 ${t('impQueued', result.queued.length)}` }) : null,
		el('div', { class: 'imp-result-actions' },
			el('button', { class: 'secondary', type: 'button', text: t('impMore2'), onclick: () => {
				if (importView.advanceOnDone) {
					closeImportView();
				} else {
					importView.result = undefined;
					renderImportView();
				}
			} }),
			el('button', { class: 'primary', type: 'button', text: t('impDone'), onclick: () => closeImportView(true) }),
		),
	);
}

/* The editor can ask for this view while the window is already open. */
window.picode.onShowImport?.(() => void openImportView({ embedded: document.body.dataset.mode !== 'import' }));
