/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * What the Store puts in front (docs/TIENDA.md): the pieces PiCode's team picked, what each one is
 * good for, the packs and the big slides, and the small rules of the page. Everything else is found
 * by searching. Kept apart from the page so it can be tested.
 */

import { localize } from '../../../../nls.js';

export type StoreKind = 'app' | 'skill' | 'agent' | 'extension' | 'theme';
export type StoreGoal = 'web' | 'docs' | 'week' | 'code' | 'design' | 'look';
/**
 * Who stands behind a piece: PiCode makes it, PiCode read it, its publisher proved who they are
 * (extensions), or nobody has looked at it.
 */
/** Whether an installed package came from the store under that very name, and not from a link that calls itself the same. */
export function isFromStore(name: string, source: string | undefined): boolean {
	return source === undefined || source === `npm:${name}` || source.startsWith(`npm:${name}@`);
}

/** Whether removing a skill may take its whole folder: never the one where the skills are kept. */
export function isOneSkill(folder: string, otherSkillsInside: boolean): boolean {
	return folder.toLowerCase() !== 'skills' && !otherSkillsInside;
}

export type StoreTrust = 'picode' | 'reviewed' | 'verified' | 'unreviewed';
/** What a piece can do, said on its page and before installing one nobody has read. */
export type StoreNeed = 'internet' | 'account' | 'read' | 'run';
export type StoreScene = 'web' | 'calendar' | 'write' | 'bug' | 'app';
export type StoreTab = 'discover' | 'installed' | 'updates';

export const STORE_KINDS: readonly StoreKind[] = ['app', 'skill', 'agent', 'extension', 'theme'];
export const STORE_GOALS: readonly StoreGoal[] = ['web', 'docs', 'week', 'code', 'design', 'look'];

/** A theme's own colours: editor, side bar, and three of its accents. */
export type StorePalette = readonly [editor: string, side: string, first: string, second: string, third: string];

export interface IStorePick {
	readonly kind: StoreKind;
	/** The app's name in PiCode's list, `owner/repo/skill`, the package's name or `publisher.name`. */
	readonly id: string;
	readonly title: string;
	readonly description: string;
	readonly goals: readonly StoreGoal[];
	readonly publisher: string;
	/** What its sign is drawn and tinted with: deep enough to read on a pale tint of itself. */
	readonly color: string;
	readonly needs: readonly StoreNeed[];
	/** Things to ask for, the way a person would. */
	readonly asks: readonly string[];
	/** A codicon's name, for what has no logo of its own. */
	readonly icon?: string;
	/** The exact version PiCode's team read, for skills that live elsewhere. */
	readonly commit?: string;
	readonly palette?: StorePalette;
	/** The theme to apply, when the extension brings several. */
	readonly theme?: string;
}

export interface IStorePack {
	readonly id: string;
	readonly title: string;
	readonly description: string;
	/** What its cards glow with. */
	readonly color: string;
	readonly scene: StoreScene;
	readonly goals: readonly StoreGoal[];
	/** Keys of the pieces it brings. */
	readonly pieces: readonly string[];
	readonly asks: readonly string[];
}

/** One of the big slides: a pack or a piece, and how it is painted. */
export interface IStoreFeature {
	readonly pack?: string;
	readonly pick?: string;
	/** What its slide glows with. */
	readonly color: string;
	readonly scene: StoreScene;
}

/** The ids of the apps a pack brings, in its order. */
export function appsOf(pack: IStorePack): string[] {
	return pack.pieces.filter(piece => piece.startsWith('app:')).map(piece => piece.slice('app:'.length));
}

export function storeKey(kind: StoreKind, id: string): string {
	return `${kind}:${id.toLowerCase()}`;
}

