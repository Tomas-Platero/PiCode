/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The files an answer made, as cards under it that open them. The connector writes the block
 * (` ```picode-files `, `agent-cards.ts`) when the answer ends and when a chat is reopened.
 */

import './media/picodeChatFileCards.css';
import { $, addDisposableListener, append, EventType } from '../../../../base/browser/dom.js';
import { Disposable, DisposableStore } from '../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { URI } from '../../../../base/common/uri.js';
import { localize } from '../../../../nls.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IFileService } from '../../../../platform/files/common/files.js';
import { IInstantiationService } from '../../../../platform/instantiation/common/instantiation.js';
import { registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { registerNativeCodeBlockRenderer } from '../../chat/browser/widget/chatContentParts/chatNativeCodeBlocks.js';
import { KIND_ICONS, openPicodeArtifact } from './picodeArtifactOpen.js';
import { PICODE_SHOW_ARTIFACTS_COMMAND_ID } from './picodeArtifacts.js';
import { answerFilesOf, IPicodeAnswerFile, sizeLabel } from './picodeArtifactsData.js';
import { PicodeLibraryPreviews } from './picodeLibraryPreview.js';

const FILES_LANGUAGE = 'picode-files';
/** An answer that made a whole site shows a few; the Library has them all. */
const MAX_CARDS = 3;

function kindLabel(kind: IPicodeAnswerFile['kind']): string {
	switch (kind) {
		case 'document': return localize('picode.fileCard.document', "Document");
		case 'page': return localize('picode.fileCard.page', "Web page");
		case 'image': return localize('picode.fileCard.image', "Image");
		case 'pdf': return localize('picode.fileCard.pdf', "PDF");
		case 'sheet': return localize('picode.fileCard.sheet', "Spreadsheet");
		case 'slides': return localize('picode.fileCard.slides', "Presentation");
		case 'video': return localize('picode.fileCard.video', "Video");
		case 'audio': return localize('picode.fileCard.audio', "Audio");
	}
}

class PicodeChatFileCards extends Disposable {
	static readonly ID = 'workbench.contrib.picodeChatFileCards';

	private readonly previews: PicodeLibraryPreviews;

	constructor(
		@IFileService private readonly fileService: IFileService,
		@ICommandService private readonly commandService: ICommandService,
		@IInstantiationService private readonly instantiationService: IInstantiationService,
	) {
		super();
		this.previews = this._register(new PicodeLibraryPreviews(fileService));
		this._register(registerNativeCodeBlockRenderer(FILES_LANGUAGE, { render: (text, complete) => this.render(text, complete) }));
	}

	private render(text: string, complete: boolean): { element: HTMLElement; dispose(): void } {
		const store = new DisposableStore();
		const element = $('.picode-file-cards');
		const files = complete ? answerFilesOf(text) : [];
		for (const file of files.slice(0, MAX_CARDS)) {
			this.card(element, file, store);
		}
		if (files.length > MAX_CARDS) {
			const more = append(element, $('button.picode-file-more', { type: 'button' }));
			more.textContent = localize('picode.fileCard.more', "{0} more in the Library", files.length - MAX_CARDS);
			store.add(addDisposableListener(more, EventType.CLICK, () => void this.commandService.executeCommand(PICODE_SHOW_ARTIFACTS_COMMAND_ID)));
		}
		return { element, dispose: () => store.dispose() };
	}

	private card(parent: HTMLElement, file: IPicodeAnswerFile, store: DisposableStore): void {
		const open = localize('picode.artifacts.open', "Open");
		const card = append(parent, $(`button.picode-file-card.kind-${file.kind}`, { type: 'button', title: file.path, 'aria-label': localize('picode.library.openNamed', "Open {0}", file.name) }));
		const sheet = append(card, $('span.picode-file-sheet', { 'aria-hidden': 'true' }));
		append(sheet, $(`span${ThemeIcon.asCSSSelector(KIND_ICONS[file.kind])}`));
		const names = append(card, $('span.picode-file-names'));
		append(names, $('strong')).textContent = file.name;
		const detail = append(names, $('span.picode-file-detail'));
		detail.textContent = kindLabel(file.kind);
		append(card, $('span.picode-file-open', { 'aria-hidden': 'true' })).textContent = open;
		store.add(addDisposableListener(card, EventType.CLICK, () => void this.instantiationService.invokeFunction(openPicodeArtifact, file)));
		void this.fileService.stat(URI.file(file.path)).then(info => {
			if (store.isDisposed) {
				return;
			}
			detail.textContent = `${kindLabel(file.kind)} · ${sizeLabel(info.size)}`;
			void this.previews.fill({ ...file, id: file.path, size: info.size, createdAt: info.mtime, sessionId: '', sessionLabel: '' }, sheet, 5);
		}, () => card.classList.add('gone')); // moved or deleted since: there is nothing to open
	}
}

registerWorkbenchContribution2(PicodeChatFileCards.ID, PicodeChatFileCards, WorkbenchPhase.BlockStartup);
