/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Codicon } from '../../../../base/common/codicons.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { IStorageService, StorageScope } from '../../../../platform/storage/common/storage.js';

export const PROFILE_ICONS = [Codicon.robot, Codicon.organization, Codicon.sparkle, Codicon.rocket, Codicon.code, Codicon.search, Codicon.shield, Codicon.tools, Codicon.beaker, Codicon.star, Codicon.heart, Codicon.globe] as const;
export const PROFILE_ICONS_KEY = 'picode.agentProfileIcons';

export function readProfileIcons(storage: IStorageService): Record<string, string> {
	try {
		const value: unknown = JSON.parse(storage.get(PROFILE_ICONS_KEY, StorageScope.PROFILE, '{}'));
		return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, string> : {};
	} catch {
		return {};
	}
}

export function profileIcon(storage: IStorageService, name: string | undefined, mode?: string): ThemeIcon {
	const id = name === undefined ? undefined : readProfileIcons(storage)[name];
	return PROFILE_ICONS.find(icon => icon.id === id) ?? (mode === 'full-delegation' ? Codicon.organization : Codicon.robot);
}

/** What each profile is good for, in a sentence or two. */
export const PROFILE_NOTES_KEY = 'picode.agentProfileNotes';

export function readProfileNotes(storage: IStorageService): Record<string, string> {
	try {
		const value: unknown = JSON.parse(storage.get(PROFILE_NOTES_KEY, StorageScope.PROFILE, '{}'));
		return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, string> : {};
	} catch {
		return {};
	}
}

/** A picture chosen for a profile, as a small PNG data URL; it wins over the icon when present. */
export const PROFILE_IMAGES_KEY = 'picode.agentProfileImages';

export function readProfileImages(storage: IStorageService): Record<string, string> {
	try {
		const value: unknown = JSON.parse(storage.get(PROFILE_IMAGES_KEY, StorageScope.PROFILE, '{}'));
		if (!value || typeof value !== 'object' || Array.isArray(value)) {
			return {};
		}
		// Only pictures this editor made: a data URL of an image, nothing that could point elsewhere.
		const images: Record<string, string> = {};
		for (const [name, url] of Object.entries(value)) {
			if (typeof url === 'string' && url.startsWith('data:image/png;base64,')) {
				images[name] = url;
			}
		}
		return images;
	} catch {
		return {};
	}
}

export function profileImage(storage: IStorageService, name: string | undefined): string | undefined {
	return name === undefined ? undefined : readProfileImages(storage)[name];
}

/** The profile's picture when it has one, else its icon: one element for every place a profile is shown. */
export function profileMark(storage: IStorageService, name: string | undefined, mode: string | undefined, className: string): HTMLElement {
	const image = profileImage(storage, name);
	if (image !== undefined) {
		const element = document.createElement('img');
		element.className = `${className} picode-profile-image`;
		element.src = image;
		element.alt = '';
		return element;
	}
	const element = document.createElement('span');
	element.className = `${className} ${ThemeIcon.asClassName(profileIcon(storage, name, mode))}`;
	return element;
}
