/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * PiCode's own pages (Artifacts, Extensions) open as editor tabs. In the Agent layout they take the
 * chat's place: the chat (the panel) steps aside while one is open, and comes back when the last one
 * closes. Opening a session brings the chat back, and then the pages have done their job and close.
 */

import { DisposableStore, toDisposable } from '../../../../base/common/lifecycle.js';
import { URI } from '../../../../base/common/uri.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { EditorInput } from '../../../common/editor/editorInput.js';
import { IEditorGroupsService } from '../../../services/editor/common/editorGroupsService.js';
import { IEditorService } from '../../../services/editor/common/editorService.js';
import { IWorkbenchLayoutService, Parts } from '../../../services/layout/browser/layoutService.js';
import { picodeLayoutOf } from './picodeLayoutStyle.js';

type PicodePage = EditorInput & { readonly resource: URI };
type PageClass = abstract new (...args: never[]) => PicodePage;

const pageClasses = new Set<PageClass>();
const isPage = (editor: EditorInput): editor is PicodePage => [...pageClasses].some(page => editor instanceof page);

let chatSteppedAside: DisposableStore | undefined;

export async function openPicodePage<T extends PicodePage>(accessor: ServicesAccessor, page: abstract new (...args: never[]) => T, create: () => T): Promise<void> {
	const editorService = accessor.get(IEditorService);
	const layoutService = accessor.get(IWorkbenchLayoutService);
	const configurationService = accessor.get(IConfigurationService);
	const groupsService = accessor.get(IEditorGroupsService);
	pageClasses.add(page);
	// Opened from Settings, the page takes its place: behind that window it would not be seen.
	if (groupsService.activeModalEditorPart && !await groupsService.activeModalEditorPart.close()) {
		return;
	}
	const input = editorService.editors.find(editor => editor instanceof page) ?? create();
	// A page moved to its own window is shown there; only one in this window takes the chat's place.
	const inMainWindow = () => groupsService.mainPart.groups.some(group => group.editors.some(isPage));
	const detached = groupsService.groups.find(group => group.contains(input) && !groupsService.mainPart.groups.includes(group));
	if (detached) {
		await detached.openEditor(input, { pinned: true });
		detached.focus();
		return;
	}
	await editorService.openEditor(input, { pinned: true });
	if (picodeLayoutOf(configurationService) !== 'agent' || chatSteppedAside || !layoutService.isVisible(Parts.PANEL_PART)) {
		return;
	}
	const store = new DisposableStore();
	chatSteppedAside = store;
	store.add(toDisposable(() => { chatSteppedAside = undefined; }));
	layoutService.setPartHidden(true, Parts.PANEL_PART);
	let closing = false;
	store.add(editorService.onDidCloseEditor(event => {
		if (isPage(event.editor) && !inMainWindow() && !closing) {
			closing = true;
			layoutService.setPartHidden(false, Parts.PANEL_PART);
			store.dispose();
		}
	}));
	store.add(layoutService.onDidChangePartVisibility(event => {
		if (event.partId === Parts.PANEL_PART && event.visible && !closing) {
			closing = true;
			const open = editorService.editors.filter(isPage);
			store.dispose();
			for (const editor of open) {
				void editorService.closeEditors(editorService.findEditors(editor));
			}
		}
	}));
}
