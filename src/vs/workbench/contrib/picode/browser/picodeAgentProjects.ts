/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { $, addDisposableListener, append, EventType, isHTMLElement } from '../../../../base/browser/dom.js';
import { IMouseEvent } from '../../../../base/browser/mouseEvent.js';
import { Action, IAction, Separator } from '../../../../base/common/actions.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { Emitter } from '../../../../base/common/event.js';
import { Disposable, DisposableStore, IDisposable, toDisposable } from '../../../../base/common/lifecycle.js';
import { basename, dirname } from '../../../../base/common/resources.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { URI } from '../../../../base/common/uri.js';
import { localize } from '../../../../nls.js';
import { IClipboardService } from '../../../../platform/clipboard/common/clipboardService.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IContextViewService } from '../../../../platform/contextview/browser/contextView.js';
import { containsDragType, extractEditorsAndFilesDropData } from '../../../../platform/dnd/browser/dnd.js';
import { DataTransfers } from '../../../../base/browser/dnd.js';
import { IFileService } from '../../../../platform/files/common/files.js';
import { IInstantiationService } from '../../../../platform/instantiation/common/instantiation.js';
import { IStorageService, StorageScope, StorageTarget } from '../../../../platform/storage/common/storage.js';
import { IWorkspaceContextService, IWorkspaceFolder } from '../../../../platform/workspace/common/workspace.js';
import { IWorkspaceEditingService } from '../../../services/workspaces/common/workspaceEditing.js';
import { dropSquarePicture, isSquarePicture, pickSquarePicture } from './picodeSquarePicture.js';

const LOOKS_STORAGE_KEY = 'picode.sessions.projectLooks';

/** How the column names a project: the words and the look it shows. */
export interface IPicodeProjectRef {
	readonly uri: URI;
	/** Unlike any other project's: two folders with the same name carry the folder they sit in. */
	readonly label: string;
	readonly color: string;
	/** The colour it was given, which its card wears too; without one the card is like the rest. */
	readonly tint: string | undefined;
	/** The icon it was given; without one its tile shows its initial. */
	readonly icon: ThemeIcon | undefined;
	/** Its own picture, which goes before the icon. */
	readonly image: string | undefined;
}

/** How a project is shown in the column; nothing here changes the folder or the workspace file. */
interface IProjectLook {
	readonly name?: string;
	readonly color?: string;
	readonly icon?: string;
	/** A small square PNG, as a data address. */
	readonly image?: string;
}

/** Colours that read on dark and light themes alike. */
const PROJECT_COLORS: readonly string[] = ['#e5534b', '#e0823d', '#c69026', '#57ab5a', '#39c5cf', '#539bf5', '#986ee2', '#e275ad'];

/** Icons a project can wear. */
const PROJECT_ICONS: readonly ThemeIcon[] = [
	Codicon.folder, Codicon.globe, Codicon.server, Codicon.deviceMobile, Codicon.browser, Codicon.database, Codicon.package,
	Codicon.library, Codicon.book, Codicon.beaker, Codicon.rocket, Codicon.tools, Codicon.gear, Codicon.terminal,
	Codicon.code, Codicon.heart, Codicon.star, Codicon.flame, Codicon.cloud, Codicon.shield, Codicon.robot,
];

/** The colour of a project nobody gave one: always the same for the same name. */
function colorOf(name: string): string {
	let sum = 0;
	for (let i = 0; i < name.length; i++) {
		sum = (sum * 31 + name.charCodeAt(i)) >>> 0;
	}
	return PROJECT_COLORS[sum % PROJECT_COLORS.length];
}

function iconOf(look: IProjectLook): ThemeIcon | undefined {
	return PROJECT_ICONS.find(candidate => candidate.id === look.icon);
}

/**
 * The open projects of the Agent layout's sessions column.
 *
 * The same folders the Explorer shows as the workspace's roots. Each one is a card over its own
 * conversations and a place a new session can start in; its menu reveals it, opens a terminal in it,
 * changes its name, picture, colour and icon or takes it out of the workspace. New ones come in from the "New
 * session" menu or by dropping folders on the column. Adding a second folder to a folder window turns
 * it into a workspace, as in the Explorer.
 */
export class PicodeAgentProjects extends Disposable {

