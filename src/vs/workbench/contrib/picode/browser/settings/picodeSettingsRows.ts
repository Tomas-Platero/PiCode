/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import '../../../chat/browser/aiCustomization/media/picodeSettings.css';
import * as DOM from '../../../../../base/browser/dom.js';
import { renderIcon } from '../../../../../base/browser/ui/iconLabel/iconLabels.js';
import { Codicon } from '../../../../../base/common/codicons.js';
import { Disposable, IDisposable } from '../../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../../base/common/themables.js';
import { localize } from '../../../../../nls.js';
import { ICommandService } from '../../../../../platform/commands/common/commands.js';
import { ConfigurationTarget, IConfigurationService } from '../../../../../platform/configuration/common/configuration.js';

const $ = DOM.$;

export interface IPicodeSettingRow {
	readonly name: string;
	readonly description?: string;
	readonly icon?: ThemeIcon;
	/** Extra words the search box finds this row by. */
	readonly keywords?: string;
	/** Painted in the error color: a row that turns something big off. */
	readonly danger?: boolean;
}

export interface IPicodeSettingChoice<T> {
	readonly value: T;
	readonly label: string;
	/** One line under the option, where the options are shown as cards. */
	readonly description?: string;
	readonly icon?: ThemeIcon;
}

interface IBoundRow<T> extends IPicodeSettingRow {
	/** The setting this row reads and writes, in the user's settings. */
	readonly key: string;
	/** A change that only applies after a restart shows the restart bar. */
	readonly needsRestart?: boolean;
	/** Maps the stored value to what the control shows (and back), when they differ. */
	readonly read?: (stored: unknown) => T;
	readonly write?: (shown: T) => unknown;
}

export interface IPicodeSwitchRow extends IBoundRow<boolean> { }
export interface IPicodeChoiceRow<T extends string | number> extends IBoundRow<T> {
	readonly choices: readonly IPicodeSettingChoice<T>[];
}
export interface IPicodeNumberRow extends IBoundRow<number> {
	readonly min?: number;
	readonly max?: number;
	readonly step?: number;
}
export interface IPicodeTextRow extends IBoundRow<string> {
	readonly placeholder?: string;
}

/** A row that shows its value and opens a side panel to change it. */
export interface IPicodeValueRow extends IPicodeSettingRow {
	/** Names the panel, so a command or a link can open it (`openPanel`). */
	readonly id: string;
	/** What the row says on the right; read again whenever one of `watchKeys` changes. */
	readonly value: () => string;
	readonly watchKeys?: readonly string[];
	/** Builds what the panel holds, with the page's own row builders. */
	readonly build: () => void;
	/** Runs every time the panel opens, for what may have changed meanwhile. */
	readonly onOpen?: () => void;
}

interface IPanelView {
	readonly title: string;
	readonly row: HTMLElement;
	readonly element: HTMLElement;
	readonly saved: HTMLElement;
	readonly onOpen?: () => void;
}

/** Every row of a page: what its name says and what it searches by. */
export function picodeSettingRowSearchText(row: IPicodeSettingRow): string {
	return [row.name, row.description ?? '', row.keywords ?? ''].join(' ');
}

/**
 * Builds a Settings page out of rows: the name and a line of help on the left, the control on
 * the right. Rows bound to a setting read it, write it to the user's settings and repaint when
 * it changes anywhere else (the JSON file, another window, a command).
 */
export class PicodeSettingsPage extends Disposable {

	readonly element: HTMLElement;
	private readonly inner: HTMLElement;
	private body: HTMLElement;
	private readonly refreshers = new Map<string, Array<() => void>>();
	private restartBar: HTMLElement | undefined;
	/** Where groups go: the page, or a panel while its content is being built. */
	private host: HTMLElement;
	private compact = false;
	private building: IPanelView | undefined;
	private panel: { readonly element: HTMLElement; readonly title: HTMLElement; readonly views: Map<string, IPanelView> } | undefined;
	private openView: string | undefined;

