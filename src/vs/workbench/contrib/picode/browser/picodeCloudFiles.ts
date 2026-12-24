/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/**
 * The window that browses the cloud storage connectors from the chat's **+** menu. It is the
 * Search window's card (dimmed backdrop, search box, a column on the left) shown as a file
 * explorer: the services on the left, the folder's files on the right, a path to go back up, and
 * a search over the whole service, and a preview of the file under the cursor. Picking files adds them to the message; the agent reads them
 * with the connector's own tools.
 *
 * The lists come from the connector (`picode.cloud.files`), which calls the service's MCP tool with
 * PiCode's sign-ins.
 */

import './media/picodeCloudFiles.css';
import { $, addDisposableListener, append, clearNode, EventType } from '../../../../base/browser/dom.js';
import { StandardKeyboardEvent } from '../../../../base/browser/keyboardEvent.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { fromNow } from '../../../../base/common/date.js';
import { KeyCode } from '../../../../base/common/keyCodes.js';
import { DisposableStore, MutableDisposable } from '../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { disposableTimeout } from '../../../../base/common/async.js';
import { localize } from '../../../../nls.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { ILogService } from '../../../../platform/log/common/log.js';
import { INotificationService } from '../../../../platform/notification/common/notification.js';
import { URI } from '../../../../base/common/uri.js';
import { IWorkbenchLayoutService } from '../../../services/layout/browser/layoutService.js';
import { IChatRequestVariableEntry } from '../../chat/common/attachments/chatVariableEntries.js';
import { createServiceLogo } from './picodeServiceLogo.js';
import { skeletonRows } from './picodeSkeleton.js';

export interface ICloudService {
	/** The connector's name in the list: `google-drive`, `dropbox`. */
	readonly name: string;
	readonly title: string;
}

interface ICloudEntry {
	readonly id: string;
	readonly name: string;
	readonly folder: boolean;
	readonly path: string;
	readonly modified?: string;
	readonly size?: number;
}

type ICloudPreview =
	| { readonly kind: 'text'; readonly text: string; readonly more: boolean }
	| { readonly kind: 'image'; readonly dataUrl: string }
	| { readonly kind: 'none' };

export interface IPicodeCloudFiles {
	readonly services: readonly ICloudService[];
	readonly start: string;
	readonly attach: (entry: IChatRequestVariableEntry) => void;
	/** Adds files saved on this computer: what OneDrive files become, since no agent tool reaches them. */
	readonly attachFiles: (files: readonly URI[]) => Promise<void>;
	readonly focusInput: () => void;
}

let open: (() => void) | undefined;

const IMAGE = /\.(png|jpe?g|gif|webp|bmp|svg|heic|tiff?)$/i;
const CODE = /\.(ts|tsx|js|jsx|py|go|rs|java|c|cpp|cs|rb|php|json|ya?ml|toml|sh|html|css)$/i;

function iconOf(entry: ICloudEntry): ThemeIcon {
	if (entry.folder) {
		return Codicon.folder;
	}
	if (IMAGE.test(entry.name)) {
		return Codicon.fileMedia;
	}
	if (/\.pdf$/i.test(entry.name)) {
		return Codicon.filePdf;
	}
	if (/\.(zip|rar|7z|tar|gz)$/i.test(entry.name)) {
		return Codicon.fileZip;
	}
	return CODE.test(entry.name) ? Codicon.fileCode : Codicon.file;
}