	private readonly _onDidChange = this._register(new Emitter<void>());
	/** A project came or went, moved, or was given another name or look. */
	readonly onDidChange = this._onDidChange.event;

	constructor(
		/** Where folders can be dropped to join the workspace. */
		private readonly element: HTMLElement,
		@IWorkspaceContextService private readonly workspaceService: IWorkspaceContextService,
		@IWorkspaceEditingService private readonly workspaceEditingService: IWorkspaceEditingService,
		@ICommandService private readonly commandService: ICommandService,
		@IStorageService private readonly storageService: IStorageService,
		@IFileService private readonly fileService: IFileService,
		@IClipboardService private readonly clipboardService: IClipboardService,
		@IInstantiationService private readonly instantiationService: IInstantiationService,
		@IContextViewService private readonly contextViewService: IContextViewService,
	) {
		super();
		this.registerDrop();
		this._register(this.workspaceService.onDidChangeWorkspaceFolders(() => this._onDidChange.fire()));
		this._register(this.workspaceService.onDidChangeWorkbenchState(() => this._onDidChange.fire()));
		this._register(this.storageService.onDidChangeValue(StorageScope.PROFILE, LOOKS_STORAGE_KEY, this._store)(() => this._onDidChange.fire()));
	}

	/** The open projects, in the workspace's order. */
	get projects(): readonly IPicodeProjectRef[] {
		const folders = this.workspaceService.getWorkspace().folders;
		const named = folders.map(folder => ({ folder, look: this.lookOf(folder.uri) })).map(({ folder, look }) => ({ folder, look, name: look.name || folder.name }));
		const taken = new Set<string>();
		return named.map(({ folder, look, name }) => {
			let label = named.filter(other => other.name === name).length > 1 ? `${name} · ${basename(dirname(folder.uri))}` : name;
			while (taken.has(label)) {
				label += ' ·';
			}
			taken.add(label);
			return {
				uri: folder.uri,
				label,
				color: look.color ?? colorOf(folder.name),
				tint: look.color,
				icon: iconOf(look),
				image: isSquarePicture(look.image) ? look.image : undefined,
			};
		});
	}

	/** The project's tile: its picture, its icon, or its initial, on its colour. */
	renderTile(container: HTMLElement, project: Omit<IPicodeProjectRef, 'uri' | 'tint'>): void {
		const tile = append(container, $('span.picode-project-tile', { 'aria-hidden': 'true' }));
		tile.style.setProperty('--picode-project-color', project.color);
		if (project.image) {
			tile.classList.add('picture');
			append(tile, $('img', { alt: '', draggable: 'false' }) as HTMLImageElement).src = project.image;
		} else if (project.icon) {
			append(tile, $(`span${ThemeIcon.asCSSSelector(project.icon)}`));
		} else {
			tile.textContent = (Array.from(project.label)[0] ?? '').toLocaleUpperCase();
		}
	}

	/** What can be done with a project. */
	actionsFor(project: IPicodeProjectRef, anchor: HTMLElement | IMouseEvent): IAction[] {
		const folders = this.workspaceService.getWorkspace().folders;
		const index = folders.findIndex(folder => folder.uri.toString() === project.uri.toString());
		const folder = folders[index];
		if (!folder) {
			return [];
		}
		return [
			new Action('picode.projects.reveal', localize('picode.sessions.projectReveal', "Show in Explorer"), undefined, true, () => this.commandService.executeCommand('revealInExplorer', folder.uri)),
			new Action('picode.projects.terminal', localize('picode.sessions.projectTerminal', "Open in Terminal"), undefined, true, () => this.commandService.executeCommand('openInIntegratedTerminal', folder.uri)),
			new Action('picode.projects.copy', localize('picode.sessions.projectCopyPath', "Copy Path"), undefined, true, () => this.clipboardService.writeText(folder.uri.fsPath)),
			new Separator(),
			new Action('picode.projects.customize', localize('picode.sessions.projectCustomize', "Customize…"), undefined, true, async () => this.customize(project, anchor)),
			new Action('picode.projects.up', localize('picode.sessions.projectMoveUp', "Move Up"), undefined, index > 0, () => this.move(index, -1)),
			new Action('picode.projects.down', localize('picode.sessions.projectMoveDown', "Move Down"), undefined, index < folders.length - 1, () => this.move(index, 1)),
			new Separator(),
			new Action('picode.projects.remove', localize('picode.sessions.projectRemove', "Remove from Workspace"), undefined, true, () => this.workspaceEditingService.removeFolders([folder.uri])),
		];
	}