	constructor(
		private readonly container: HTMLElement,
		title: string,
		lead: string | undefined,
		@IConfigurationService private readonly configurationService: IConfigurationService,
		@ICommandService private readonly commandService: ICommandService,
	) {
		super();
		this.element = DOM.append(container, $('.picode-set-page'));
		this.inner = this.host = DOM.append(this.element, $('.picode-set-page-inner'));
		DOM.append(this.inner, $('h2.picode-set-title')).textContent = title;
		if (lead) {
			DOM.append(this.inner, $('p.picode-set-lead')).textContent = lead;
		}
		this.body = DOM.append(this.inner, $('.picode-set-group'));

		this._register(this.configurationService.onDidChangeConfiguration(e => {
			for (const [key, refresh] of this.refreshers) {
				if (e.affectsConfiguration(key)) {
					refresh.forEach(fn => fn());
				}
			}
		}));
		this._register({ dispose: () => this.element.remove() });
	}

	/** Starts a new block of rows under a heading. */
	group(title: string): void {
		DOM.append(this.host, $('h3.picode-set-group-title')).textContent = title;
		this.body = DOM.append(this.host, $('.picode-set-group'));
	}

	/**
	 * Short rows inside cards: a row shows its name and its value, and the explanation waits in the
	 * side panel or, for a switch, on hover. For pages with many settings.
	 */
	useCards(): void {
		this.compact = true;
		this.element.classList.add('cards');
	}

	/** A row that shows its current value and opens a side panel to change it. Returns a function that repaints the value. */
	valueRow(row: IPicodeValueRow): () => void {
		const el = this.buttonLikeRow(row, Codicon.chevronRight, () => this.togglePanel(row.id));
		el.setAttribute('aria-haspopup', 'dialog');
		el.setAttribute('aria-expanded', 'false');
		const value = el.querySelector<HTMLElement>('.picode-set-row-value')!;
		const paint = () => { value.textContent = value.title = row.value(); };
		paint();
		for (const key of row.watchKeys ?? []) {
			this.watch(key, paint);
		}
		this.buildPanel(row, el);
		return paint;
	}

	/** A row that leads to another page; `setValue` fills in what it says on the right. */
	linkRow(row: IPicodeSettingRow, open: () => unknown): { setValue(value: string): void } {
		const el = this.buttonLikeRow(row, Codicon.arrowRight, open);
		const value = el.querySelector<HTMLElement>('.picode-set-row-value')!;
		return { setValue: text => { value.textContent = value.title = text; } };
	}

	private buttonLikeRow(row: IPicodeSettingRow, chevron: ThemeIcon, run: () => unknown): HTMLElement {
		const el = DOM.append(this.body, $('button.picode-set-row.picode-set-value-row')) as HTMLButtonElement;
		el.type = 'button';
		el.dataset.picodeSettingRow = [row.keywords ?? '', row.description ?? ''].join(' ');
		const name = DOM.append(el, $('.picode-set-row-name'));
		if (row.icon) {
			name.appendChild(renderIcon(row.icon));
		}
		DOM.append(name, $('span')).textContent = row.name;
		DOM.append(el, $('span.picode-set-row-value'));
		const arrow = renderIcon(chevron);
		arrow.classList.add('picode-set-row-chevron');
		arrow.setAttribute('aria-hidden', 'true');
		el.appendChild(arrow);
		this._register(DOM.addDisposableListener(el, DOM.EventType.CLICK, () => run()));
		return el;
	}

	/** The panel's content is built with the page and kept, so the search finds the settings inside it. */
	private buildPanel(row: IPicodeValueRow, rowElement: HTMLElement): void {
		const panel = this.panel ??= this.createPanel();
		const element = DOM.append(panel.element, $('.picode-set-panel-view'));
		element.hidden = true;
		if (row.description) {
			DOM.append(element, $('p.picode-set-panel-lead')).textContent = row.description;
		}
		const content = DOM.append(element, $('.picode-set-panel-content'));
		const saved = DOM.append(element, $('.picode-set-saved.picode-set-panel-saved'));
		saved.setAttribute('aria-hidden', 'true');
		saved.appendChild(renderIcon(Codicon.check));
		DOM.append(saved, $('span')).textContent = localize('picodeSettingsSaved', "Saved");
		const view: IPanelView = { title: row.name, row: rowElement, element, saved, onOpen: row.onOpen };
		panel.views.set(row.id, view);

		const outer = { host: this.host, body: this.body };
		this.host = content;
		this.body = DOM.append(content, $('.picode-set-group'));
		this.building = view;
		try {
			row.build();
		} finally {
			this.host = outer.host;
			this.body = outer.body;
			this.building = undefined;
		}
	}

