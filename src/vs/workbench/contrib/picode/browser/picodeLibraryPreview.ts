/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The little sheet of a Library item: the picture itself or the first lines of a document. What was
 * read is kept, so drawing the page again never blinks.
 */

import { $, append, clearNode } from '../../../../base/browser/dom.js';
import { Disposable, toDisposable } from '../../../../base/common/lifecycle.js';
import { URI } from '../../../../base/common/uri.js';
import { IFileService } from '../../../../platform/files/common/files.js';
import { IPicodeArtifact } from './picodeArtifactsData.js';

/** Pictures larger than this show their icon instead of a thumbnail. */
const MAX_THUMBNAIL_BYTES = 12 * 1024 * 1024;
const MAX_PREVIEW_TEXT_BYTES = 64 * 1024;
const MAX_LINES = 24;

interface ITextLine {
	readonly text: string;
	readonly heading: boolean;
}

type Preview = { readonly key: string; readonly url?: string; readonly lines?: readonly ITextLine[] };

export class PicodeLibraryPreviews extends Disposable {
	private readonly known = new Map<string, Preview>();

	constructor(private readonly fileService: IFileService) {
		super();
		this._register(toDisposable(() => this.known.forEach(one => one.url && URL.revokeObjectURL(one.url))));
	}

	/** Draws it in `sheet`; the icon already there stays when the file cannot be read. */
	async fill(artifact: IPicodeArtifact, sheet: HTMLElement, lines = 9): Promise<void> {
		const key = `${artifact.path}:${artifact.size}:${artifact.createdAt}`;
		const known = this.known.get(artifact.id);
		if (known?.key === key) {
			this.draw(known, artifact, sheet, lines);
			return;
		}
		try {
			const preview = await this.read(artifact, key);
			if (!preview || this._store.isDisposed) {
				return;
			}
			const before = this.known.get(artifact.id);
			if (before?.url) {
				URL.revokeObjectURL(before.url);
			}
			this.known.set(artifact.id, preview);
			this.draw(preview, artifact, sheet, lines);
		} catch {
			// Unreadable right now (moved, locked, still being written): the icon says what it is.
		}
	}

	private async read(artifact: IPicodeArtifact, key: string): Promise<Preview | undefined> {
		if (artifact.kind === 'link') {
			// Only the address itself: nothing is asked of the site.
			const address = URI.parse(artifact.path);
			const rest = address.path.replace(/\/$/, '');
			return { key, lines: [{ text: address.authority.replace(/^www\./, ''), heading: true }, ...(rest ? [{ text: rest.slice(0, 160), heading: false }] : [])] };
		}
		if (artifact.kind === 'image' && artifact.size <= MAX_THUMBNAIL_BYTES) {
			const bytes = (await this.fileService.readFile(URI.file(artifact.path))).value.buffer;
			const type = artifact.name.toLowerCase().endsWith('.svg') ? 'image/svg+xml' : '';
			return { key, url: URL.createObjectURL(new Blob([bytes.slice().buffer], type ? { type } : {})) };
		}
		if (artifact.kind === 'document' && /\.(md|markdown|txt)$/i.test(artifact.name) || artifact.kind === 'page' || artifact.kind === 'sheet' && /\.csv$/i.test(artifact.name)) {
			const content = (await this.fileService.readFile(URI.file(artifact.path), { length: MAX_PREVIEW_TEXT_BYTES })).value.toString();
			const lines = (artifact.kind === 'page' ? pageText(content) : content).split(/\r?\n/).map(line => line.trim()).filter(line => line.length > 0).slice(0, MAX_LINES);
			return { key, lines: lines.map((line, index) => ({ text: line.replace(/^#{1,6}\s+/, '').slice(0, 160), heading: index === 0 || /^#{1,3}\s/.test(line) })) };
		}
		return undefined;
	}

	private draw(preview: Preview, artifact: IPicodeArtifact, sheet: HTMLElement, lines: number): void {
		if (preview.url) {
			clearNode(sheet);
			sheet.classList.add('picture');
			append(sheet, $('img', { src: preview.url, alt: artifact.name, draggable: 'false' }));
		} else if (preview.lines?.length) {
			clearNode(sheet);
			sheet.classList.add('text');
			for (const line of preview.lines.slice(0, lines)) {
				append(sheet, $(line.heading ? 'strong' : 'span')).textContent = line.text;
			}
		}
	}
}

/** The readable words of a page: its title, then its text, without tags or scripts. */
export function pageText(html: string): string {
	const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '';
	const body = html
		.replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, ' ')
		.replace(/<\/(p|div|h[1-6]|li|section|article|br)>/gi, '\n')
		.replace(/<[^>]+>/g, ' ')
		.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, '\'').replace(/&amp;/g, '&');
	return `${title.trim()}\n${body}`.split('\n').map(line => line.replace(/\s+/g, ' ').trim()).join('\n');
}
