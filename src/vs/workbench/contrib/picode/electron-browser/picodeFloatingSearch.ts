/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { getCodiconFontCharacters } from '../../../../base/common/codiconsUtil.js';
import { Disposable, DisposableStore, MutableDisposable } from '../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { ipcRenderer } from '../../../../base/parts/sandbox/electron-browser/globals.js';
import { IInstantiationService } from '../../../../platform/instantiation/common/instantiation.js';
import { FLOATING_SEARCH_CHANNEL, FLOATING_SEARCH_RESULTS_CHANNEL, FloatingSearchRequest, IFloatingSearchResults } from '../../../../platform/window/common/picodeQuickEntry.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { createPicodeSearchModel, IPicodeSearchModel } from '../browser/picodeAgentSearch.js';
import { IPicodeSearchEntry } from '../browser/picodeSearchSources.js';

/** A click can cross with newer results on its way here, so the last few lists are remembered. */
const REMEMBERED_LISTS = 5;

/**
 * The searching half of the search over any program (the box is
 * `code/electron-main/picodeSearchWindow.ts`): this window looks, sends what it finds to be drawn
 * there, and opens what the person picks.
 */
class PicodeFloatingSearch extends Disposable implements IWorkbenchContribution {

	static readonly ID = 'workbench.contrib.picodeFloatingSearch';

	private readonly searching = this._register(new MutableDisposable<DisposableStore>());
	private model: IPicodeSearchModel | undefined;
	private revision = 0;
	private readonly lists = new Map<number, IPicodeSearchEntry[]>();

	constructor(@IInstantiationService private readonly instantiationService: IInstantiationService) {
		super();
		const onRequest = (_: unknown, request: unknown) => this.handle(request as FloatingSearchRequest);
		ipcRenderer.on(FLOATING_SEARCH_CHANNEL, onRequest);
		this._register({ dispose: () => ipcRenderer.removeListener(FLOATING_SEARCH_CHANNEL, onRequest) });
	}

	private handle(request: FloatingSearchRequest): void {
		if (request.type === 'search') {
			const model = this.model ?? this.start();
			model.search(request.query, model.filters.find(filter => filter.id === request.filter)?.id ?? 'all');
			return;
		}
		const entry = request.type === 'open' ? this.lists.get(request.revision)?.[request.index] : undefined;
		this.searching.clear();
		this.model = undefined;
		this.lists.clear();
		entry?.run();
	}

	private start(): IPicodeSearchModel {
		const store = this.searching.value = new DisposableStore();
		const model = this.model = store.add(this.instantiationService.invokeFunction(createPicodeSearchModel));
		store.add(model.onDidChange(() => this.show(model)));
		return model;
	}

	private show(model: IPicodeSearchModel): void {
		const revision = ++this.revision;
		const entries = model.entries();
		this.lists.set(revision, entries);
		this.lists.delete(revision - REMEMBERED_LISTS);
		const characters = getCodiconFontCharacters();
		const character = (icon: ThemeIcon) => String.fromCodePoint(characters[icon.id] ?? 0x20);
		const results: IFloatingSearchResults = {
			revision,
			query: model.query,
			filter: model.filter,
			filters: model.filters.map(({ id, label, icon }) => ({ id, label, icon: character(icon), count: model.count(id) })),
			entries: entries.map(({ section, icon, label, detail, open }) => ({ section, icon: character(icon), label, detail, open })),
			empty: entries.length === 0 ? model.emptyMessage() : undefined,
		};
		ipcRenderer.send(FLOATING_SEARCH_RESULTS_CHANNEL, results);
	}
}

registerWorkbenchContribution2(PicodeFloatingSearch.ID, PicodeFloatingSearch, WorkbenchPhase.BlockRestore);
