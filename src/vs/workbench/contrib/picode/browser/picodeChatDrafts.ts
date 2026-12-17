/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { URI } from '../../../../base/common/uri.js';
import { IStorageService, StorageScope, StorageTarget } from '../../../../platform/storage/common/storage.js';

/** The most drafts the remembered words keep; the oldest is dropped past it. */
const MAX_DRAFTS = 20;

/**
 * The unsent words of the Editor layout's draft tabs, kept under the draft's own resource.
 *
 * A `+` conversation has no name and no history yet, so what tells one open draft from another is
 * what was typed in it. The text lives per resource, remembered per window: switching tabs gives a
 * draft its words back, and a draft that still had words when PiCode closed is restored next time.
 */
export class PicodeChatDrafts {

	private static readonly STORAGE_KEY = 'picode.chat.drafts';

	private readonly texts = new Map<string, string>();

	constructor(private readonly storageService: IStorageService) {
		this.load();
	}

	/** The words a draft holds, if it holds any. */
	get(resource: URI | string): string | undefined {
		return this.texts.get(keyOf(resource));
	}

	/** Whether a draft holds words worth keeping (and asking about before throwing away). */
	has(resource: URI | string): boolean {
		return this.texts.has(keyOf(resource));
	}

	/** Remembers what was typed in a draft; returns whether what it holds is different now. */
	set(resource: URI | string, text: string): boolean {
		const key = keyOf(resource);
		const previous = this.texts.get(key);
		if (text.trim().length === 0) {
			if (previous === undefined) {
				return false;
			}
			this.texts.delete(key);
			this.persist();
			return true;
		}
		if (previous === text) {
			return false;
		}
		this.texts.delete(key);
		this.texts.set(key, text);
		while (this.texts.size > MAX_DRAFTS) {
			const oldest = this.texts.keys().next().value;
			if (oldest === undefined) {
				break;
			}
			this.texts.delete(oldest);
		}
		this.persist();
		return true;
	}

	/** Forgets a draft's words (it was closed, or became a conversation of its own). */
	delete(resource: URI | string): void {
		if (!this.texts.delete(keyOf(resource))) {
			return;
		}
		this.persist();
	}

	private load(): void {
		const raw = this.storageService.get(PicodeChatDrafts.STORAGE_KEY, StorageScope.WORKSPACE);
		if (!raw) {
			return;
		}
		try {
			const parsed: unknown = JSON.parse(raw);
			if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
				for (const [key, text] of Object.entries(parsed as Record<string, unknown>)) {
					if (typeof text === 'string' && text.trim().length > 0) {
						this.texts.set(key, text);
					}
				}
			}
		} catch {
			// A broken remembered value simply means no remembered words.
		}
	}

	private persist(): void {
		const entries: Record<string, string> = {};
		for (const [key, text] of this.texts) {
			entries[key] = text;
		}
		this.storageService.store(PicodeChatDrafts.STORAGE_KEY, JSON.stringify(entries), StorageScope.WORKSPACE, StorageTarget.MACHINE);
	}
}

function keyOf(resource: URI | string): string {
	return typeof resource === 'string' ? resource : resource.toString();
}