	/** Asks for a folder and adds it; with nothing open, opens it. */
	add(): Promise<unknown> {
		return this.commandService.executeCommand(this.workspaceService.getWorkspace().folders.length === 0 ? 'workbench.action.files.openFolder' : 'addRootFolder');
	}

	private looks(): Record<string, IProjectLook> {
		try {
			const parsed = JSON.parse(this.storageService.get(LOOKS_STORAGE_KEY, StorageScope.PROFILE, '{}'));
			return parsed && typeof parsed === 'object' ? parsed : {};
		} catch {
			return {};
		}
	}

	private lookOf(uri: URI): IProjectLook {
		return this.looks()[uri.toString()] ?? {};
	}

	private setLook(uri: URI, change: IProjectLook): void {
		const all = this.looks();
		const next: Record<string, string | undefined> = { ...all[uri.toString()], ...change };
		for (const key of Object.keys(next)) {
			if (!next[key]) {
				delete next[key];
			}
		}
		if (Object.keys(next).length === 0) {
			delete all[uri.toString()];
		} else {
			all[uri.toString()] = next;
		}
		this.storageService.store(LOOKS_STORAGE_KEY, JSON.stringify(all), StorageScope.PROFILE, StorageTarget.USER);
	}

	/** Folders dragged from the system or the Explorer join the workspace when dropped on the section. */
	private registerDrop(): void {
		let depth = 0;
		const accepts = (e: DragEvent) => containsDragType(e, DataTransfers.FILES, DataTransfers.RESOURCES, 'CodeFiles');
		this._register(addDisposableListener(this.element, EventType.DRAG_ENTER, (e: DragEvent) => {
			if (accepts(e)) {
				depth++;
				this.element.classList.add('drop-target');
			}
		}));
		this._register(addDisposableListener(this.element, EventType.DRAG_OVER, (e: DragEvent) => {
			if (accepts(e)) {
				e.preventDefault();
				if (e.dataTransfer) {
					e.dataTransfer.dropEffect = 'copy';
				}
			}
		}));
		this._register(addDisposableListener(this.element, EventType.DRAG_LEAVE, () => {
			depth = Math.max(0, depth - 1);
			if (depth === 0) {
				this.element.classList.remove('drop-target');
			}
		}));
		this._register(addDisposableListener(this.element, EventType.DROP, async (e: DragEvent) => {
			depth = 0;
			this.element.classList.remove('drop-target');
			if (!accepts(e)) {
				return;
			}
			e.preventDefault();
			e.stopPropagation();
			const dropped = await this.instantiationService.invokeFunction(accessor => extractEditorsAndFilesDropData(accessor, e));
			const open = new Set(this.workspaceService.getWorkspace().folders.map(folder => folder.uri.toString()));
			const folders: URI[] = [];
			for (const item of dropped) {
				if (!item.resource || open.has(item.resource.toString())) {
					continue;
				}
				try {
					const stat = await this.fileService.stat(item.resource);
					if (stat.isDirectory) {
						folders.push(stat.resource);
					}
				} catch {
					// Gone or unreadable: nothing to add.
				}
			}
			if (folders.length > 0) {
				await this.workspaceEditingService.addFolders(folders.map(uri => ({ uri })));
			}
		}));
	}

	/** Swaps a project with its neighbour; the first one is where the chat starts. */
	private async move(index: number, step: -1 | 1): Promise<void> {
		const folders = this.workspaceService.getWorkspace().folders.map(folder => ({ uri: folder.uri, name: folder.name }));
		const target = index + step;
		if (target < 0 || target >= folders.length) {
			return;
		}
		[folders[index], folders[target]] = [folders[target], folders[index]];
		await this.workspaceEditingService.updateFolders(0, folders.length, folders);
	}

