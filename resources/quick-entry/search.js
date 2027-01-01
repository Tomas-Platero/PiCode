'use strict';

const bridge = window.picodeSearch;
const byId = id => document.getElementById(id);
const [box, query, filters, results, hints] = ['box', 'query', 'filters', 'results', 'hints'].map(byId);

let filter = 'all';
let shown = { revision: 0, query: '', filter: 'all', filters: [], entries: [] };
let rows = [];
let active = 0;
/** Enter was pressed before the results of what is written arrived. */
let openFirst = false;
let iconsUrl;

function element(tag, className, text) {
	const created = document.createElement(tag);
	created.className = className;
	if (text !== undefined) {
		created.textContent = text;
	}
	return created;
}

function icon(character) {
	const created = element('span', 'icon', character);
	created.setAttribute('aria-hidden', 'true');
	return created;
}

const fit = () => bridge.resize(box.offsetHeight);
const upToDate = () => shown.query === query.value && shown.filter === filter;

function search() {
	active = 0;
	openFirst = false;
	bridge.search(query.value, filter);
}

function setFilter(next) {
	filter = next;
	search();
	query.focus();
}

function select(index) {
	rows[active]?.setAttribute('aria-selected', 'false');
	active = index;
	rows[active]?.setAttribute('aria-selected', 'true');
	rows[active]?.scrollIntoView({ block: 'nearest' });
	query.setAttribute('aria-activedescendant', rows[active]?.id ?? '');
}

function open(index) {
	if (shown.entries[index]) {
		bridge.open(shown.revision, index);
	}
}

/** The label with what was typed marked in it. */
function label(text) {
	const created = element('span', 'label');
	const typed = shown.query.trim().toLowerCase();
	const at = typed ? text.toLowerCase().indexOf(typed) : -1;
	if (at < 0) {
		created.textContent = text;
	} else {
		created.append(text.slice(0, at), element('mark', '', text.slice(at, at + typed.length)), text.slice(at + typed.length));
	}
	return created;
}

function draw() {
	filters.replaceChildren(...shown.filters.map(item => {
		const button = element('button', '');
		button.type = 'button';
		button.tabIndex = -1;
		button.setAttribute('role', 'tab');
		button.setAttribute('aria-selected', String(item.id === shown.filter));
		button.append(icon(item.icon), element('span', '', item.label));
		if (item.count !== undefined) {
			button.append(element('span', 'count', String(item.count)));
		}
		button.addEventListener('click', () => setFilter(item.id));
		return button;
	}));
	const list = [];
	let section;
	rows = shown.entries.map((entry, index) => {
		if (entry.section !== section) {
			section = entry.section;
			list.push(element('div', 'section', section));
		}
		const row = element('div', 'row');
		row.id = `row-${index}`;
		row.setAttribute('role', 'option');
		row.append(icon(entry.icon), label(entry.label));
		if (entry.open) {
			row.append(element('span', 'tab'));
		}
		if (entry.detail) {
			row.append(element('span', 'detail', entry.detail));
		}
		row.addEventListener('mousemove', () => {
			if (active !== index) {
				select(index);
			}
		});
		row.addEventListener('click', () => open(index));
		list.push(row);
		return row;
	});
	if (shown.empty) {
		list.push(element('div', 'empty', shown.empty));
	}
	results.replaceChildren(...list);
	select(Math.min(active, Math.max(0, rows.length - 1)));
	fit();
}

bridge.onResults(next => {
	shown = next;
	draw();
	if (openFirst && upToDate() && shown.entries.length > 0) {
		openFirst = false;
		open(active);
	}
});

bridge.onShow(({ words, icons, language, background, foreground }) => {
	document.documentElement.lang = language;
	document.documentElement.style.setProperty('--bg', background);
	if (foreground) {
		document.documentElement.style.setProperty('--fg', foreground);
	}
	if (icons && icons !== iconsUrl) {
		iconsUrl = icons;
		new FontFace('codicon', `url("${icons}")`).load().then(font => document.fonts.add(font), () => { });
	}
	query.placeholder = words.placeholder;
	query.setAttribute('aria-label', words.placeholder);
	hints.replaceChildren(...[[words.filter, 'Tab'], [words.move, '↑ ↓'], [words.open, '↵'], [words.close, 'Esc']].map(([text, key]) => {
		const hint = element('span', '', `${text} `);
		hint.append(element('kbd', '', key));
		return hint;
	}));
	query.value = '';
	filter = 'all';
	query.focus();
	fit();
	search();
});

query.addEventListener('input', search);
document.addEventListener('keydown', event => {
	if (event.isComposing) {
		return;
	}
	const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
	if (event.key === 'Escape') {
		bridge.close();
	} else if (event.key === 'Enter') {
		if (upToDate() && shown.entries.length > 0) {
			open(active);
		} else {
			openFirst = true;
		}
	} else if (event.key === 'Tab' && shown.filters.length > 0) {
		const at = shown.filters.findIndex(item => item.id === filter);
		const count = shown.filters.length;
		setFilter(shown.filters[(at + (event.shiftKey ? count - 1 : 1)) % count].id);
	} else if (step && rows.length > 0) {
		select((active + step + rows.length) % rows.length);
	} else {
		return;
	}
	event.preventDefault();
});

bridge.ready();
