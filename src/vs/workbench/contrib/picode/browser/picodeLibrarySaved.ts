/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * What the person marked in the Library (favorites, collections, hidden) and how they like to see
 * it. It stays on this computer: items are known by where their file is, which means nothing on
 * another one.
 */

import { Emitter } from '../../../../base/common/event.js';
import { Disposable, DisposableStore } from '../../../../base/common/lifecycle.js';
import { IStorageService, StorageScope, StorageTarget } from '../../../../platform/storage/common/storage.js';
import { IPicodeLibrarySaved, librarySavedOf } from './picodeArtifactsData.js';

const STORAGE_KEY = 'picode.library.saved';

export class PicodeLibrarySaved extends Disposable {
	private readonly _onDidChange = this._register(new Emitter<void>());
	/** Also when another window changed it. */
	readonly onDidChange = this._onDidChange.event;

	private _value: IPicodeLibrarySaved;
	get value(): IPicodeLibrarySaved { return this._value; }

	constructor(private readonly storageService: IStorageService) {
		super();
		this._value = this.read();
		this._register(storageService.onDidChangeValue(StorageScope.PROFILE, STORAGE_KEY, this._register(new DisposableStore()))(() => {
			this._value = this.read();
			this._onDidChange.fire();
		}));
	}

	update(change: Partial<IPicodeLibrarySaved>): void {
		this.storageService.store(STORAGE_KEY, JSON.stringify({ ...this._value, ...change }), StorageScope.PROFILE, StorageTarget.MACHINE);
	}

	private read(): IPicodeLibrarySaved {
		return librarySavedOf(this.storageService.get(STORAGE_KEY, StorageScope.PROFILE));
	}
}