	private createPanel(): NonNullable<PicodeSettingsPage['panel']> {
		this.container.classList.add('picode-set-panel-host');
		const element = DOM.append(this.container, $('aside.picode-set-panel'));
		const head = DOM.append(element, $('.picode-set-panel-head'));
		// Not a real h2: the page's mascot goes to the first one it finds.
		const title = DOM.append(head, $('.picode-set-panel-title'));
		title.setAttribute('role', 'heading');
		title.setAttribute('aria-level', '3');
		const close = DOM.append(head, $('button.picode-set-panel-close')) as HTMLButtonElement;
		close.type = 'button';
		close.title = localize('picodeSettingsPanelClose', "Close");
		close.setAttribute('aria-label', close.title);
		close.appendChild(renderIcon(Codicon.close));
		this._register(DOM.addDisposableListener(close, DOM.EventType.CLICK, () => this.closePanel()));
		// Escape closes the panel first and the window on the next press, wherever the focus is inside it.
		const scope = this.container.closest<HTMLElement>('.ai-customization-management-editor') ?? this.container;
		this._register(DOM.addDisposableListener(scope, DOM.EventType.KEY_DOWN, e => {
			if (e.key === 'Escape' && this.openView !== undefined && !e.defaultPrevented) {
				e.preventDefault();
				e.stopPropagation();
				this.closePanel();
			}
		}));
		this._register({
			dispose: () => {
				element.remove();
				this.container.classList.remove('picode-set-panel-host', 'panel-open');
			}
		});
		return { element, title, views: new Map() };
	}

	private togglePanel(id: string): void {
		if (this.openView === id) {
			this.closePanel();
		} else {
			this.openPanel(id);
		}
	}

	/** Opens the side panel of a row. Does nothing when the page has no such panel. */
	openPanel(id: string, focus = true): void {
		const view = this.panel?.views.get(id);
		if (!this.panel || !view) {
			return;
		}
		if (this.openView !== undefined && this.openView !== id) {
			this.hideView(this.openView);
		}
		this.openView = id;
		this.panel.title.textContent = view.title;
		this.panel.element.setAttribute('aria-label', view.title);
		view.element.hidden = false;
		view.row.classList.add('selected');
		view.row.setAttribute('aria-expanded', 'true');
		this.panel.element.scrollTop = 0;
		this.container.classList.add('panel-open');
		view.onOpen?.();
		view.row.scrollIntoView({ block: 'nearest' });
		if (focus) {
			// A place to write takes the focus; otherwise the panel's first button, its close.
			const target = view.element.querySelector<HTMLElement>('textarea:not(:disabled)') ?? this.panel.element.querySelector<HTMLElement>('.picode-set-panel-close');
			target?.focus({ preventScroll: true });
		}
	}

	/** Closes the side panel; the focus goes back to its row unless the page is being left. */
	closePanel(restoreFocus = true): void {
		const id = this.openView;
		if (id === undefined) {
			return;
		}
		const row = this.panel?.views.get(id)?.row;
		this.hideView(id);
		this.openView = undefined;
		this.container.classList.remove('panel-open');
		if (restoreFocus) {
			row?.focus({ preventScroll: true });
		}
	}

	/** Makes a row found by the search visible: one inside a panel opens it. */
	revealRow(row: HTMLElement): void {
		for (const [id, view] of this.panel?.views ?? []) {
			if (view.element.contains(row)) {
				this.openPanel(id, false);
				return;
			}
		}
	}

	private hideView(id: string): void {
		const view = this.panel?.views.get(id);
		if (view) {
			view.element.hidden = true;
			view.row.classList.remove('selected');
			view.row.setAttribute('aria-expanded', 'false');
		}
	}