export function kindLabel(kind: StoreKind): string {
	switch (kind) {
		case 'app': return localize('picode.store.kind.apps', "Apps");
		case 'skill': return localize('picode.store.kind.skills', "Skills");
		case 'agent': return localize('picode.store.kind.agent', "For the agent");
		case 'extension': return localize('picode.store.kind.extensions', "Extensions");
		case 'theme': return localize('picode.store.kind.themes', "Themes");
	}
}

/** One of them: what a card or a page says it is. */
export function kindName(kind: StoreKind): string {
	switch (kind) {
		case 'app': return localize('picode.store.kind.app', "App");
		case 'skill': return localize('picode.store.kind.skill', "Skill");
		case 'agent': return localize('picode.store.kind.agent', "For the agent");
		case 'extension': return localize('picode.store.kind.extension', "Extension");
		case 'theme': return localize('picode.store.kind.theme', "Theme");
	}
}

/** What the kind is, said once under its filter. */
export function kindHint(kind: StoreKind): string {
	switch (kind) {
		case 'app': return localize('picode.store.hint.app', "Connect the services you already use and ask about them in the chat.");
		case 'skill': return localize('picode.store.hint.skill', "They teach PiCode to do a particular job well.");
		case 'agent': return localize('picode.store.hint.agent', "New tools for PiCode, like searching the web or drawing charts.");
		case 'extension': return localize('picode.store.hint.extension', "Languages and tools for the editor.");
		case 'theme': return localize('picode.store.hint.theme', "Colours for the whole editor.");
	}
}

export function goalLabel(goal: StoreGoal): string {
	switch (goal) {
		case 'web': return localize('picode.store.goal.web', "Run a website");
		case 'docs': return localize('picode.store.goal.docs', "Work with documents");
		case 'week': return localize('picode.store.goal.week', "Organize my week");
		case 'code': return localize('picode.store.goal.code', "Write code");
		case 'design': return localize('picode.store.goal.design', "Design");
		case 'look': return localize('picode.store.goal.look', "Change how it looks");
	}
}

/** What each goal's card glows with. */
export const GOAL_COLORS: Readonly<Record<StoreGoal, string>> = {
	web: '#ff6a3d',
	docs: '#f0529c',
	week: '#3b82f6',
	code: '#14b895',
	design: '#8b5cf6',
	look: '#e0a021',
};

export function trustLabel(trust: StoreTrust): string {
	switch (trust) {
		case 'picode': return localize('picode.store.trust.picode', "By PiCode");
		case 'reviewed': return localize('picode.store.trust.reviewed', "Reviewed");
		case 'verified': return localize('picode.extensions.verified', "Verified publisher");
		case 'unreviewed': return localize('picode.store.trust.unreviewed', "Not reviewed");
	}
}

export function trustHint(trust: StoreTrust): string {
	switch (trust) {
		case 'picode': return localize('picode.store.trustHint.picode', "We make it ourselves and keep it up to date.");
		case 'reviewed': return localize('picode.store.trustHint.reviewed', "We looked at what it does before adding it.");
		case 'verified': return localize('picode.store.trustHint.verified', "The extension store has confirmed who publishes it.");
		case 'unreviewed': return localize('picode.store.trustHint.unreviewed', "Nobody at PiCode has looked at it yet.");
	}
}

export function needLabel(need: StoreNeed): string {
	switch (need) {
		case 'internet': return localize('picode.store.need.internet', "Connect to the internet");
		case 'account': return localize('picode.store.need.account', "Ask you to sign in, on its own website");
		case 'read': return localize('picode.store.need.read', "Read the files of your project");
		case 'run': return localize('picode.store.need.run', "Run programs on your computer");
	}
}

export const NEED_ICONS: Readonly<Record<StoreNeed, string>> = { internet: 'globe', account: 'key', read: 'file', run: 'terminal' };

/** What a piece that is not one of the picks can do, from its kind. Nothing is left unsaid: an extension or a package runs as a program. */
export function needsOf(kind: StoreKind): readonly StoreNeed[] {
	switch (kind) {
		case 'app': return ['account', 'internet'];
		case 'skill': return ['read', 'run'];
		case 'agent':
		case 'extension': return ['read', 'run', 'internet'];
		case 'theme': return [];
	}
}

