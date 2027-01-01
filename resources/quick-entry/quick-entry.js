'use strict';

const bridge = window.quickEntry;
const byId = id => document.getElementById(id);
const [box, text, error, project, quiet, send] = ['box', 'text', 'error', 'project', 'quiet', 'send'].map(byId);

let sending = false;

/** The window is as tall as what is written, up to the limit the styles set. */
function fit() {
	text.style.height = 'auto';
	text.style.height = `${text.scrollHeight}px`;
	text.style.overflowY = text.scrollHeight > 300 ? 'auto' : 'hidden';
	send.disabled = quiet.disabled = sending || text.value.trim() === '';
	bridge.resize(box.offsetHeight);
}

function group(label, names, first) {
	const element = document.createElement('optgroup');
	element.label = label;
	names.forEach((name, index) => element.append(new Option(name, String(first + index))));
	return element;
}

bridge.onShow(state => {
	const { words, projects, openCount } = state;
	document.documentElement.lang = state.language;
	document.documentElement.style.setProperty('--bg', state.background);
	if (state.foreground) {
		document.documentElement.style.setProperty('--fg', state.foreground);
	}
	text.placeholder = words.placeholder;
	text.setAttribute('aria-label', words.placeholder);
	project.setAttribute('aria-label', words.project);
	quiet.firstElementChild.textContent = words.sendQuietly;
	send.firstElementChild.textContent = words.send;
	error.textContent = words.failed;
	error.hidden = true;
	project.replaceChildren(group(words.open, projects.slice(0, openCount), 0));
	if (projects.length > openCount) {
		project.append(group(words.recent, projects.slice(openCount), openCount));
	}
	project.value = '0';
	text.focus();
	fit();
});

async function submit(open) {
	if (sending || text.value.trim() === '') {
		return;
	}
	sending = true;
	error.hidden = true;
	fit();
	const sent = await bridge.send(text.value, Number(project.value), open).catch(() => false);
	sending = false;
	if (sent) {
		text.value = '';
	}
	error.hidden = sent;
	fit();
}

text.addEventListener('input', fit);
text.addEventListener('keydown', event => {
	if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
		event.preventDefault();
		void submit(!event.ctrlKey);
	}
});
document.addEventListener('keydown', event => {
	if (event.key === 'Escape' && !event.isComposing) {
		bridge.close();
	}
});
send.addEventListener('click', () => submit(true));
quiet.addEventListener('click', () => submit(false));

bridge.ready();
