/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * In the Editor layout a page opened from an activity bar icon stands alone: no tab strip, no side
 * bar, its icon marked. Anything else taking its place closes it, and the side bar comes back.
 */

import { Disposable, MutableDisposable, IDisposable } from '../../../../base/common/lifecycle.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { IStorageService, StorageScope, StorageTarget } from '../../../../platform/storage/common/storage.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { EditorInput } from '../../../common/editor/editorInput.js';
import { picodeActivityPages, setPicodeShownActivityPage } from '../../../common/picodeActivityPages.js';
import { IEditorGroupsService } from '../../../services/editor/common/editorGroupsService.js';
import { IEditorService } from '../../../services/editor/common/editorService.js';
import { IWorkbenchLayoutService, Parts } from '../../../services/layout/browser/layoutService.js';
import { PICODE_LAYOUT_SETTING, picodeLayoutOf } from './picodeLayoutStyle.js';

const RESTORE_SIDE_BAR = 'picode.activityPage.restoreSideBar';

function pageIdOf(editor: EditorInput): string | undefined {
	return [...picodeActivityPages].find(([, page]) => page.shows?.(editor))?.[0];
}

class PicodeActivityPageModeContribution extends Disposable implements IWorkbenchContribution {
	static readonly ID = 'workbench.contrib.picodeActivityPageMode';

	private readonly noTabs = this._register(new MutableDisposable<IDisposable>());
	private shown = false;
	private scheduled = false;

	constructor(
		@IEditorGroupsService private readonly editorGroupsService: IEditorGroupsService,
		@IEditorService editorService: IEditorService,
		@IWorkbenchLayoutService private readonly layoutService: IWorkbenchLayoutService,
		@IConfigurationService private readonly configurationService: IConfigurationService,
		@IStorageService private readonly storageService: IStorageService,
	) {
		super();
		this._register(editorService.onDidActiveEditorChange(() => this.schedule()));
		this._register(editorService.onDidCloseEditor(() => this.schedule()));
		this._register(configurationService.onDidChangeConfiguration(event => {
			if (event.affectsConfiguration(PICODE_LAYOUT_SETTING)) {
				this.schedule();
			}
		}));
		// Asking for the side bar (another icon, a shortcut) means leaving the page.
		this._register(layoutService.onDidChangePartVisibility(event => {
			if (event.partId === Parts.SIDEBAR_PART && event.visible && this.shown) {
				this.storageService.remove(RESTORE_SIDE_BAR, StorageScope.WORKSPACE);
				this.closeShown();
			}
		}));
		this.schedule();
	}

	/** After the editor change has settled: closing an editor from inside its own event is not safe. */
	private schedule(): void {
		if (!this.scheduled) {
			this.scheduled = true;
			queueMicrotask(() => {
				this.scheduled = false;
				if (!this._store.isDisposed) {
					this.update();
				}
			});
		}
	}

	private closeShown(): void {
		const group = this.editorGroupsService.mainPart.activeGroup;
		if (group.activeEditor && pageIdOf(group.activeEditor)) {
			void group.closeEditor(group.activeEditor);
		}
	}

	private update(): void {
		const editorLayout = picodeLayoutOf(this.configurationService) === 'editor';
		const main = this.editorGroupsService.mainPart;
		if (editorLayout) {
			// With no tab to come back to it, a page something else covered is a closed page.
			for (const group of main.groups) {
				for (const editor of group.editors) {
					if (editor !== group.activeEditor && pageIdOf(editor)) {
						void group.closeEditor(editor, { preserveFocus: true });
					}
				}
			}
		}
		const active = main.activeGroup.activeEditor;
		const id = active ? pageIdOf(active) : undefined;
		// In the Agent layout the page takes the chat's place and the side bar stays: only its icon is marked.
		if (!editorLayout && id && picodeActivityPages.get(id)?.applies(this.configurationService)) {
			this.shown = false;
			this.noTabs.clear();
			setPicodeShownActivityPage({ id, close: () => this.closeShown() });
			return;
		}
		this.shown = editorLayout && !!id;
		if (editorLayout && id) {
			this.noTabs.value ??= main.enforcePartOptions({ showTabs: 'none' });
			if (this.layoutService.isVisible(Parts.SIDEBAR_PART)) {
				this.storageService.store(RESTORE_SIDE_BAR, true, StorageScope.WORKSPACE, StorageTarget.MACHINE);
				this.layoutService.setPartHidden(true, Parts.SIDEBAR_PART);
			}
			setPicodeShownActivityPage({ id, close: () => this.closeShown() });
			return;
		}
		this.noTabs.clear();
		if (this.storageService.getBoolean(RESTORE_SIDE_BAR, StorageScope.WORKSPACE, false)) {
			this.storageService.remove(RESTORE_SIDE_BAR, StorageScope.WORKSPACE);
			this.layoutService.setPartHidden(false, Parts.SIDEBAR_PART);
		}
		setPicodeShownActivityPage(undefined);
	}
}

registerWorkbenchContribution2(PicodeActivityPageModeContribution.ID, PicodeActivityPageModeContribution, WorkbenchPhase.AfterRestored);