const WEB_QUALITY = 'afa8da942115f2961fdbfa80807ea0b232ff6c00';
const ANTHROPIC = '719bc4d770751e89b8937629f83a2f87bcdef070';

export function storePicks(): readonly IStorePick[] {
	return [
		{
			kind: 'app', id: 'notion', title: 'Notion', publisher: 'Notion', color: '#2B2B2B', goals: ['docs', 'week'], needs: ['account', 'internet'],
			description: localize('picode.store.notion', "Search, read and write in your pages and databases."),
			asks: [localize('picode.store.notion.ask1', "Summarize my notes from Monday’s meeting"), localize('picode.store.notion.ask2', "Create a page with this week’s plan")],
		},
		{
			kind: 'app', id: 'google-calendar', title: 'Google Calendar', publisher: 'Google', color: '#1457C9', goals: ['week'], needs: ['account', 'internet'],
			description: localize('picode.store.calendar', "See your calendar and organize your events."),
			asks: [localize('picode.store.calendar.ask1', "What do I have tomorrow afternoon?"), localize('picode.store.calendar.ask2', "Find a free hour this week to review the budget")],
		},
		{
			kind: 'app', id: 'google-drive', title: 'Google Drive', publisher: 'Google', color: '#17713A', goals: ['docs'], needs: ['account', 'internet'],
			description: localize('picode.store.drive', "Find and read your files."),
			asks: [localize('picode.store.drive.ask1', "Find last year’s budget and tell me the total")],
		},
		{
			kind: 'app', id: 'todoist', title: 'Todoist', publisher: 'Doist', color: '#C2321F', goals: ['week'], needs: ['account', 'internet'],
			description: localize('picode.store.todoist', "Check, add and complete your tasks."),
			asks: [localize('picode.store.todoist.ask1', "Add a task to call the photographer on Thursday"), localize('picode.store.todoist.ask2', "What is still pending for today?")],
		},
		{
			kind: 'app', id: 'sentry', title: 'Sentry', publisher: 'Sentry', color: '#362D59', goals: ['code', 'web'], needs: ['account', 'internet'],
			description: localize('picode.store.sentry', "See which errors your apps have and where they come from."),
			asks: [localize('picode.store.sentry.ask1', "Which error happens the most today?"), localize('picode.store.sentry.ask2', "Find the cause of the latest error and fix it")],
		},
		{
			kind: 'app', id: 'linear', title: 'Linear', publisher: 'Linear', color: '#4C57B8', goals: ['code', 'week'], needs: ['account', 'internet'],
			description: localize('picode.store.linear', "See your team’s issues and keep them up to date."),
			asks: [localize('picode.store.linear.ask1', "Show me my most urgent issue and how you would solve it")],
		},
		{
			kind: 'app', id: 'webflow', title: 'Webflow', publisher: 'Webflow', color: '#1257C4', goals: ['web', 'design'], needs: ['account', 'internet'],
			description: localize('picode.store.webflow', "Ask for changes to your Webflow sites."),
			asks: [localize('picode.store.webflow.ask1', "Change the opening hours on the contact page")],
		},
		{
			kind: 'app', id: 'wordpress', title: 'WordPress', publisher: 'WordPress.com', color: '#21607A', goals: ['web', 'docs'], needs: ['account', 'internet'],
			description: localize('picode.store.wordpress', "See and edit what’s on your WordPress.com sites."),
			asks: [localize('picode.store.wordpress.ask1', "Show me the drafts I haven’t published yet")],
		},
		{
			kind: 'app', id: 'canva', title: 'Canva', publisher: 'Canva', color: '#0A7379', goals: ['design', 'docs'], needs: ['account', 'internet'],
			description: localize('picode.store.canva', "Find your designs and create new ones."),
			asks: [localize('picode.store.canva.ask1', "Make a poster for the opening on Saturday")],
		},
		{
			kind: 'skill', id: 'picode/skills/humanizer', title: localize('picode.store.humanizer.title', "Natural writing"), publisher: 'PiCode', icon: 'edit', color: '#B4287A', goals: ['docs', 'web'], needs: ['read'],
			description: localize('picode.store.humanizer', "Rewrites what sounds like a machine so it sounds like you."),
			asks: [localize('picode.store.humanizer.ask1', "Rewrite this email so it sounds like me"), localize('picode.store.humanizer.ask2', "Review the texts of the home page")],
		},
		{
			kind: 'skill', id: 'picode/skills/web-preview', title: localize('picode.store.preview.title', "Web preview"), publisher: 'PiCode', icon: 'browser', color: '#C74018', goals: ['web', 'code'], needs: ['read', 'run'],
			description: localize('picode.store.preview', "Opens your website and looks for anything that seems off."),
			asks: [localize('picode.store.preview.ask1', "Open the website and check how it looks on a phone")],
		},
		{
			kind: 'skill', id: 'picode/skills/chat-visuals', title: localize('picode.store.visuals.title', "Charts and diagrams"), publisher: 'PiCode', icon: 'graph', color: '#0B705C', goals: ['docs', 'design'], needs: ['read'],
			description: localize('picode.store.visuals', "Turns your data and ideas into drawings without leaving the chat."),
			asks: [localize('picode.store.visuals.ask1', "Draw this quarter’s sales, month by month")],
		},
		{
			kind: 'skill', id: 'picode/skills/systemic-issue-triage', title: localize('picode.store.triage.title', "Why something fails"), publisher: 'PiCode', icon: 'bug', color: '#8C3B12', goals: ['code'], needs: ['read', 'run'],
			description: localize('picode.store.triage', "Finds out where a bug comes from and whether it could happen anywhere else."),
			asks: [localize('picode.store.triage.ask1', "Find out why this keeps failing and whether it happens elsewhere")],
		},
		{
			kind: 'skill', id: 'anthropics/skills/frontend-design', commit: ANTHROPIC, title: localize('picode.store.frontend.title', "Page design"), publisher: 'Anthropic', icon: 'layout', color: '#6D3BD1', goals: ['web', 'design'], needs: ['read', 'run'],
			description: localize('picode.store.frontend', "Designs pages with a style of their own, so they don’t look like a template."),
			asks: [localize('picode.store.frontend.ask1', "Make a page for my bakery, with opening hours and photos")],
		},
		{
			kind: 'skill', id: 'anthropics/skills/theme-factory', commit: ANTHROPIC, title: localize('picode.store.palettes.title', "Ready-made styles"), publisher: 'Anthropic', icon: 'symbol-color', color: '#A33A5B', goals: ['design', 'docs'], needs: ['read', 'run'],
			description: localize('picode.store.palettes', "Ten combinations of colours and fonts, ready for your documents and pages."),
			asks: [localize('picode.store.palettes.ask1', "Show me the styles and apply one to this document")],
		},
		{
			kind: 'skill', id: 'addyosmani/web-quality-skills/accessibility', commit: WEB_QUALITY, title: localize('picode.store.a11y.title', "Accessibility"), publisher: 'Addy Osmani', icon: 'person', color: '#1F5F99', goals: ['web', 'code'], needs: ['read', 'run', 'internet'],
			description: localize('picode.store.a11y', "Checks that everyone can use your website, even with just the keyboard."),
			asks: [localize('picode.store.a11y.ask1', "Check whether the form can be filled in with the keyboard only")],
		},
		{
			kind: 'skill', id: 'addyosmani/web-quality-skills/seo', commit: WEB_QUALITY, title: localize('picode.store.seo.title', "Show up on Google"), publisher: 'Addy Osmani', icon: 'search', color: '#4F6613', goals: ['web'], needs: ['read', 'run', 'internet'],
			description: localize('picode.store.seo', "Goes over your website so people can find it when they search."),
			asks: [localize('picode.store.seo.ask1', "Check the titles and descriptions of every page")],
		},
		{
			kind: 'agent', id: 'pi-web-access', title: localize('picode.store.search.title', "Web search"), publisher: 'nicobailon', icon: 'globe', color: '#1457C9', goals: ['docs', 'code'], needs: ['internet'],
			description: localize('picode.store.search', "PiCode looks things up on the internet and reads pages and PDFs."),
			asks: [localize('picode.store.search.ask1', "Compare three hosting options and their prices")],
		},
		{
			kind: 'extension', id: 'esbenp.prettier-vscode', title: 'Prettier', publisher: 'Prettier', icon: 'wand', color: '#37515C', goals: ['web', 'code'], needs: ['read', 'run'], asks: [],
			description: localize('picode.store.prettier', "Tidies up your code when you save."),
		},
		{
			kind: 'extension', id: 'ms-python.python', title: 'Python', publisher: 'Microsoft', icon: 'code', color: '#2C6690', goals: ['code'], needs: ['read', 'run', 'internet'], asks: [],
			description: localize('picode.store.python', "Help to write, run and debug Python."),
		},
		{
			kind: 'extension', id: 'dbaeumer.vscode-eslint', title: 'ESLint', publisher: 'Microsoft', icon: 'checklist', color: '#4B32C3', goals: ['web', 'code'], needs: ['read', 'run'], asks: [],
			description: localize('picode.store.eslint', "Points out mistakes in your JavaScript as you write."),
		},
		{
			kind: 'extension', id: 'usernamehw.errorlens', title: 'Error Lens', publisher: 'Alexander', icon: 'error', color: '#A62B2B', goals: ['code'], needs: ['read'], asks: [],
			description: localize('picode.store.errorlens', "Shows each error on the line where it is."),
		},
		{
			kind: 'extension', id: 'streetsidesoftware.code-spell-checker', title: 'Code Spell Checker', publisher: 'Street Side Software', icon: 'whole-word', color: '#3B5FA8', goals: ['docs', 'code'], needs: ['read', 'run'], asks: [],
			description: localize('picode.store.spell', "Underlines spelling mistakes in code and documents."),
		},
		{
			kind: 'theme', id: 'dracula-theme.theme-dracula', title: 'Dracula', publisher: 'Dracula Theme', color: '#44325E', goals: ['look'], needs: [], asks: [], theme: 'Dracula Theme',
			palette: ['#282A36', '#21222C', '#FF79C6', '#BD93F9', '#50FA7B'], description: localize('picode.store.dracula', "Dark, with pinks and purples."),
		},
		{
			kind: 'theme', id: 'catppuccin.catppuccin-vsc', title: 'Catppuccin', publisher: 'Catppuccin', color: '#4A3F6B', goals: ['look'], needs: [], asks: [], theme: 'Catppuccin Mocha',
			palette: ['#1E1E2E', '#181825', '#CBA6F7', '#89B4FA', '#A6E3A1'], description: localize('picode.store.catppuccin', "Soft pastels on a dark background."),
		},
		{
			kind: 'theme', id: 'arcticicestudio.nord-visual-studio-code', title: 'Nord', publisher: 'Arctic Ice Studio', color: '#3B5068', goals: ['look'], needs: [], asks: [], theme: 'Nord',
			palette: ['#2E3440', '#2E3440', '#88C0D0', '#81A1C1', '#A3BE8C'], description: localize('picode.store.nord', "Cold blues with little contrast."),
		},
		{
			kind: 'theme', id: 'github.github-vscode-theme', title: 'GitHub Light', publisher: 'GitHub', color: '#24558F', goals: ['look'], needs: [], asks: [], theme: 'GitHub Light Default',
			palette: ['#FFFFFF', '#F6F8FA', '#CF222E', '#0969DA', '#8250DF'], description: localize('picode.store.github', "Light and clean, like GitHub’s website."),
		},
	];
}

