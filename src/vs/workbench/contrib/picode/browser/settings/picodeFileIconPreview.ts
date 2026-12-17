/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as DOM from '../../../../../base/browser/dom.js';
import { parse } from '../../../../../base/common/json.js';
import { FileAccess } from '../../../../../base/common/network.js';
import { dirname, joinPath } from '../../../../../base/common/resources.js';
import { URI } from '../../../../../base/common/uri.js';
import { IFileService } from '../../../../../platform/files/common/files.js';
import { IWorkbenchFileIconTheme } from '../../../../services/themes/common/workbenchThemeService.js';

/** The parts of a file icon theme's JSON a preview needs. */
interface IIconDocument {
	readonly iconDefinitions?: Record<string, { readonly iconPath?: string; readonly fontCharacter?: string; readonly fontColor?: string; readonly fontId?: string }>;
	readonly fonts?: readonly { readonly id: string; readonly src: readonly { readonly path: string }[] }[];
	readonly file?: string;
	readonly folder?: string;
	readonly folderNames?: Record<string, string>;
	readonly fileNames?: Record<string, string>;
	readonly fileExtensions?: Record<string, string>;
	readonly languageIds?: Record<string, string>;
	/** The drawings take the text colour; as a plain picture they would come out black. */
	readonly usesCurrentColor?: boolean;
}

const SAMPLES = [
	{ name: 'src', folder: true },
	{ name: 'index.ts', extension: 'ts', language: 'typescript' },
	{ name: 'package.json', extension: 'json', language: 'json' },
	{ name: 'styles.css', extension: 'css', language: 'css' },
	{ name: 'README.md', extension: 'md', language: 'markdown' },
];

const loadedFonts = new Set<string>();

/** A few files drawn with the theme's own icons. A theme that cannot be read shows the names alone. */
export async function paintIconPreview(preview: HTMLElement, theme: IWorkbenchFileIconTheme, fileService: IFileService): Promise<void> {
	const location = (theme as IWorkbenchFileIconTheme & { readonly location?: URI }).location;
	let document: IIconDocument = {};
	if (location) {
		try {
			document = parse((await fileService.readFile(location)).value.toString()) ?? {};
		} catch {
			// Names without icons, never another theme's.
		}
	}
	if (!preview.isConnected) {
		return;
	}
	const resolve = (path: string) => FileAccess.uriToBrowserUri(joinPath(dirname(location!), path)).toString(true);
	const window = DOM.getWindow(preview);
	const families = new Map<string, string>();
	for (const font of document.fonts ?? []) {
		const family = `picode-icons-${theme.id}-${font.id}`.replace(/[^\w-]/g, '-');
		families.set(font.id, family);
		if (!loadedFonts.has(family) && font.src[0]) {
			loadedFonts.add(family);
			window.document.fonts.add(new window.FontFace(family, `url("${resolve(font.src[0].path)}")`));
		}
	}
	const list = DOM.append(preview, DOM.$('.picode-icon-sample'));
	for (const sample of SAMPLES) {
		const row = DOM.append(list, DOM.$('.picode-icon-row'));
		const icon = DOM.append(row, DOM.$('span.picode-icon-glyph'));
		const id = sample.folder
			? document.folderNames?.[sample.name] ?? document.folder
			: document.fileNames?.[sample.name.toLowerCase()] ?? document.fileNames?.[sample.name]
			?? document.fileExtensions?.[sample.extension!] ?? document.languageIds?.[sample.language!] ?? document.file;
		const definition = id ? document.iconDefinitions?.[id] : undefined;
		if (definition?.iconPath && document.usesCurrentColor) {
			icon.classList.add('masked');
			icon.style.maskImage = `url("${resolve(definition.iconPath)}")`;
		} else if (definition?.iconPath) {
			const image = DOM.append(icon, DOM.$('img')) as HTMLImageElement;
			image.alt = '';
			image.src = resolve(definition.iconPath);
		} else if (definition?.fontCharacter) {
			const character = definition.fontCharacter;
			icon.textContent = character.startsWith('\\') ? String.fromCodePoint(parseInt(character.slice(1), 16)) : character;
			icon.style.fontFamily = families.get(definition.fontId ?? document.fonts?.[0]?.id ?? '') ?? '';
			icon.style.color = definition.fontColor ?? '';
		}
		DOM.append(row, DOM.$('span')).textContent = sample.name;
	}
	preview.classList.add('painted');
}
