/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved. Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

import type { OnboardingSyncDriver } from './picodeOnboardingSync.js';

interface Channel {
	call<T = unknown>(command: string, args?: unknown): Promise<T>;
}

interface ConflictPreview {
	readonly localResource: unknown;
	readonly remoteResource: unknown;
	readonly previewResource: { readonly path?: string };
}

interface ConflictGroup {
	readonly profile: { readonly id?: string; readonly name?: string; readonly isDefault?: boolean };
	readonly syncResource: string;
	readonly conflicts: readonly ConflictPreview[];
}

/** Adapts the shared process's existing manual-sync protocol for the setup window. */
export class OnboardingSyncChannelDriver implements OnboardingSyncDriver {
	private conflictsById = new Map<string, { group: ConflictGroup; preview: ConflictPreview }>();
	private readonly idsByResource = new Map<string, string>();
	private nextId = 0;
	private readonly sync: Channel;
	private readonly auto: Channel;
	private readonly syncHomePath: string;

	constructor(sync: Channel, auto: Channel, syncHomePath: string) {
		this.sync = sync;
		this.auto = auto;
		this.syncHomePath = syncHomePath.replace(/\/+$/, '');
	}

	create(): Promise<string> { return this.sync.call<string>('createManualSyncTask', { strict: true }); }
	async merge(task: string): Promise<void> { await this.sync.call('manualSync/merge', [task]); }
	async apply(task: string): Promise<void> { await this.sync.call('manualSync/apply', [task]); }
	async stop(task: string): Promise<void> { await this.sync.call('manualSync/stop', [task]); }
	async turnOn(): Promise<void> { await this.auto.call('turnOn'); }

	async conflicts(): Promise<readonly string[]> {
		const [, groups] = await this.sync.call<[unknown, readonly ConflictGroup[]]>('_getInitialData');
		this.conflictsById.clear();
		for (const group of groups) {
			for (const preview of group.conflicts) {
				const key = JSON.stringify([group.profile, group.syncResource, preview.previewResource]);
				let id = this.idsByResource.get(key);
				if (id === undefined) {
					id = String(this.nextId++);
					this.idsByResource.set(key, id);
				}
				this.conflictsById.set(id, { group, preview });
			}
		}
		return [...this.conflictsById.keys()];
	}

	describe(): readonly { id: string; resource: string; profile: string; item: string | undefined }[] {
		return [...this.conflictsById].map(([id, { group, preview }]) => ({
			id,
			resource: group.syncResource,
			profile: group.profile.name ?? '',
			item: this.relativeItem(group, preview.previewResource.path),
		}));
	}

	private relativeItem(group: ConflictGroup, path: string | undefined): string | undefined {
		const profile = group.profile.isDefault === false ? `${group.profile.id}/` : '';
		const root = `${this.syncHomePath}/${profile}${group.syncResource}/preview/`;
		if (!this.syncHomePath || !path?.startsWith(root)) {
			return undefined;
		}
		const name = path.slice(root.length);
		return name.length > 0 && !name.split('/').includes('..') ? name : undefined;
	}

	async accept(id: string, side: 'local' | 'remote'): Promise<void> {
		const entry = this.conflictsById.get(id);
		if (entry === undefined) {
			throw new Error('Sync conflict is no longer available');
		}
		const resource = { profile: entry.group.profile, syncResource: entry.group.syncResource };
		const chosen = side === 'local' ? entry.preview.localResource : entry.preview.remoteResource;
		await this.sync.call('accept', [resource, chosen, undefined, false]);
	}
}
