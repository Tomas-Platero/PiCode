/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * What PiCode's search can find besides the sessions, one function per kind: the project's files
 * and the text in them, the editor's commands and settings, and what PiCode remembers. Each entry
 * says how it is listed, what its preview shows and what opening it does; the window draws them.
 */

import { CancellationToken } from '../../../../base/common/cancellation.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { basename, dirname } from '../../../../base/common/resources.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { URI } from '../../../../base/common/uri.js';
import { getIconClasses } from '../../../../editor/common/services/getIconClasses.js';
import { ILanguageService } from '../../../../editor/common/languages/language.js';
import { IModelService } from '../../../../editor/common/services/model.js';
import { localize } from '../../../../nls.js';
import { IMenuService, MenuId, MenuItemAction } from '../../../../platform/actions/common/actions.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { Extensions as ConfigurationExtensions, IConfigurationRegistry } from '../../../../platform/configuration/common/configurationRegistry.js';
import { IContextKeyService } from '../../../../platform/contextkey/common/contextkey.js';
import { FileKind, IFileService } from '../../../../platform/files/common/files.js';
import { IInstantiationService, ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { IKeybindingService } from '../../../../platform/keybinding/common/keybinding.js';
import { ILabelService } from '../../../../platform/label/common/label.js';
import { Registry } from '../../../../platform/registry/common/platform.js';
import { IWorkspaceContextService } from '../../../../platform/workspace/common/workspace.js';
import { IEditorService } from '../../../services/editor/common/editorService.js';
import { IHistoryService } from '../../../services/history/common/history.js';
import { QueryBuilder } from '../../../services/search/common/queryBuilder.js';
import { ISearchService, resultIsMatch } from '../../../services/search/common/search.js';

export type PicodeSearchCategory = 'sessions' | 'files' | 'text' | 'commands' | 'settings' | 'memory';

export interface IPicodeSearchPreview {
	readonly title: string;
	readonly meta?: string;
	readonly body?: string;
	/** The body is file content: drawn in the editor's font, lines kept as they are. */
	readonly code?: boolean;
}

export interface IPicodeSearchEntry {
	readonly section: string;
	readonly icon: ThemeIcon;
	/** A file's own icon from the file icon theme, in place of `icon`. */
	readonly iconClasses?: string[];
	readonly label: string;
	readonly detail?: string;
	readonly open?: boolean;
	preview(): IPicodeSearchPreview | Promise<IPicodeSearchPreview>;
	run(): void;
}

/** How much of a file the preview reads. */
const PREVIEW_BYTES = 4000;

interface IMemoryHit {
	readonly id: number;
	readonly title: string;
	readonly type: string;
	readonly project: string;
	readonly updatedAt: string;
	readonly preview?: string;
}

export interface IPicodeSearchSources {
	recentFiles(): IPicodeSearchEntry[];
	files(query: string, limit: number, token: CancellationToken): Promise<IPicodeSearchEntry[]>;
	text(query: string, limit: number, token: CancellationToken): Promise<IPicodeSearchEntry[]>;
	memory(query: string, limit: number): Promise<IPicodeSearchEntry[]>;
	commands(query: string, limit: number): IPicodeSearchEntry[];
	settings(query: string, limit: number): IPicodeSearchEntry[];
}

export function createPicodeSearchSources(accessor: ServicesAccessor): IPicodeSearchSources {
	const searchService = accessor.get(ISearchService);
	const contextService = accessor.get(IWorkspaceContextService);
	const historyService = accessor.get(IHistoryService);
	const labelService = accessor.get(ILabelService);
	const modelService = accessor.get(IModelService);
	const languageService = accessor.get(ILanguageService);
	const fileService = accessor.get(IFileService);
	const editorService = accessor.get(IEditorService);
	const commandService = accessor.get(ICommandService);
	const configurationService = accessor.get(IConfigurationService);
	const keybindingService = accessor.get(IKeybindingService);
	const queryBuilder = accessor.get(IInstantiationService).createInstance(QueryBuilder);
	// The commands on offer depend on where the person is now, so they are read once, on opening.
	const menu = accessor.get(IMenuService).getMenuActions(MenuId.CommandPalette, accessor.get(IContextKeyService));
	const palette = menu.flatMap(([, actions]) => actions).filter((action): action is MenuItemAction => action instanceof MenuItemAction && action.enabled);
	const properties = Registry.as<IConfigurationRegistry>(ConfigurationExtensions.Configuration).getConfigurationProperties();

	const path = (resource: URI) => labelService.getUriLabel(resource, { relative: true });
	const fileContent = async (resource: URI) => {
		try {
			const content = (await fileService.readFile(resource, { length: PREVIEW_BYTES })).value.toString();
			return content.includes('\0') ? undefined : content;
		} catch {
			return undefined;
		}
	};

	const fileEntry = (resource: URI): IPicodeSearchEntry => ({
		section: localize('picode.search.files', "Files"),
		icon: Codicon.file,
		iconClasses: getIconClasses(modelService, languageService, resource, FileKind.FILE),
		label: basename(resource),
		detail: path(dirname(resource)),
		preview: async () => ({ title: basename(resource), meta: path(resource), body: await fileContent(resource), code: true }),
		run: () => void commandService.executeCommand('vscode.open', resource),
	});

	return {
		recentFiles: () => historyService.getHistory()
			.map(editor => editor.resource)
			.filter((resource): resource is URI => !!resource && contextService.isInsideWorkspace(resource))
			.map(fileEntry),

		files: async (query, limit, token) => {
			const search = queryBuilder.file(contextService.getWorkspace().folders, { filePattern: query, maxResults: limit, sortByScore: true });
			return (await searchService.fileSearch(search, token)).results.map(result => fileEntry(result.resource));
		},

		text: async (query, limit, token) => {
			const search = queryBuilder.text({ pattern: query }, contextService.getWorkspace().folders.map(folder => folder.uri), { maxResults: limit, previewOptions: { matchLines: 1, charsPerLine: 160 } });
			const found = (await searchService.textSearch(search, token)).results;
			const entries: IPicodeSearchEntry[] = [];
			for (const file of found) {
				for (const result of file.results ?? []) {
					if (!resultIsMatch(result) || entries.length >= limit) {
						continue;
					}
					const range = result.rangeLocations[0].source;
					const line = range.startLineNumber + 1;
					entries.push({
						section: localize('picode.search.text', "In files"),
						icon: Codicon.symbolString,
						// The engine says what it left out in words of its own; an ellipsis says it in the list.
						label: result.previewText.replace(/⟪ \d+ characters skipped ⟫/g, '…').trim(),
						detail: `${basename(file.resource)}:${line}`,
						preview: async () => {
							const content = await fileContent(file.resource);
							const around = content?.split('\n').slice(Math.max(0, line - 6), line + 8).join('\n');
							return { title: basename(file.resource), meta: `${path(file.resource)}:${line}`, body: around || result.previewText, code: true };
						},
						run: () => void editorService.openEditor({ resource: file.resource, options: { selection: { startLineNumber: line, startColumn: range.startColumn + 1 } } }),
					});
				}
			}
			return entries;
		},

		memory: async (query, limit) => {
			const hits = await commandService.executeCommand<IMemoryHit[]>('picode.memory.find', query) ?? [];
			return hits.slice(0, limit).map(hit => ({
				section: localize('picode.sessions.memory', "Memory"),
				icon: Codicon.database,
				label: hit.title,
				detail: hit.project,
				preview: () => ({ title: hit.title, meta: [hit.type, hit.project, hit.updatedAt].filter(part => !!part).join(' · '), body: hit.preview }),
				run: () => void commandService.executeCommand('picode.memory.open', { id: hit.id }),
			}));
		},

		commands: (query, limit) => {
			const entries: IPicodeSearchEntry[] = [];
			for (const action of palette) {
				const category = typeof action.item.category === 'string' ? action.item.category : action.item.category?.value;
				const label = category ? `${category}: ${action.label}` : action.label;
				if (!label.toLowerCase().includes(query)) {
					continue;
				}
				const keys = keybindingService.lookupKeybinding(action.id)?.getLabel() ?? undefined;
				entries.push({
					section: localize('picode.search.commands', "Commands"),
					icon: Codicon.terminal,
					label,
					detail: keys,
					preview: () => ({ title: action.label, meta: [category, keys].filter(part => !!part).join(' · ') }),
					run: () => void action.run(),
				});
				if (entries.length >= limit) {
					break;
				}
			}
			return entries;
		},

		settings: (query, limit) => {
			const entries: IPicodeSearchEntry[] = [];
			// A setting found by its name comes before one found only in what it explains.
			const byName = Object.entries(properties).sort(([a], [b]) => Number(b.toLowerCase().includes(query)) - Number(a.toLowerCase().includes(query)));
			for (const [key, property] of byName) {
				const description = property.description ?? property.markdownDescription ?? '';
				if (property.included === false || !(key.toLowerCase().includes(query) || description.toLowerCase().includes(query))) {
					continue;
				}
				// "editor.fontSize" reads as "Editor: Font size".
				const words = key.split('.').map(part => part.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase());
				const name = words.map(part => part.charAt(0).toUpperCase() + part.slice(1));
				const label = (name.length > 1 ? `${name.slice(0, -1).join(' › ')}: ${name[name.length - 1]}` : name[0]).replace(/^Picode/, 'PiCode');
				entries.push({
					section: localize('picode.search.settings', "Settings"),
					icon: Codicon.settings,
					label,
					preview: () => ({ title: label, meta: localize('picode.search.current', "Now: {0}", JSON.stringify(configurationService.getValue(key)) ?? ''), body: description }),
					run: () => void commandService.executeCommand('workbench.action.openSettings2', { query: `@id:${key}` }),
				});
				if (entries.length >= limit) {
					break;
				}
			}
			return entries;
		},
	};
}
