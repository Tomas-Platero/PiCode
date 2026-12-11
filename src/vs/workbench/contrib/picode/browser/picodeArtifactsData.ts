/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The Artifacts page's reading of its data, with no DOM in it: what the connector hands over
 * (`picode.artifacts.list`), the shared links the cloud answers, and which cards a tab, a search
 * and a type filter leave on screen.
 */

export type PicodeArtifactKind = 'image' | 'page' | 'document' | 'pdf' | 'sheet' | 'slides' | 'video' | 'audio';

export interface IPicodeArtifact {
	readonly id: string;
	readonly path: string;
	readonly name: string;
	readonly kind: PicodeArtifactKind;
	readonly sessionId: string;
	readonly sessionLabel: string;
	readonly createdAt: number;
	readonly size: number;
}

/** A link the account published, as `GET /v1/share` answers it. */
export interface IPicodeShare {
	readonly id: string;
	readonly name: string;
	readonly size: number;
	readonly createdAt: number;
}

export type PicodeArtifactsTab = 'all' | 'session' | 'shared';

const KINDS: ReadonlySet<string> = new Set(['image', 'page', 'document', 'pdf', 'sheet', 'slides', 'video', 'audio']);

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The connector's answer, keeping only rows that can be drawn. */
export function artifactsOf(value: unknown): IPicodeArtifact[] {
	if (!Array.isArray(value)) {
		return [];
	}
	return value.filter((row): row is IPicodeArtifact => isRecord(row)
		&& typeof row['id'] === 'string' && typeof row['path'] === 'string' && typeof row['name'] === 'string'
		&& typeof row['kind'] === 'string' && KINDS.has(row['kind'])
		&& typeof row['sessionId'] === 'string' && typeof row['sessionLabel'] === 'string'
		&& typeof row['createdAt'] === 'number' && typeof row['size'] === 'number');
}

/** The cloud's list of links, keeping only well-formed ones. */
export function sharesOf(value: unknown): IPicodeShare[] {
	const shares = isRecord(value) ? value['shares'] : undefined;
	if (!Array.isArray(shares)) {
		return [];
	}
	return shares.filter((row): row is IPicodeShare => isRecord(row)
		&& typeof row['id'] === 'string' && /^[A-Za-z0-9_-]{22}$/.test(row['id'])
		&& typeof row['name'] === 'string' && typeof row['size'] === 'number' && typeof row['createdAt'] === 'number');
}

/**
 * Which link belongs to which artifact. The cloud knows only a file's name and size, so a link
 * matches the artifact with the same name and size; the newest link wins when there are several.
 */
export function shareOfArtifact(artifact: IPicodeArtifact, shares: readonly IPicodeShare[]): IPicodeShare | undefined {
	return shares
		.filter(share => share.name === artifact.name && share.size === artifact.size)
		.sort((a, b) => b.createdAt - a.createdAt)[0];
}

export interface IPicodeArtifactsFilter {
	readonly tab: PicodeArtifactsTab;
	/** The session the chat has open, for the "This session" tab. */
	readonly sessionId?: string;
	readonly query: string;
	readonly kind?: PicodeArtifactKind;
}

export function visibleArtifacts(artifacts: readonly IPicodeArtifact[], shares: readonly IPicodeShare[], filter: IPicodeArtifactsFilter): IPicodeArtifact[] {
	const words = filter.query.toLowerCase().split(/\s+/).filter(word => word.length > 0);
	return artifacts.filter(artifact => {
		if (filter.tab === 'session' && artifact.sessionId !== filter.sessionId) {
			return false;
		}
		if (filter.tab === 'shared' && shareOfArtifact(artifact, shares) === undefined) {
			return false;
		}
		if (filter.kind !== undefined && artifact.kind !== filter.kind) {
			return false;
		}
		const haystack = `${artifact.name} ${artifact.sessionLabel}`.toLowerCase();
		return words.every(word => haystack.includes(word));
	});
}

/** `512 B`, `12 KB`, `3.4 MB`. */
export function sizeLabel(bytes: number): string {
	if (bytes < 1024) {
		return `${bytes} B`;
	}
	if (bytes < 1024 * 1024) {
		return `${Math.round(bytes / 1024)} KB`;
	}
	return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** The emoji each kind of card wears. */
export function kindEmoji(kind: PicodeArtifactKind): string {
	switch (kind) {
		case 'image': return '🖼️';
		case 'page': return '🌐';
		case 'document': return '📄';
		case 'pdf': return '📕';
		case 'sheet': return '📊';
		case 'slides': return '📽️';
		case 'video': return '🎬';
		case 'audio': return '🎵';
	}
}

/** Shared files have a ceiling (the cloud's `MAX_SHARE_BYTES`); bigger ones are told before uploading. */
export const PICODE_MAX_SHARE_BYTES = 4 * 1024 * 1024;

/** The public address of a link. */
export function shareUrl(siteUrl: string, id: string): string {
	return `${siteUrl.replace(/\/$/, '')}/s/${id}`;
}
