/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** What a file PiCode made looks like and how it opens, the same in the Library and in the chat. */

import { Codicon } from '../../../../base/common/codicons.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { URI } from '../../../../base/common/uri.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { IOpenerService } from '../../../../platform/opener/common/opener.js';
import { IEditorService } from '../../../services/editor/common/editorService.js';
import { IPicodeArtifact, PicodeArtifactKind } from './picodeArtifactsData.js';
import { PICODE_OPEN_IMAGE_COMMAND_ID } from './picodeImageViewer.js';

export const KIND_ICONS: Readonly<Record<PicodeArtifactKind, ThemeIcon>> = {
	document: Codicon.note,
	page: Codicon.globe,
	image: Codicon.fileMedia,
	pdf: Codicon.filePdf,
	sheet: Codicon.table,
	slides: Codicon.preview,
	video: Codicon.deviceCameraVideo,
	audio: Codicon.unmute,
	link: Codicon.link,
};

type Openable = Pick<IPicodeArtifact, 'path' | 'name' | 'kind'>;

/** Opens it in its viewer. `images` are the pictures on screen, so the viewer's arrows go through them. */
export async function openPicodeArtifact(accessor: ServicesAccessor, artifact: Openable, images: readonly Openable[] = []): Promise<void> {
	const commandService = accessor.get(ICommandService);
	const editorService = accessor.get(IEditorService);
	const openerService = accessor.get(IOpenerService);
	if (artifact.kind === 'link') {
		await openerService.open(URI.parse(artifact.path), { openExternal: true });
		return;
	}
	const resource = URI.file(artifact.path);
	// A spreadsheet or Word document, drawn by the connector; the computer's program if it cannot.
	const preview = () => commandService.executeCommand('picode.artifacts.preview', resource.fsPath)
		.catch(() => openerService.open(resource, { openExternal: true }));
	switch (artifact.kind) {
		case 'image': {
			const index = images.findIndex(one => one.path === artifact.path);
			await commandService.executeCommand(PICODE_OPEN_IMAGE_COMMAND_ID, {
				images: (index < 0 ? [artifact] : images).map(one => ({ resource: URI.file(one.path).toString(), name: one.name })), index: Math.max(0, index),
			});
			return;
		}
		case 'page':
			await commandService.executeCommand('workbench.action.browser.openFile', resource).catch(() => openerService.open(resource, { openExternal: true }));
			return;
		case 'document':
			if (/\.(md|markdown)$/i.test(artifact.name)) {
				await commandService.executeCommand('markdown.showPreview', resource);
			} else if (/\.txt$/i.test(artifact.name)) {
				await editorService.openEditor({ resource });
			} else {
				await preview();
			}
			return;
		case 'sheet':
			await preview();
			return;
		case 'pdf':
		case 'video':
		case 'audio':
			// The editor's own viewers take these by their extension.
			await editorService.openEditor({ resource, options: { pinned: true } });
			return;
		default:
			// Slides open in the program the computer uses for them.
			await openerService.open(resource, { openExternal: true });
	}
}