	/**
	 * One option per card, each with its line of explanation: for a panel that sets one thing.
	 * Returns the group, so an option can be locked (`lockChoice`), and a function that repaints it.
	 */
	choiceCards<T extends string | number>(label: string, choices: readonly IPicodeSettingChoice<T>[], get: () => T, set: (value: T, saved: HTMLElement) => void, watchKeys: readonly string[]): { readonly control: HTMLElement; readonly paint: () => void } {
		const control = DOM.append(this.body, $('.picode-set-choices'));
		control.setAttribute('role', 'radiogroup');
		control.setAttribute('aria-label', label);
		const saved = this.building?.saved ?? this.savedMark(control);
		const buttons = choices.map(choice => {
			const button = DOM.append(control, $('button.picode-set-choice')) as HTMLButtonElement;
			button.type = 'button';
			button.setAttribute('role', 'radio');
			button.dataset.value = String(choice.value);
			DOM.append(button, $('span.picode-set-choice-dot'));
			const text = DOM.append(button, $('span.picode-set-choice-text'));
			DOM.append(text, $('span.picode-set-choice-name')).textContent = choice.label;
			if (choice.description) {
				DOM.append(text, $('span.picode-set-row-desc')).textContent = choice.description;
			}
			this._register(DOM.addDisposableListener(button, DOM.EventType.CLICK, () => {
				set(choice.value, saved);
				paint(choice.value);
			}));
			return button;
		});
		const paint = (value: T = get()) => {
			const index = choices.findIndex(c => c.value === value);
			buttons.forEach((button, i) => {
				button.setAttribute('aria-checked', String(i === index));
				button.tabIndex = i === Math.max(index, 0) ? 0 : -1;
			});
		};
		// The arrows move along the options; Enter or Space chooses, so passing over one never sets it.
		this._register(DOM.addDisposableListener(control, DOM.EventType.KEY_DOWN, e => {
			const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
			const enabled = buttons.filter(button => !button.disabled);
			const at = enabled.indexOf(DOM.getActiveElement() as HTMLButtonElement);
			if (step !== 0 && at >= 0) {
				enabled[(at + step + enabled.length) % enabled.length].focus();
				e.preventDefault();
			}
		}));
		paint();
		for (const key of watchKeys) {
			this.watch(key, () => paint());
		}
		return { control, paint: () => paint() };
	}

	/** A setting with a fixed list of options: its row shows the chosen one and its panel lists them all. */
	choiceRow<T extends string | number>(row: IPicodeChoiceRow<T>): void {
		this.valueRow({
			...row,
			id: row.key,
			value: () => row.choices.find(choice => choice.value === this.read(row))?.label ?? localize('picodeUsageAlertsOther', "Other"),
			watchKeys: [row.key],
			build: () => { this.choiceCards(row.name, row.choices, () => this.read(row), (value, saved) => this.save(row, value, saved), [row.key]); },
		});
	}

	/** Builds rows inside `parent`, for a list that is painted again when it changes. */
	within(parent: HTMLElement, build: () => void): void {
		const body = this.body;
		this.body = parent;
		try {
			build();
		} finally {
			this.body = body;
		}
	}

	/** Ties something to the life of the page. */
	track(disposable: IDisposable): void {
		this._register(disposable);
	}

	/** A free block in the current group, for content that is not a row (a list, a result). */
	block(className: string): HTMLElement {
		return DOM.append(this.body, $(`.${className}`));
	}

	/** A row with a control the caller builds; returns the control cell. */
	row(row: IPicodeSettingRow): HTMLElement {
		const el = DOM.append(this.body, $('.picode-set-row'));
		// On a page of cards the explanation shows on hover, and the search still finds it.
		const brief = this.compact && !this.building;
		el.dataset.picodeSettingRow = [row.keywords ?? '', brief ? row.description ?? '' : ''].join(' ').trim();
		if (brief && row.description) {
			el.title = row.description;
		}
		el.classList.toggle('danger', !!row.danger);
		const text = DOM.append(el, $('.picode-set-row-text'));
		const name = DOM.append(text, $('.picode-set-row-name'));
		if (row.icon) {
			name.appendChild(renderIcon(row.icon));
		}
		DOM.append(name, $('span')).textContent = row.name;
		if (row.description && !brief) {
			DOM.append(text, $('.picode-set-row-desc')).textContent = row.description;
		}
		return DOM.append(el, $('.picode-set-row-control'));
	}

	/** A row that only reports something: a short tag on the right. */
	infoRow(row: IPicodeSettingRow, tag: string, tone?: 'ok' | 'warn'): HTMLElement {
		const control = this.row(row);
		const el = DOM.append(control, $('span.picode-set-tag'));
		el.textContent = tag;
		if (tone) {
			el.classList.add(tone);
		}
		return el;
	}