const BUNDLED = 'picode/skills/';

/** The folder of a skill PiCode brings itself, when the id is one of them. */
export function bundledSkillName(id: string): string | undefined {
	return id.startsWith(BUNDLED) ? id.slice(BUNDLED.length) : undefined;
}

export function storePacks(): readonly IStorePack[] {
	return [
		{
			id: 'web', title: localize('picode.store.pack.web', "Create your website"), description: localize('picode.store.pack.web.about', "Ask for the page you need: PiCode designs it, checks how it looks and gets it ready for Google."),
			color: GOAL_COLORS.web, scene: 'web', goals: ['web', 'design'],
			pieces: ['skill:anthropics/skills/frontend-design', 'skill:picode/skills/web-preview', 'skill:addyosmani/web-quality-skills/seo', 'extension:esbenp.prettier-vscode', 'app:webflow'],
			asks: [localize('picode.store.frontend.ask1', "Make a page for my bakery, with opening hours and photos"), localize('picode.store.pack.web.ask', "Open it and fix whatever looks wrong")],
		},
		{
			id: 'week', title: localize('picode.store.pack.week', "Calendar, tasks and notes"), description: localize('picode.store.pack.week.about', "See your events, to-dos and notes without leaving the chat."),
			color: GOAL_COLORS.week, scene: 'calendar', goals: ['week'],
			pieces: ['app:google-calendar', 'app:todoist', 'app:notion'],
			asks: [localize('picode.store.pack.week.ask', "Plan my week with everything I have pending")],
		},
		{
			id: 'bugs', title: localize('picode.store.pack.bugs', "Find and fix bugs"), description: localize('picode.store.pack.bugs.about', "See which errors your app has, find out why they happen and keep track of each one."),
			color: GOAL_COLORS.code, scene: 'bug', goals: ['code'],
			pieces: ['app:sentry', 'app:linear', 'skill:picode/skills/systemic-issue-triage', 'extension:usernamehw.errorlens'],
			asks: [localize('picode.store.pack.bugs.ask', "Find the error that happens the most and fix it")],
		},
	];
}