function sizeOf(bytes: number | undefined): string {
	if (bytes === undefined) {
		return '';
	}
	const units = ['B', 'KB', 'MB', 'GB'];
	let value = bytes;
	let unit = 0;
	while (value >= 1024 && unit < units.length - 1) {
		value /= 1024;
		unit++;
	}
	return `${unit === 0 ? value : value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
}

export function showPicodeCloudFiles(accessor: ServicesAccessor, options: IPicodeCloudFiles): void {
	const layoutService = accessor.get(IWorkbenchLayoutService);
	const commandService = accessor.get(ICommandService);
	const logService = accessor.get(ILogService);
	const notificationService = accessor.get(INotificationService);

	open?.();
	const disposables = new DisposableStore();
	let closed = false;
	const close = (refocus: boolean) => {
		if (!closed) {
			closed = true;
			open = undefined;
			disposables.dispose();
			if (refocus) {
				options.focusInput();
			}
		}
	};
	open = () => close(false);

	const backdrop = append(layoutService.activeContainer, $('.picode-search-backdrop'));
	disposables.add({ dispose: () => backdrop.remove() });
	const card = append(backdrop, $('.picode-search.picode-cloud-files', { role: 'dialog', 'aria-label': localize('picodeCloud.title', "Add from the cloud") }));
	const header = append(card, $('.picode-search-header'));
	append(header, $(`span.picode-search-header-icon${ThemeIcon.asCSSSelector(Codicon.search)}`));
	const input = append(header, $('input.picode-search-input', { type: 'text', spellcheck: 'false' })) as HTMLInputElement;
	const closeButton = append(header, $(`button.picode-search-close${ThemeIcon.asCSSSelector(Codicon.close)}`, { type: 'button', title: localize('picodeCloud.close', "Close") }));
	const body = append(card, $('.picode-search-body'));
	const services = append(body, $('.picode-search-filters', { role: 'tablist' }));
	const main = append(body, $('.picode-cloud-main'));
	const crumbs = append(main, $('.picode-cloud-crumbs'));
	const columns = append(main, $('.picode-cloud-columns'));
	append(columns, $('span')).textContent = localize('picodeCloud.name', "Name");
	append(columns, $('span')).textContent = localize('picodeCloud.modified', "Modified");
	append(columns, $('span')).textContent = localize('picodeCloud.size', "Size");
	const results = append(main, $('.picode-search-results.picode-cloud-list', { role: 'listbox' }));
	const preview = append(body, $('.picode-search-preview.picode-cloud-preview'));
	const footer = append(card, $('.picode-search-footer'));
	const addButton = append(footer, $<HTMLButtonElement>('button.picode-search-new', { type: 'button' }));
	append(addButton, $(`span${ThemeIcon.asCSSSelector(Codicon.add)}`));
	const addLabel = append(addButton, $('span'));
	for (const [label, key] of [[localize('picodeCloud.moveHint', "Move"), '↑ ↓'], [localize('picodeCloud.openHint', "Open or add"), '↵'], [localize('picodeCloud.pickHint', "Pick several"), 'Space'], [localize('picodeCloud.backHint', "Back"), '⌫'], [localize('picodeCloud.closeHint', "Close"), 'Esc']]) {
		const hint = append(footer, $('span.picode-search-hint'));
		hint.textContent = `${label} `;
		append(hint, $('kbd')).textContent = key;
	}

	let service = options.services.find(item => item.name === options.start) ?? options.services[0];
	/** The folders walked into, top first. */
	let trail: ICloudEntry[] = [];
	let entries: ICloudEntry[] = [];
	let active = 0;
	const picked = new Map<string, ICloudEntry>();
	let request = 0;
	const searchDelay = disposables.add(new MutableDisposable());
	const rowDisposables = disposables.add(new DisposableStore());
	const crumbDisposables = disposables.add(new DisposableStore());
	const previewDisposables = disposables.add(new DisposableStore());
	const previewDelay = disposables.add(new MutableDisposable());
	/** Previews already read, by service and file, so moving back and forth is instant. */
	const previews = new Map<string, ICloudPreview | 'failed'>();
	let previewed: ICloudEntry | undefined;

	const serviceButtons = options.services.map(item => {
		const button = append(services, $('button.picode-search-filter', { type: 'button', role: 'tab' }));
		append(button, createServiceLogo(item.name));
		append(button, $('span')).textContent = item.title;
		disposables.add(addDisposableListener(button, EventType.CLICK, () => {
			if (item !== service) {
				service = item;
				trail = [];
				input.value = '';
				void load();
			}
			input.focus();
		}));
		return { item, button };
	});

	const updateFooter = () => {
		addButton.classList.toggle('hidden', picked.size === 0);
		addLabel.textContent = picked.size === 1 ? localize('picodeCloud.addOne', "Add 1 file") : localize('picodeCloud.addMany', "Add {0} files", picked.size);
	};

	const attach = async (files: readonly ICloudEntry[]) => {
		if (service.name === 'onedrive') {
			addButton.disabled = true;
			clearNode(preview);
			skeletonRows(preview, 3, 'line');
			const saved: URI[] = [];
			for (const file of files) {
				const local = await commandService.executeCommand<string>('picode.cloud.download', service.name, file).catch(() => undefined);
				if (local) {
					saved.push(URI.file(local));
				}
			}
			if (saved.length < files.length) {
				notificationService.warn(localize('picodeCloud.someMissing', "Some files couldn't be brought from {0}. Files over 50 MB stay in the cloud.", service.title));
			}
			await options.attachFiles(saved);
			close(true);
			return;
		}
		for (const file of files) {
			options.attach({
				kind: 'generic',
				id: `picode.cloud:${service.name}:${file.id}`,
				name: file.name,
				fullName: `${service.title}: ${file.name}`,
				icon: iconOf(file),
				value: `The file "${file.name}" in ${service.title} (id: ${file.id}, path: ${file.path}). Read it with the ${service.title} connector's tools before answering.`,
				modelDescription: `A file in ${service.title} the person added to this message`,
			});
		}
		close(true);
	};

	const openEntry = (entry: ICloudEntry) => {
		if (entry.folder) {
			trail = [...trail, entry];
			input.value = '';
			void load();
		} else {
			void attach(picked.size > 0 ? [...picked.values(), ...(picked.has(entry.id) ? [] : [entry])] : [entry]);
		}
	};

	const toggle = (entry: ICloudEntry) => {
		if (entry.folder) {
			return;
		}
		if (picked.has(entry.id)) {
			picked.delete(entry.id);
		} else {
			picked.set(entry.id, entry);
		}
		drawRows();
		updateFooter();
	};

	const drawPreview = (entry: ICloudEntry | undefined) => {
		previewDisposables.clear();
		clearNode(preview);
		previewed = entry;
		if (entry === undefined) {
			return;
		}
		const head = append(preview, $('.picode-cloud-preview-head'));
		append(head, $(`span.picode-cloud-preview-icon${ThemeIcon.asCSSSelector(iconOf(entry))}`)).classList.toggle('folder', entry.folder);
		append(head, $('.picode-search-preview-title')).textContent = entry.name;
		const meta = [entry.folder ? localize('picodeCloud.folder', "Folder") : sizeOf(entry.size), entry.modified ? fromNow(new Date(entry.modified), true) : ''].filter(Boolean).join(' · ');
		if (meta) {
			append(preview, $('.picode-search-preview-meta')).textContent = meta;
		}
		const content = append(preview, $('.picode-cloud-preview-content'));
		const open = append(preview, $('button.picode-search-preview-open', { type: 'button' }));
		open.textContent = entry.folder ? localize('picodeCloud.openFolder', "Open folder") : localize('picodeCloud.addToMessage', "Add to message");
		previewDisposables.add(addDisposableListener(open, EventType.CLICK, () => openEntry(entry)));
		if (entry.folder) {
			return;
		}
		const key = `${service.name}:${entry.id}`;
		const known = previews.get(key);
		const fill = (shown: ICloudPreview | 'failed') => {
			clearNode(content);
			if (shown === 'failed' || shown.kind === 'none') {
				const empty = append(content, $('.picode-cloud-preview-empty'));
				append(empty, $(`span${ThemeIcon.asCSSSelector(iconOf(entry))}`));
				append(empty, $('span')).textContent = shown === 'failed'
					? localize('picodeCloud.previewFailed', "The preview couldn't load.")
					: localize('picodeCloud.noPreview', "No preview for this file. PiCode can still read it.");
			} else if (shown.kind === 'image') {
				append(content, $('img.picode-cloud-preview-image', { src: shown.dataUrl, alt: entry.name }));
			} else {
				const text = append(content, $('pre.picode-search-preview-body.picode-cloud-preview-text'));
				text.textContent = shown.more ? `${shown.text}…` : shown.text;
			}
		};
		if (known !== undefined) {
			fill(known);
			return;
		}
		skeletonRows(content, 6, 'line');
		previewDelay.value = disposableTimeout(async () => {
			let shown: ICloudPreview | 'failed';
			try {
				shown = await commandService.executeCommand<ICloudPreview>('picode.cloud.preview', service.name, entry) ?? { kind: 'none' };
			} catch (error) {
				logService.trace('picode cloud files: no preview', error);
				shown = 'failed';
			}
			previews.set(key, shown);
			if (!closed && previewed === entry) {
				fill(shown);
			}
		}, 250);
	};

	const setActive = (index: number) => {
		results.children[active]?.classList.remove('active');
		active = index;
		results.children[active]?.classList.add('active');
		if (entries[active] !== previewed) {
			drawPreview(entries[active]);
		}
	};

	const drawCrumbs = () => {
		crumbDisposables.clear();
		clearNode(crumbs);
		const searching = input.value.trim().length > 0;
		const top = append(crumbs, $('button.picode-cloud-crumb', { type: 'button' }));
		top.textContent = service.name === 'google-drive' && !searching ? localize('picodeCloud.recent', "{0} · Recent", service.title) : service.title;
		crumbDisposables.add(addDisposableListener(top, EventType.CLICK, () => {
			trail = [];
			input.value = '';
			void load();
		}));
		if (searching) {
			append(crumbs, $(`span${ThemeIcon.asCSSSelector(Codicon.chevronRight)}`));
			append(crumbs, $('span.picode-cloud-crumb.current')).textContent = localize('picodeCloud.searchFor', "Results for “{0}”", input.value.trim());
			return;
		}
		trail.forEach((folder, index) => {
			append(crumbs, $(`span${ThemeIcon.asCSSSelector(Codicon.chevronRight)}`));
			const crumb = append(crumbs, $('button.picode-cloud-crumb', { type: 'button' }));
			crumb.textContent = folder.name;
			crumb.classList.toggle('current', index === trail.length - 1);
			crumbDisposables.add(addDisposableListener(crumb, EventType.CLICK, () => {
				trail = trail.slice(0, index + 1);
				void load();
			}));
		});
	};

	const drawRows = () => {
		rowDisposables.clear();
		clearNode(results);
		if (entries.length === 0) {
			append(results, $('.picode-search-empty')).textContent = input.value.trim()
				? localize('picodeCloud.noMatches', "Nothing in {0} matches that.", service.title)
				: service.name === 'google-drive' && trail.length === 0
					? localize('picodeCloud.driveEmpty', "PiCode sees the Drive files it created or you opened with it. Search finds them by name.")
					: localize('picodeCloud.emptyFolder', "This folder is empty.");
			return;
		}
		entries.forEach((entry, index) => {
			const row = append(results, $('.picode-search-row.picode-cloud-row', { role: 'option' }));
			row.classList.toggle('active', index === active);
			row.classList.toggle('picked', picked.has(entry.id));
			const check = append(row, $(`span.picode-cloud-check${ThemeIcon.asCSSSelector(Codicon.check)}`));
			check.classList.toggle('none', entry.folder);
			append(row, $(`span.picode-search-row-icon${ThemeIcon.asCSSSelector(iconOf(entry))}`)).classList.toggle('folder', entry.folder);
			append(row, $('span.picode-search-row-label')).textContent = entry.name;
			append(row, $('span.picode-search-row-detail')).textContent = entry.modified ? fromNow(new Date(entry.modified), true) : '';
			append(row, $('span.picode-search-row-detail.size')).textContent = entry.folder ? '' : sizeOf(entry.size);
			rowDisposables.add(addDisposableListener(check, EventType.CLICK, event => {
				event.stopPropagation();
				toggle(entry);
			}));
			rowDisposables.add(addDisposableListener(row, EventType.CLICK, () => {
				active = index;
				openEntry(entry);
			}));
			rowDisposables.add(addDisposableListener(row, EventType.MOUSE_MOVE, () => {
				if (active !== index) {
					setActive(index);
				}
			}));
		});
		results.children[active]?.scrollIntoView({ block: 'nearest' });
		if (entries[active] !== previewed) {
			drawPreview(entries[active]);
		}
	};

	const showError = (message: string, signIn: boolean) => {
		rowDisposables.clear();
		clearNode(results);
		const empty = append(results, $('.picode-search-empty.picode-cloud-error'));
		append(empty, $('div')).textContent = message;
		const retry = append(empty, $('button.picode-search-preview-open', { type: 'button' }));
		retry.textContent = signIn ? localize('picodeCloud.connect', "Connect {0}", service.title) : localize('picodeCloud.retry', "Try again");
		rowDisposables.add(addDisposableListener(retry, EventType.CLICK, async () => {
			if (signIn) {
				await commandService.executeCommand('picode.plugins.signIn', service.name).catch(() => undefined);
			}
			void load();
		}));
	};

	const load = async () => {
		const mine = ++request;
		for (const { item, button } of serviceButtons) {
			button.classList.toggle('active', item === service);
		}
		input.placeholder = localize('picodeCloud.placeholder', "Search {0}", service.title);
		active = 0;
		drawCrumbs();
		clearNode(results);
		drawPreview(undefined);
		skeletonRows(results, 8, 'icon-line');
		const query = input.value.trim();
		try {
			const found = await commandService.executeCommand<ICloudEntry[]>('picode.cloud.files', service.name, query ? { query } : { folder: trail.at(-1)?.path ?? '' });
			if (mine !== request || closed) {
				return;
			}
			entries = found ?? [];
			drawRows();
		} catch (error) {
			if (mine !== request || closed) {
				return;
			}
			const message = error instanceof Error ? error.message : String(error);
			logService.warn('picode cloud files: the list could not be read', message);
			const signIn = /sign in|unauthori[sz]ed|401|auth/i.test(message);
			showError(signIn
				? localize('picodeCloud.signedOut', "Sign in to {0} to see your files.", service.title)
				: localize('picodeCloud.failed', "{0} didn't answer. Check your connection and try again.", service.title), signIn);
		}
	};

	disposables.add(addDisposableListener(input, EventType.INPUT, () => {
		searchDelay.value = disposableTimeout(() => void load(), 350);
	}));
	disposables.add(addDisposableListener(card, EventType.KEY_DOWN, event => {
		const key = new StandardKeyboardEvent(event);
		const move = (to: number) => {
			if (entries.length === 0) {
				return;
			}
			setActive((to + entries.length) % entries.length);
			results.children[active]?.scrollIntoView({ block: 'nearest' });
		};
		if (key.keyCode === KeyCode.Escape) {
			close(true);
		} else if (key.keyCode === KeyCode.DownArrow) {
			move(active + 1);
		} else if (key.keyCode === KeyCode.UpArrow) {
			move(active - 1);
		} else if (key.keyCode === KeyCode.Enter && entries[active]) {
			openEntry(entries[active]);
		} else if (key.keyCode === KeyCode.Space && input.value === '' && entries[active]) {
			toggle(entries[active]);
		} else if (key.keyCode === KeyCode.Backspace && input.value === '' && trail.length > 0) {
			trail = trail.slice(0, -1);
			void load();
		} else {
			return;
		}
		event.preventDefault();
		event.stopPropagation();
	}));
	disposables.add(addDisposableListener(addButton, EventType.CLICK, () => void attach([...picked.values()])));
	disposables.add(addDisposableListener(closeButton, EventType.CLICK, () => close(true)));
	disposables.add(addDisposableListener(backdrop, EventType.MOUSE_DOWN, event => {
		if (event.target === backdrop) {
			close(true);
		}
	}));

	updateFooter();
	void load();
	input.focus();
}