	buttonRow(row: IPicodeSettingRow, label: string, run: () => unknown, options?: { primary?: boolean; icon?: ThemeIcon }): HTMLButtonElement {
		const control = this.row(row);
		return this.button(control, label, run, options);
	}

	button(parent: HTMLElement, label: string, run: () => unknown, options?: { primary?: boolean; icon?: ThemeIcon }): HTMLButtonElement {
		const button = DOM.append(parent, $('button.picode-set-button')) as HTMLButtonElement;
		button.type = 'button';
		button.classList.toggle('primary', !!options?.primary);
		if (options?.icon) {
			button.appendChild(renderIcon(options.icon));
		}
		DOM.append(button, $('span')).textContent = label;
		this._register(DOM.addDisposableListener(button, DOM.EventType.CLICK, () => run()));
		return button;
	}

	switchRow(row: IPicodeSwitchRow): void {
		this.customSwitchRow(row, () => this.read(row) === true, (on, saved) => this.save(row, on, saved), [row.key]);
	}

	/** A switch whose value is not one setting on its own: `get` reads it, `set` applies it. */
	customSwitchRow(row: IPicodeSettingRow, get: () => boolean, set: (on: boolean, saved: HTMLElement) => void, watchKeys: readonly string[]): () => void {
		const control = this.row(row);
		const saved = this.savedMark(control);
		const input = DOM.append(control, $('input.picode-set-switch')) as HTMLInputElement;
		input.type = 'checkbox';
		input.setAttribute('role', 'switch');
		input.setAttribute('aria-label', row.name);
		if (this.compact) {
			// The explanation is only on hover, so the switch carries it for screen readers, and the
			// whole row turns it on and off.
			if (row.description && !this.building) {
				input.setAttribute('aria-description', row.description);
			}
			const el = control.parentElement!;
			el.classList.add('switch');
			this._register(DOM.addDisposableListener(el, DOM.EventType.CLICK, e => {
				if (e.target !== input && !input.disabled) {
					input.click();
				}
			}));
		}
		const paint = () => { input.checked = get(); };
		paint();
		for (const key of watchKeys) {
			this.watch(key, paint);
		}
		this._register(DOM.addDisposableListener(input, DOM.EventType.CHANGE, () => set(input.checked, saved)));
		return paint;
	}

	/** Returns the control, so a page can lock an option it finds unavailable (`lockChoice`). */
	segmentedRow<T extends string | number>(row: IPicodeChoiceRow<T>): HTMLElement {
		this.customSegmentedRow(row, row.choices, () => this.read(row), (value, saved) => this.save(row, value, saved), [row.key]);
		return this.body.lastElementChild?.querySelector<HTMLElement>('.picode-set-segmented') ?? this.body;
	}

	/** Greys out one option of a segmented control and says why on hover. */
	lockChoice(control: HTMLElement, value: string | number, reason: string): void {
		const button = control.querySelector<HTMLButtonElement>(`[role="radio"][data-value="${String(value)}"]`);
		if (button) {
			button.disabled = true;
			button.title = reason;
			button.setAttribute('aria-disabled', 'true');
		}
	}

