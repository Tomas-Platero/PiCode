/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** The Settings window's pure rules: search, tool switches and old account links. No DOM, so Node tests load it. */

/** Lower-cases and drops accents, so "configuración" matches "configuracion". */
export function normalizeSettingsQuery(text: string): string {
	return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/** Whether a page or row answers to the query, by its name or one of its keywords. An empty query matches everything. */
export function settingsMatches(query: string, label: string, keywords: readonly string[]): boolean {
	const q = normalizeSettingsQuery(query);
	if (!q) {
		return true;
	}
	return [label, ...keywords].some(word => normalizeSettingsQuery(word).includes(q));
}

/**
 * Where a Settings page that became part of *Your agent* lives now: that page, with the side panel
 * that holds what the old one had. Links, commands and the last page seen may still name them.
 * `command` is a page that lives outside this window: it is opened instead.
 */
export function settingsTarget(section: string): { readonly section: string; readonly panel?: string; readonly command?: { readonly id: string; readonly args: readonly string[] } } {
	switch (section) {
		case 'personalInstructions': return { section: 'chatAgent', panel: 'instructions' };
		case 'memory': return { section: 'chatAgent', panel: 'memory' };
		case 'gentle': return { section: 'chatAgent' };
		// The MCP servers are part of Connectors.
		case 'mcpServers': return { section: 'general', command: { id: 'picode.connectors.show', args: ['servers'] } };
		// What is installed for the agent is managed in the Store.
		case 'plugins': return { section: 'general', command: { id: 'picode.extensions.show', args: ['installed', 'agent'] } };
		case 'skills': return { section: 'general', command: { id: 'picode.extensions.show', args: ['installed', 'skill'] } };
		default: return { section };
	}
}

/** Whether a tool is on, given the list of tools turned off. */
export function toolEnabled(disabled: readonly string[] | undefined, name: string): boolean {
	return !(disabled ?? []).includes(name);
}

/** The list of tools turned off after switching one on or off; every other entry (MCP tools) is kept. */
export function toolsAfterToggle(disabled: readonly string[] | undefined, name: string, on: boolean): string[] {
	const rest = (disabled ?? []).filter(entry => entry !== name);
	return on ? rest : [...rest, name];
}

/** The Settings page an old account link names (`picode.account.open <page>`); unknown or none lands on the account itself. */
export function accountLinkTarget(page: string | undefined): 'account' | 'cloudSync' | 'connections' | 'privacy' {
	switch (page) {
		case 'sync': return 'cloudSync';
		case 'connections': return 'connections';
		case 'privacy': return 'privacy';
		// Pro features was folded into the account overview.
		default: return 'account';
	}
}

/**
 * The name a gallery theme is shown with. Some packages declare it as a translation key
 * (`%themeLabel%`) that only their own language files fill in; the package's name stands in.
 */
export function galleryThemeLabel(declared: string, packageName: string): string {
	return /^%[^%]+%$/.test(declared.trim()) ? packageName : declared;
}

/**
 * Whether a gallery theme is worth offering: not one the editor already ships (publisher
 * `vscode`), and not one already installed under the same name.
 */
export function offerGalleryTheme(publisher: string, label: string, installedLabels: readonly string[]): boolean {
	return publisher.toLowerCase() !== 'vscode' && !installedLabels.includes(label);
}

/** A theme's kind, from the editor's colour scheme (`dark`, `light`, `hcDark`, `hcLight`). */
export type ThemeKind = 'dark' | 'light' | 'hc';

export function themeKind(type: string): ThemeKind {
	return type === 'light' ? 'light' : type === 'hcDark' || type === 'hcLight' || type === 'hc' ? 'hc' : 'dark';
}

/** Whether a theme shows in the gallery for this search and kind filter. */
export function themeMatches(query: string, filter: ThemeKind | 'all', label: string, kind: ThemeKind): boolean {
	return (filter === 'all' || filter === kind) && settingsMatches(query, label, []);
}