export const STORE_FEATURES: readonly IStoreFeature[] = [
	{ pack: 'web', color: GOAL_COLORS.web, scene: 'web' },
	{ pack: 'week', color: GOAL_COLORS.week, scene: 'calendar' },
	{ pick: 'skill:picode/skills/humanizer', color: GOAL_COLORS.docs, scene: 'write' },
	{ pack: 'bugs', color: GOAL_COLORS.code, scene: 'bug' },
	{ pick: 'app:notion', color: GOAL_COLORS.look, scene: 'app' },
];

/** What is said about a piece in a list, enough to look for it. */
export interface IStoreFacts {
	readonly kind: StoreKind;
	readonly id: string;
	readonly title: string;
	readonly description: string;
	readonly publisher?: string;
}

/** Every typed word is somewhere in what the card says; accents and capitals do not matter. */
export function matchesStore(facts: IStoreFacts, query: string): boolean {
	const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
	const haystack = plain(`${facts.title} ${facts.id} ${facts.description} ${facts.publisher ?? ''} ${kindName(facts.kind)}`);
	return plain(query).split(/\s+/).filter(word => word.length > 0).every(word => haystack.includes(word));
}

/** The first of each piece, in order: the picks go before what a search brings. */
export function uniqueByKey<T extends { readonly kind: StoreKind; readonly id: string }>(items: readonly T[]): T[] {
	const seen = new Set<string>();
	return items.filter(item => {
		const key = storeKey(item.kind, item.id);
		return !seen.has(key) && !!seen.add(key);
	});
}

/** The slide to show when moving `step` from `index`: it goes round. */
export function nextSlide(index: number, step: number, count: number): number {
	return count === 0 ? 0 : (((index + step) % count) + count) % count;
}