	/**
	 * A segmented choice whose value is not one setting: `get` reads what to show, `set`
	 * applies a choice, and `watchKeys` say which settings repaint it.
	 */
	customSegmentedRow<T extends string | number>(row: IPicodeSettingRow, choices: readonly IPicodeSettingChoice<T>[], get: () => T, set: (value: T, saved: HTMLElement) => void, watchKeys: readonly string[]): () => void {
		const control = this.row(row);
		const saved = this.savedMark(control);
		const group = DOM.append(control, $('.picode-set-segmented'));
		group.setAttribute('role', 'radiogroup');
		group.setAttribute('aria-label', row.name);
		const pill = DOM.append(group, $('.picode-set-segmented-pill'));
		const iconOnly = choices.every(c => !!c.icon) && choices.length > 2;
		const buttons = choices.map(choice => {
			const button = DOM.append(group, $('button.picode-set-segment')) as HTMLButtonElement;
			button.type = 'button';
			button.setAttribute('role', 'radio');
			button.dataset.value = String(choice.value);
			if (choice.icon) {
				button.appendChild(renderIcon(choice.icon));
			}
			if (iconOnly) {
				button.setAttribute('aria-label', choice.label);
			} else {
				DOM.append(button, $('span')).textContent = choice.label;
			}
			button.title = choice.label;
			this._register(DOM.addDisposableListener(button, DOM.EventType.CLICK, () => {
				set(choice.value, saved);
				paint(choice.value);
			}));
			return button;
		});
		const paint = (value: T = get()) => {
			const index = choices.findIndex(c => c.value === value);
			buttons.forEach((b, i) => {
				b.setAttribute('aria-checked', String(i === index));
				b.tabIndex = i === (index < 0 ? 0 : index) ? 0 : -1;
			});
			chosenIndex = index;
			pill.style.visibility = index < 0 ? 'hidden' : '';
			place();
		};
		let chosenIndex = 0;
		// The pill takes the chosen option's place and size. A page that is built while hidden
		// measures nothing, so the pill is placed again whenever the control gets its real size.
		const place = () => {
			const chosen = buttons[chosenIndex];
			if (!chosen || chosen.offsetWidth === 0) {
				return;
			}
			pill.style.width = `${chosen.offsetWidth}px`;
			pill.style.transform = `translateX(${chosen.offsetLeft}px)`;
			if (!group.classList.contains('ready')) {
				// Only later moves slide: the first placement appears where it belongs.
				DOM.getWindow(group).requestAnimationFrame(() => group.classList.add('ready'));
			}
		};
		const observer = new (DOM.getWindow(group).ResizeObserver)(() => place());
		observer.observe(group);
		this._register({ dispose: () => observer.disconnect() });
		paint();
		for (const key of watchKeys) {
			this.watch(key, () => paint());
		}
		return () => paint();
	}

	/** Shows the short check that says a value was saved, for rows that save on their own. */
	markSaved(saved: HTMLElement): void {
		this.flashSaved(saved);
	}

	selectRow<T extends string | number>(row: IPicodeChoiceRow<T>): void {
		const control = this.row(row);
		const saved = this.savedMark(control);
		const wrap = DOM.append(control, $('.picode-set-select-wrap'));
		const select = DOM.append(wrap, $('select.picode-set-select')) as HTMLSelectElement;
		select.setAttribute('aria-label', row.name);
		wrap.appendChild(renderIcon(Codicon.chevronDown));
		row.choices.forEach((choice, index) => {
			const option = DOM.append(select, $('option')) as HTMLOptionElement;
			option.value = String(index);
			option.textContent = choice.label;
		});
		const paint = () => {
			const value = this.read(row);
			const index = row.choices.findIndex(c => c.value === value);
			let other = select.querySelector<HTMLOptionElement>('option[data-other]');
			if (index < 0) {
				if (!other) {
					other = DOM.append(select, $('option')) as HTMLOptionElement;
					other.dataset.other = 'true';
					other.value = 'other';
					other.disabled = true;
					other.textContent = localize('picodeUsageAlertsOther', "Other");
				}
				select.value = 'other';
			} else {
				other?.remove();
				select.value = String(index);
			}
		};
		paint();
		this.watch(row.key, paint);
		this._register(DOM.addDisposableListener(select, DOM.EventType.CHANGE, () => {
			const choice = row.choices[Number(select.value)];
			if (choice) {
				this.save(row, choice.value, saved);
			}
		}));
	}

	/**
	 * A select whose choices are read again every time it repaints, so options that appear later
	 * (models from a provider that just connected) show up. Returns a function that repaints it.
	 */
	customSelectRow<T extends string | number>(row: IPicodeSettingRow, getChoices: () => readonly IPicodeSettingChoice<T>[], get: () => T, set: (value: T, saved: HTMLElement) => void, watchKeys: readonly string[]): () => void {
		const control = this.row(row);
		const saved = this.savedMark(control);
		const wrap = DOM.append(control, $('.picode-set-select-wrap'));
		const select = DOM.append(wrap, $('select.picode-set-select')) as HTMLSelectElement;
		select.setAttribute('aria-label', row.name);
		wrap.appendChild(renderIcon(Codicon.chevronDown));
		let choices: readonly IPicodeSettingChoice<T>[] = [];
		const paint = () => {
			choices = getChoices();
			select.replaceChildren();
			choices.forEach((choice, index) => {
				const option = DOM.append(select, $('option')) as HTMLOptionElement;
				option.value = String(index);
				option.textContent = choice.label;
			});
			const value = get();
			const index = choices.findIndex(c => c.value === value);
			if (index < 0) {
				const other = DOM.append(select, $('option')) as HTMLOptionElement;
				other.value = 'other';
				other.disabled = true;
				other.textContent = localize('picodeUsageAlertsOther', "Other");
				select.value = 'other';
			} else {
				select.value = String(index);
			}
		};
		paint();
		for (const key of watchKeys) {
			this.watch(key, paint);
		}
		this._register(DOM.addDisposableListener(select, DOM.EventType.CHANGE, () => {
			const choice = choices[Number(select.value)];
			if (choice) {
				set(choice.value, saved);
			}
		}));
		return paint;
	}