	/** A window beside the project's card: the name shown here, a picture, or an icon and a colour. */
	customize(project: IPicodeProjectRef, anchor: HTMLElement | IMouseEvent): void {
		const folder = this.workspaceService.getWorkspace().folders.find(candidate => candidate.uri.toString() === project.uri.toString());
		if (!folder) {
			return;
		}
		// Every change draws the list again, and the card it opened from with it: the place stays.
		const box = isHTMLElement(anchor) ? anchor.getBoundingClientRect() : undefined;
		const at = box ? { x: box.left, y: box.top, width: box.width, height: box.height } : { x: (anchor as IMouseEvent).posx, y: (anchor as IMouseEvent).posy };
		this.contextViewService.showContextView({
			getAnchor: () => at,
			render: container => this.renderCustomizer(container, folder),
		});
	}

	private renderCustomizer(container: HTMLElement, folder: IWorkspaceFolder): IDisposable {
		const store = new DisposableStore();
		const look = this.lookOf(folder.uri);
		const panel = append(container, $('.picode-projects-customizer'));
		const close = () => this.contextViewService.hideContextView();

		append(panel, $('.picode-projects-customizer-title')).textContent = localize('picode.sessions.projectCustomizeTitle', "Customize project");

		let color = look.color;
		let icon = iconOf(look);
		let image = isSquarePicture(look.image) ? look.image : undefined;

		// How it looks and its name, as they will be on the card; the picture is one click away.
		const head = append(panel, $('.picode-projects-customizer-head'));
		const preview = append(head, $('button.picode-projects-customizer-preview', { type: 'button' }));
		preview.title = localize('picodePm.pickImage', "Choose a picture");
		preview.setAttribute('aria-label', preview.title);
		const previewTile = append(preview, $('span.tile'));
		append(preview, $(`span.edit${ThemeIcon.asCSSSelector(Codicon.edit)}`));
		const named = append(head, $('label.picode-projects-customizer-named'));
		append(named, $('span.picode-projects-customizer-label')).textContent = localize('picode.sessions.projectName', "Name");
		const input = append(named, $('input.picode-projects-customizer-input', { type: 'text', spellcheck: 'false' })) as HTMLInputElement;
		input.value = look.name ?? folder.name;
		input.placeholder = folder.name;

		const paint = () => {
			previewTile.replaceChildren();
			this.renderTile(previewTile, { label: input.value.trim() || folder.name, color: color ?? colorOf(folder.name), icon, image });
			swatchButtons.forEach(button => button.classList.toggle('selected', (button.dataset.color || undefined) === color));
			iconButtons.forEach(button => button.classList.toggle('selected', !image && button.dataset.icon === (icon?.id ?? '')));
			initial.textContent = (Array.from(input.value.trim() || folder.name)[0] ?? '').toLocaleUpperCase();
			remove.hidden = !image;
			panel.style.setProperty('--picode-project-tint', color ?? 'var(--vscode-focusBorder)');
		};
		const commitName = () => {
			const name = input.value.trim();
			this.setLook(folder.uri, { name: name && name !== folder.name ? name : undefined });
		};
		store.add(addDisposableListener(input, EventType.INPUT, paint));
		store.add(addDisposableListener(input, EventType.KEY_DOWN, (e: KeyboardEvent) => {
			if (e.key === 'Enter') {
				e.preventDefault();
				commitName();
				close();
			}
		}));

		const setImage = (value: string | undefined) => {
			image = value;
			this.setLook(folder.uri, { image: value });
			if (!store.isDisposed) {
				paint();
			}
		};
		const take = async (picture: Promise<string | undefined>) => {
			const value = await picture;
			if (value) {
				setImage(value);
			}
		};
		const pick = () => take(this.instantiationService.invokeFunction(accessor => pickSquarePicture(accessor, true)));
		store.add(addDisposableListener(preview, EventType.CLICK, pick));
		const picture = append(panel, $('.picode-projects-customizer-picture'));
		const choose = append(picture, $('button.choose', { type: 'button' }));
		append(choose, $(`span${ThemeIcon.asCSSSelector(Codicon.fileMedia)}`));
		append(choose, $('span')).textContent = localize('picodePm.uploadImage', "Use a picture…");
		choose.title = localize('picodePm.uploadImageHint', "PNG, JPG, WebP, GIF or SVG");
		store.add(addDisposableListener(choose, EventType.CLICK, pick));
		const remove = append(picture, $('button.remove', { type: 'button' }));
		remove.textContent = localize('picodePm.removeImage', "Remove the picture");
		store.add(addDisposableListener(remove, EventType.CLICK, () => {
			setImage(undefined);
			choose.focus();
		}));

		// A picture dropped anywhere on the window is the same as choosing it.
		store.add(addDisposableListener(panel, EventType.DRAG_OVER, (e: DragEvent) => {
			if (e.dataTransfer?.types.includes('Files')) {
				e.preventDefault();
				e.stopPropagation();
				e.dataTransfer.dropEffect = 'copy';
				panel.classList.add('dropping');
			}
		}));
		store.add(addDisposableListener(panel, EventType.DRAG_LEAVE, (e: DragEvent) => {
			if (!panel.contains(e.relatedTarget as Node | null)) {
				panel.classList.remove('dropping');
			}
		}));
		store.add(addDisposableListener(panel, EventType.DROP, (e: DragEvent) => {
			panel.classList.remove('dropping');
			const file = e.dataTransfer?.files[0];
			if (file) {
				e.preventDefault();
				e.stopPropagation();
				void take(this.instantiationService.invokeFunction(accessor => dropSquarePicture(accessor, file, true)));
			}
		}));

		append(panel, $('.picode-projects-customizer-label')).textContent = localize('picode.sessions.projectIcon', "Icon");
		const icons = append(panel, $('.picode-projects-customizer-icons'));
		const iconButtons: HTMLElement[] = [];
		const iconButton = (candidate: ThemeIcon | undefined): HTMLElement => {
			const button = append(icons, $(`button.picode-projects-icon-choice${candidate ? ThemeIcon.asCSSSelector(candidate) : '.initial'}`, { type: 'button' }));
			button.dataset.icon = candidate?.id ?? '';
			iconButtons.push(button);
			store.add(addDisposableListener(button, EventType.CLICK, () => {
				icon = candidate;
				image = undefined;
				this.setLook(folder.uri, { icon: candidate?.id, image: undefined });
				paint();
			}));
			return button;
		};
		const initial = iconButton(undefined);
		initial.title = localize('picode.sessions.projectInitial', "First letter of its name");
		PROJECT_ICONS.forEach(iconButton);

		append(panel, $('.picode-projects-customizer-label')).textContent = localize('picode.sessions.projectColor', "Colour");
		const swatches = append(panel, $('.picode-projects-customizer-swatches'));
		const swatchButtons: HTMLElement[] = [];
		for (const value of [undefined, ...PROJECT_COLORS]) {
			const button = append(swatches, $('button.picode-projects-swatch', { type: 'button' }));
			button.dataset.color = value ?? '';
			if (value) {
				button.style.background = value;
			} else {
				button.classList.add('none');
				button.title = localize('picode.sessions.projectNoColor', "No colour");
			}
			swatchButtons.push(button);
			store.add(addDisposableListener(button, EventType.CLICK, () => {
				color = value;
				this.setLook(folder.uri, { color: value });
				paint();
			}));
		}

		const footer = append(panel, $('.picode-projects-customizer-footer'));
		const reset = append(footer, $('button.picode-projects-customizer-reset', { type: 'button' }));
		reset.textContent = localize('picode.sessions.projectReset', "Reset");
		store.add(addDisposableListener(reset, EventType.CLICK, () => {
			const all = this.looks();
			delete all[folder.uri.toString()];
			this.storageService.store(LOOKS_STORAGE_KEY, JSON.stringify(all), StorageScope.PROFILE, StorageTarget.USER);
			close();
		}));
		const done = append(footer, $('button.picode-projects-customizer-done', { type: 'button' }));
		done.textContent = localize('picode.sessions.projectDone', "Done");
		store.add(addDisposableListener(done, EventType.CLICK, () => {
			commitName();
			close();
		}));

		// A click outside, or Escape, closes it; the name typed so far is kept.
		const targetWindow = container.ownerDocument.defaultView!;
		store.add(addDisposableListener(targetWindow, EventType.MOUSE_DOWN, (e: MouseEvent) => {
			if (!panel.contains(e.target as Node)) {
				commitName();
				close();
			}
		}, true));
		store.add(addDisposableListener(panel, EventType.KEY_DOWN, (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				e.preventDefault();
				close();
			}
		}));

		paint();
		store.add(toDisposable(() => panel.remove()));
		const focus = setTimeout(() => {
			input.focus();
			input.select();
		}, 0);
		store.add(toDisposable(() => clearTimeout(focus)));
		return store;
	}
}