	numberRow(row: IPicodeNumberRow): void {
		const control = this.row(row);
		const saved = this.savedMark(control);
		const input = DOM.append(control, $('input.picode-set-input')) as HTMLInputElement;
		input.type = 'number';
		input.setAttribute('aria-label', row.name);
		if (row.min !== undefined) { input.min = String(row.min); }
		if (row.max !== undefined) { input.max = String(row.max); }
		input.step = String(row.step ?? 1);
		const paint = () => {
			if (DOM.getActiveElement() !== input) {
				input.value = String(this.read(row) ?? '');
			}
		};
		paint();
		this.watch(row.key, paint);
		this._register(DOM.addDisposableListener(input, DOM.EventType.CHANGE, () => {
			const value = Number(input.value);
			if (!Number.isFinite(value)) {
				paint();
				return;
			}
			const clamped = Math.min(row.max ?? value, Math.max(row.min ?? value, value));
			input.value = String(clamped);
			this.save(row, clamped, saved);
		}));
	}

	textRow(row: IPicodeTextRow): void {
		const control = this.row(row);
		const saved = this.savedMark(control);
		const input = DOM.append(control, $('input.picode-set-input')) as HTMLInputElement;
		input.type = 'text';
		input.setAttribute('aria-label', row.name);
		input.placeholder = row.placeholder ?? '';
		const paint = () => {
			if (DOM.getActiveElement() !== input) {
				input.value = String(this.read(row) ?? '');
			}
		};
		paint();
		this.watch(row.key, paint);
		this._register(DOM.addDisposableListener(input, DOM.EventType.CHANGE, () => this.save(row, input.value.trim(), saved)));
	}

	/** Keeps something alive as long as the page (a listener of the caller's own). */
	register<T extends IDisposable>(disposable: T): T {
		return this._register(disposable);
	}

	/** Repaints something of the caller's own when one of these settings changes. */
	onSettingChange(key: string, fn: () => void): void {
		this.watch(key, fn);
	}

	private read<T>(row: IBoundRow<T>): T {
		const stored = this.configurationService.getValue(row.key);
		return row.read ? row.read(stored) : stored as T;
	}

	private save<T>(row: IBoundRow<T>, shown: T, saved: HTMLElement): void {
		const value = row.write ? row.write(shown) : shown;
		void this.configurationService.updateValue(row.key, value, ConfigurationTarget.USER).then(() => {
			this.flashSaved(saved);
			if (row.needsRestart) {
				this.showRestartBar();
			}
		});
	}

	private watch(key: string, fn: () => void): void {
		const list = this.refreshers.get(key) ?? [];
		list.push(fn);
		this.refreshers.set(key, list);
	}

	private savedMark(control: HTMLElement): HTMLElement {
		const mark = DOM.append(control, $('span.picode-set-saved'));
		mark.appendChild(renderIcon(Codicon.check));
		mark.setAttribute('aria-hidden', 'true');
		return mark;
	}

	private flashSaved(mark: HTMLElement): void {
		mark.classList.add('show');
		const window = DOM.getWindow(mark);
		window.setTimeout(() => mark.classList.remove('show'), 900);
	}

	private showRestartBar(): void {
		if (this.restartBar) {
			return;
		}
		const bar = this.restartBar = DOM.append(this.inner, $('.picode-set-restart'));
		bar.setAttribute('role', 'status');
		DOM.append(bar, $('span')).textContent = localize('picodeSettingsRestartNeeded', "Restart PiCode to apply this change.");
		this.button(bar, localize('picodeSettingsRestart', "Restart"), () => this.commandService.executeCommand('workbench.action.reloadWindow'), { primary: true });
	}
}
