/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import './media/picodeWhatsNew.css';
import { $, addDisposableListener, append, clearNode, EventType } from '../../../../base/browser/dom.js';
import { StandardKeyboardEvent } from '../../../../base/browser/keyboardEvent.js';
import { disposableTimeout } from '../../../../base/common/async.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { MarkdownString } from '../../../../base/common/htmlContent.js';
import { KeyCode } from '../../../../base/common/keyCodes.js';
import { language as platformLanguage } from '../../../../base/common/platform.js';
import { DisposableStore } from '../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { FileAccess } from '../../../../base/common/network.js';
import { URI } from '../../../../base/common/uri.js';
import { localize } from '../../../../nls.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { IMarkdownRendererService } from '../../../../platform/markdown/browser/markdownRenderer.js';
import { IOpenerService } from '../../../../platform/opener/common/opener.js';
import { IProductService } from '../../../../platform/product/common/productService.js';
import { PICODE_STATUS_CONTAINER_ID, sidebarSideColumn } from '../../../browser/parts/sidebar/sidebarSideColumn.js';
import { ViewContainerLocation } from '../../../common/views.js';
import { IWorkbenchLayoutService } from '../../../services/layout/browser/layoutService.js';
import { IPaneCompositePartService } from '../../../services/panecomposite/browser/panecomposite.js';
import { getProFeatures, IPicodeProEntitlement } from './account/picodeProEntitlement.js';
import { PICODE_LAYOUT_SETTING, picodeLayoutOf } from './picodeLayoutStyle.js';
import { encodeQr, qrToSvg } from '../../../../base/common/picodeQr.js';
import { compareVersions } from './picodeWhatsNewData.js';
import { IWhatsNewHighlight, WhatsNewAction, WhatsNewPreview } from './picodeWhatsNewHighlights.js';

export interface IWhatsNewWindowOptions {
	readonly version: string;
	readonly subtitle: string;
	readonly highlights: readonly IWhatsNewHighlight[];
	/** The releases' list of changes, as Markdown; it may arrive after the window opened. */
	readonly changes: Promise<string | undefined>;
	/** The part of `changes` PiCode carries itself, shown until the rest arrives. */
	readonly ownChanges: string | undefined;
	/** This very version fixed something: the list of changes is marked "New". */
	readonly newFixes: boolean;
	/** The update stays inside one line of versions (2.0.0 to 2.0.1): that list is the bugs fixed since. */
	readonly fixesOnly: boolean;
	readonly releaseUrl: string;
}

export interface IWhatsNewWindowServices {
	readonly layoutService: IWorkbenchLayoutService;
	readonly commandService: ICommandService;
	readonly configurationService: IConfigurationService;
	readonly openerService: IOpenerService;
	readonly markdownRendererService: IMarkdownRendererService;
	readonly paneCompositeService: IPaneCompositePartService;
	readonly entitlement: IPicodeProEntitlement;
	readonly productService: IProductService;
}

/** How long each step of a playing demo stays on screen. */
const DEMO_STEP_MS = 1600;

const OPEN_ACCOUNT_COMMAND = 'picode.account.open';
const SWITCH_LAYOUT_COMMAND = 'picode.appearance.switchLayout';
const EDITOR_TASKS_COMMAND = 'workbench.view.extension.picode-status';
const OPEN_IMPORT_COMMAND = 'picode.import.open';
const OPEN_SETTINGS_COMMAND = 'workbench.action.openSettings';
const OPEN_CHAT_COMMAND = 'workbench.action.chat.open';
const SCHEDULED_COMMAND = 'picode.chat.scheduled';
const NEW_TERMINAL_COMMAND = 'workbench.action.terminal.new';
const SHOW_EXTENSIONS_COMMAND = 'workbench.view.extensions';
const CHOOSE_SECTIONS_COMMAND = 'picode.status.chooseSections';
/** The multi-file diff editor's list of changed files (see `multiDiffEditor.contribution.ts`). */
const FILE_LIST_SETTING = 'multiDiffEditor.experimental.fileList';

/**
 * What changed, as a window over the editor: one page per novelty, each explained for the person
 * using PiCode, with a small demo they can play with and a button that does the real thing. The
 * window stays open while a layout changes behind it, so the difference can be seen at once.
 */
export function showWhatsNewWindow(options: IWhatsNewWindowOptions, services: IWhatsNewWindowServices): void {
	const disposables = new DisposableStore();
	const pageStore = disposables.add(new DisposableStore());
	const close = () => disposables.dispose();

	const backdrop = append(services.layoutService.activeContainer, $('.picode-whatsnew-backdrop'));
	disposables.add({ dispose: () => backdrop.remove() });
	const title = localize('picodeWhatsNew.heading', "What's new in PiCode");
	const card = append(backdrop, $('.picode-whatsnew', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabindex: '-1' }));

	const header = append(card, $('.picode-whatsnew-header'));
	append(header, $(`span.picode-whatsnew-header-icon${ThemeIcon.asCSSSelector(Codicon.sparkle)}`));
	const heading = append(header, $('.picode-whatsnew-heading'));
	const titleRow = append(heading, $('.picode-whatsnew-title'));
	append(titleRow, $('span')).textContent = title;
	append(titleRow, $('span.picode-whatsnew-version')).textContent = options.version;
	append(heading, $('.picode-whatsnew-subtitle')).textContent = options.subtitle;
	const closeButton = append(header, $(`button.picode-whatsnew-close${ThemeIcon.asCSSSelector(Codicon.close)}`, { type: 'button', title: localize('picodeWhatsNew.close', "Close") }));

	const body = append(card, $('.picode-whatsnew-body'));
	const nav = append(body, $('.picode-whatsnew-nav', { role: 'tablist', 'aria-orientation': 'vertical' }));
	const page = append(body, $('.picode-whatsnew-page', { role: 'tabpanel', tabindex: '0' }));

	const footer = append(card, $('.picode-whatsnew-footer'));
	const fullNotes = append(footer, $('button.picode-whatsnew-link', { type: 'button' }));
	fullNotes.textContent = localize('picodeWhatsNew.full', "Full release notes");
	append(footer, $('.picode-whatsnew-spacer'));
	const counter = append(footer, $('span.picode-whatsnew-counter'));
	const back = append(footer, $('button.picode-whatsnew-button.secondary', { type: 'button' }));
	back.textContent = localize('picodeWhatsNew.back', "Back");
	const next = append(footer, $('button.picode-whatsnew-button', { type: 'button' }));

	// What this very version brings is marked "New" and comes first in its group, so the pages a
	// fix release keeps from earlier in its line do not hide what changed today.
	const isLatest = (highlight: IWhatsNewHighlight) => compareVersions(highlight.since, options.version) === 0;
	const inGroup = (plan: IWhatsNewHighlight['plan']) => {
		const group = options.highlights.filter(h => h.plan === plan);
		return [...group.filter(isLatest), ...group.filter(h => !isLatest(h))];
	};
	const highlights = [...inGroup('pro'), ...inGroup('free')];
	let changes = options.ownChanges;
	// A version that only brings fixes opens on their list, at the top; the pages of earlier versions follow.
	const changesFirst = options.newFixes && !!changes && !highlights.some(isLatest);
	const firstHighlight = changesFirst ? 1 : 0;
	let active = changesFirst ? 0 : Math.max(0, highlights.findIndex(isLatest));
	const changesTitle = () => options.fixesOnly ? localize('picodeWhatsNew.bugsFixed', "Bugs fixed") : localize('picodeWhatsNew.allChanges', "All changes");
	const pageCount = () => highlights.length + (changes ? 1 : 0);

	const renderNav = () => {
		clearNode(nav);
		if (changesFirst) {
			navRow(Codicon.listUnordered, changesTitle(), 0, true);
		}
		let group: string | undefined;
		highlights.forEach((highlight, index) => {
			if (highlight.plan !== group) {
				group = highlight.plan;
				const heading = append(nav, $(`.picode-whatsnew-nav-group.${group}`));
				append(heading, $(`span${ThemeIcon.asCSSSelector(group === 'pro' ? Codicon.star : Codicon.heart)}`));
				append(heading, $('span')).textContent = group === 'pro' ? localize('picodeWhatsNew.group.pro', "PiCode Pro") : localize('picodeWhatsNew.group.free', "Free for everyone");
			}
			navRow(highlight.icon, highlight.title, index + firstHighlight, isLatest(highlight));
		});
		if (changes && !changesFirst) {
			navRow(Codicon.listUnordered, changesTitle(), highlights.length, options.newFixes);
		}
	};
	const navRow = (icon: ThemeIcon, label: string, index: number, latest = false) => {
		const row = append(nav, $('button.picode-whatsnew-nav-row', { type: 'button', role: 'tab', 'aria-selected': String(index === active) }));
		row.classList.toggle('active', index === active);
		append(row, $(`span${ThemeIcon.asCSSSelector(icon)}`));
		append(row, $('span.picode-whatsnew-nav-label')).textContent = label;
		if (latest) {
			append(row, $('span.picode-whatsnew-new')).textContent = localize('picodeWhatsNew.new', "New");
		}
		pageStore.add(addDisposableListener(row, EventType.CLICK, () => go(index)));
	};

	const go = (index: number) => {
		active = Math.max(0, Math.min(index, pageCount() - 1));
		render();
		page.scrollTop = 0;
	};

	const render = () => {
		pageStore.clear();
		renderNav();
		clearNode(page);
		const highlight = highlights[active - firstHighlight];
		// A novelty page puts its text beside a large demo; the list of all changes stays a plain column.
		page.classList.toggle('highlight', highlight !== undefined);
		if (highlight) {
			renderHighlight(page, highlight, isLatest(highlight) ? options.version : undefined, pageStore, services, close, render);
		} else if (changes) {
			append(page, $('h2.picode-whatsnew-page-title')).textContent = changesTitle();
			const rendered = services.markdownRendererService.render(new MarkdownString(changes));
			pageStore.add(rendered);
			page.appendChild(rendered.element).classList.add('picode-whatsnew-changes');
		}
		renderFooter();
	};

	const renderFooter = () => {
		counter.textContent = `${active + 1} / ${pageCount()}`;
		back.style.visibility = active === 0 ? 'hidden' : 'visible';
		next.textContent = active >= pageCount() - 1 ? localize('picodeWhatsNew.done', "Done") : localize('picodeWhatsNew.next', "Next");
	};

	disposables.add(addDisposableListener(next, EventType.CLICK, () => {
		if (active >= pageCount() - 1) {
			close();
		} else {
			go(active + 1);
		}
	}));
	disposables.add(addDisposableListener(back, EventType.CLICK, () => go(active - 1)));
	disposables.add(addDisposableListener(closeButton, EventType.CLICK, close));
	disposables.add(addDisposableListener(fullNotes, EventType.CLICK, () => void services.openerService.open(URI.parse(options.releaseUrl))));
	disposables.add(addDisposableListener(backdrop, EventType.MOUSE_DOWN, e => {
		if (e.target === backdrop) {
			close();
		}
	}));
	disposables.add(addDisposableListener(card, EventType.KEY_DOWN, e => {
		const event = new StandardKeyboardEvent(e);
		if (event.equals(KeyCode.Escape)) {
			event.preventDefault();
			close();
		} else if (event.equals(KeyCode.DownArrow) || event.equals(KeyCode.RightArrow)) {
			event.preventDefault();
			go(active + 1);
		} else if (event.equals(KeyCode.UpArrow) || event.equals(KeyCode.LeftArrow)) {
			event.preventDefault();
			go(active - 1);
		}
	}));
	// A layout changed from the button: the page says the new state.
	disposables.add(services.configurationService.onDidChangeConfiguration(e => {
		if (e.affectsConfiguration(PICODE_LAYOUT_SETTING)) {
			render();
		}
	}));

	void options.changes.then(markdown => {
		if (markdown && !disposables.isDisposed) {
			changes = markdown;
			if (highlights[active - firstHighlight]) {
				// One more page in the list; the one being read (and its demo) is left as it is.
				renderNav();
				renderFooter();
			} else {
				// The list being read grows with what arrived; the person stays where they were.
				const top = page.scrollTop;
				render();
				page.scrollTop = top;
			}
		}
	});

	render();
	card.focus();
}

function renderHighlight(page: HTMLElement, highlight: IWhatsNewHighlight, latest: string | undefined, store: DisposableStore, services: IWhatsNewWindowServices, close: () => void, rerender: () => void): void {
	const tags = append(page, $('.picode-whatsnew-tags'));
	if (latest) {
		const fresh = append(tags, $('.picode-whatsnew-tag.latest'));
		append(fresh, $(`span${ThemeIcon.asCSSSelector(Codicon.sparkle)}`));
		append(fresh, $('span')).textContent = localize('picodeWhatsNew.tag.latest', "New in {0}", latest.replace(/-.*$/, ''));
	}
	const tag = append(tags, $(`.picode-whatsnew-tag.${highlight.plan}`));
	append(tag, $(`span${ThemeIcon.asCSSSelector(highlight.plan === 'pro' ? Codicon.star : Codicon.heart)}`));
	append(tag, $('span')).textContent = highlight.plan === 'free'
		? localize('picodeWhatsNew.group.free', "Free for everyone")
		: services.entitlement.plan === 'pro'
			? localize('picodeWhatsNew.tag.yours', "Included in your plan")
			: localize('picodeWhatsNew.group.pro', "With PiCode Pro");
	append(page, $('h2.picode-whatsnew-page-title')).textContent = highlight.title;
	append(page, $('p.picode-whatsnew-summary')).textContent = plainText(highlight.summary);
	if (highlight.note) {
		const note = append(page, $('.picode-whatsnew-note'));
		append(note, $(`span.picode-whatsnew-note-icon${ThemeIcon.asCSSSelector(Codicon.info)}`));
		append(note, $('span.picode-whatsnew-note-text')).textContent = plainText(highlight.note);
	}
	const demo = append(page, $('.picode-whatsnew-demo'));
	if (RECORDINGS.has(highlight.preview)) {
		renderRecording(demo, highlight.preview, highlight.title);
	} else {
		PREVIEWS[highlight.preview](demo, store, services);
	}
	const list = append(page, $('ul.picode-whatsnew-points'));
	for (const point of highlight.points) {
		append(list, $('li')).textContent = plainText(point);
	}
	if (highlight.action || highlight.secondaryAction) {
		const actions = append(page, $('.picode-whatsnew-actions'));
		const addButton = (action: WhatsNewAction, secondary: boolean) => {
			const button = append(actions, $(secondary ? 'button.picode-whatsnew-button.try.secondary' : 'button.picode-whatsnew-button.try', { type: 'button' }));
			// A Pro novelty can be read and played with by anyone; using it for real takes the plan.
			const locked = !secondary && highlight.plan === 'pro' && !services.entitlement.isPro;
			button.textContent = locked ? localize('picodeUpgradeToPro', "Upgrade to Pro") : actionLabel(action, services);
			store.add(addDisposableListener(button, EventType.CLICK, () => locked ? openPlans(services, close) : runAction(action, services, close, rerender)));
		};
		if (highlight.secondaryAction) {
			addButton(highlight.secondaryAction, true);
		}
		if (highlight.action) {
			addButton(highlight.action, false);
		}
	}
}

/** The texts mark names with *stars*; the page shows them as plain words. */
function plainText(text: string): string {
	return text.replace(/\*/g, '');
}

function actionLabel(action: WhatsNewAction, services: IWhatsNewWindowServices): string {
	switch (action) {
		case 'switchLayout':
			return picodeLayoutOf(services.configurationService) === 'agent'
				? localize('picodeWhatsNew.useEditor', "Switch to the Editor layout")
				: localize('picodeWhatsNew.useAgent', "Switch to the Agent layout");
		case 'connect':
			return localize('picodeWhatsNew.connect', "Connect GitHub or Jira");
		case 'openAccount':
			return localize('picodeWhatsNew.openAccount', "Open my account");
		case 'showTasks':
			return localize('picodeWhatsNew.showTasks', "Show my tasks");
		case 'openImport':
			return localize('picodeWhatsNew.openImport', "Open Import");
		case 'fileList':
			return services.configurationService.getValue<boolean>(FILE_LIST_SETTING)
				? localize('picodeWhatsNew.fileListOff', "Turn off the file list")
				: localize('picodeWhatsNew.fileListOn', "Turn on the file list");
		case 'excludeSetting':
			return localize('picodeWhatsNew.excludeSetting', "Open the hidden files setting");
		case 'newTerminal':
			return localize('picodeWhatsNew.newTerminal', "Open a terminal");
		case 'browseExtensions':
			return localize('picodeWhatsNew.browseExtensions', "Browse extensions");
		case 'chooseSections':
			return localize('picodeWhatsNew.chooseSections', "Choose my sections");
		case 'showStatus':
			return localize('picodeWhatsNew.showStatus', "Open Status");
		case 'openProviders':
			return localize('picodeWhatsNew.openProviders', "Open Providers");
		case 'addProject':
			return localize('picodeWhatsNew.addProject', "Add a project");
		case 'showUsageLimits':
			return localize('picodeWhatsNew.showUsageLimits', "See my plan's limits");
		case 'openBrowser':
			return localize('picodeWhatsNew.openBrowser', "Open the browser");
		case 'newIsolatedSession':
			return localize('picodeWhatsNew.newWorktreeSession', "Start a session in a worktree");
		case 'openSetup':
			return localize('picodeWhatsNew.openSetup', "Open the setup");
		case 'openAgentProfiles':
			return localize('picodeWhatsNew.openAgentProfiles', "Open agent profiles");
		case 'openCloudSync':
			return localize('picodeWhatsNew.openCloudSync', "Open Cloud sync");
		case 'openSettings':
			return localize('picodeWhatsNew.openSettings', "Open Settings");
		case 'openThemes':
			return localize('picodeWhatsNew.openThemes', "Browse themes");
		case 'openChat':
			return localize('picodeWhatsNew.openChat', "Open the chat");
		case 'openScheduled':
			return localize('picodeWhatsNew.openScheduled', "See scheduled messages");
		case 'tryAgentLayout':
			return picodeLayoutOf(services.configurationService) === 'agent'
				? localize('picodeWhatsNew.showSessions', "Show my sessions")
				: localize('picodeWhatsNew.tryAgentLayout', "Try it in the Agent layout");
		case 'openChatSettings':
			return localize('picodeWhatsNew.openChatSettings', "Open the Chat settings");
		case 'openChanges':
			return localize('picodeWhatsNew.openChanges', "Open Changes");
		case 'openDebug':
			return localize('picodeWhatsNew.openDebug', "Open Debug");
		case 'pairPhone':
			return localize('picodeWhatsNew.pairPhone', "Pair a phone");
		case 'getMobileApp':
			return localize('picodeWhatsNew.getMobileApp', "Get the app");
		case 'openSearch':
			return localize('picodeWhatsNew.openSearch', "Search everything");
		case 'openMemory':
			return localize('picodeWhatsNew.openMemory', "Open Memory");
		case 'openConnectors':
			return localize('picodeWhatsNew.openConnectors', "Open Connectors");
		case 'openStore':
			return localize('picodeWhatsNew.openStore', "Open the Store");
		case 'openYourAgent':
			return localize('picodeWhatsNew.openYourAgent', "Open Your agent");
		case 'openControlPanel':
			return localize('picodeWhatsNew.openControlPanel', "Open Control panel");
		case 'openIconTheme':
			return localize('picodeWhatsNew.openIconTheme', "Choose a file icon theme");
		case 'openArtifacts':
			return localize('picodeWhatsNew.openArtifacts', "Open Library");
		case 'openWellbeing':
			return localize('picodeWhatsNew.openWellbeing', "Open Wellbeing");
		case 'openInstructions':
			return localize('picodeWhatsNew.openInstructions', "Write your instructions");
	}
}

/** The plans page; without one on record, the Account window, which has its own way there. */
function openPlans(services: IWhatsNewWindowServices, close: () => void): void {
	const origin = services.productService.picode?.webOrigin;
	if (origin) {
		void services.openerService.open(URI.parse(`${origin}/pricing`));
	} else {
		close();
		void services.commandService.executeCommand(OPEN_ACCOUNT_COMMAND);
	}
}

function runAction(action: WhatsNewAction, services: IWhatsNewWindowServices, close: () => void, rerender: () => void): void {
	switch (action) {
		case 'switchLayout':
			// The window stays: the point is to see the difference behind it.
			void services.commandService.executeCommand(SWITCH_LAYOUT_COMMAND).then(rerender);
			return;
		case 'connect':
		case 'openAccount':
			close();
			void services.commandService.executeCommand(OPEN_ACCOUNT_COMMAND);
			return;
		case 'openImport':
			close();
			void services.commandService.executeCommand(OPEN_IMPORT_COMMAND);
			return;
		case 'openProviders':
			close();
			void services.commandService.executeCommand('picode.providersModels.open', 'providers');
			return;
		case 'addProject':
			close();
			void services.commandService.executeCommand('addRootFolder');
			return;
		case 'showUsageLimits':
			close();
			void services.commandService.executeCommand('picode.chat.usageMeter');
			return;
		case 'openBrowser':
			close();
			void services.commandService.executeCommand('workbench.action.browser.open');
			return;
		case 'newIsolatedSession':
			close();
			void services.commandService.executeCommand('picode.session.newIsolated');
			return;
		case 'openSetup':
			close();
			void services.commandService.executeCommand('picode.setup');
			return;
		case 'openAgentProfiles':
			close();
			void services.commandService.executeCommand('picode.providersModels.open', 'agents');
			return;
		case 'openCloudSync':
			close();
			void services.commandService.executeCommand(OPEN_ACCOUNT_COMMAND, 'sync');
			return;
		case 'openSettings':
			close();
			void services.commandService.executeCommand(OPEN_SETTINGS_COMMAND);
			return;
		case 'openThemes':
			close();
			void services.commandService.executeCommand('aiCustomization.openManagementEditor', 'themes');
			return;
		case 'openChat':
			close();
			void services.commandService.executeCommand(OPEN_CHAT_COMMAND);
			return;
		case 'openScheduled':
			close();
			void services.commandService.executeCommand(SCHEDULED_COMMAND);
			return;
		case 'tryAgentLayout':
			// In Agent the sessions column is right behind the window; otherwise go there first.
			close();
			if (picodeLayoutOf(services.configurationService) !== 'agent') {
				void services.commandService.executeCommand(SWITCH_LAYOUT_COMMAND);
			}
			return;
		case 'openChatSettings':
			close();
			void services.commandService.executeCommand('aiCustomization.openManagementEditor', 'chatPreferences');
			return;
		case 'openChanges':
			close();
			void services.commandService.executeCommand('picode.review.show');
			return;
		case 'openDebug':
			close();
			void services.commandService.executeCommand('picode.debug.show');
			return;
		case 'pairPhone':
			close();
			void services.commandService.executeCommand('picode.mobile.pair');
			return;
		case 'getMobileApp': {
			close();
			const origin = services.productService.picode?.webOrigin ?? 'https://www.getpicode.app';
			void services.openerService.open(URI.parse(`${origin}/mobile`));
			return;
		}
		case 'openSearch':
			close();
			void services.commandService.executeCommand('picode.agent.search');
			return;
		case 'openMemory':
			close();
			void services.commandService.executeCommand('picode.memory.show');
			return;
		case 'openConnectors':
			close();
			void services.commandService.executeCommand('picode.connectors.show');
			return;
		case 'openStore':
			close();
			void services.commandService.executeCommand(SHOW_EXTENSIONS_COMMAND);
			return;
		case 'openYourAgent':
			close();
			void services.commandService.executeCommand('aiCustomization.openManagementEditor', 'chatAgent');
			return;
		case 'openControlPanel':
			close();
			void services.commandService.executeCommand('picode.controlPanel.show');
			return;
		case 'openIconTheme':
			close();
			void services.commandService.executeCommand('workbench.action.selectIconTheme');
			return;
		case 'openArtifacts':
			close();
			void services.commandService.executeCommand('picode.artifacts.show');
			return;
		case 'openWellbeing':
			close();
			void services.commandService.executeCommand('aiCustomization.openManagementEditor', 'wellbeing');
			return;
		case 'openInstructions':
			close();
			void services.commandService.executeCommand('aiCustomization.openManagementEditor', 'personalInstructions');
			return;
		case 'fileList':
			// The window stays and its button says the new state.
			void services.configurationService.updateValue(FILE_LIST_SETTING, !services.configurationService.getValue<boolean>(FILE_LIST_SETTING)).then(rerender);
			return;
		case 'excludeSetting':
			close();
			void services.commandService.executeCommand(OPEN_SETTINGS_COMMAND, { query: 'files.exclude' });
			return;
		case 'newTerminal':
			close();
			void services.commandService.executeCommand(NEW_TERMINAL_COMMAND);
			return;
		case 'browseExtensions':
			close();
			void services.commandService.executeCommand(SHOW_EXTENSIONS_COMMAND);
			return;
		case 'chooseSections':
			close();
			void services.commandService.executeCommand(CHOOSE_SECTIONS_COMMAND);
			return;
		case 'showTasks':
		case 'showStatus':
			close();
			if (picodeLayoutOf(services.configurationService) !== 'agent') {
				void services.commandService.executeCommand(EDITOR_TASKS_COMMAND);
			} else if (!sidebarSideColumn.visible) {
				void services.paneCompositeService.openPaneComposite(PICODE_STATUS_CONTAINER_ID, ViewContainerLocation.Sidebar);
			}
			return;
	}
}

// -- The demos: drawn with the theme's own colours, with made-up content, and touching nothing real ----

/** Previews that have a real screen recording instead of a drawn demo (files live in media/whatsnew). */
const RECORDINGS: ReadonlySet<WhatsNewPreview> = new Set<WhatsNewPreview>(['changes', 'debug', 'packages', 'controlPanel', 'colorIcons', 'connectors', 'proConnectors', 'setupInside', 'settingsGroups', 'welcome', 'store', 'library', 'sessionsPanel', 'goal', 'atHand', 'yourAgent', 'backupModels', 'learnSkill', 'importPrograms', 'connectorsBoard', 'privateSignIn', 'chatLook', 'dictation']);

function renderRecording(parent: HTMLElement, preview: WhatsNewPreview, title: string): void {
	parent.classList.add('recording');
	const image = append(parent, $<HTMLImageElement>('img.picode-whatsnew-recording'));
	image.src = FileAccess.asBrowserUri(`vs/workbench/contrib/picode/browser/media/whatsnew/${preview}.gif`).toString(true);
	image.alt = title;
	image.draggable = false;
}

const PREVIEWS: Record<WhatsNewPreview, (parent: HTMLElement, store: DisposableStore, services: IWhatsNewWindowServices) => void> = {
	layout: layoutPreview,
	issues: issuesPreview,
	plan: planPreview,
	job: jobPreview,
	plans: plansPreview,
	sync: syncPreview,
	import: importPreview,
	changedFiles: changedFilesPreview,
	exclude: excludePreview,
	terminalDialogs: terminalDialogsPreview,
	problems: problemsPreview,
	statusSections: statusSectionsPreview,
	context: contextPreview,
	providers: providersPreview,
	projects: projectsPreview,
	usage: usagePreview,
	browser: browserPreview,
	usageAlerts: usageAlertsPreview,
	sessionBranches: sessionBranchesPreview,
	parallelSessions: parallelSessionsPreview,
	setup: setupPreview,
	agentProfiles: agentProfilesPreview,
	syncParts: syncPartsPreview,
	settings: settingsPreview,
	themes: themesPreview,
	chatPreferences: chatPreferencesPreview,
	imageMarkup: imageMarkupPreview,
	schedule: schedulePreview,
	inbox: inboxPreview,
	chatVisual: chatVisualPreview,
	browserSignIn: browserSignInPreview,
	askPassword: askPasswordPreview,
	controlled: controlledPreview,
	artifacts: artifactsPreview,
	shareLink: shareLinkPreview,
	planMode: planModePreview,
	imageGen: imageGenPreview,
	wellbeing: wellbeingPreview,
	newSessionOffer: newSessionOfferPreview,
	askPermission: askPermissionPreview,
	computer: computerPreview,
	enhance: enhancePreview,
	instructions: instructionsPreview,
	pdf: pdfPreview,
	setupGuide: setupGuidePreview,
	cloudRestore: cloudRestorePreview,
	aboutYou: aboutYouPreview,
	agentFreedom: agentFreedomPreview,
	modelTable: modelTablePreview,
	addOns: addOnsPreview,
	chatReady: chatReadyPreview,
	syncOnce: syncOncePreview,
	timeMachine: timeMachinePreview,
	unread: unreadPreview,
	checks: checksPreview,
	pulse: pulsePreview,
	viewers: viewersPreview,
	safeCopies: safeCopiesPreview,
	clientComments: clientCommentsPreview,
	changes: changesPreview,
	pulls: pullsPreview,
	debug: debugPreview,
	instant: instantPreview,
	packages: packagesPreview,
	// These two are a screen recording: the demo is not drawn.
	controlPanel: () => { },
	mobile: mobilePreview,
	colorIcons: () => { },
	connectors: () => { },
	proConnectors: () => { },
	setupInside: () => { },
	settingsGroups: () => { },
	welcome: () => { },
	store: () => { },
	library: () => { },
	sessionsPanel: () => { },
	goal: () => { },
	atHand: () => { },
	yourAgent: () => { },
	backupModels: () => { },
	learnSkill: () => { },
	importPrograms: () => { },
	connectorsBoard: () => { },
	privateSignIn: () => { },
	chatLook: () => { },
	dictation: () => { },
	search: searchPreview,
	tasks: tasksPreview,
	voice: voicePreview,
	memoryTools: memoryToolsPreview,
};

// The demos of the 4.0 pages show real examples: the requests, files, checks, figures and comments
// come from a test project run in PiCode, and the words are the ones its screens use.

const REAL_FILES = ['greeting.js', 'greeting.test.js', 'old-notes.txt'];

function realRequest(): string {
	return localize('picodeWhatsNew.real.request', "Add a goodbye function to greeting.js with a test, and delete old-notes.txt. Run the tests.");
}

function realCloudRequest(): string {
	return localize('picodeWhatsNew.real.cloudRequest', "Create a file cloud-test.txt with the text: safe copy of PiCode 4.0");
}

/** A demo with steps: `draw` paints the step, and `go` moves to another one. */
function stepDemo<T>(parent: HTMLElement, store: DisposableStore, caption: string, first: T, draw: (body: HTMLElement, store: DisposableStore, step: T, go: (next: T) => void) => void): void {
	demoBar(parent, caption, store);
	const body = append(parent, $('.picode-whatsnew-real'));
	const drawStore = store.add(new DisposableStore());
	const go = (step: T) => {
		drawStore.clear();
		clearNode(body);
		draw(body, drawStore, step, go);
	};
	go(first);
}

/** A list like the ones PiCode opens at the top of the window. */
function realList(parent: HTMLElement, title: string): HTMLElement {
	const list = append(parent, $('.picode-whatsnew-real-box'));
	append(list, $('.picode-whatsnew-real-title')).textContent = title;
	return list;
}

function realListRow(list: HTMLElement, store: DisposableStore, icon: ThemeIcon | undefined, label: string, detail: string, run: () => void): void {
	const row = append(list, $('button.picode-whatsnew-real-row', { type: 'button' }));
	if (icon) {
		append(row, $(`span${ThemeIcon.asCSSSelector(icon)}`));
	}
	const text = append(row, $('span.picode-whatsnew-real-text'));
	append(text, $('span')).textContent = label;
	if (detail) {
		append(text, $('span.picode-whatsnew-real-muted')).textContent = detail;
	}
	store.add(addDisposableListener(row, EventType.CLICK, run));
}

/** A question like the ones PiCode asks in its own window. */
function realQuestion(parent: HTMLElement, store: DisposableStore, title: string, detail: string, files: readonly string[], buttons: readonly (readonly [string, () => void])[]): void {
	const box = append(parent, $('.picode-whatsnew-real-box.question'));
	append(box, $('strong')).textContent = title;
	append(box, $('.picode-whatsnew-real-muted')).textContent = detail;
	for (const file of files) {
		append(box, $('.picode-whatsnew-real-file')).textContent = file;
	}
	const chips = append(box, $('.picode-whatsnew-chips'));
	buttons.forEach(([label, run], index) => demoChip(chips, label, index === 0, store, run));
}

function realResult(parent: HTMLElement, store: DisposableStore, text: string, again: () => void): void {
	demoRow(parent, Codicon.passFilled, text, '', '.restored');
	demoChip(append(parent, $('.picode-whatsnew-chips')), localize('picodeWhatsNew.instructions.demoAgain', "Start over"), false, store, again);
}

function realTable(parent: HTMLElement, rows: readonly (readonly string[])[]): void {
	const body = append(append(parent, $('table.picode-whatsnew-real-table')), $('tbody'));
	for (const cells of rows) {
		const row = append(body, $('tr'));
		for (const cell of cells) {
			append(row, $('td')).textContent = cell;
		}
	}
}

function timeMachinePreview(parent: HTMLElement, store: DisposableStore): void {
	const files = localize('picodeWhatsNew.real.files', "{0} files", REAL_FILES.length);
	stepDemo<'list' | 'ask' | 'done'>(parent, store, localize('picodeWhatsNew.timeMachine.demo', "Undo the last request."), 'list', (body, store, step, go) => {
		if (step === 'list') {
			realListRow(realList(body, localize('picodeWhatsNew.real.goBackTitle', "Go back in time")), store, Codicon.history, realRequest(), files, () => go('ask'));
		} else if (step === 'ask') {
			realQuestion(body, store,
				localize('picodeWhatsNew.real.goBackAsk', "Go back to before “{0}”?", realRequest()),
				localize('picodeWhatsNew.real.goBackDetail', "These files go back to how they were. Files you changed since are left as they are."),
				REAL_FILES,
				[[localize('picodeWhatsNew.real.goBack', "Go back"), () => go('done')], [localize('picodeWhatsNew.real.cancel', "Cancel"), () => go('list')]]);
		} else {
			realResult(body, store, localize('picodeWhatsNew.real.undid', "Undid the changes in {0}.", files), () => go('list'));
		}
	});
}

function unreadPreview(parent: HTMLElement, store: DisposableStore): void {
	stepDemo<readonly string[]>(parent, store, localize('picodeWhatsNew.unread.demo', "Open the file to clear its dot."), REAL_FILES, (body, store, left, go) => {
		if (left.length === 0) {
			realResult(body, store, localize('picodeWhatsNew.real.upToDate', "You’re up to date: there is nothing new to look at."), () => go(REAL_FILES));
			return;
		}
		const list = realList(body, localize('picodeWhatsNew.real.unreadTitle', "Changes you haven’t looked at"));
		for (const file of left) {
			realListRow(list, store, Codicon.circleFilled, file, realRequest(), () => go(left.filter(other => other !== file)));
		}
		realListRow(list, store, Codicon.checkAll, localize('picodeWhatsNew.real.markAll', "Mark all as read"), '', () => go([]));
	});
}

function checksPreview(parent: HTMLElement, store: DisposableStore): void {
	const answers = [
		{
			file: 'greet.js', proven: 1, mark: '✅',
			asked: localize('picodeWhatsNew.real.greetAsked', "Change the greeting in greet.js and check it by running a command."),
			proof: localize('picodeWhatsNew.real.greetProof', "The command showed that greet('Ana') returns “Hello, Ana”."),
		},
		{
			file: 'cloud-test.txt', proven: 0, mark: '⚪',
			asked: localize('picodeWhatsNew.real.cloudAsked', "Create cloud-test.txt with the text given."),
			proof: localize('picodeWhatsNew.real.cloudProof', "The file contains exactly “safe copy of PiCode 4.0”."),
		},
	];
	stepDemo(parent, store, localize('picodeWhatsNew.real.checksDemo', "See the list PiCode wrote after two requests."), 0, (body, store, shown, go) => {
		const chips = append(body, $('.picode-whatsnew-chips'));
		answers.forEach(({ file }, index) => demoChip(chips, file, index === shown, store, () => go(index)));
		const { proven, mark, asked, proof } = answers[shown];
		append(body, $('strong')).textContent = localize('picodeWhatsNew.real.checked', "Checked: {0} of {1}", proven, 1);
		const line = append(body, $('div'));
		append(line, $('span')).textContent = `${mark} `;
		append(line, $('strong')).textContent = asked;
		append(line, $('span')).textContent = ` — ${proof}`;
		append(body, $('.picode-whatsnew-real-muted')).textContent = localize('picodeWhatsNew.real.checksNote', "✅ means a command showed it. ⚪ means PiCode says so, without a command to prove it.");
	});
}

function pulsePreview(parent: HTMLElement, store: DisposableStore): void {
	stepDemo(parent, store, localize('picodeWhatsNew.pulse.demo', "Switch AI in the middle of a chat."), false, (body, store, asking, go) => {
		if (asking) {
			const back = () => go(false);
			realQuestion(body, store,
				localize('picodeWhatsNew.real.switchAsk', "Switch AI in the middle of this conversation?"),
				localize('picodeWhatsNew.real.switchDetail', "The new one has to read everything again, about {0} tokens, so this message will cost more. Staying with the same AI is cheaper.", (67_200).toLocaleString(platformLanguage)),
				[],
				[[localize('picodeWhatsNew.real.switchAnyway', "Switch anyway"), back], [localize('picodeWhatsNew.real.dontAsk', "Don’t ask again"), back], [localize('picodeWhatsNew.real.cancel', "Cancel"), back]]);
			return;
		}
		const saved = append(body, $('.picode-whatsnew-real-box.question'));
		append(saved, $('strong')).textContent = `💰 ${localize('picodeWhatsNew.real.saved', "Saved in the last 30 days")}`;
		append(saved, $('.picode-whatsnew-real-money')).textContent = `≈ ${(0.57).toLocaleString(platformLanguage, { style: 'currency', currency: 'USD' })}`;
		append(saved, $('.picode-whatsnew-real-muted')).textContent = localize('picodeWhatsNew.real.reused', "{0} tokens reused instead of paid again", (772_352).toLocaleString(platformLanguage));
		const models = append(body, $('.picode-whatsnew-real-box.question'));
		append(models, $('strong')).textContent = `📊 ${localize('picodeWhatsNew.real.bestAi', "Which AI works best for you")}`;
		for (const [model, answers] of [['deepseek-v4-pro', 2], ['gpt-6.1-terra', 4]] as const) {
			const row = append(models, $('.picode-whatsnew-real-model'));
			append(row, $('span')).textContent = model;
			append(row, $('span.picode-whatsnew-real-muted')).textContent = localize('picodeWhatsNew.real.tooSoon', "Too soon to say · {0} answers", answers);
		}
		demoChip(append(body, $('.picode-whatsnew-chips')), localize('picodeWhatsNew.pulse.button', "Switch AI"), true, store, () => go(true));
	});
}

function viewersPreview(parent: HTMLElement, store: DisposableStore): void {
	const files = [localize('picodeWhatsNew.real.sheetFile', "sales.xlsx"), localize('picodeWhatsNew.real.docFile', "proposal.docx")];
	stepDemo(parent, store, localize('picodeWhatsNew.real.viewersDemo', "Open a file."), 0, (body, store, shown, go) => {
		const chips = append(body, $('.picode-whatsnew-chips'));
		files.forEach((file, index) => demoChip(chips, `${index === 0 ? '📊' : '📄'} ${file}`, index === shown, store, () => go(index)));
		const page = append(body, $('.picode-whatsnew-real-box.page'));
		append(page, $('.picode-whatsnew-real-title')).textContent = files[shown];
		if (shown === 0) {
			realTable(page, [
				[localize('picodeWhatsNew.real.coffee', "Coffee"), localize('picodeWhatsNew.real.october', "October"), localize('picodeWhatsNew.real.november', "November")],
				[localize('picodeWhatsNew.real.houseBlend', "House blend"), '1240', '1385'],
				[localize('picodeWhatsNew.real.decaf', "Decaf"), '410', '465'],
				[localize('picodeWhatsNew.real.singleOrigin', "Single origin"), '890', '1020'],
			]);
			return;
		}
		append(page, $('.picode-whatsnew-real-h1')).textContent = localize('picodeWhatsNew.real.docTitle', "Website redesign");
		append(page, $('div')).textContent = localize('picodeWhatsNew.real.docIntro', "A new online shop for Northside Coffee, ready before the spring menu.");
		append(page, $('.picode-whatsnew-real-h2')).textContent = localize('picodeWhatsNew.real.docIncluded', "What is included");
		const list = append(page, $('ul'));
		for (const item of [
			localize('picodeWhatsNew.real.docPages', "Home, shop and contact pages"),
			localize('picodeWhatsNew.real.docPayments', "Card payments"),
			localize('picodeWhatsNew.real.docChanges', "Two rounds of changes"),
		]) {
			append(list, $('li')).textContent = item;
		}
	});
}

function safeCopiesPreview(parent: HTMLElement, store: DisposableStore): void {
	stepDemo(parent, store, localize('picodeWhatsNew.safeCopies.demo', "Recover your files on another computer."), false, (body, store, back, go) => {
		if (back) {
			realResult(body, store, localize('picodeWhatsNew.real.recovered', "Recovered {0} file.", 1), () => go(false));
			return;
		}
		realListRow(realList(body, localize('picodeWhatsNew.real.recoverTitle', "Recover files from the cloud")), store, undefined, realCloudRequest(), `live · ${localize('picodeWhatsNew.real.file', "{0} file", 1)}`, () => go(true));
	});
}

function clientCommentsPreview(parent: HTMLElement, store: DisposableStore): void {
	const comment = localize('picodeWhatsNew.real.comment', "Carlos should be 1050, not 950.");
	stepDemo<'new' | 'actions' | 'fixed'>(parent, store, localize('picodeWhatsNew.clientComments.demo', "You have a new comment."), 'new', (body, store, step, go) => {
		realTable(body, [
			[localize('picodeWhatsNew.real.name', "name"), localize('picodeWhatsNew.real.sales', "sales")],
			['Ana', '1200'],
			['Carlos', step === 'fixed' ? '1050' : '950'],
			['Lucía', '1500'],
		]);
		if (step === 'new') {
			demoRow(body, Codicon.commentDiscussion, localize('picodeWhatsNew.real.newComment', "New comment on {0}", localize('picodeWhatsNew.real.csvFile', "sales.csv")), '', '.head');
			demoChip(append(body, $('.picode-whatsnew-chips')), localize('picodeWhatsNew.real.seeIt', "See it"), true, store, () => go('actions'));
		} else if (step === 'actions') {
			const list = realList(body, comment);
			realListRow(list, store, Codicon.sparkle, localize('picodeWhatsNew.clientComments.button', "Ask PiCode to fix it"), '', () => go('fixed'));
			realListRow(list, store, Codicon.cloudUpload, localize('picodeWhatsNew.real.sameLink', "Put the new version on the same link"), '', () => go('fixed'));
			realListRow(list, store, Codicon.check, localize('picodeWhatsNew.real.markDone', "Mark as done"), '', () => go('new'));
		} else {
			realResult(body, store, localize('picodeWhatsNew.real.linkUpdated', "Done. The same link now shows the new version."), () => go('new'));
		}
	});
}

/** A caption for the demo, and a button that plays it again. */
function demoBar(parent: HTMLElement, caption: string, store: DisposableStore, replay?: () => void): void {
	const bar = append(parent, $('.picode-whatsnew-demo-bar'));
	append(bar, $(`span${ThemeIcon.asCSSSelector(Codicon.play)}`));
	append(bar, $('span.picode-whatsnew-demo-caption')).textContent = caption;
	if (replay) {
		const button = append(bar, $('button.picode-whatsnew-link', { type: 'button' }));
		button.textContent = localize('picodeWhatsNew.replay', "Play again");
		store.add(addDisposableListener(button, EventType.CLICK, replay));
	}
}

function layoutPreview(parent: HTMLElement, store: DisposableStore, services: IWhatsNewWindowServices): void {
	const current = picodeLayoutOf(services.configurationService);
	demoBar(parent, localize('picodeWhatsNew.layout.demo', "Pick one to see the layout."), store);
	const tabs = append(parent, $('.picode-whatsnew-tabs', { role: 'tablist' }));
	const stage = append(parent, $('.picode-whatsnew-layout'));
	const zone = (css: string, label: string, accent = false) => {
		const element = append(stage, $(`.picode-whatsnew-zone.${css}`));
		element.classList.toggle('accent', accent);
		element.textContent = label;
	};
	const draw = (layout: 'agent' | 'editor') => {
		for (const tab of Array.from(tabs.children)) {
			tab.classList.toggle('active', (tab as HTMLElement).dataset.layout === layout);
		}
		clearNode(stage);
		stage.className = `picode-whatsnew-layout ${layout}`;
		if (layout === 'agent') {
			zone('sessions', localize('picodeWhatsNew.zone.sessions', "Sessions"));
			zone('chat', localize('picodeWhatsNew.zone.chat', "Chat"), true);
			zone('side', localize('picodeWhatsNew.zone.status', "Status and files"));
		} else {
			zone('explorer', localize('picodeWhatsNew.zone.files', "Files"));
			zone('code', localize('picodeWhatsNew.zone.code', "Code"), true);
			zone('terminal', localize('picodeWhatsNew.zone.terminal', "Terminal"));
			zone('chat', localize('picodeWhatsNew.zone.chat', "Chat"));
		}
	};
	for (const [layout, label] of [['agent', 'Agent'], ['editor', 'Editor']] as const) {
		const tab = append(tabs, $('button.picode-whatsnew-tab', { type: 'button', role: 'tab' }));
		tab.dataset.layout = layout;
		tab.textContent = label;
		store.add(addDisposableListener(tab, EventType.CLICK, () => draw(layout)));
	}
	draw(current);
}

function plansPreview(parent: HTMLElement, store: DisposableStore, services: IWhatsNewWindowServices): void {
	demoBar(parent, localize('picodeWhatsNew.account.demo', "Compare the plans."), store);
	const tabs = append(parent, $('.picode-whatsnew-tabs', { role: 'tablist' }));
	const list = append(parent, $('.picode-whatsnew-list'));
	const row = (icon: ThemeIcon, label: string, detail?: string) => {
		const element = append(list, $('.picode-whatsnew-row.feature'));
		append(element, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(icon)}`));
		const text = append(element, $('.picode-whatsnew-row-text'));
		append(text, $('span.picode-whatsnew-row-label')).textContent = label;
		if (detail) {
			append(text, $('span.picode-whatsnew-row-detail')).textContent = detail;
		}
	};
	const draw = (plan: 'free' | 'pro') => {
		for (const tab of Array.from(tabs.children)) {
			tab.classList.toggle('active', (tab as HTMLElement).dataset.plan === plan);
		}
		clearNode(list);
		if (plan === 'free') {
			row(Codicon.check, localize('picodeWhatsNew.account.free1', "The full editor, no limits"));
			row(Codicon.check, localize('picodeWhatsNew.account.free2', "The agent, chat and memory, with your own AI providers"));
			row(Codicon.check, localize('picodeWhatsNew.account.free3', "Both layouts, all themes and languages"));
			row(Codicon.check, localize('picodeWhatsNew.account.free4', "A free PiCode account"));
		} else {
			row(Codicon.check, localize('picodeWhatsNew.account.proAll', "Everything in Free, plus:"));
			// The same list the Account window shows, so the two can never disagree.
			for (const feature of getProFeatures().filter(candidate => candidate.available)) {
				row(feature.icon, feature.label, feature.description);
			}
		}
	};
	for (const [plan, label] of [['free', localize('picodeAccountPlanFree', "Free")], ['pro', localize('picodeAccountPlanPro', "Pro")]] as const) {
		const tab = append(tabs, $('button.picode-whatsnew-tab', { type: 'button', role: 'tab' }));
		tab.dataset.plan = plan;
		tab.textContent = label;
		store.add(addDisposableListener(tab, EventType.CLICK, () => draw(plan)));
	}
	draw(services.entitlement.plan === 'pro' ? 'pro' : 'free');
}

function chatPreferencesPreview(parent: HTMLElement, store: DisposableStore): void {
	demoBar(parent, localize('picodeWhatsNew.sync.demo', "Flip a few switches. Nothing really changes here."), store);
	const list = append(parent, $('.picode-whatsnew-list'));
	for (const [text, checked] of [
		[localize('picodeChatConfirmSetting', "Confirm before sending"), false],
		[localize('picodeChatEnterSetting', "Send with Enter"), true],
		[localize('picodeMemoryConfirmSetting', "Confirm before saving memories"), false],
	] as const) {
		const label = append(list, $('label.picode-whatsnew-row.toggle'));
		const input = append(label, $('input', { type: 'checkbox' })) as HTMLInputElement;
		input.checked = checked;
		append(label, $('span.picode-whatsnew-row-label')).textContent = text;
	}
}

function syncPreview(parent: HTMLElement, store: DisposableStore): void {
	demoBar(parent, localize('picodeWhatsNew.sync.demo', "Flip a few switches. Nothing really changes here."), store);
	const parts = [
		{ label: localize('picodeSyncAgents', "Agents and skills"), on: true },
		{ label: localize('picodeSyncSettings', "Settings"), on: true },
		{ label: localize('picodeSyncShortcuts', "Keyboard shortcuts"), on: false },
		{ label: localize('picodeSyncChats', "Chats"), on: false },
	];
	const list = append(parent, $('.picode-whatsnew-list'));
	const result = append(parent, $('.picode-whatsnew-sync-result'));
	const count = () => {
		result.textContent = localize('picodeWhatsNew.sync.result', "{0} of {1} will travel with you.", parts.filter(part => part.on).length, parts.length);
	};
	for (const part of parts) {
		const label = append(list, $('label.picode-whatsnew-row.toggle'));
		const input = append(label, $('input', { type: 'checkbox' })) as HTMLInputElement;
		input.checked = part.on;
		append(label, $('span.picode-whatsnew-row-label')).textContent = part.label;
		store.add(addDisposableListener(input, EventType.CHANGE, () => {
			part.on = input.checked;
			count();
		}));
	}
	count();
}

/** Three made-up profiles: picking one shows each agent's model change. */
function agentProfilesPreview(parent: HTMLElement, store: DisposableStore): void {
	demoBar(parent, localize('picodeWhatsNew.agentProfiles.demo', "Pick a profile and watch each agent's model change."), store);
	const agents = [
		localize('picodeWhatsNew.agentProfiles.main', "Main agent"),
		localize('picodeWhatsNew.agentProfiles.explorer', "Explorer"),
		localize('picodeWhatsNew.agentProfiles.writer', "Writer"),
		localize('picodeWhatsNew.agentProfiles.reviewer', "Reviewer"),
	];
	const models: Record<'everyday' | 'cheap' | 'deep', readonly string[]> = {
		everyday: ['Claude Sonnet', 'GPT Mini', 'Claude Sonnet', 'GPT'],
		cheap: ['DeepSeek Flash', 'DeepSeek Flash', 'Qwen Coder', 'DeepSeek Flash'],
		deep: ['Claude Opus', 'Claude Sonnet', 'Claude Opus', 'GPT'],
	};
	let list: HTMLElement | undefined;
	const draw = (id: 'everyday' | 'cheap' | 'deep') => {
		if (!list) {
			return;
		}
		clearNode(list);
		agents.forEach((agent, index) => {
			const row = append(list!, $('.picode-whatsnew-row.model'));
			append(row, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(index === 0 ? Codicon.robot : Codicon.organization)}`));
			append(row, $('span.picode-whatsnew-row-label')).textContent = agent;
			append(row, $('span.picode-whatsnew-row-detail')).textContent = models[id][index];
		});
	};
	const pick = demoTabs(parent, store, [
		['everyday', localize('picodeWhatsNew.agentProfiles.everyday', "Everyday")],
		['cheap', localize('picodeWhatsNew.agentProfiles.cheap', "Cheap")],
		['deep', localize('picodeWhatsNew.agentProfiles.deep', "Deep work")],
	] as const, draw);
	list = append(parent, $('.picode-whatsnew-list'));
	pick('everyday');
}

/** The agents' parts with their switches, and the keys that never travel. */
function syncPartsPreview(parent: HTMLElement, store: DisposableStore): void {
	demoBar(parent, localize('picodeWhatsNew.sync.demo', "Flip a few switches. Nothing really changes here."), store);
	const parts = [
		{ label: localize('picodeSyncPartAgents', "Agents"), on: true },
		{ label: localize('picodeSyncPartSkills', "Skills"), on: true },
		{ label: localize('picodeSyncPartProfiles', "Agent profiles"), on: true },
		{ label: localize('picodeSyncPartMcp', "MCP servers"), on: true },
		{ label: localize('picodeSyncPartMemory', "Memory notes"), on: false },
	];
	const list = append(parent, $('.picode-whatsnew-list'));
	const result = append(parent, $('.picode-whatsnew-sync-result'));
	const count = () => {
		result.textContent = localize('picodeWhatsNew.sync.result', "{0} of {1} will travel with you.", parts.filter(part => part.on).length, parts.length);
	};
	for (const part of parts) {
		const label = append(list, $('label.picode-whatsnew-row.toggle'));
		const input = append(label, $('input', { type: 'checkbox' })) as HTMLInputElement;
		input.checked = part.on;
		append(label, $('span.picode-whatsnew-row-label')).textContent = part.label;
		store.add(addDisposableListener(input, EventType.CHANGE, () => {
			part.on = input.checked;
			count();
		}));
	}
	const keys = append(list, $('.picode-whatsnew-row'));
	append(keys, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(Codicon.lock)}`));
	append(keys, $('span.picode-whatsnew-row-detail')).textContent = localize('picodeSyncKeysStay', "Keys and sign-ins stay on each computer: MCP servers and providers travel without them.");
	count();
}

function themesPreview(parent: HTMLElement, store: DisposableStore): void {
	demoBar(parent, localize('picodeWhatsNew.themes.demo', "Click a theme to pick it. Nothing really changes here."), store);
	const themes = [
		{ name: 'Midnight', bg: '#0d1117', side: '#161b22', fg: '#c9d1d9', k: '#ff7b72', s: '#a5d6ff', f: '#d2a8ff' },
		{ name: 'Paper', bg: '#ffffff', side: '#f3f3f3', fg: '#24292f', k: '#cf222e', s: '#0a3069', f: '#8250df' },
		{ name: 'Forest', bg: '#1e2a22', side: '#18221b', fg: '#d8e4d0', k: '#e6b673', s: '#9ccf8a', f: '#7fc8c2' },
		{ name: 'Rose', bg: '#2a1f2b', side: '#221923', fg: '#ecdce6', k: '#f28fad', s: '#f8bd96', f: '#c6a0f6' },
	];
	const grid = append(parent, $('.picode-whatsnew-themes'));
	const result = append(parent, $('.picode-whatsnew-sync-result'));
	const cards: HTMLElement[] = [];
	const choose = (index: number) => {
		cards.forEach((card, i) => card.classList.toggle('active', i === index));
		result.textContent = localize('picodeWhatsNew.themes.result', "{0} is your theme now.", themes[index].name);
	};
	themes.forEach((theme, index) => {
		const card = append(grid, $('button.picode-whatsnew-theme', { type: 'button' }));
		const win = append(card, $('.picode-whatsnew-theme-window'));
		win.style.background = theme.bg;
		const side = append(win, $('.picode-whatsnew-theme-side'));
		side.style.background = theme.side;
		const code = append(win, $('.picode-whatsnew-theme-code'));
		for (const [text, color] of [['const', theme.k], [' "pi"', theme.s], [' run()', theme.f]]) {
			const span = append(code, $('span'));
			span.textContent = text;
			span.style.color = color;
		}
		code.style.color = theme.fg;
		append(card, $('span.picode-whatsnew-theme-name')).textContent = theme.name;
		store.add(addDisposableListener(card, EventType.CLICK, () => choose(index)));
		cards.push(card);
	});
	choose(0);
}

function settingsPreview(parent: HTMLElement, store: DisposableStore): void {
	demoBar(parent, localize('picodeWhatsNew.settings.demo', "Pick a group, then a page. Nothing really changes here."), store);
	const groups = [
		{
			id: 'preferences', label: localize('picodeSettingsGroupPreferences', "Preferences"), pages: [
				{ icon: Codicon.settings, label: localize('picodePrefGeneral', "General"), detail: localize('picodeWhatsNew.settings.general', "Theme, layout, language and zoom") },
				{ icon: Codicon.robot, label: localize('picodePrefChat', "Chat and agent"), detail: localize('picodeWhatsNew.settings.chat', "How hard PiCode thinks and what it is told") },
				{ icon: Codicon.cloudDownload, label: localize('picodePrefUpdates', "Updates"), detail: localize('picodeWhatsNew.settings.updates', "PiCode, its agent and packages, in one place") },
			]
		},
		{
			id: 'account', label: localize('picodeSettingsGroupAccount', "Account"), pages: [
				{ icon: Codicon.account, label: localize('picodeAccountOverviewLabel', "Overview"), detail: localize('picodeWhatsNew.settings.overview', "Your plan and what Pro brings") },
				{ icon: Codicon.cloud, label: localize('picodeSyncLabel', "Cloud sync"), detail: localize('picodeWhatsNew.settings.sync', "What travels with you, part by part") },
				{ icon: Codicon.shield, label: localize('picodeAccountPrivacy', "Privacy"), detail: localize('picodeWhatsNew.settings.privacy', "What PiCode sends, and what it never sends") },
			]
		},
		{
			id: 'agent', label: localize('picodeSettingsGroupAgent', "Agent"), pages: [
				{ icon: Codicon.vm, label: localize('picodeWhatsNew.settings.providersLabel', "Providers and models"), detail: localize('picodeWhatsNew.settings.providers', "Your providers, models and agent profiles") },
				{ icon: Codicon.tools, label: localize('picodeToolsLabel', "Tools"), detail: localize('picodeWhatsNew.settings.tools', "Turn off what PiCode should not use") },
				{ icon: Codicon.graph, label: localize('picodeUsageLimitsSectionLabel', "Usage limits"), detail: localize('picodeWhatsNew.settings.limits', "How much of each plan is left") },
			]
		},
	];
	const tabs = append(parent, $('.picode-whatsnew-tabs', { role: 'tablist' }));
	const list = append(parent, $('.picode-whatsnew-list'));
	const result = append(parent, $('.picode-whatsnew-sync-result'));
	const draw = (groupId: string) => {
		for (const tab of Array.from(tabs.children)) {
			tab.classList.toggle('active', (tab as HTMLElement).dataset.group === groupId);
		}
		const group = groups.find(candidate => candidate.id === groupId)!;
		clearNode(list);
		const rows: HTMLElement[] = [];
		const choose = (index: number) => {
			rows.forEach((row, i) => row.classList.toggle('active', i === index));
			result.textContent = group.pages[index].detail;
		};
		group.pages.forEach((page, index) => {
			const row = append(list, $('button.picode-whatsnew-row', { type: 'button' }));
			append(row, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(page.icon)}`));
			append(row, $('span.picode-whatsnew-row-label')).textContent = page.label;
			store.add(addDisposableListener(row, EventType.CLICK, () => choose(index)));
			rows.push(row);
		});
		choose(0);
	};
	for (const group of groups) {
		const tab = append(tabs, $('button.picode-whatsnew-tab', { type: 'button', role: 'tab' }));
		tab.dataset.group = group.id;
		tab.textContent = group.label;
		store.add(addDisposableListener(tab, EventType.CLICK, () => draw(group.id)));
	}
	draw('preferences');
}

function importPreview(parent: HTMLElement, store: DisposableStore): void {
	demoBar(parent, localize('picodeWhatsNew.import.demo', "Tick a few items. Nothing is really imported here."), store);
	const sources = [
		{ id: 'pi', label: localize('picodeWhatsNew.import.tabPi', "Your terminal agent"), items: ['gentle-pi', 'pi-plan-widget', 'pi-tools', 'pi-search'] },
		{ id: 'code', label: localize('picodeWhatsNew.import.tabCode', "VS Code"), items: ['dracula-theme.theme-dracula', 'esbenp.prettier-vscode', 'editor.fontSize'] },
	];
	const ticked = new Map<string, Set<string>>(sources.map(source => [source.id, new Set(source.items.slice(0, 1))]));
	const tabs = append(parent, $('.picode-whatsnew-tabs', { role: 'tablist' }));
	const list = append(parent, $('.picode-whatsnew-list'));
	const result = append(parent, $('.picode-whatsnew-sync-result'));
	const draw = (sourceId: string) => {
		for (const tab of Array.from(tabs.children)) {
			tab.classList.toggle('active', (tab as HTMLElement).dataset.source === sourceId);
		}
		const source = sources.find(candidate => candidate.id === sourceId)!;
		const mine = ticked.get(sourceId)!;
		clearNode(list);
		const count = () => {
			result.textContent = localize('picodeWhatsNew.import.result', "{0} of {1} selected.", mine.size, source.items.length);
		};
		for (const item of source.items) {
			const label = append(list, $('label.picode-whatsnew-row.toggle'));
			const input = append(label, $('input', { type: 'checkbox' })) as HTMLInputElement;
			input.checked = mine.has(item);
			append(label, $('span.picode-whatsnew-row-label')).textContent = item;
			store.add(addDisposableListener(input, EventType.CHANGE, () => {
				if (input.checked) {
					mine.add(item);
				} else {
					mine.delete(item);
				}
				count();
			}));
		}
		count();
	};
	for (const source of sources) {
		const tab = append(tabs, $('button.picode-whatsnew-tab', { type: 'button', role: 'tab' }));
		tab.dataset.source = source.id;
		tab.textContent = source.label;
		store.add(addDisposableListener(tab, EventType.CLICK, () => draw(source.id)));
	}
	draw('pi');
}

function issuesPreview(parent: HTMLElement, store: DisposableStore): void {
	demoBar(parent, localize('picodeWhatsNew.issues.demo', "Drag a card to another column."), store);
	const board = append(parent, $('.picode-whatsnew-board'));
	const columns = [
		{ name: localize('picodeWhatsNew.board.todo', "To do"), cards: [{ key: 'DEMO-12', title: localize('picodeWhatsNew.board.card1', "The sign-in button does nothing"), priority: 'high' }] },
		{ name: localize('picodeWhatsNew.board.doing', "In progress"), cards: [{ key: 'DEMO-9', title: localize('picodeWhatsNew.board.card2', "Translate the settings page"), priority: 'medium' }] },
		{ name: localize('picodeWhatsNew.board.done', "Done"), cards: [{ key: 'DEMO-4', title: localize('picodeWhatsNew.board.card3', "Faster start-up"), priority: 'low' }] },
	];
	let dragged: HTMLElement | undefined;
	for (const column of columns) {
		const element = append(board, $('.picode-whatsnew-column'));
		append(element, $('.picode-whatsnew-column-title')).textContent = column.name;
		const list = append(element, $('.picode-whatsnew-column-cards'));
		for (const item of column.cards) {
			const card = append(list, $(`.picode-whatsnew-card.${item.priority}`, { draggable: 'true' }));
			append(card, $('.picode-whatsnew-card-title')).textContent = item.title;
			append(card, $('.picode-whatsnew-card-key')).textContent = item.key;
			store.add(addDisposableListener(card, EventType.DRAG_START, e => {
				dragged = card;
				e.dataTransfer?.setData('text/plain', item.key);
				card.classList.add('dragging');
			}));
			store.add(addDisposableListener(card, EventType.DRAG_END, () => card.classList.remove('dragging')));
		}
		store.add(addDisposableListener(element, EventType.DRAG_OVER, e => {
			e.preventDefault();
			element.classList.add('over');
		}));
		store.add(addDisposableListener(element, EventType.DRAG_LEAVE, () => element.classList.remove('over')));
		store.add(addDisposableListener(element, EventType.DROP, e => {
			e.preventDefault();
			element.classList.remove('over');
			if (dragged) {
				list.appendChild(dragged);
			}
		}));
	}
}

/** Runs `steps` one after another, and again from the start when asked. */
function playDemo(steps: number, store: DisposableStore, draw: (step: number) => void): () => void {
	const timers = store.add(new DisposableStore());
	const play = () => {
		timers.clear();
		for (let step = 0; step < steps; step++) {
			timers.add(disposableTimeout(() => draw(step), step * DEMO_STEP_MS));
		}
	};
	return play;
}

function planPreview(parent: HTMLElement, store: DisposableStore): void {
	const activity = [
		'read src/login.ts',
		'edit src/login.ts',
		'npm test',
	];
	const steps = [
		localize('picodeWhatsNew.plan.step1', "Find the bug"),
		localize('picodeWhatsNew.plan.step2', "Fix it"),
		localize('picodeWhatsNew.plan.step3', "Run the tests"),
	];
	let list: HTMLElement;
	const play = playDemo(steps.length + 1, store, current => {
		clearNode(list);
		const head = append(list, $('.picode-whatsnew-row.head'));
		append(head, $(`span${ThemeIcon.asCSSSelector(Codicon.checklist)}`));
		append(head, $('span.picode-whatsnew-row-label')).textContent = localize('picodeWhatsNew.plan.name', "Plan");
		append(head, $('span.picode-whatsnew-row-detail')).textContent = `${Math.min(current, steps.length)}/${steps.length}`;
		steps.forEach((label, index) => {
			const state = index < current ? 'done' : index === current ? 'doing' : 'pending';
			const row = append(list, $(`.picode-whatsnew-row.step.${state}`));
			const icon = state === 'done' ? Codicon.check : state === 'doing' ? Codicon.loading : Codicon.circleOutline;
			append(row, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(icon)}`));
			append(row, $('span.picode-whatsnew-row-label')).textContent = label;
			if (state === 'doing') {
				append(row, $('span.picode-whatsnew-row-detail')).textContent = activity[index];
			}
		});
	});
	demoBar(parent, localize('picodeWhatsNew.plan.demo', "Watch a plan move."), store, play);
	list = append(parent, $('.picode-whatsnew-list'));
	play();
}

function jobPreview(parent: HTMLElement, store: DisposableStore): void {
	const name = localize('picodeWhatsNew.job.name', "Build the project");
	let stage: HTMLElement;
	const play = playDemo(3, store, step => {
		clearNode(stage);
		const tasks = append(stage, $('.picode-whatsnew-list'));
		const running = step < 2;
		const group = append(tasks, $('.picode-whatsnew-row.head'));
		append(group, $(`span${ThemeIcon.asCSSSelector(running ? Codicon.sync : Codicon.history)}`));
		append(group, $('span.picode-whatsnew-row-label')).textContent = running ? localize('picodeWhatsNew.job.running', "Running") : localize('picodeWhatsNew.job.finished', "Finished");
		const row = append(tasks, $(`.picode-whatsnew-row.step.${running ? 'doing' : 'done'}`));
		append(row, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(running ? Codicon.loading : Codicon.check)}`));
		append(row, $('span.picode-whatsnew-row-label')).textContent = name;
		append(row, $('span.picode-whatsnew-row-detail')).textContent = running ? localize('picodeWhatsNew.job.minutes', "{0} min", step + 1) : localize('picodeWhatsNew.job.done', "done");
		if (!running) {
			const chat = append(stage, $('.picode-whatsnew-chat'));
			append(chat, $('.picode-whatsnew-bubble.event')).textContent = localize('picodeWhatsNew.job.event', "Background job finished: {0}", name);
			append(chat, $('.picode-whatsnew-bubble')).textContent = localize('picodeWhatsNew.job.reply', "The build went well, with no errors.");
		}
	});
	demoBar(parent, localize('picodeWhatsNew.job.demo', "A job ends after the agent is done, and you still hear about it."), store, play);
	stage = append(parent, $('.picode-whatsnew-job'));
	play();
}

/** A row of tabs; picking one marks it and calls `draw` with its id. Returns the picker. */
function demoTabs<T extends string>(parent: HTMLElement, store: DisposableStore, tabs: readonly (readonly [T, string])[], draw: (id: T) => void): (id: T) => void {
	const bar = append(parent, $('.picode-whatsnew-tabs', { role: 'tablist' }));
	const pick = (id: T) => {
		for (const tab of Array.from(bar.children)) {
			tab.classList.toggle('active', (tab as HTMLElement).dataset.tab === id);
		}
		draw(id);
	};
	for (const [id, label] of tabs) {
		const tab = append(bar, $('button.picode-whatsnew-tab', { type: 'button', role: 'tab' }));
		tab.dataset.tab = id;
		tab.textContent = label;
		store.add(addDisposableListener(tab, EventType.CLICK, () => pick(id)));
	}
	return pick;
}

function changedFilesPreview(parent: HTMLElement, store: DisposableStore): void {
	demoBar(parent, localize('picodeWhatsNew.changedFiles.demo', "Click a file in the list, or hide the list."), store);
	const files: { path: string; added: number; removed: number; lines: [string, string][] }[] = [
		{ path: 'src/login.ts', added: 4, removed: 2, lines: [['-', 'if (user) {'], ['+', 'if (user && user.active) {'], [' ', '  signIn(user);'], ['-', '}'], ['+', '} else {'], ['+', '  showError();'], ['+', '}']] },
		{ path: 'src/session.ts', added: 1, removed: 1, lines: [[' ', 'const timeout ='], ['-', '  30 * 60;'], ['+', '  8 * 60 * 60;']] },
		{ path: 'README.md', added: 2, removed: 0, lines: [[' ', '## Sign in'], ['+', 'Inactive accounts see'], ['+', 'a clear message.']] },
	];
	let selected = 0;
	let showList = true;
	const toggle = append(parent, $('label.picode-whatsnew-row.toggle'));
	const input = append(toggle, $('input', { type: 'checkbox' })) as HTMLInputElement;
	input.checked = showList;
	append(toggle, $('span.picode-whatsnew-row-label')).textContent = localize('picodeWhatsNew.changedFiles.toggle', "Show the list of files");
	const stage = append(parent, $('.picode-whatsnew-diff'));
	const draw = () => {
		clearNode(stage);
		stage.classList.toggle('with-list', showList);
		if (showList) {
			const list = append(stage, $('.picode-whatsnew-diff-files'));
			files.forEach((file, index) => {
				const row = append(list, $('button.picode-whatsnew-diff-file', { type: 'button' }));
				row.classList.toggle('active', index === selected);
				append(row, $(`span${ThemeIcon.asCSSSelector(Codicon.file)}`));
				append(row, $('span.picode-whatsnew-diff-path')).textContent = file.path;
				append(row, $('span.picode-whatsnew-diff-added')).textContent = `+${file.added}`;
				append(row, $('span.picode-whatsnew-diff-removed')).textContent = `-${file.removed}`;
				store.add(addDisposableListener(row, EventType.CLICK, () => {
					selected = index;
					draw();
				}));
			});
		}
		const view = append(stage, $('.picode-whatsnew-diff-view'));
		const file = files[selected];
		append(view, $('.picode-whatsnew-diff-title')).textContent = file.path;
		for (const [kind, text] of file.lines) {
			const line = append(view, $('.picode-whatsnew-diff-line'));
			line.classList.toggle('added', kind === '+');
			line.classList.toggle('removed', kind === '-');
			line.textContent = `${kind} ${text}`;
		}
	};
	store.add(addDisposableListener(input, EventType.CHANGE, () => {
		showList = input.checked;
		draw();
	}));
	draw();
}

function excludePreview(parent: HTMLElement, store: DisposableStore): void {
	demoBar(parent, localize('picodeWhatsNew.exclude.demo', "Hide the folder, then keep one part of it."), store);
	const rules = { hide: true, keep: false };
	const options = append(parent, $('.picode-whatsnew-list'));
	const stage = append(parent, $('.picode-whatsnew-exclude'));
	const tree = append(stage, $('.picode-whatsnew-tree'));
	const json = append(stage, $('pre.picode-whatsnew-json'));
	const entries: { name: string; depth: number; folder?: boolean; hidden?: () => boolean }[] = [
		{ name: 'src', depth: 0, folder: true },
		{ name: 'index.ts', depth: 1 },
		{ name: 'node_modules', depth: 0, folder: true, hidden: () => rules.hide && !rules.keep },
		{ name: '@types', depth: 1, folder: true, hidden: () => rules.hide && !rules.keep },
		{ name: 'lodash', depth: 1, folder: true, hidden: () => rules.hide },
		{ name: 'package.json', depth: 0 },
	];
	const draw = () => {
		clearNode(tree);
		for (const entry of entries) {
			if (entry.hidden?.()) {
				continue;
			}
			const row = append(tree, $('.picode-whatsnew-tree-row'));
			row.style.paddingLeft = `${4 + entry.depth * 14}px`;
			append(row, $(`span${ThemeIcon.asCSSSelector(entry.folder ? Codicon.folder : Codicon.file)}`));
			append(row, $('span')).textContent = entry.name;
		}
		const lines = ['"files.exclude": {'];
		if (rules.hide) {
			lines.push(`  "node_modules": true${rules.keep ? ',' : ''}`);
		}
		if (rules.keep) {
			lines.push('  "!node_modules/@types": true');
		}
		lines.push('}');
		json.textContent = lines.join('\n');
	};
	const option = (label: string, key: 'hide' | 'keep') => {
		const row = append(options, $('label.picode-whatsnew-row.toggle'));
		const input = append(row, $('input', { type: 'checkbox' })) as HTMLInputElement;
		input.checked = rules[key];
		append(row, $('span.picode-whatsnew-row-label')).textContent = label;
		store.add(addDisposableListener(input, EventType.CHANGE, () => {
			rules[key] = input.checked;
			draw();
		}));
	};
	option(localize('picodeWhatsNew.exclude.hide', "Hide node_modules"), 'hide');
	option(localize('picodeWhatsNew.exclude.keep', "...but keep node_modules/@types"), 'keep');
	draw();
}

function terminalDialogsPreview(parent: HTMLElement, store: DisposableStore): void {
	let mode: 'before' | 'now' = 'now';
	let stage: HTMLElement;
	const play = playDemo(2, store, step => {
		clearNode(stage);
		stage.className = `picode-whatsnew-dialogs ${mode}`;
		const editor = append(stage, $('.picode-whatsnew-window'));
		append(editor, $('.picode-whatsnew-window-title')).textContent = 'PiCode';
		append(editor, $('.picode-whatsnew-window-terminal')).textContent = '> az login';
		if (step > 0) {
			const dialog = append(stage, $('.picode-whatsnew-dialog'));
			append(dialog, $(`span${ThemeIcon.asCSSSelector(Codicon.key)}`));
			append(dialog, $('span')).textContent = localize('picodeWhatsNew.terminalDialogs.dialog', "Sign in to your account");
		}
		result.textContent = step === 0
			? ''
			: mode === 'now'
				? localize('picodeWhatsNew.terminalDialogs.now', "The window opens in front, ready to use.")
				: localize('picodeWhatsNew.terminalDialogs.before', "The window opened behind the editor, out of sight.");
	});
	demoBar(parent, localize('picodeWhatsNew.terminalDialogs.demo', "Run a command that asks you to sign in."), store, play);
	const pick = demoTabs(parent, store, [['before', localize('picodeWhatsNew.before', "Before")], ['now', localize('picodeWhatsNew.now', "Now")]], picked => {
		mode = picked;
		play();
	});
	stage = append(parent, $('.picode-whatsnew-dialogs'));
	const result = append(parent, $('.picode-whatsnew-sync-result'));
	pick('now');
}

function providersPreview(parent: HTMLElement, store: DisposableStore): void {
	const timers = store.add(new DisposableStore());
	// Made-up accounts; clicking one plays the real flow: the browser wait, then the tick.
	const all = [
		{ id: 'chatgpt', name: 'ChatGPT', note: localize('picodeWhatsNew.providers.demoChatgpt', "ChatGPT Plus or Pro"), hue: 160 },
		{ id: 'claude', name: 'Claude', note: localize('picodeWhatsNew.providers.demoClaude', "Claude Pro or Max"), hue: 20 },
		{ id: 'copilot', name: 'GitHub Copilot', note: localize('picodeWhatsNew.providers.demoCopilot', "GitHub Copilot"), hue: 260 },
	];
	let connected: string[] = [];
	let busy: { id: string; done: boolean } | undefined;
	demoBar(parent, localize('picodeWhatsNew.providers.demo', "Pick an account and watch it connect."), store, () => {
		timers.clear();
		connected = [];
		busy = undefined;
		draw();
	});
	const stage = append(parent, $('.picode-whatsnew-list.picode-whatsnew-providers'));
	const mark = (provider: { name: string; hue: number }) => {
		const element = $('span.picode-whatsnew-provider-mark');
		element.textContent = provider.name.slice(0, 1);
		element.style.background = `hsl(${provider.hue} 55% 34%)`;
		return element;
	};
	const draw = () => {
		clearNode(stage);
		if (connected.length > 0) {
			append(stage, $('.picode-whatsnew-row.head')).textContent = localize('picodePv.connected', "Connected");
			for (const id of connected) {
				const provider = all.find(candidate => candidate.id === id)!;
				const row = append(stage, $('.picode-whatsnew-provider.connected'));
				row.appendChild(mark(provider));
				append(row, $('span.picode-whatsnew-row-label')).textContent = provider.name;
				append(row, $('span.picode-whatsnew-provider-pill')).textContent = localize('picodePv.signedIn', "Signed in");
			}
		}
		const grid = append(stage, $('.picode-whatsnew-provider-grid'));
		for (const provider of all.filter(candidate => !connected.includes(candidate.id))) {
			const active = busy?.id === provider.id;
			const tile = append(grid, $('button.picode-whatsnew-provider', { type: 'button' })) as HTMLButtonElement;
			tile.classList.toggle('active', active);
			tile.disabled = busy !== undefined && !active;
			tile.appendChild(mark(provider));
			const text = append(tile, $('span.picode-whatsnew-provider-text'));
			append(text, $('span.picode-whatsnew-provider-name')).textContent = provider.name;
			append(text, $('span.picode-whatsnew-provider-note')).textContent = active
				? (busy!.done ? localize('picodePv.connectedNow', "Connected. Its models are ready to use.") : localize('picodePv.waitingBrowser', 'Waiting for your browser…'))
				: provider.note;
			if (active) {
				append(tile, $(busy!.done ? `span.picode-whatsnew-provider-done${ThemeIcon.asCSSSelector(Codicon.passFilled)}` : 'span.picode-whatsnew-provider-pulse'));
			} else {
				append(tile, $('span.picode-whatsnew-provider-pill')).textContent = localize('picodePv.signIn', "Sign in");
			}
			store.add(addDisposableListener(tile, EventType.CLICK, () => {
				if (busy !== undefined) {
					return;
				}
				busy = { id: provider.id, done: false };
				draw();
				timers.add(disposableTimeout(() => {
					busy = { id: provider.id, done: true };
					draw();
				}, 1600));
				timers.add(disposableTimeout(() => {
					busy = undefined;
					connected = [...connected, provider.id];
					draw();
				}, 2700));
			}));
		}
	};
	draw();
}

function projectsPreview(parent: HTMLElement, store: DisposableStore): void {
	// Made-up folders: the + brings in one more, the cross on a row takes it out again.
	const spare = ['docs', 'mobile-app'];
	let projects = ['web', 'api'];
	const reset = () => {
		projects = ['web', 'api'];
		draw();
	};
	demoBar(parent, localize('picodeWhatsNew.projects.demo', "Add a project with +, or remove one with its cross."), store, reset);
	const stage = append(parent, $('.picode-whatsnew-list'));
	const draw = () => {
		clearNode(stage);
		const head = append(stage, $('.picode-whatsnew-row.head'));
		append(head, $('span.picode-whatsnew-row-label')).textContent = `${localize('picode.sessions.projects', "Projects")} · ${projects.length}`;
		const next = spare.find(name => !projects.includes(name));
		const add = append(head, $(`button.picode-whatsnew-link${ThemeIcon.asCSSSelector(Codicon.add)}`, { type: 'button' })) as HTMLButtonElement;
		add.title = localize('picode.sessions.addProject', "Add a project to this workspace");
		add.disabled = next === undefined;
		store.add(addDisposableListener(add, EventType.CLICK, () => {
			if (next !== undefined) {
				projects = [...projects, next];
				draw();
			}
		}));
		for (const name of projects) {
			const row = append(stage, $('.picode-whatsnew-row'));
			append(row, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(Codicon.folder)}`));
			append(row, $('span.picode-whatsnew-row-label')).textContent = name;
			const remove = append(row, $(`button.picode-whatsnew-link${ThemeIcon.asCSSSelector(Codicon.close)}`, { type: 'button' })) as HTMLButtonElement;
			remove.title = localize('picode.sessions.projectRemove', "Remove from Workspace");
			remove.disabled = projects.length === 1;
			store.add(addDisposableListener(remove, EventType.CLICK, () => {
				projects = projects.filter(candidate => candidate !== name);
				draw();
			}));
		}
		const chats = append(stage, $('.picode-whatsnew-row.head'));
		append(chats, $('span.picode-whatsnew-row-label')).textContent = localize('picode.sessions.conversations', "Conversations");
		const chat = append(stage, $('.picode-whatsnew-row'));
		append(chat, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(Codicon.commentDiscussion)}`));
		append(chat, $('span.picode-whatsnew-row-label')).textContent = localize('picodeWhatsNew.projects.demoChat', "Fix the sign-in button");
	};
	draw();
}

function usagePreview(parent: HTMLElement, store: DisposableStore): void {
	// A made-up ChatGPT plan: each message spends a little of the five-hour window and less of the week.
	let shortWindow = 62;
	let week = 31;
	const reset = () => {
		shortWindow = 62;
		week = 31;
		draw();
	};
	demoBar(parent, localize('picodeWhatsNew.usage.demo', "Send messages and watch the ring fill up and change colour."), store, reset);
	const stage = append(parent, $('.picode-whatsnew-list'));
	const draw = () => {
		clearNode(stage);
		const worst = Math.max(shortWindow, week);
		const tone = worst >= 95 ? 'danger' : worst >= 80 ? 'warn' : 'ok';
		const head = append(stage, $('.picode-whatsnew-row.head'));
		const meter = append(head, $(`span.picode-usage-meter.${tone}`));
		const svg = meter.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'svg');
		svg.setAttribute('viewBox', '0 0 16 16');
		svg.setAttribute('width', '18');
		svg.setAttribute('height', '18');
		for (const css of ['track', 'fill']) {
			const circle = meter.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'circle');
			circle.setAttribute('cx', '8');
			circle.setAttribute('cy', '8');
			circle.setAttribute('r', '6');
			circle.setAttribute('fill', 'none');
			circle.setAttribute('stroke-width', '2.4');
			circle.classList.add(css);
			if (css === 'fill') {
				circle.setAttribute('pathLength', '100');
				circle.setAttribute('transform', 'rotate(-90 8 8)');
				circle.setAttribute('stroke-linecap', 'round');
				circle.setAttribute('stroke-dasharray', `${worst} 100`);
			}
			svg.appendChild(circle);
		}
		meter.appendChild(svg);
		append(head, $('span.picode-whatsnew-row-label')).textContent = localize('picodeWhatsNew.usage.demoHead', "ChatGPT plan · {0}% used", worst);
		const send = append(head, $('button.picode-whatsnew-link', { type: 'button' })) as HTMLButtonElement;
		send.textContent = localize('picodeWhatsNew.usage.demoSend', "Send a message");
		send.disabled = worst >= 100;
		store.add(addDisposableListener(send, EventType.CLICK, () => {
			shortWindow = Math.min(100, shortWindow + 9);
			week = Math.min(100, week + 3);
			draw();
		}));
		for (const [label, percent] of [[localize('picodeWhatsNew.usage.demoShort', "5 h window"), shortWindow], [localize('picodeWhatsNew.usage.demoWeek', "Week window"), week]] as const) {
			const row = append(stage, $('.picode-usage-meter-hover-row'));
			const line = append(row, $('.line'));
			append(line, $('span.name')).textContent = label;
			append(append(line, $('span.detail')), $('span.percent')).textContent = `${percent}%`;
			const bar = append(row, $(`.bar.${percent >= 95 ? 'danger' : percent >= 80 ? 'warn' : 'ok'}`));
			append(bar, $('span')).style.width = `${percent}%`;
		}
	};
	draw();
}

function contextPreview(parent: HTMLElement, store: DisposableStore): void {
	demoBar(parent, localize('picodeWhatsNew.context.demo', "Compact the conversation and watch the room come back."), store);
	// A made-up conversation in a 200k window: compacting shrinks the messages to a summary.
	const window = 200_000;
	const reserve = 16_000;
	const fixed = [
		{ id: 'project', label: localize('picode.overview.contextProject', "Project instructions"), tokens: 6_000 },
		{ id: 'pi', label: localize('picode.overview.contextPi', "PiCode instructions"), tokens: 4_000 },
		{ id: 'skills', label: localize('picode.overview.contextSkills', "Skills"), tokens: 3_000 },
		{ id: 'tools', label: localize('picode.overview.contextTools', "PiCode tools"), tokens: 9_000 },
		{ id: 'mcp', label: localize('picode.overview.contextMcp', "MCP tools"), tokens: 12_000 },
	];
	let messages = 118_000;
	const stage = append(parent, $('.picode-whatsnew-list.picode-whatsnew-context'));
	const format = (tokens: number) => `${Number((tokens / 1000).toFixed(1))}k`;
	const draw = () => {
		clearNode(stage);
		const parts = [{ id: 'messages', label: localize('picode.overview.contextMessages', "Messages"), tokens: messages }, ...fixed];
		const used = parts.reduce((total, part) => total + part.tokens, 0);
		const head = append(stage, $('.picode-whatsnew-row.head'));
		append(head, $('span.picode-whatsnew-row-label')).textContent = localize('picode.overview.contextPercent', "{0}% used", Math.round((used / window) * 100));
		append(head, $('span.picode-whatsnew-row-detail')).textContent = `${format(used)} / ${format(window)}`;
		const bar = append(stage, $('.picode-whatsnew-context-bar'));
		for (const part of [...parts, { id: 'reserve', tokens: reserve }]) {
			append(bar, $(`.picode-whatsnew-context-piece.${part.id}`)).style.width = `${(part.tokens / window) * 100}%`;
		}
		for (const part of parts) {
			const row = append(stage, $('.picode-whatsnew-row'));
			append(row, $(`span.picode-whatsnew-context-swatch.${part.id}`));
			append(row, $('span.picode-whatsnew-row-label')).textContent = part.label;
			append(row, $('span.picode-whatsnew-row-detail')).textContent = format(part.tokens);
		}
		const room = append(stage, $('.picode-whatsnew-row'));
		append(room, $('span.picode-whatsnew-context-swatch.free'));
		append(room, $('span.picode-whatsnew-row-label')).textContent = localize('picode.overview.contextFree', "Room before compacting");
		append(room, $('span.picode-whatsnew-row-detail')).textContent = format(Math.max(0, window - reserve - used));
		const button = append(stage, $('button.picode-whatsnew-button.secondary', { type: 'button' })) as HTMLButtonElement;
		button.textContent = localize('picode.overview.contextCompact', "Compact session");
		button.disabled = messages < 20_000;
		store.add(addDisposableListener(button, EventType.CLICK, () => {
			messages = 9_000;
			draw();
		}));
	};
	draw();
}

function statusSectionsPreview(parent: HTMLElement, store: DisposableStore): void {
	demoBar(parent, localize('picodeWhatsNew.statusSections.demo', "Fold a section with its arrow, or untick it to hide it."), store);
	// Made-up sections; Environment has no arrow, as in the real column.
	const sections = [
		{ id: 'environment', title: localize('picode.overview.environment', "Environment"), rows: [localize('picode.overview.thisComputer', "This computer")], open: true, shown: true, foldable: false },
		{ id: 'tasks', title: localize('picode.overview.tasks', "Tasks"), rows: [localize('picode.overview.idle', "Nothing running")], open: true, shown: true, foldable: true },
		{ id: 'jira', title: localize('picodeIssuesJiraTitle', "Jira issues"), rows: [localize('picodeWhatsNew.board.card1', "The sign-in button does nothing"), localize('picodeWhatsNew.board.card2', "Translate the settings page")], open: false, shown: true, foldable: true },
		{ id: 'memory', title: localize('picode.overview.memory', "Memory"), rows: [localize('picodeWhatsNew.statusSections.memoryRow', "10 memories")], open: true, shown: true, foldable: true },
	];
	const stage = append(parent, $('.picode-whatsnew-exclude'));
	const column = append(stage, $('.picode-whatsnew-tree'));
	const ticks = append(stage, $('.picode-whatsnew-list'));
	const draw = () => {
		clearNode(column);
		for (const section of sections.filter(candidate => candidate.shown)) {
			const title = append(column, $('.picode-whatsnew-tree-row.picode-whatsnew-section-title'));
			if (section.foldable) {
				append(title, $(`span${ThemeIcon.asCSSSelector(section.open ? Codicon.chevronDown : Codicon.chevronRight)}`));
				title.classList.add('clickable');
				store.add(addDisposableListener(title, EventType.CLICK, () => {
					section.open = !section.open;
					draw();
				}));
			}
			append(title, $('span')).textContent = section.title;
			if (section.open) {
				for (const text of section.rows) {
					const row = append(column, $('.picode-whatsnew-tree-row'));
					row.style.paddingLeft = '22px';
					append(row, $('span')).textContent = text;
				}
			}
		}
	};
	for (const section of sections) {
		const label = append(ticks, $('label.picode-whatsnew-row.toggle'));
		const input = append(label, $('input', { type: 'checkbox' })) as HTMLInputElement;
		input.checked = section.shown;
		append(label, $('span.picode-whatsnew-row-label')).textContent = section.title;
		store.add(addDisposableListener(input, EventType.CHANGE, () => {
			section.shown = input.checked;
			draw();
		}));
	}
	draw();
}

function problemsPreview(parent: HTMLElement, store: DisposableStore): void {
	demoBar(parent, localize('picodeWhatsNew.problems.demo', "Compare a big file with many problems."), store);
	// A file with 1,200 problems: before, only the first 500 were underlined.
	const total = 1200;
	const lines = ['const a = undefinedValue;', 'let b: number = "text";', 'callMissing();', 'import { gone } from "./gone";', 'const c = a.missing.deep;', 'return;'];
	const format = (value: number) => value.toLocaleString(platformLanguage);
	let stage: HTMLElement;
	const pick = demoTabs(parent, store, [['before', localize('picodeWhatsNew.before', "Before")], ['now', localize('picodeWhatsNew.now', "Now")]], mode => {
		clearNode(stage);
		const code = append(stage, $('.picode-whatsnew-diff-view'));
		lines.forEach((text, index) => {
			const line = append(code, $('.picode-whatsnew-diff-line'));
			const number = index * 240 + 1;
			append(line, $('span.picode-whatsnew-code-number')).textContent = String(number);
			const content = append(line, $('span')) as HTMLElement;
			content.textContent = text;
			// Lines past the old limit stay plain before; now every problem is underlined.
			content.classList.toggle('picode-whatsnew-squiggle', mode === 'now' || number <= 500);
		});
		const count = append(stage, $('.picode-whatsnew-row'));
		append(count, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(Codicon.warning)}`));
		append(count, $('span.picode-whatsnew-row-label')).textContent = localize('picodeWhatsNew.problems.count', "Underlined in this file: {0} of {1}", format(mode === 'before' ? 500 : total), format(total));
	});
	stage = append(parent, $('.picode-whatsnew-extension'));
	pick('now');
}

function pdfPreview(parent: HTMLElement, store: DisposableStore): void {
	// A PDF opened in the editor: the zoom you pick, and what a search finds.
	demoBar(parent, localize('picodeWhatsNew.pdfPreview.demo', "Zoom the page or find a word."), store);
	const chips = append(parent, $('.picode-whatsnew-chips'));
	const list = append(parent, $('.picode-whatsnew-list'));
	const zooms = ['75%', '100%', '125%'];
	let current = 1;
	const drawStore = store.add(new DisposableStore());
	const draw = () => {
		drawStore.clear();
		clearNode(chips);
		clearNode(list);
		zooms.forEach((zoom, index) => {
			const chip = append(chips, $('button.picode-whatsnew-chip', { type: 'button' }));
			chip.textContent = zoom;
			chip.classList.toggle('active', index === current);
			drawStore.add(addDisposableListener(chip, EventType.CLICK, () => { current = index; draw(); }));
		});
		for (const [icon, label, detail] of [['\u{1F4C4}', '3 / 12', zooms[current]], ['\u{1F50E}', 'invoice', 'Ctrl+F']] as const) {
			const row = append(list, $('.picode-whatsnew-row'));
			append(row, $('span.picode-whatsnew-row-icon')).textContent = icon;
			append(row, $('span.picode-whatsnew-row-label')).textContent = label;
			append(row, $('span.picode-whatsnew-row-detail')).textContent = detail;
		}
	};
	draw();
}

function browserPreview(parent: HTMLElement, store: DisposableStore): void {
	// A made-up web change: pi runs the project, opens it, looks at it, finds the button still blue,
	// fixes it and looks again.
	const steps: readonly { icon: ThemeIcon; label: string; detail: string }[] = [
		{ icon: Codicon.terminal, label: localize('picodeWhatsNew.browser.step1', "Start the project"), detail: 'npm run dev' },
		{ icon: Codicon.globe, label: localize('picodeWhatsNew.browser.step2', "Open the page"), detail: 'localhost:5173' },
		{ icon: Codicon.deviceCamera, label: localize('picodeWhatsNew.browser.step3', "Take a screenshot"), detail: localize('picodeWhatsNew.browser.step3Detail', "The button is still blue") },
		{ icon: Codicon.edit, label: localize('picodeWhatsNew.browser.step4', "Fix the style"), detail: 'button.css' },
		{ icon: Codicon.eye, label: localize('picodeWhatsNew.browser.step5', "Look again"), detail: localize('picodeWhatsNew.browser.step5Detail', "Green, as asked") },
	];
	let list: HTMLElement;
	const play = playDemo(steps.length + 1, store, current => {
		clearNode(list);
		const head = append(list, $('.picode-whatsnew-row.head'));
		append(head, $(`span${ThemeIcon.asCSSSelector(Codicon.commentDiscussion)}`));
		append(head, $('span.picode-whatsnew-row-label')).textContent = localize('picodeWhatsNew.browser.ask', "\"Make the main button green\"");
		steps.forEach((step, index) => {
			const state = index < current ? 'done' : index === current ? 'doing' : 'pending';
			const row = append(list, $(`.picode-whatsnew-row.step.${state}`));
			append(row, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(state === 'doing' ? Codicon.loading : state === 'done' ? step.icon : Codicon.circleOutline)}`));
			append(row, $('span.picode-whatsnew-row-label')).textContent = step.label;
			if (state !== 'pending') {
				append(row, $('span.picode-whatsnew-row-detail')).textContent = step.detail;
			}
		});
	});
	demoBar(parent, localize('picodeWhatsNew.browser.demo', "Watch PiCode check its own change."), store, play);
	list = append(parent, $('.picode-whatsnew-list'));
	play();
}

function usageAlertsPreview(parent: HTMLElement, store: DisposableStore): void {
	// A made-up ChatGPT plan with alerts at 50% and 75%: each message spends some of the 5 h window,
	// and an alert goes off once when the window reaches it.
	const alerts = [50, 75];
	let used = 38;
	let rang: number | undefined;
	const reset = () => {
		used = 38;
		rang = undefined;
		draw();
	};
	demoBar(parent, localize('picodeWhatsNew.usageAlerts.demo', "Send messages and watch your alerts go off."), store, reset);
	const stage = append(parent, $('.picode-whatsnew-list'));
	const draw = () => {
		clearNode(stage);
		const head = append(stage, $('.picode-whatsnew-row.head'));
		append(head, $(`span${ThemeIcon.asCSSSelector(Codicon.bell)}`));
		append(head, $('span.picode-whatsnew-row-label')).textContent = localize('picodeWhatsNew.usageAlerts.demoHead', "ChatGPT Plus · 5 h window");
		const send = append(head, $('button.picode-whatsnew-link', { type: 'button' })) as HTMLButtonElement;
		send.textContent = localize('picodeWhatsNew.usage.demoSend', "Send a message");
		send.disabled = used >= 100;
		store.add(addDisposableListener(send, EventType.CLICK, () => {
			const before = used;
			used = Math.min(100, used + 7);
			const crossed = alerts.filter(percent => before < percent && used >= percent);
			if (crossed.length) {
				rang = crossed[crossed.length - 1];
			}
			draw();
		}));
		const row = append(stage, $('.picode-usage-meter-hover-row'));
		const line = append(row, $('.line'));
		append(line, $('span.name')).textContent = localize('picodeWhatsNew.usage.demoShort', "5 h window");
		append(append(line, $('span.detail')), $('span.percent')).textContent = `${used}%`;
		const bar = append(row, $(`.bar.${used >= 95 ? 'danger' : used >= 80 ? 'warn' : 'ok'}`));
		append(bar, $('span')).style.width = `${used}%`;
		for (const percent of alerts) {
			const state = used >= percent ? 'done' : 'pending';
			const alertRow = append(stage, $(`.picode-whatsnew-row.step.${state}`));
			append(alertRow, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(state === 'done' ? Codicon.bellDot : Codicon.bell)}`));
			append(alertRow, $('span.picode-whatsnew-row-label')).textContent = localize('picodeWhatsNew.usageAlerts.demoAlert', "Alert at {0}%", percent);
			append(alertRow, $('span.picode-whatsnew-row-detail')).textContent = state === 'done'
				? localize('picodeWhatsNew.usageAlerts.demoRang', "Went off")
				: localize('picodeWhatsNew.usageAlerts.demoWaiting', "Waiting");
		}
		if (rang !== undefined) {
			const notice = append(stage, $('.picode-whatsnew-row.head'));
			append(notice, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(Codicon.info)}`));
			append(notice, $('span.picode-whatsnew-row-label')).textContent = localize('picodeWhatsNew.usageAlerts.demoNotice', "ChatGPT Plus · 5 h window: {0}% used. Your alert was set at {1}%.", used, rang);
		}
	};
	draw();
}

function sessionBranchesPreview(parent: HTMLElement, store: DisposableStore): void {
	// Three made-up sessions: the one on the main branch shows nothing, the others their branch. Picking
	// one opens the card its badge shows in the sessions column.
	const sessions = [
		{ title: localize('picodeWhatsNew.sessionBranches.demoLogin', "Fix the login form"), branch: 'fix/login', pulls: [{ title: localize('picodeWhatsNew.sessionBranches.demoPull1', "Fix the login form on mobile"), state: 'merged' as const, number: 42 }] },
		{ title: localize('picodeWhatsNew.sessionBranches.demoSearch', "Faster search"), branch: 'feat/search', pulls: [{ title: localize('picodeWhatsNew.sessionBranches.demoPull2', "Search as you type"), state: 'open' as const, number: 57 }] },
		{ title: localize('picodeWhatsNew.sessionBranches.demoQuestion', "How does the cache work?"), branch: undefined, pulls: [] },
	];
	let picked = 0;
	demoBar(parent, localize('picodeWhatsNew.sessionBranches.demo', "Pick a session to see its branch card."), store);
	const stage = append(parent, $('.picode-whatsnew-list'));
	const draw = () => {
		clearNode(stage);
		sessions.forEach((session, index) => {
			const row = append(stage, $(`button.picode-whatsnew-row.step.picode-whatsnew-pick${index === picked ? '.picked' : ''}`, { type: 'button' }));
			append(row, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(Codicon.commentDiscussion)}`));
			append(row, $('span.picode-whatsnew-row-label')).textContent = session.title;
			if (session.branch) {
				const badge = append(row, $('span.picode-whatsnew-row-detail'));
				append(badge, $(`span${ThemeIcon.asCSSSelector(Codicon.gitBranch)}`));
				append(badge, $('span')).textContent = ` ${session.branch}`;
			}
			store.add(addDisposableListener(row, EventType.CLICK, () => {
				picked = index;
				draw();
			}));
		});
		const session = sessions[picked];
		const card = append(stage, $('.picode-whatsnew-chat'));
		if (!session.branch) {
			append(card, $('.picode-whatsnew-bubble.event')).textContent = localize('picodeWhatsNew.sessionBranches.demoMain', "This session stayed on the main branch, so its row shows nothing extra.");
			return;
		}
		const head = append(card, $('.picode-whatsnew-row.head'));
		append(head, $(`span${ThemeIcon.asCSSSelector(Codicon.gitBranch)}`));
		append(head, $('span.picode-whatsnew-row-label')).textContent = session.branch;
		for (const pull of session.pulls) {
			const row = append(card, $('.picode-whatsnew-row.step.done'));
			append(row, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(pull.state === 'merged' ? Codicon.gitMerge : Codicon.gitPullRequest)}`));
			append(row, $('span.picode-whatsnew-row-label')).textContent = pull.title;
			append(row, $('span.picode-whatsnew-row-detail')).textContent = pull.state === 'merged'
				? localize('picodeWhatsNew.sessionBranches.demoMerged', "Merged · #{0}", pull.number)
				: localize('picodeWhatsNew.sessionBranches.demoOpen', "Open · #{0}", pull.number);
		}
	};
	draw();
}

function setupPreview(parent: HTMLElement, store: DisposableStore): void {
	// The five steps as the setup's rail shows them: pick one to see what it asks.
	const steps = [
		{ icon: Codicon.account, label: localize('picodeWhatsNew.setup.stepWelcome', "Welcome"), detail: localize('picodeWhatsNew.setup.stepWelcomeDetail', "Sign in or sign up, or bring your settings from your agent or VS Code.") },
		{ icon: Codicon.layout, label: localize('picodeWhatsNew.setup.stepLayout', "Layout"), detail: localize('picodeWhatsNew.setup.stepLayoutDetail', "Agent or Editor, each drawn with its parts named.") },
		{ icon: Codicon.hubot, label: localize('picodeWhatsNew.setup.stepAgent', "Agent"), detail: localize('picodeWhatsNew.setup.stepAgentDetail', "Connect a provider and pick a model, with a search box.") },
		{ icon: Codicon.symbolColor, label: localize('picodeWhatsNew.setup.stepLook', "Look"), detail: localize('picodeWhatsNew.setup.stepLookDetail', "Pick a theme and see it beside the grid.") },
		{ icon: Codicon.check, label: localize('picodeWhatsNew.setup.stepReady', "Ready"), detail: localize('picodeWhatsNew.setup.stepReadyDetail', "What you chose, and where to start.") },
	];
	let chosen = 0;
	demoBar(parent, localize('picodeWhatsNew.setup.demo', "Pick a step to see what it asks."), store);
	const list = append(parent, $('.picode-whatsnew-list'));
	const draw = () => {
		clearNode(list);
		steps.forEach((step, index) => {
			const row = append(list, $(`button.picode-whatsnew-row.step.${index < chosen ? 'done' : index === chosen ? 'doing' : 'pending'}`, { type: 'button' }));
			append(row, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(index < chosen ? Codicon.check : step.icon)}`));
			append(row, $('span.picode-whatsnew-row-label')).textContent = `${index + 1}. ${step.label}`;
			if (index === chosen) {
				append(row, $('span.picode-whatsnew-row-detail')).textContent = step.detail;
			}
			store.add(addDisposableListener(row, EventType.CLICK, () => {
				chosen = index;
				draw();
			}));
		});
	};
	draw();
}

function setupGuidePreview(parent: HTMLElement, store: DisposableStore): void {
	// The setup's rail: opening a step tints it, and the ones jumped past stay in red.
	const steps = [
		{ icon: Codicon.account, label: localize('picodeWhatsNew.setupGuide.account', "Account"), detail: localize('picodeWhatsNew.setup.stepWelcomeDetail', "Sign in or sign up, or bring your settings from your agent or VS Code.") },
		{ icon: Codicon.layout, label: localize('picodeWhatsNew.setup.stepLayout', "Layout"), detail: localize('picodeWhatsNew.setup.stepLayoutDetail', "Agent or Editor, each drawn with its parts named."), kept: true },
		{ icon: Codicon.hubot, label: localize('picodeWhatsNew.setup.stepAgent', "Agent"), detail: localize('picodeWhatsNew.setup.stepAgentDetail', "Connect a provider and pick a model, with a search box.") },
		{ icon: Codicon.smiley, label: localize('picodeWhatsNew.setupGuide.aboutYou', "About you"), detail: localize('picodeWhatsNew.setupGuide.aboutYouDetail', "Tell PiCode how you like to work, in your own words.") },
		{ icon: Codicon.extensions, label: localize('picodeWhatsNew.setupGuide.addons', "Add-ons"), detail: localize('picodeWhatsNew.setupGuide.addonsDetail', "Pick agent packages and editor extensions from their galleries.") },
		{ icon: Codicon.symbolColor, label: localize('picodeWhatsNew.setup.stepLook', "Look"), detail: localize('picodeWhatsNew.setup.stepLookDetail', "Pick a theme and see it beside the grid."), kept: true },
		{ icon: Codicon.check, label: localize('picodeWhatsNew.setup.stepReady', "Ready"), detail: localize('picodeWhatsNew.setup.stepReadyDetail', "What you chose, and where to start.") },
	];
	const opened = new Set<number>([0]);
	let chosen = 0;
	demoBar(parent, localize('picodeWhatsNew.setupGuide.demo', "Jump to any step and watch the colours."), store);
	const guide = append(parent, $('.picode-whatsnew-guide'));
	append(guide, $(`span.picode-whatsnew-guide-face${ThemeIcon.asCSSSelector(Codicon.hubot)}`));
	const bubble = append(guide, $('.picode-whatsnew-guide-bubble', { role: 'status' }));
	const list = append(parent, $('.picode-whatsnew-list.guide'));
	const rows = steps.map((step, index) => {
		const row = append(list, $('button.picode-whatsnew-row.step', { type: 'button' }));
		const icon = append(row, $('span'));
		append(row, $('span.picode-whatsnew-row-label')).textContent = step.label;
		const note = append(row, $('span.picode-whatsnew-row-detail'));
		store.add(addDisposableListener(row, EventType.CLICK, () => {
			chosen = index;
			opened.add(index);
			draw();
		}));
		return { row, icon, note };
	});
	const draw = () => {
		bubble.textContent = steps[chosen].detail;
		rows.forEach(({ row, icon, note }, index) => {
			const step = steps[index];
			const seen = opened.has(index);
			const state = index === chosen ? 'doing' : seen ? step.kept ? 'kept' : 'done' : index < Math.max(...opened) ? 'missed' : 'pending';
			row.className = `picode-whatsnew-row step ${state}`;
			icon.className = `picode-whatsnew-row-icon ${ThemeIcon.asClassName(state === 'done' ? Codicon.check : step.icon)}`;
			note.textContent = state === 'kept'
				? localize('picodeWhatsNew.setupGuide.kept', "As it came")
				: state === 'missed' ? localize('picodeWhatsNew.setupGuide.missed', "Not opened yet") : '';
		});
	};
	draw();
}

function cloudRestorePreview(parent: HTMLElement, store: DisposableStore): void {
	// What comes back from the cloud, one part at a time.
	const parts = [
		{ icon: Codicon.settingsGear, label: localize('picodeSyncSettings', "Settings") },
		{ icon: Codicon.hubot, label: localize('picodeSyncAgents', "Agents and skills") },
		{ icon: Codicon.mcp, label: localize('picodeSyncPartMcp', "MCP servers") },
	];
	let list: HTMLElement;
	const play = playDemo(parts.length + 1, store, current => {
		clearNode(list);
		parts.forEach((part, index) => {
			const state = index < current ? 'done' : index === current ? 'doing' : 'pending';
			const row = append(list, $(`.picode-whatsnew-row.step.${state}`));
			const icon = state === 'done' ? Codicon.check : state === 'doing' ? Codicon.loading : part.icon;
			append(row, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(icon)}`));
			append(row, $('span.picode-whatsnew-row-label')).textContent = part.label;
		});
		if (current >= parts.length) {
			const ready = append(list, $('.picode-whatsnew-row.restored'));
			append(ready, $(`span${ThemeIcon.asCSSSelector(Codicon.passFilled)}`));
			append(ready, $('span.picode-whatsnew-row-label')).textContent = localize('picodeWhatsNew.cloudRestore.ready', "This is already set");
		}
	});
	demoBar(parent, localize('picodeWhatsNew.cloudRestore.demo', "Watch a computer get its settings back."), store, play);
	list = append(parent, $('.picode-whatsnew-list'));
	play();
}

/** A row of a small demo: an icon, what it says and what it adds. */
function demoRow(parent: HTMLElement, icon: ThemeIcon, label: string, detail = '', kind = ''): HTMLElement {
	const row = append(parent, $(`.picode-whatsnew-row${kind}`));
	append(row, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(icon)}`));
	append(row, $('span.picode-whatsnew-row-label')).textContent = label;
	if (detail) {
		append(row, $('span.picode-whatsnew-row-detail')).textContent = detail;
	}
	return row;
}

/** A button of a small demo. */
function demoChip(parent: HTMLElement, label: string, active: boolean, store: DisposableStore, run: () => void): void {
	const button = append(parent, $(active ? 'button.picode-whatsnew-chip.active' : 'button.picode-whatsnew-chip', { type: 'button' }));
	button.textContent = label;
	store.add(addDisposableListener(button, EventType.CLICK, run));
}

function aboutYouPreview(parent: HTMLElement, store: DisposableStore): void {
	demoBar(parent, localize('picodeWhatsNew.aboutYou.demo', "Choose a suggestion and a text size."), store);
	const ideas = [
		localize('picodeWhatsNew.setup.youIdeaSimple', "Explain things simply, without jargon."),
		localize('picodeWhatsNew.setup.youIdeaShort', "Keep answers short."),
		localize('picodeWhatsNew.setup.youIdeaAsk', "Ask before deleting files."),
	];
	const chosen = new Set<string>([ideas[0]]);
	const chips = append(parent, $('.picode-whatsnew-chips'));
	const tabs = append(parent, $('div'));
	const list = append(parent, $('.picode-whatsnew-list'));
	const drawStore = store.add(new DisposableStore());
	let size = 14;
	const draw = () => {
		drawStore.clear();
		clearNode(chips);
		clearNode(list);
		for (const idea of ideas) {
			demoChip(chips, idea, chosen.has(idea), drawStore, () => {
				if (!chosen.delete(idea)) {
					chosen.add(idea);
				}
				draw();
			});
		}
		for (const idea of ideas.filter(idea => chosen.has(idea))) {
			demoRow(list, Codicon.check, idea).style.fontSize = `${size}px`;
		}
	};
	demoTabs(tabs, store, [
		['12', localize('picodeWhatsNew.setup.comfortFontSmall', "Small")],
		['14', localize('picodeWhatsNew.setup.comfortFontNormal', "Normal")],
		['16', localize('picodeWhatsNew.setup.comfortFontLarge', "Large")],
		['18', localize('picodeWhatsNew.setup.comfortFontLarger', "Larger")],
	], picked => {
		size = Number(picked);
		draw();
	})('14');
}

function agentFreedomPreview(parent: HTMLElement, store: DisposableStore): void {
	demoBar(parent, localize('picodeWhatsNew.agentFreedom.demo', "Try each option to see what it does."), store);
	const modes = {
		normal: { icon: Codicon.shield, label: localize('picodeWhatsNew.setup.permissionsNormal', "Ask first"), why: localize('picodeWhatsNew.setup.permissionsNormalWhy', "Asks before it changes files or runs commands. The default.") },
		auto: { icon: Codicon.settingsGear, label: localize('picodeWhatsNew.setup.permissionsAuto', "Auto"), why: localize('picodeWhatsNew.setup.permissionsAutoWhy', "Lets safe actions through and still asks about the rest.") },
		yolo: { icon: Codicon.rocket, label: localize('picodeWhatsNew.setup.permissionsYolo', "No questions"), why: localize('picodeWhatsNew.setup.permissionsYoloWhy', "Never asks. Only for work you can easily undo.") },
		superYolo: { icon: Codicon.zap, label: localize('picodeWhatsNew.setup.permissionsSuperYolo', "Super YOLO"), why: localize('picodeWhatsNew.setup.permissionsSuperYoloWhy', "Never asks, except before touching your private files.") },
	};
	const tabs = append(parent, $('div'));
	const list = append(parent, $('.picode-whatsnew-list'));
	demoTabs<keyof typeof modes>(tabs, store, [
		['normal', modes.normal.label],
		['auto', modes.auto.label],
		['yolo', modes.yolo.label],
		['superYolo', modes.superYolo.label],
	], id => {
		clearNode(list);
		demoRow(list, modes[id].icon, modes[id].why);
	})('normal');
}

function modelTablePreview(parent: HTMLElement, store: DisposableStore): void {
	demoBar(parent, localize('picodeWhatsNew.modelTable.demo', "Filter the list and choose a model."), store);
	const models = [
		['Claude Opus', 'Anthropic'],
		['Claude Sonnet', 'Anthropic'],
		['DeepSeek V4 Flash', 'DeepSeek'],
		['GPT-6.2 Sol', 'OpenAI'],
	];
	let maker = '';
	let used = models[0][0];
	const list = append(parent, $('.picode-whatsnew-list'));
	const drawStore = store.add(new DisposableStore());
	const draw = () => {
		drawStore.clear();
		clearNode(list);
		const chips = append(list, $('.picode-whatsnew-chips'));
		for (const name of ['', 'Anthropic', 'DeepSeek', 'OpenAI']) {
			demoChip(chips, name || localize('picodeWhatsNew.setup.modelAll', "All"), maker === name, drawStore, () => { maker = name; draw(); });
		}
		for (const [model, by] of models.filter(([, by]) => !maker || by === maker)) {
			const row = demoRow(list, model === used ? Codicon.check : Codicon.blank, model, by);
			append(row, $('span.picode-whatsnew-row-space'));
			if (model !== used) {
				demoChip(row, localize('picodeWhatsNew.setup.modelUse', "Use"), false, drawStore, () => { used = model; draw(); });
			}
		}
	};
	draw();
}

function addOnsPreview(parent: HTMLElement, store: DisposableStore): void {
	demoBar(parent, localize('picodeWhatsNew.addOns.demo', "Choose a category and add something."), store);
	const languages = localize('picodeWhatsNew.setup.addonsFilterLanguages', "Languages");
	const linters = localize('picodeWhatsNew.setup.addonsFilterLinters', "Linters");
	const formatters = localize('picodeWhatsNew.setup.addonsFilterFormatters', "Formatters");
	const extensions = [
		['Python', languages],
		['Go', languages],
		['ESLint', linters],
		['Ruff', linters],
		['Prettier', formatters],
	];
	const added = new Set<string>();
	let kind = languages;
	const list = append(parent, $('.picode-whatsnew-list'));
	const drawStore = store.add(new DisposableStore());
	const draw = () => {
		drawStore.clear();
		clearNode(list);
		const chips = append(list, $('.picode-whatsnew-chips'));
		for (const name of [languages, linters, formatters]) {
			demoChip(chips, name, kind === name, drawStore, () => { kind = name; draw(); });
		}
		for (const [extension] of extensions.filter(([, of]) => of === kind)) {
			const there = added.has(extension);
			const row = demoRow(list, there ? Codicon.check : Codicon.extensions, extension);
			append(row, $('span.picode-whatsnew-row-space'));
			demoChip(row, there ? localize('picodeWhatsNew.setup.addonsAddedOne', "Added") : localize('picodeWhatsNew.setup.addonsAdd', "Add"), there, drawStore, () => {
				if (!added.delete(extension)) {
					added.add(extension);
				}
				draw();
			});
		}
	};
	draw();
}

function chatReadyPreview(parent: HTMLElement, store: DisposableStore): void {
	demoBar(parent, localize('picodeWhatsNew.chatReady.demo', "Complete both steps."), store);
	const list = append(parent, $('.picode-whatsnew-list'));
	const drawStore = store.add(new DisposableStore());
	const steps = [
		{ label: localize('picodeNudge.providerTitle', "Connect a provider"), action: localize('picodeNudge.providerAction', "Connect") },
		{ label: localize('picodeNudge.modelTitle', "Choose a model"), action: localize('picodeNudge.modelAction', "Choose") },
	];
	let done = 0;
	const draw = () => {
		drawStore.clear();
		clearNode(list);
		if (done === steps.length) {
			demoRow(list, Codicon.passFilled, localize('picodeNudge.readyTitle', "All set!"), localize('picodeNudge.readyLead', "PiCode is ready. Say hello whenever you like."), '.restored');
			demoChip(append(list, $('.picode-whatsnew-chips')), localize('picodeWhatsNew.instructions.demoAgain', "Start over"), false, drawStore, () => { done = 0; draw(); });
			return;
		}
		demoRow(list, Codicon.hubot, localize('picodeNudge.title', "Two quick steps to start chatting"), localize('picodeNudge.progress', "{0} of 2", done), '.head');
		steps.forEach(({ label, action }, index) => {
			const row = demoRow(list, index < done ? Codicon.check : Codicon.circleLarge, label);
			append(row, $('span.picode-whatsnew-row-space'));
			if (index === done) {
				demoChip(row, action, true, drawStore, () => { done++; draw(); });
			}
		});
	};
	draw();
}

function syncOncePreview(parent: HTMLElement, store: DisposableStore): void {
	demoBar(parent, localize('picodeWhatsNew.syncOnce.demo', "Choose which version to keep."), store);
	const list = append(parent, $('.picode-whatsnew-list'));
	const drawStore = store.add(new DisposableStore());
	const files = ['settings.json', 'keybindings.json', 'AGENTS.md'];
	const device = localize('picodeSyncKeepDeviceVersion', "Keep This Device's Version");
	const cloud = localize('picodeSyncKeepCloudVersion', "Keep Cloud Version");
	let chosen: 'device' | 'cloud' | undefined;
	let confirmed = false;
	const draw = () => {
		drawStore.clear();
		clearNode(list);
		for (const file of files) {
			demoRow(list, confirmed ? Codicon.check : Codicon.warning, file);
		}
		if (confirmed) {
			demoRow(list, Codicon.passFilled, localize('picodeWhatsNew.syncOnce.done', "All your files now match."), '', '.restored');
		} else if (chosen) {
			demoRow(list, Codicon.question, chosen === 'device'
				? localize('picodeSyncKeepDeviceAll', "Keep this device's version of {0} files?", files.length)
				: localize('picodeSyncKeepCloudAll', "Keep the cloud version of {0} files?", files.length), '', '.head');
		}
		const chips = append(list, $('.picode-whatsnew-chips'));
		if (confirmed) {
			demoChip(chips, localize('picodeWhatsNew.instructions.demoAgain', "Start over"), false, drawStore, () => { chosen = undefined; confirmed = false; draw(); });
		} else if (chosen) {
			demoChip(chips, chosen === 'device' ? device : cloud, true, drawStore, () => { confirmed = true; draw(); });
		} else {
			demoChip(chips, device, false, drawStore, () => { chosen = 'device'; draw(); });
			demoChip(chips, cloud, false, drawStore, () => { chosen = 'cloud'; draw(); });
		}
	};
	draw();
}

function parallelSessionsPreview(parent: HTMLElement, store: DisposableStore): void {
	// Two sessions, each on its own branch, working through their steps at the same time.
	const lanes = [
		{ branch: 'fix/login', steps: [localize('picodeWhatsNew.parallelSessions.demoA1', "Find the bug"), localize('picodeWhatsNew.parallelSessions.demoA2', "Fix the form"), localize('picodeWhatsNew.parallelSessions.demoA3', "Run the tests")] },
		{ branch: 'feat/search', steps: [localize('picodeWhatsNew.parallelSessions.demoB1', "Read the search code"), localize('picodeWhatsNew.parallelSessions.demoB2', "Add search as you type"), localize('picodeWhatsNew.parallelSessions.demoB3', "Update the docs")] },
	];
	let stage: HTMLElement;
	const play = playDemo(4, store, current => {
		clearNode(stage);
		for (const lane of lanes) {
			const list = append(stage, $('.picode-whatsnew-list'));
			const head = append(list, $('.picode-whatsnew-row.head'));
			append(head, $(`span${ThemeIcon.asCSSSelector(Codicon.gitBranch)}`));
			append(head, $('span.picode-whatsnew-row-label')).textContent = lane.branch;
			append(head, $('span.picode-whatsnew-row-detail')).textContent = current >= lane.steps.length
				? localize('picodeWhatsNew.parallelSessions.demoDone', "Done")
				: localize('picodeWhatsNew.parallelSessions.demoWorking', "Working");
			lane.steps.forEach((label, index) => {
				const state = index < current ? 'done' : index === current ? 'doing' : 'pending';
				const row = append(list, $(`.picode-whatsnew-row.step.${state}`));
				const icon = state === 'done' ? Codicon.check : state === 'doing' ? Codicon.loading : Codicon.circleOutline;
				append(row, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(icon)}`));
				append(row, $('span.picode-whatsnew-row-label')).textContent = label;
			});
		}
	});
	demoBar(parent, localize('picodeWhatsNew.parallelSessions.demo', "Watch two sessions work at the same time."), store, play);
	stage = append(parent, $('.picode-whatsnew-parallel'));
	play();
}

/** Typing in a demo's field must not turn the window's pages: only Escape still reaches the window. */
function keepKeysInField(input: HTMLElement, store: DisposableStore): void {
	store.add(addDisposableListener(input, EventType.KEY_DOWN, e => {
		if (!new StandardKeyboardEvent(e).equals(KeyCode.Escape)) {
			e.stopPropagation();
		}
	}));
}

function imageMarkupPreview(parent: HTMLElement, store: DisposableStore): void {
	// A made-up screenshot of an app: pick a tool and click the picture to mark it up, and zoom in or
	// out the way the real preview does.
	type Tool = 'box' | 'arrow' | 'pen' | 'text';
	const tools: readonly (readonly [Tool, ThemeIcon, string])[] = [
		['box', Codicon.primitiveSquare, localize('picodeWhatsNew.images.toolBox', "Box")],
		['arrow', Codicon.arrowRight, localize('picodeWhatsNew.images.toolArrow', "Arrow")],
		['pen', Codicon.edit, localize('picodeWhatsNew.images.toolPen', "Pen")],
		['text', Codicon.textSize, localize('picodeWhatsNew.images.toolText', "Text")],
	];
	const zooms = [1, 1.25, 1.5];
	let tool: Tool = 'box';
	let zoom = 0;
	demoBar(parent, localize('picodeWhatsNew.images.demo', "Pick a tool, then click the picture."), store);
	const bar = append(parent, $('.picode-whatsnew-imagebar'));
	const toolButtons: HTMLElement[] = [];
	for (const [id, icon, label] of tools) {
		const button = append(bar, $(`button.picode-whatsnew-imagetool${id === tool ? '.active' : ''}`, { type: 'button', title: label, 'aria-label': label }));
		append(button, $(`span${ThemeIcon.asCSSSelector(icon)}`));
		append(button, $('span')).textContent = label;
		store.add(addDisposableListener(button, EventType.CLICK, () => {
			tool = id;
			toolButtons.forEach((other, index) => other.classList.toggle('active', tools[index][0] === id));
		}));
		toolButtons.push(button);
	}
	append(bar, $('span.picode-whatsnew-imagebar-gap'));
	const frame = $('.picode-whatsnew-image');
	const canvas = append(frame, $('.picode-whatsnew-image-canvas'));
	const level = $('span.picode-whatsnew-imagebar-level');
	level.textContent = '100%';
	const zoomButton = (icon: ThemeIcon, label: string, step: number) => {
		const button = append(bar, $('button.picode-whatsnew-imagetool.icon', { type: 'button', title: label, 'aria-label': label }));
		append(button, $(`span${ThemeIcon.asCSSSelector(icon)}`));
		store.add(addDisposableListener(button, EventType.CLICK, () => {
			zoom = Math.max(0, Math.min(zooms.length - 1, zoom + step));
			canvas.style.transform = `scale(${zooms[zoom]})`;
			level.textContent = `${Math.round(zooms[zoom] * 100)}%`;
		}));
	};
	zoomButton(Codicon.zoomOut, localize('picodeWhatsNew.images.zoomOut', "Zoom out"), -1);
	append(bar, level);
	zoomButton(Codicon.zoomIn, localize('picodeWhatsNew.images.zoomIn', "Zoom in"), 1);
	const clearLabel = localize('picodeWhatsNew.images.clear', "Clear the marks");
	const clear = append(bar, $('button.picode-whatsnew-imagetool.icon', { type: 'button', title: clearLabel, 'aria-label': clearLabel }));
	append(clear, $(`span${ThemeIcon.asCSSSelector(Codicon.clearAll)}`));

	append(parent, frame);
	const app = append(canvas, $('.picode-whatsnew-image-app'));
	append(app, $('.picode-whatsnew-image-top'));
	append(app, $('.picode-whatsnew-image-line.wide'));
	append(app, $('.picode-whatsnew-image-line'));
	append(app, $('.picode-whatsnew-image-cta')).textContent = localize('picodeWhatsNew.images.demoButton', "Pay now");
	const marks = append(canvas, $('.picode-whatsnew-image-marks'));
	const mark = (kind: Tool, x: number, y: number) => {
		while (marks.childElementCount >= 6) {
			marks.firstElementChild?.remove();
		}
		const icon = kind === 'arrow' ? ThemeIcon.asCSSSelector(Codicon.arrowRight) : '';
		const element = append(marks, $(`.picode-whatsnew-mark.${kind}${icon}`));
		element.style.left = `${x}%`;
		element.style.top = `${y}%`;
		if (kind === 'text') {
			element.textContent = localize('picodeWhatsNew.images.demoNote', "Make this green");
		}
	};
	mark('box', 70, 78);
	store.add(addDisposableListener(canvas, EventType.CLICK, e => {
		const rect = canvas.getBoundingClientRect();
		mark(tool, (e.clientX - rect.left) / rect.width * 100, (e.clientY - rect.top) / rect.height * 100);
	}));
	store.add(addDisposableListener(clear, EventType.CLICK, () => clearNode(marks)));
}

function drawQr(container: HTMLElement, text: string): void {
	const qr = qrToSvg(encodeQr(text));
	const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	svg.setAttribute('viewBox', `0 0 ${qr.size} ${qr.size}`);
	svg.setAttribute('shape-rendering', 'crispEdges');
	const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
	path.setAttribute('d', qr.path);
	svg.appendChild(path);
	container.appendChild(svg);
}

function mobilePreview(parent: HTMLElement, store: DisposableStore, services: IWhatsNewWindowServices): void {
	const origin = services.productService.picode?.webOrigin ?? 'https://www.getpicode.app';
	demoBar(parent, localize('picodeWhatsNew.mobile.demo', "Scan the QR code to get the app, then pick up your chats here."), store);
	const top = append(parent, $('.picode-whatsnew-mobile-app'));
	const qr = append(top, $('.picode-whatsnew-qr-box', { role: 'img', 'aria-label': localize('picodeWhatsNew.mobile.qrLabel', "QR code to download PiCode Mobile") }));
	drawQr(qr, `${origin}/mobile/download`);
	const info = append(top, $('.picode-whatsnew-qr-info'));
	append(info, $('strong.picode-whatsnew-qr-name')).textContent = localize('picodeWhatsNew.mobile.appName', "PiCode Mobile");
	append(info, $('span.picode-whatsnew-qr-caption')).textContent = localize('picodeWhatsNew.mobile.qrCaption', "Scan with your Android phone to download the APK.");
	append(info, $('span.picode-whatsnew-qr-limit')).textContent = localize('picodeWhatsNew.mobile.qrLimit', "Android 8 or later. Not on Google Play yet.");
	// Two chats started from a phone, as the Sessions list shows them (made-up titles).
	const list = append(parent, $('.picode-whatsnew-list'));
	const head = append(list, $('.picode-whatsnew-row.head'));
	append(head, $(`span${ThemeIcon.asCSSSelector(Codicon.deviceMobile)}`));
	append(head, $('span.picode-whatsnew-row-label')).textContent = localize('picodeWhatsNew.mobile.demoList', "Sessions");
	const rows = [
		{ label: '📱 ' + localize('picodeWhatsNew.mobile.demoRow1', "Check why last night's build failed"), detail: localize('picodeWhatsNew.mobile.demoRunning', "Working…") },
		{ label: '📱 ' + localize('picodeWhatsNew.mobile.demoRow2', "Summarize today's changes"), detail: localize('picodeWhatsNew.mobile.demoDone', "Done") },
	];
	for (const item of rows) {
		const row = append(list, $('.picode-whatsnew-row.step.picode-whatsnew-pop'));
		append(row, $('span.picode-whatsnew-row-label')).textContent = item.label;
		append(row, $('span.picode-whatsnew-row-detail')).textContent = item.detail;
	}
}

function searchPreview(parent: HTMLElement, store: DisposableStore): void {
	demoBar(parent, localize('picodeWhatsNew.search.demo', "One window finds everything."), store);
	const query = append(parent, $('.picode-whatsnew-searchbar'));
	append(query, $(`span${ThemeIcon.asCSSSelector(Codicon.search)}`));
	append(query, $('span')).textContent = localize('picodeWhatsNew.search.demoQuery', "login");
	const tabs = [
		{ id: 'all', label: localize('picodeWhatsNew.search.demoAll', "All") },
		{ id: 'files', label: localize('picodeWhatsNew.search.demoFiles', "Files") },
		{ id: 'memory', label: localize('picodeWhatsNew.search.demoMemory', "Memory") },
	];
	const results = [
		{ kind: 'files', icon: Codicon.file, label: 'login.ts', detail: 'src/auth', preview: localize('picodeWhatsNew.search.demoFilePreview', "export async function login(email, password) { ... }") },
		{ kind: 'memory', icon: Codicon.database, label: localize('picodeWhatsNew.search.demoMemoryLabel', "Login keeps one session cookie"), detail: localize('picodeWhatsNew.search.demoMemoryDetail', "Decision · my-app"), preview: localize('picodeWhatsNew.search.demoMemoryPreview', "The login form keeps a single session cookie so the editor and the site stay in step.") },
	];
	let active = 'all';
	const chips = append(parent, $('.picode-whatsnew-chips'));
	const list = append(parent, $('.picode-whatsnew-list'));
	const preview = append(parent, $('.picode-whatsnew-search-preview'));
	const draw = () => {
		clearNode(list);
		clearNode(preview);
		const shown = results.filter(item => active === 'all' || item.kind === active);
		for (const item of shown) {
			const row = append(list, $('.picode-whatsnew-row.step'));
			append(row, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(item.icon)}`));
			append(row, $('span.picode-whatsnew-row-label')).textContent = item.label;
			append(row, $('span.picode-whatsnew-row-detail')).textContent = item.detail;
		}
		const first = shown[0];
		if (first) {
			append(preview, $('.picode-whatsnew-search-preview-title')).textContent = first.label;
			append(preview, $('.picode-whatsnew-search-preview-body')).textContent = first.preview;
		}
	};
	const buttons = tabs.map(tab => {
		const chip = append(chips, $('button.picode-whatsnew-chip', { type: 'button' }));
		append(chip, $('span')).textContent = tab.label;
		store.add(addDisposableListener(chip, EventType.CLICK, () => {
			active = tab.id;
			buttons.forEach((button, index) => button.classList.toggle('active', tabs[index].id === active));
			draw();
		}));
		return chip;
	});
	buttons[0].classList.add('active');
	draw();
}

function tasksPreview(parent: HTMLElement, store: DisposableStore): void {
	demoBar(parent, localize('picodeWhatsNew.tasksTray.demo', "Everything the chat is running, in one line above the box."), store);
	const tray = append(parent, $('.picode-whatsnew-tray'));
	const header = append(tray, $('button.picode-whatsnew-row.step.head', { type: 'button' }));
	append(header, $(`span${ThemeIcon.asCSSSelector(Codicon.loading)}`));
	append(header, $('span.picode-whatsnew-row-label')).textContent = localize('picodeWhatsNew.tasksTray.demoHeader', "Plan 2 of 4 · 1 agent · 1 command");
	append(header, $(`span.picode-whatsnew-tray-chevron${ThemeIcon.asCSSSelector(Codicon.chevronDown)}`));
	const body = append(tray, $('.picode-whatsnew-list.picode-whatsnew-tray-rows'));
	const items = [
		{ icon: Codicon.checklist, label: localize('picodeWhatsNew.tasksTray.demoStep', "Update the login tests"), detail: '2 of 4' },
		{ icon: Codicon.loading, label: localize('picodeWhatsNew.tasksTray.demoAgent', "Reviewer"), detail: localize('picodeWhatsNew.tasksTray.demoAgentDetail', "Reading the diff · 1 min") },
		{ icon: Codicon.terminal, label: 'npm test', detail: localize('picodeWhatsNew.tasksTray.demoJobDetail', "Running · 24 s") },
	];
	let open = true;
	const draw = () => {
		header.classList.toggle('active', open);
		clearNode(body);
		if (!open) {
			return;
		}
		for (const item of items) {
			const row = append(body, $('.picode-whatsnew-row.step'));
			append(row, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(item.icon)}`));
			append(row, $('span.picode-whatsnew-row-label')).textContent = item.label;
			append(row, $('span.picode-whatsnew-row-detail')).textContent = item.detail;
		}
	};
	store.add(addDisposableListener(header, EventType.CLICK, () => { open = !open; draw(); }));
	draw();
}

function voicePreview(parent: HTMLElement, store: DisposableStore): void {
	demoBar(parent, localize('picodeWhatsNew.voice.demo', "Pick the dictation model, its folder and the keys."), store);
	const list = append(parent, $('.picode-whatsnew-list'));
	const modelRow = append(list, $('.picode-whatsnew-row.step'));
	append(modelRow, $(`span${ThemeIcon.asCSSSelector(Codicon.mic)}`));
	append(modelRow, $('span.picode-whatsnew-row-label')).textContent = localize('picodeWhatsNew.voice.demoModel', "Dictation model");
	const choices = [
		{ id: 'own', label: localize('picodeWhatsNew.voice.demoOwn', "PiCode's own") },
		{ id: 'mine', label: localize('picodeWhatsNew.voice.demoMine', "My own Whisper model") },
	];
	let picked = 'own';
	const chips = append(parent, $('.picode-whatsnew-chips'));
	const detail = append(parent, $('.picode-whatsnew-qr-info'));
	const draw = () => {
		buttons.forEach((button, index) => button.classList.toggle('active', choices[index].id === picked));
		clearNode(detail);
		append(detail, $('span')).textContent = picked === 'mine'
			? localize('picodeWhatsNew.voice.demoFolder', "Folder: whisper-small · Language: empty · Engine: 16 MB")
			: localize('picodeWhatsNew.voice.demoDefault', "Downloaded once, about 700 MB.");
	};
	const buttons = choices.map(choice => {
		const chip = append(chips, $('button.picode-whatsnew-chip', { type: 'button' }));
		append(chip, $('span')).textContent = choice.label;
		store.add(addDisposableListener(chip, EventType.CLICK, () => { picked = choice.id; draw(); }));
		return chip;
	});
	draw();
	const keyRow = append(list, $('.picode-whatsnew-row.step'));
	append(keyRow, $(`span${ThemeIcon.asCSSSelector(Codicon.keyboard)}`));
	append(keyRow, $('span.picode-whatsnew-row-label')).textContent = localize('picodeWhatsNew.voice.demoShortcut', "Dictation shortcut");
	append(keyRow, $('span.picode-whatsnew-row-detail')).textContent = localize('picodeWhatsNew.voice.demoShortcutDetail', "Hold Ctrl+I");
}

function memoryToolsPreview(parent: HTMLElement, store: DisposableStore): void {
	demoBar(parent, localize('picodeWhatsNew.memoryTools.demo', "Back up your memory and tidy the project names."), store);
	const tabs = append(parent, $('.picode-whatsnew-tabs'));
	for (const tab of [
		{ label: localize('picodeWhatsNew.memoryTools.demoTabMemories', "Memories"), active: false },
		{ label: localize('picodeWhatsNew.memoryTools.demoTabStatus', "Status"), active: false },
		{ label: localize('picodeWhatsNew.memoryTools.demoTabTools', "Tools"), active: true },
	]) {
		append(tabs, $(tab.active ? 'button.picode-whatsnew-tab.active' : 'button.picode-whatsnew-tab', { type: 'button' })).textContent = tab.label;
	}
	const list = append(parent, $('.picode-whatsnew-list'));
	const rows = [
		{ icon: Codicon.save, label: localize('picodeWhatsNew.memoryTools.demoBackup', "Backup copy"), action: localize('picodeWhatsNew.memoryTools.demoSave', "Save copy"), done: localize('picodeWhatsNew.memoryTools.demoSaved', "A copy of your memory was saved.") },
		{ icon: Codicon.history, label: localize('picodeWhatsNew.memoryTools.demoAround', "Around this memory"), action: localize('picodeWhatsNew.memoryTools.demoOpen', "Open"), done: localize('picodeWhatsNew.memoryTools.demoAroundDone', "Before and after, in the same project.") },
		{ icon: Codicon.merge, label: localize('picodeWhatsNew.memoryTools.demoMerge', "my-app and My App"), action: localize('picodeWhatsNew.memoryTools.demoMergeAction', "Merge"), done: localize('picodeWhatsNew.memoryTools.demoMerged', "The projects were merged.") },
	];
	for (const item of rows) {
		const row = append(list, $('.picode-whatsnew-row.step'));
		append(row, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(item.icon)}`));
		append(row, $('span.picode-whatsnew-row-label')).textContent = item.label;
		const result = append(row, $('span.picode-whatsnew-row-detail'));
		const chips = append(list, $('.picode-whatsnew-chips'));
		const button = append(chips, $('button.picode-whatsnew-chip', { type: 'button' }));
		append(button, $('span')).textContent = item.action;
		store.add(addDisposableListener(button, EventType.CLICK, () => {
			result.textContent = item.done;
			button.classList.add('active');
		}));
	}
}

function schedulePreview(parent: HTMLElement, store: DisposableStore): void {
	// A message waiting to be sent: each time picked adds it to the list, the way the clock does.
	const waitingLabel = localize('picodeWhatsNew.sendLater.demoWaiting', "Waiting");
	const choices = [
		{ icon: Codicon.clock, label: localize('picodeWhatsNew.sendLater.demoIn10', "In 10 minutes"), detail: waitingLabel },
		{ icon: Codicon.clock, label: localize('picodeWhatsNew.sendLater.demoTomorrow', "Tomorrow at 9:00"), detail: waitingLabel },
		{ icon: Codicon.sync, label: localize('picodeWhatsNew.sendLater.demoDaily', "Every day at 9:00"), detail: localize('picodeWhatsNew.sendLater.demoAutomation', "Automation") },
	];
	const picked = new Set<number>();
	demoBar(parent, localize('picodeWhatsNew.sendLater.demo', "Pick when PiCode should get it."), store);
	const compose = append(parent, $('.picode-whatsnew-compose'));
	append(compose, $('.picode-whatsnew-compose-text')).textContent = localize('picodeWhatsNew.sendLater.demoMessage', "Check whether last night's build passed and tell me what failed.");
	const chips = append(compose, $('.picode-whatsnew-chips'));
	const list = append(parent, $('.picode-whatsnew-list.picode-whatsnew-schedule'));
	const draw = () => {
		clearNode(list);
		const head = append(list, $('.picode-whatsnew-row.head'));
		append(head, $(`span${ThemeIcon.asCSSSelector(Codicon.clock)}`));
		append(head, $('span.picode-whatsnew-row-label')).textContent = localize('picodeWhatsNew.sendLater.demoList', "Scheduled messages");
		append(head, $('span.picode-whatsnew-row-detail')).textContent = String(picked.size);
		if (picked.size === 0) {
			append(list, $('.picode-whatsnew-row.step.done')).textContent = localize('picodeWhatsNew.sendLater.demoEmpty', "Nothing here yet.");
			return;
		}
		for (const index of [...picked].sort()) {
			const choice = choices[index];
			const row = append(list, $('.picode-whatsnew-row.step.picode-whatsnew-pop'));
			append(row, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(choice.icon)}`));
			append(row, $('span.picode-whatsnew-row-label')).textContent = choice.label;
			append(row, $('span.picode-whatsnew-row-detail')).textContent = choice.detail;
		}
	};
	choices.forEach((choice, index) => {
		const chip = append(chips, $('button.picode-whatsnew-chip', { type: 'button' }));
		append(chip, $(`span${ThemeIcon.asCSSSelector(choice.icon)}`));
		append(chip, $('span')).textContent = choice.label;
		store.add(addDisposableListener(chip, EventType.CLICK, () => {
			if (!picked.delete(index)) {
				picked.add(index);
			}
			chip.classList.toggle('active', picked.has(index));
			draw();
		}));
	});
	draw();
}

function inboxPreview(parent: HTMLElement, store: DisposableStore): void {
	// Three made-up sessions that need you and one draft; the eye marks a session seen.
	const waiting = [
		{ title: localize('picodeWhatsNew.inbox.demoLogin', "Fix the login form"), reason: localize('picodeWhatsNew.inbox.demoQuestion', "Has a question for you"), icon: Codicon.question },
		{ title: localize('picodeWhatsNew.inbox.demoSearch', "Add search as you type"), reason: localize('picodeWhatsNew.inbox.demoWorking', "Still working"), icon: Codicon.loading },
		{ title: localize('picodeWhatsNew.inbox.demoBuild', "Why is the build slow?"), reason: localize('picodeWhatsNew.inbox.demoAnswer', "New answer"), icon: Codicon.circleFilled },
	];
	let seen = new Set<number>();
	let stage: HTMLElement;
	const draw = () => {
		clearNode(stage);
		const inbox = append(stage, $('.picode-whatsnew-list'));
		const head = append(inbox, $('.picode-whatsnew-row.head'));
		append(head, $(`span${ThemeIcon.asCSSSelector(Codicon.inbox)}`));
		append(head, $('span.picode-whatsnew-row-label')).textContent = localize('picodeWhatsNew.inbox.demoTitle', "Needs attention");
		append(head, $('span.picode-whatsnew-row-detail')).textContent = String(waiting.length - seen.size);
		waiting.forEach((session, index) => {
			if (seen.has(index)) {
				return;
			}
			const row = append(inbox, $(`.picode-whatsnew-row.step${session.icon === Codicon.loading ? '.doing' : ''}`));
			append(row, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(session.icon)}`));
			const text = append(row, $('span.picode-whatsnew-row-text'));
			append(text, $('span.picode-whatsnew-row-label')).textContent = session.title;
			append(text, $('span.picode-whatsnew-row-detail')).textContent = session.reason;
			const label = localize('picodeWhatsNew.inbox.demoSeen', "Mark as seen");
			const eye = append(row, $('button.picode-whatsnew-imagetool.icon.picode-whatsnew-row-end', { type: 'button', title: label, 'aria-label': label }));
			append(eye, $(`span${ThemeIcon.asCSSSelector(Codicon.eye)}`));
			store.add(addDisposableListener(eye, EventType.CLICK, () => {
				seen.add(index);
				draw();
			}));
		});
		if (seen.size === waiting.length) {
			append(inbox, $('.picode-whatsnew-row.step.done')).textContent = localize('picodeWhatsNew.inbox.demoClear', "You're all caught up.");
		}
		const drafts = append(stage, $('.picode-whatsnew-list'));
		const draftsHead = append(drafts, $('.picode-whatsnew-row.head'));
		append(draftsHead, $(`span${ThemeIcon.asCSSSelector(Codicon.edit)}`));
		append(draftsHead, $('span.picode-whatsnew-row-label')).textContent = localize('picodeWhatsNew.inbox.demoDrafts', "Drafts");
		const draft = append(drafts, $('.picode-whatsnew-row.step'));
		append(draft, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(Codicon.commentDiscussion)}`));
		append(draft, $('span.picode-whatsnew-row-label')).textContent = localize('picodeWhatsNew.inbox.demoDraft', "Write tests for the cart…");
	};
	demoBar(parent, localize('picodeWhatsNew.inbox.demo', "Click the eye to mark a session as seen."), store, () => {
		seen = new Set();
		draw();
	});
	stage = append(parent, $('.picode-whatsnew-parallel'));
	draw();
}

function chatVisualPreview(parent: HTMLElement, store: DisposableStore): void {
	// A made-up answer about a test run, drawn the way the chat draws pi's figures, bars and tables.
	const passed = localize('picodeWhatsNew.chatVisuals.demoPassed', "Passed");
	const failed = localize('picodeWhatsNew.chatVisuals.demoFailed', "Failed");
	const visual = {
		title: localize('picodeWhatsNew.chatVisuals.demoTitle', "Test run"),
		metrics: [
			{ label: passed, value: '128', change: '+12', tone: 'good' },
			{ label: failed, value: '2', change: undefined, tone: 'bad' },
			{ label: localize('picodeWhatsNew.chatVisuals.demoTime', "Time"), value: '42 s', change: '-8 s', tone: 'good' },
		],
		bars: [
			{ label: localize('picodeWhatsNew.chatVisuals.demoUnit', "Unit"), value: 96, tone: 'good' },
			{ label: localize('picodeWhatsNew.chatVisuals.demoIntegration', "Integration"), value: 28, tone: 'good' },
			{ label: localize('picodeWhatsNew.chatVisuals.demoE2e', "End to end"), value: 6, tone: 'warning' },
		],
		table: [['checkout.spec', failed, 'bad'], ['login.spec', passed, 'good']] as const,
	};
	let source = false;
	let stage: HTMLElement;
	const draw = () => {
		clearNode(stage);
		const bubble = append(stage, $('.picode-whatsnew-visual'));
		const head = append(bubble, $('.picode-whatsnew-row.head'));
		append(head, $(`span${ThemeIcon.asCSSSelector(Codicon.graphLine)}`));
		append(head, $('span.picode-whatsnew-row-label')).textContent = visual.title;
		const button = append(head, $('button.picode-whatsnew-link', { type: 'button' }));
		button.textContent = source ? localize('picodeWhatsNew.chatVisuals.demoChart', "Show chart") : localize('picodeWhatsNew.chatVisuals.demoSource', "Show source");
		store.add(addDisposableListener(button, EventType.CLICK, () => {
			source = !source;
			draw();
		}));
		if (source) {
			append(bubble, $('pre.picode-whatsnew-visual-source')).textContent = JSON.stringify({ title: visual.title, metrics: visual.metrics, bars: { items: visual.bars } }, undefined, 2);
			return;
		}
		const metrics = append(bubble, $('.picode-whatsnew-visual-metrics'));
		for (const metric of visual.metrics) {
			const tile = append(metrics, $(`.picode-whatsnew-visual-metric.${metric.tone}`));
			append(tile, $('span.picode-whatsnew-visual-value')).textContent = metric.value;
			append(tile, $('span.picode-whatsnew-row-detail')).textContent = metric.change ? `${metric.label} · ${metric.change}` : metric.label;
		}
		const max = Math.max(...visual.bars.map(bar => bar.value));
		for (const bar of visual.bars) {
			const row = append(bubble, $('.picode-whatsnew-visual-bar'));
			append(row, $('span.picode-whatsnew-row-detail')).textContent = bar.label;
			const track = append(row, $('span.picode-whatsnew-visual-track'));
			append(track, $(`span.picode-whatsnew-visual-fill.${bar.tone}`)).style.width = `${bar.value / max * 100}%`;
			append(row, $('span.picode-whatsnew-visual-number')).textContent = String(bar.value);
		}
		const table = append(bubble, $('.picode-whatsnew-visual-table'));
		for (const [suite, result, tone] of visual.table) {
			const row = append(table, $('.picode-whatsnew-visual-tr'));
			append(row, $('span')).textContent = suite;
			append(row, $(`span.picode-whatsnew-visual-badge.${tone}`)).textContent = result;
		}
	};
	demoBar(parent, localize('picodeWhatsNew.chatVisuals.demo', "An answer, drawn. Peek at the data behind it."), store);
	stage = append(parent, $('div'));
	draw();
}

function browserSignInPreview(parent: HTMLElement, store: DisposableStore): void {
	// A made-up site that asks for a user name and password, signed in from a box of PiCode's own.
	const site = 'intranet.example.com';
	let page: HTMLElement;
	const ask = () => {
		clearNode(page);
		const box = append(page, $('.picode-whatsnew-signin'));
		const title = append(box, $('.picode-whatsnew-row.head'));
		append(title, $(`span${ThemeIcon.asCSSSelector(Codicon.lock)}`));
		append(title, $('span.picode-whatsnew-row-label')).textContent = localize('picodeWhatsNew.browserSignIn.demoTitle', "Sign in to {0}", site);
		const userLabel = localize('picodeWhatsNew.browserSignIn.demoUser', "User name");
		const passwordLabel = localize('picodeWhatsNew.browserSignIn.demoPassword', "Password");
		const user = append(box, $('input.picode-whatsnew-field', { type: 'text', placeholder: userLabel, 'aria-label': userLabel })) as HTMLInputElement;
		const password = append(box, $('input.picode-whatsnew-field', { type: 'password', placeholder: passwordLabel, 'aria-label': passwordLabel })) as HTMLInputElement;
		keepKeysInField(user, store);
		keepKeysInField(password, store);
		append(box, $('.picode-whatsnew-row-detail')).textContent = localize('picodeWhatsNew.browserSignIn.demoNote', "Only this site receives what you type. Here, nothing leaves the page.");
		const submit = append(box, $('button.picode-whatsnew-chip.active', { type: 'button' }));
		submit.textContent = localize('picodeWhatsNew.browserSignIn.demoSubmit', "Sign in");
		const done = () => {
			const name = user.value.trim() || localize('picodeWhatsNew.browserSignIn.demoName', "Alex");
			clearNode(page);
			const welcome = append(page, $('.picode-whatsnew-signin.welcome'));
			append(welcome, $(`span${ThemeIcon.asCSSSelector(Codicon.passFilled)}`));
			append(welcome, $('span.picode-whatsnew-row-label')).textContent = localize('picodeWhatsNew.browserSignIn.demoWelcome', "Welcome back, {0}!", name);
		};
		store.add(addDisposableListener(submit, EventType.CLICK, done));
		store.add(addDisposableListener(password, EventType.KEY_DOWN, e => {
			if (new StandardKeyboardEvent(e).equals(KeyCode.Enter)) {
				done();
			}
		}));
	};
	demoBar(parent, localize('picodeWhatsNew.browserSignIn.demo', "Type anything and sign in. It all stays right here."), store, () => ask());
	const browser = append(parent, $('.picode-whatsnew-minibrowser'));
	const address = append(browser, $('.picode-whatsnew-minibrowser-bar'));
	append(address, $(`span${ThemeIcon.asCSSSelector(Codicon.globe)}`));
	append(address, $('span')).textContent = site;
	page = append(browser, $('.picode-whatsnew-minibrowser-page'));
	ask();
}

function askPasswordPreview(parent: HTMLElement, store: DisposableStore): void {
	// pi runs `git push`, git needs a password, and it is typed into a hidden box only git sees.
	let stage: HTMLElement;
	const play = playDemo(5, store, step => {
		clearNode(stage);
		const terminal = append(stage, $('.picode-whatsnew-terminal'));
		append(terminal, $('div')).textContent = '$ git push';
		if (step >= 4) {
			append(terminal, $('div.picode-whatsnew-terminal-ok')).textContent = localize('picodeWhatsNew.safeWork.demoPushed', "Pushed. All done.");
			return;
		}
		if (step === 0) {
			return;
		}
		const box = append(stage, $('.picode-whatsnew-signin.picode-whatsnew-pop'));
		const head = append(box, $('.picode-whatsnew-row.head'));
		append(head, $(`span${ThemeIcon.asCSSSelector(Codicon.key)}`));
		append(head, $('span.picode-whatsnew-row-label')).textContent = localize('picodeWhatsNew.safeWork.demoAsk', "git needs your password");
		append(box, $('.picode-whatsnew-field.masked')).textContent = '•'.repeat([0, 0, 5, 10][step]);
		append(box, $('.picode-whatsnew-row-detail')).textContent = step === 3
			? localize('picodeWhatsNew.safeWork.demoSent', "Sent only to git. It never reaches the chat.")
			: localize('picodeWhatsNew.safeWork.demoHidden', "What you type stays hidden.");
	});
	demoBar(parent, localize('picodeWhatsNew.safeWork.demo', "Watch a password go only where it's needed."), store, play);
	stage = append(parent, $('div'));
	play();

	const awake = append(parent, $('.picode-whatsnew-list.picode-whatsnew-awake'));
	const head = append(awake, $('.picode-whatsnew-row.head'));
	append(head, $(`span${ThemeIcon.asCSSSelector(Codicon.coffee)}`));
	append(head, $('span.picode-whatsnew-row-label')).textContent = localize('picodeWhatsNew.safeWork.demoAwake', "Keep the computer awake while PiCode works");
	const chips = append(awake, $('.picode-whatsnew-chips'));
	const options = [
		localize('picodeWhatsNew.safeWork.demoPlugged', "When plugged in"),
		localize('picodeWhatsNew.safeWork.demoAlways', "Always"),
		localize('picodeWhatsNew.safeWork.demoNever', "Never"),
	];
	const buttons: HTMLElement[] = [];
	options.forEach((label, index) => {
		const chip = append(chips, $(`button.picode-whatsnew-chip${index === 0 ? '.active' : ''}`, { type: 'button' }));
		chip.textContent = label;
		store.add(addDisposableListener(chip, EventType.CLICK, () => buttons.forEach((other, i) => other.classList.toggle('active', i === index))));
		buttons.push(chip);
	});
}

function wellbeingPreview(parent: HTMLElement, store: DisposableStore): void {
	// Quiet days to pick, then an hour with pi in a few seconds, ending in the break reminder.
	demoBar(parent, localize('picodeWhatsNew.wellbeing.demo', "Pick your quiet days, then watch an hour with PiCode fly by."), store, () => play());
	const days = append(parent, $('.picode-wb-days.picode-whatsnew-wb-days'));
	const names = new Intl.DateTimeFormat(platformLanguage, { weekday: 'narrow' });
	const chosen = new Set([1, 2, 3, 4, 5]);
	for (let day = 0; day < 7; day++) {
		const chip = append(days, $('button.picode-wb-day', { type: 'button' }));
		chip.textContent = names.format(new Date(2026, 10, 29 + day));
		chip.classList.toggle('on', chosen.has(day));
		store.add(addDisposableListener(chip, EventType.CLICK, () => {
			if (!chosen.delete(day)) {
				chosen.add(day);
			}
			chip.classList.toggle('on', chosen.has(day));
		}));
	}
	const list = append(parent, $('.picode-whatsnew-list'));
	const clock = append(list, $('.picode-whatsnew-row.head'));
	append(clock, $(`span${ThemeIcon.asCSSSelector(Codicon.watch)}`));
	append(clock, $('span.picode-whatsnew-row-label')).textContent = localize('picodeWhatsNew.wellbeing.demoChatting', "Chatting with PiCode");
	const minutes = append(clock, $('span.picode-whatsnew-row-detail'));
	const reminder = append(list, $('.picode-whatsnew-row.step'));
	const steps = 7;
	const play = playDemo(steps, store, step => {
		const last = step === steps - 1;
		minutes.textContent = localize('picodeWhatsNew.wellbeing.demoMinutes', "{0} min", step * 10);
		clearNode(reminder);
		reminder.style.visibility = last ? '' : 'hidden';
		if (!last) {
			return;
		}
		append(reminder, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(Codicon.coffee)}`));
		const text = append(reminder, $('span.picode-whatsnew-row-label'));
		text.textContent = localize('picodeWhatsNew.wellbeing.demoReminder', "An hour already! How about a short break?");
		const snooze = append(reminder, $('button.picode-whatsnew-link', { type: 'button' }));
		snooze.textContent = localize('picodeWhatsNew.wellbeing.demoSnooze', "Snooze 15 min");
		store.add(addDisposableListener(snooze, EventType.CLICK, () => {
			text.textContent = localize('picodeWhatsNew.wellbeing.demoSnoozed', "Sure, see you in 15 minutes.");
			snooze.remove();
		}));
	});
	play();
}

function controlledPreview(parent: HTMLElement, store: DisposableStore): void {
	// The plan an agent makes for a small request, with and without Avoid over-engineering.
	const steps: readonly (readonly [string, boolean])[] = [
		[localize('picodeWhatsNew.controlled.demoStep1', "Add an Export button to the report"), true],
		[localize('picodeWhatsNew.controlled.demoStep2', "Save the file the way the app already does"), true],
		[localize('picodeWhatsNew.controlled.demoStep3', "A settings page for export formats"), false],
		[localize('picodeWhatsNew.controlled.demoStep4', "A plugin system for future formats"), false],
		[localize('picodeWhatsNew.controlled.demoStep5', "Extra retry and cache layers"), false],
	];
	demoBar(parent, localize('picodeWhatsNew.controlled.demo', "Flip the switch and watch the plan slim down."), store);
	const toggle = append(parent, $('label.picode-whatsnew-row.toggle'));
	const input = append(toggle, $('input', { type: 'checkbox' })) as HTMLInputElement;
	input.checked = true;
	append(toggle, $('span.picode-whatsnew-row-label')).textContent = localize('picodeWhatsNew.controlled.demoSwitch', "Avoid over-engineering");
	const list = append(parent, $('.picode-whatsnew-list'));
	const draw = () => {
		clearNode(list);
		const lean = input.checked;
		const head = append(list, $('.picode-whatsnew-row.head'));
		append(head, $(`span${ThemeIcon.asCSSSelector(Codicon.checklist)}`));
		append(head, $('span.picode-whatsnew-row-label')).textContent = localize('picodeWhatsNew.controlled.demoPlan', "\"Let people export the report\"");
		append(head, $('span.picode-whatsnew-row-detail')).textContent = localize('picodeWhatsNew.controlled.demoCount', "{0} steps", lean ? steps.filter(([, needed]) => needed).length : steps.length);
		for (const [label, needed] of steps) {
			const skipped = lean && !needed;
			const row = append(list, $(`.picode-whatsnew-row.step${skipped ? '.skipped' : ''}`));
			append(row, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(skipped ? Codicon.close : Codicon.check)}`));
			append(row, $('span.picode-whatsnew-row-label')).textContent = label;
		}
	};
	store.add(addDisposableListener(input, EventType.CHANGE, draw));
	draw();
}

function artifactsPreview(parent: HTMLElement, store: DisposableStore): void {
	// A few made-up things pi made, and the type filters of the page.
	type Kind = 'document' | 'image' | 'page';
	const items: readonly (readonly [string, string, Kind])[] = [
		['launch-plan.md', localize('picodeWhatsNew.artifacts.demoSession1', "Plan the launch"), 'document'],
		['landing.html', localize('picodeWhatsNew.artifacts.demoSession2', "Build a landing page"), 'page'],
		['hero.png', localize('picodeWhatsNew.artifacts.demoSession2', "Build a landing page"), 'image'],
		['weekly-report.md', localize('picodeWhatsNew.artifacts.demoSession3', "Sum up the week"), 'document'],
	];
	const emoji: Record<Kind, string> = { document: '\u{1F4C4}', image: '\u{1F5BC}\uFE0F', page: '\u{1F310}' };
	demoBar(parent, localize('picodeWhatsNew.artifacts.demo', "Pick a type to see the cards change."), store);
	const chips = append(parent, $('.picode-whatsnew-chips'));
	const list = append(parent, $('.picode-whatsnew-list'));
	const filters: readonly (readonly [string, Kind | undefined])[] = [
		[localize('picodeWhatsNew.artifacts.demoAll', "Everything"), undefined],
		[localize('picodeWhatsNew.artifacts.demoDocs', "Documents"), 'document'],
		[localize('picodeWhatsNew.artifacts.demoPages', "Pages"), 'page'],
		[localize('picodeWhatsNew.artifacts.demoImages', "Images"), 'image'],
	];
	let current: Kind | undefined;
	const drawStore = store.add(new DisposableStore());
	const draw = () => {
		drawStore.clear();
		clearNode(chips);
		clearNode(list);
		for (const [label, kind] of filters) {
			const chip = append(chips, $('button.picode-whatsnew-chip', { type: 'button' }));
			chip.textContent = label;
			chip.classList.toggle('active', kind === current);
			drawStore.add(addDisposableListener(chip, EventType.CLICK, () => { current = kind; draw(); }));
		}
		for (const [name, session, kind] of items.filter(item => current === undefined || item[2] === current)) {
			const row = append(list, $('.picode-whatsnew-row'));
			append(row, $('span.picode-whatsnew-row-icon')).textContent = emoji[kind];
			append(row, $('span.picode-whatsnew-row-label')).textContent = name;
			append(row, $('span.picode-whatsnew-row-detail')).textContent = session;
		}
	};
	draw();
}

function shareLinkPreview(parent: HTMLElement, store: DisposableStore): void {
	// One card's menu: create the link, then stop sharing. Nothing leaves the window.
	demoBar(parent, localize('picodeWhatsNew.shareLink.demo', "Share the page, then take the link back."), store);
	const list = append(parent, $('.picode-whatsnew-list'));
	let shared = false;
	const drawStore = store.add(new DisposableStore());
	const draw = () => {
		drawStore.clear();
		clearNode(list);
		const file = append(list, $('.picode-whatsnew-row.head'));
		append(file, $('span.picode-whatsnew-row-icon')).textContent = '\u{1F310}';
		append(file, $('span.picode-whatsnew-row-label')).textContent = 'landing.html';
		append(file, $('span.picode-whatsnew-row-detail')).textContent = shared ? localize('picodeWhatsNew.shareLink.demoShared', "Shared") : '';
		if (shared) {
			const link = append(list, $('.picode-whatsnew-row'));
			append(link, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(Codicon.link)}`));
			append(link, $('span.picode-whatsnew-row-label')).textContent = 'getpicode.app/s/q3V9xL…';
			append(link, $('span.picode-whatsnew-row-detail')).textContent = localize('picodeWhatsNew.shareLink.demoCopied', "Link copied");
		}
		const chips = append(list, $('.picode-whatsnew-chips'));
		const button = append(chips, $('button.picode-whatsnew-chip.active', { type: 'button' }));
		button.textContent = shared ? localize('picodeWhatsNew.shareLink.demoStop', "Stop sharing") : localize('picodeWhatsNew.shareLink.demoCreate', "Create link");
		drawStore.add(addDisposableListener(button, EventType.CLICK, () => { shared = !shared; draw(); }));
	};
	draw();
}

function planModePreview(parent: HTMLElement, store: DisposableStore): void {
	// A made-up plan: approve it and its steps start one by one.
	demoBar(parent, localize('picodeWhatsNew.planMode.demo', "Approve the plan and watch it start."), store);
	const list = append(parent, $('.picode-whatsnew-list'));
	const steps = [
		localize('picodeWhatsNew.planMode.demoStep1', "Read how sign-in works today"),
		localize('picodeWhatsNew.planMode.demoStep2', "Add the Remember me option"),
		localize('picodeWhatsNew.planMode.demoStep3', "Test it and tidy up"),
	];
	let approved = false;
	const drawStore = store.add(new DisposableStore());
	const draw = () => {
		drawStore.clear();
		clearNode(list);
		const head = append(list, $('.picode-whatsnew-row.head'));
		append(head, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(Codicon.checklist)}`));
		append(head, $('span.picode-whatsnew-row-label')).textContent = localize('picodeWhatsNew.planMode.demoTitle', "Plan: remember sign-in");
		append(head, $('span.picode-whatsnew-row-detail')).textContent = approved ? localize('picodeWhatsNew.planMode.demoRunning', "Started") : '';
		steps.forEach((step, index) => {
			const row = append(list, $('.picode-whatsnew-row'));
			const icon = approved && index === 0 ? Codicon.loading : Codicon.circleLargeOutline;
			append(row, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(icon)}`));
			append(row, $('span.picode-whatsnew-row-label')).textContent = step;
		});
		const chips = append(list, $('.picode-whatsnew-chips'));
		const button = append(chips, $('button.picode-whatsnew-chip.active', { type: 'button' }));
		button.textContent = approved ? localize('picodeWhatsNew.planMode.demoAgain', "Show the plan again") : localize('picodeWhatsNew.planMode.demoApprove', "Approve and start");
		drawStore.add(addDisposableListener(button, EventType.CLICK, () => { approved = !approved; draw(); }));
	};
	draw();
}

function newSessionOfferPreview(parent: HTMLElement, store: DisposableStore): void {
	// A made-up chat about sign-in gets an unrelated request: pick where it goes.
	demoBar(parent, localize('picodeWhatsNew.newSessionOffer.demo', "Pick where the new task goes."), store);
	const list = append(parent, $('.picode-whatsnew-list'));
	let choice: 'ask' | 'new' | 'here' = 'ask';
	const drawStore = store.add(new DisposableStore());
	const row = (icon: ThemeIcon, label: string, detail = '', head = false) => {
		const line = append(list, $(head ? '.picode-whatsnew-row.head' : '.picode-whatsnew-row'));
		append(line, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(icon)}`));
		append(line, $('span.picode-whatsnew-row-label')).textContent = label;
		append(line, $('span.picode-whatsnew-row-detail')).textContent = detail;
	};
	const draw = () => {
		drawStore.clear();
		clearNode(list);
		row(Codicon.commentDiscussion, localize('picodeWhatsNew.newSessionOffer.demoChat', "Chat: remember sign-in"), '', true);
		row(Codicon.account, localize('picodeWhatsNew.newSessionOffer.demoAsk', "Also, can you update the README?"));
		if (choice === 'ask') {
			row(Codicon.question, localize('picodeWhatsNew.newSessionOffer.demoQuestion', "“Update the README” sounds like a new task. Start it in a fresh session?"));
			const chips = append(list, $('.picode-whatsnew-chips'));
			const fresh = append(chips, $('button.picode-whatsnew-chip.active', { type: 'button' }));
			fresh.textContent = localize('picodeWhatsNew.newSessionOffer.demoNew', "New session");
			drawStore.add(addDisposableListener(fresh, EventType.CLICK, () => { choice = 'new'; draw(); }));
			const here = append(chips, $('button.picode-whatsnew-chip', { type: 'button' }));
			here.textContent = localize('picodeWhatsNew.newSessionOffer.demoHere', "Do it here");
			drawStore.add(addDisposableListener(here, EventType.CLICK, () => { choice = 'here'; draw(); }));
			return;
		}
		if (choice === 'new') {
			row(Codicon.arrowRight, localize('picodeWhatsNew.newSessionOffer.demoMoved', "Moved to a new session: Update the README"));
			row(Codicon.loading, localize('picodeWhatsNew.newSessionOffer.demoNewRow', "Update the README"), localize('picodeWhatsNew.newSessionOffer.demoWorking', "Working"));
		} else {
			row(Codicon.check, localize('picodeWhatsNew.newSessionOffer.demoStayed', "Working on it here: Update the README"));
		}
		const chips = append(list, $('.picode-whatsnew-chips'));
		const again = append(chips, $('button.picode-whatsnew-chip', { type: 'button' }));
		again.textContent = localize('picodeWhatsNew.newSessionOffer.demoAgain', "Ask again");
		drawStore.add(addDisposableListener(again, EventType.CLICK, () => { choice = 'ask'; draw(); }));
	};
	draw();
}

function askPermissionPreview(parent: HTMLElement, store: DisposableStore): void {
	// pi wants to stop a running server: answer the card and see what it does next.
	demoBar(parent, localize('picodeWhatsNew.askPermission.demo', "Answer PiCode's card."), store);
	const list = append(parent, $('.picode-whatsnew-list'));
	let choice: 'ask' | 'allow' | 'deny' | 'reply' = 'ask';
	const drawStore = store.add(new DisposableStore());
	const row = (icon: ThemeIcon, label: string, detail = '', head = false) => {
		const line = append(list, $(head ? '.picode-whatsnew-row.head' : '.picode-whatsnew-row'));
		append(line, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(icon)}`));
		append(line, $('span.picode-whatsnew-row-label')).textContent = label;
		append(line, $('span.picode-whatsnew-row-detail')).textContent = detail;
	};
	const draw = () => {
		drawStore.clear();
		clearNode(list);
		row(Codicon.commentDiscussion, localize('picodeWhatsNew.askPermission.demoChat', "Chat: update the dependencies"), '', true);
		row(Codicon.account, localize('picodeWhatsNew.askPermission.demoAsk', "Update the packages and check the build."));
		if (choice === 'ask') {
			row(Codicon.shield, localize('picodeWhatsNew.askPermission.demoQuestion', "Stop the dev server on port 3000? It locks a file the update has to replace."));
			const chips = append(list, $('.picode-whatsnew-chips'));
			const answers: readonly (readonly ['allow' | 'deny' | 'reply', string, boolean])[] = [
				['allow', localize('picodeWhatsNew.askPermission.demoAllow', "Allow"), true],
				['deny', localize('picodeWhatsNew.askPermission.demoDeny', "Don't allow"), false],
				['reply', localize('picodeWhatsNew.askPermission.demoReply', "Write: \"stop it, then start it again\""), false],
			];
			for (const [value, label, active] of answers) {
				const chip = append(chips, $(active ? 'button.picode-whatsnew-chip.active' : 'button.picode-whatsnew-chip', { type: 'button' }));
				chip.textContent = label;
				drawStore.add(addDisposableListener(chip, EventType.CLICK, () => { choice = value; draw(); }));
			}
			return;
		}
		if (choice === 'allow') {
			row(Codicon.check, localize('picodeWhatsNew.askPermission.demoAllowed', "Allowed: Stop the dev server on port 3000"));
			row(Codicon.loading, localize('picodeWhatsNew.askPermission.demoInstalling', "Updating the packages"), localize('picodeWhatsNew.askPermission.demoWorking', "Working"));
		} else if (choice === 'deny') {
			row(Codicon.circleSlash, localize('picodeWhatsNew.askPermission.demoDenied', "Not allowed: Stop the dev server on port 3000"));
			row(Codicon.info, localize('picodeWhatsNew.askPermission.demoLeft', "The update waits until the server is stopped."));
		} else {
			row(Codicon.comment, localize('picodeWhatsNew.askPermission.demoReplied', "You replied: stop it, then start it again"));
			row(Codicon.loading, localize('picodeWhatsNew.askPermission.demoRestart', "Updating, then starting the server again"), localize('picodeWhatsNew.askPermission.demoWorking', "Working"));
		}
		const chips = append(list, $('.picode-whatsnew-chips'));
		const again = append(chips, $('button.picode-whatsnew-chip', { type: 'button' }));
		again.textContent = localize('picodeWhatsNew.askPermission.demoAgain', "Ask again");
		drawStore.add(addDisposableListener(again, EventType.CLICK, () => { choice = 'ask'; draw(); }));
	};
	draw();
}

function computerPreview(parent: HTMLElement, store: DisposableStore): void {
	// The card PiCode shows before its first touch of a program, and what the answer does.
	demoBar(parent, localize('picodeWhatsNew.computer.demo', "Answer PiCode's card."), store);
	const list = append(parent, $('.picode-whatsnew-list'));
	let choice: 'ask' | 'allow' | 'deny' | 'stopped' = 'ask';
	const drawStore = store.add(new DisposableStore());
	const row = (icon: ThemeIcon, label: string, head = false) => {
		const line = append(list, $(head ? '.picode-whatsnew-row.head' : '.picode-whatsnew-row'));
		append(line, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(icon)}`));
		append(line, $('span.picode-whatsnew-row-label')).textContent = label;
	};
	const chip = (chips: HTMLElement, label: string, next: typeof choice, active = false) => {
		const button = append(chips, $(active ? 'button.picode-whatsnew-chip.active' : 'button.picode-whatsnew-chip', { type: 'button' }));
		button.textContent = label;
		drawStore.add(addDisposableListener(button, EventType.CLICK, () => { choice = next; draw(); }));
	};
	const draw = () => {
		drawStore.clear();
		clearNode(list);
		row(Codicon.commentDiscussion, localize('picodeWhatsNew.computer.demoChat', "Chat: fill in the order"), true);
		row(Codicon.account, localize('picodeWhatsNew.computer.demoAsk', "Add the new order in the billing program."));
		if (choice === 'ask') {
			row(Codicon.shield, localize('picodeWhatsNew.computer.demoQuestion', "Let PiCode see billing and use the mouse and keyboard in it?"));
		} else if (choice === 'deny') {
			row(Codicon.circleSlash, localize('picodeWhatsNew.computer.demoDenied', "PiCode does not open it and tells you what is left to do."));
		} else {
			row(Codicon.eye, localize('picodeWhatsNew.computer.demoLooked', "Looked at billing"));
			row(choice === 'allow' ? Codicon.loading : Codicon.debugStop, choice === 'allow' ? localize('picodeWhatsNew.computer.demoTyping', "Typing in billing") : localize('picodeWhatsNew.computer.demoStopped', "Stopped. Nothing else is touched until you ask again."));
		}
		const chips = append(list, $('.picode-whatsnew-chips'));
		if (choice === 'ask') {
			chip(chips, localize('picodeWhatsNew.computer.demoAllow', "Allow"), 'allow', true);
			chip(chips, localize('picodeWhatsNew.computer.demoDeny', "Don't allow"), 'deny');
		} else {
			if (choice === 'allow') {
				chip(chips, localize('picodeWhatsNew.computer.demoStop', "Stop"), 'stopped', true);
			}
			chip(chips, localize('picodeWhatsNew.computer.demoAgain', "Ask again"), 'ask');
		}
	};
	draw();
}

function changesPreview(parent: HTMLElement, store: DisposableStore): void {
	// The files are the ones of the test project; nothing here touches a real repository.
	const staged = new Set<string>();
	let written = false;
	let committed = false;
	stepDemo<number>(parent, store, localize('picodeWhatsNew.changes.demo', "Click a file to stage it, then write the message."), 0, (body, drawStore, tick, go) => {
		const redraw = () => go(tick + 1);
		if (committed) {
			realResult(body, drawStore, localize('picodeWhatsNew.changes.done', "Committed {0} files.", REAL_FILES.length), () => { staged.clear(); written = false; committed = false; redraw(); });
			return;
		}
		const unstaged = realList(body, localize('picodeWhatsNew.changes.unstaged', "Unstaged"));
		const left = REAL_FILES.filter(file => !staged.has(file));
		for (const file of left) {
			realListRow(unstaged, drawStore, Codicon.add, file, '', () => { staged.add(file); redraw(); });
		}
		if (!left.length) {
			append(unstaged, $('.picode-whatsnew-real-muted')).textContent = localize('picodeWhatsNew.changes.nothingLeft', "Nothing left to stage.");
		}
		const ready = realList(body, localize('picodeWhatsNew.changes.staged', "Staged"));
		for (const file of REAL_FILES.filter(file => staged.has(file))) {
			realListRow(ready, drawStore, Codicon.remove, file, '', () => { staged.delete(file); redraw(); });
		}
		if (!staged.size) {
			append(ready, $('.picode-whatsnew-real-muted')).textContent = localize('picodeWhatsNew.changes.stageHint', "Stage the files you want in the next commit.");
		}
		if (written) {
			append(body, $('.picode-whatsnew-real-file')).textContent = localize('picodeWhatsNew.changes.subject', "Add a goodbye function with its test and remove the old notes");
		}
		const chips = append(body, $('.picode-whatsnew-chips'));
		demoChip(chips, localize('picodeWhatsNew.changes.write', "Write the message for me"), !written, drawStore, () => { written = true; redraw(); });
		if (written && staged.size) {
			demoChip(chips, localize('picodeWhatsNew.changes.commit', "Commit"), true, drawStore, () => { committed = true; redraw(); });
		}
	});
}

function pullsPreview(parent: HTMLElement, store: DisposableStore): void {
	const lint = localize('picodeWhatsNew.pulls.lint', "lint");
	const tests = localize('picodeWhatsNew.pulls.tests', "tests");
	const pulls = [
		{ title: localize('picodeWhatsNew.pulls.pull1', "Add a goodbye function"), checks: [[lint, true], [tests, false]] as const, comment: localize('picodeWhatsNew.pulls.comment1', "The test for goodbye never runs.") },
		{ title: localize('picodeWhatsNew.pulls.pull2', "Remove old notes"), checks: [[lint, true], [tests, true]] as const, comment: '' },
	];
	stepDemo<{ open: number; fix: boolean }>(parent, store, localize('picodeWhatsNew.pulls.demo', "Open a pull request."), { open: -1, fix: false }, (body, drawStore, step, go) => {
		if (step.open < 0) {
			const list = realList(body, localize('picodeWhatsNew.pulls.list', "Pull Requests"));
			pulls.forEach((pull, index) => {
				const failed = pull.checks.filter(([, passed]) => !passed).length;
				realListRow(list, drawStore, Codicon.gitPullRequest, pull.title, failed ? localize('picodeWhatsNew.pulls.failed', "{0} check failed", failed) : localize('picodeWhatsNew.pulls.passed', "All checks passed"), () => go({ open: index, fix: false }));
			});
			return;
		}
		const pull = pulls[step.open];
		append(body, $('strong')).textContent = pull.title;
		for (const [name, passed] of pull.checks) {
			demoRow(body, passed ? Codicon.passFilled : Codicon.error, name, passed ? '' : localize('picodeWhatsNew.pulls.checkFailed', "Failed"));
		}
		if (pull.comment) {
			demoRow(body, Codicon.comment, pull.comment);
		}
		const failedCheck = pull.checks.find(([, passed]) => !passed);
		if (step.fix && failedCheck) {
			demoRow(body, Codicon.commentDiscussion, localize('picodeWhatsNew.pulls.newChat', "New chat, waiting for you to send: Fix the “{0}” check in “{1}”.", failedCheck[0], pull.title), '', '.restored');
		}
		const chips = append(body, $('.picode-whatsnew-chips'));
		if (failedCheck && !step.fix) {
			demoChip(chips, localize('picodeWhatsNew.pulls.fix', "Fix with PiCode"), true, drawStore, () => go({ open: step.open, fix: true }));
		}
		demoChip(chips, localize('picodeWhatsNew.pulls.back', "Back"), false, drawStore, () => go({ open: -1, fix: false }));
	});
}

function debugPreview(parent: HTMLElement, store: DisposableStore): void {
	const error = 'ReferenceError: goodbye is not defined';
	stepDemo<'start' | 'stopped' | 'fix' | 'explain'>(parent, store, localize('picodeWhatsNew.debug.demo', "Start greeting.js and see where it stops."), 'start', (body, drawStore, step, go) => {
		if (step === 'start') {
			const list = realList(body, localize('picodeWhatsNew.debug.cards', "Start debugging"));
			realListRow(list, drawStore, Codicon.debugStart, 'greeting.js', localize('picodeWhatsNew.debug.cardDetail', "The file you have open"), () => go('stopped'));
			return;
		}
		demoRow(body, Codicon.debugPause, localize('picodeWhatsNew.debug.stopped', "Stopped on an error, in greeting.js line 4"), '', '.restored');
		append(body, $('.picode-whatsnew-real-file')).textContent = error;
		if (step === 'fix' || step === 'explain') {
			demoRow(body, Codicon.commentDiscussion, step === 'fix'
				? localize('picodeWhatsNew.debug.chatFix', "New chat: Fix this error, “{0}”, in greeting.js line 4.", error)
				: localize('picodeWhatsNew.debug.chatExplain', "New chat: Explain this error, “{0}”, in greeting.js line 4.", error));
		}
		const chips = append(body, $('.picode-whatsnew-chips'));
		demoChip(chips, localize('picodeWhatsNew.debug.fix', "Fix it"), step === 'stopped', drawStore, () => go('fix'));
		demoChip(chips, localize('picodeWhatsNew.debug.explain', "Explain it"), false, drawStore, () => go('explain'));
		demoChip(chips, localize('picodeWhatsNew.debug.again', "Start again"), false, drawStore, () => go('start'));
	});
}

function instantPreview(parent: HTMLElement, store: DisposableStore): void {
	stepDemo<'before' | 'now'>(parent, store, localize('picodeWhatsNew.instant.demo', "Compare what happens when you send your first message."), 'now', (body, drawStore, step, go) => {
		const chips = append(body, $('.picode-whatsnew-chips'));
		demoChip(chips, localize('picodeWhatsNew.instant.before', "Before"), step === 'before', drawStore, () => go('before'));
		demoChip(chips, localize('picodeWhatsNew.instant.now', "Now"), step === 'now', drawStore, () => go('now'));
		const list = append(body, $('.picode-whatsnew-list'));
		demoRow(list, Codicon.add, localize('picodeWhatsNew.instant.open', "You open a new chat"), '', '.head');
		if (step === 'before') {
			demoRow(list, Codicon.edit, localize('picodeWhatsNew.instant.write', "You write your first message"));
			demoRow(list, Codicon.loading, localize('picodeWhatsNew.instant.preparing', "PiCode prepares itself, and you wait"));
			demoRow(list, Codicon.play, localize('picodeWhatsNew.instant.starts', "It starts working"));
		} else {
			demoRow(list, Codicon.loading, localize('picodeWhatsNew.instant.alreadyPreparing', "PiCode prepares itself as soon as the chat opens"));
			demoRow(list, Codicon.edit, localize('picodeWhatsNew.instant.write', "You write your first message"));
			demoRow(list, Codicon.play, localize('picodeWhatsNew.instant.startsNow', "It starts working at once"), '', '.restored');
		}
	});
}

function packagesPreview(parent: HTMLElement, store: DisposableStore): void {
	// Real packages from pi's catalog, as the Packages page shows them.
	const rows = [
		{ name: 'pi-lens', icon: Codicon.passFilled, state: '', note: '' },
		{ name: 'pi-vim', icon: Codicon.circleSlash, state: localize('picodeWhatsNew.packages.wontWork', "Won't work here"), note: localize('picodeWhatsNew.packages.vimWhy', "It adds Vim keys to the terminal editor, so it does nothing here.") },
		{ name: 'pi-ollama', icon: Codicon.question, state: localize('picodeWhatsNew.packages.notChecked', "Not checked yet"), note: localize('picodeWhatsNew.packages.notCheckedWhy', "Nobody has looked at this package for PiCode yet.") },
	];
	stepDemo<number>(parent, store, localize('picodeWhatsNew.packages.demo', "Click a package."), -1, (body, drawStore, step, go) => {
		const list = realList(body, localize('picodeWhatsNew.packages.list', "Packages"));
		rows.forEach((row, index) => realListRow(list, drawStore, row.icon, row.name, row.state, () => go(index)));
		if (step >= 0) {
			append(body, $('.picode-whatsnew-real-muted')).textContent = rows[step].note || localize('picodeWhatsNew.packages.fine', "Checked. Nothing to warn about.");
		}
	});
}

function instructionsPreview(parent: HTMLElement, store: DisposableStore): void {
	// Add an idea, or say "from now on…" in the chat and answer the card. Nothing is saved anywhere.
	demoBar(parent, localize('picodeWhatsNew.instructions.demo', "Add an idea, or answer PiCode's card."), store);
	const list = append(parent, $('.picode-whatsnew-list'));
	const ideas: readonly string[] = [
		localize('picodeWhatsNew.instructions.demoIdea1', "Reply in the language I write in."),
		localize('picodeWhatsNew.instructions.demoIdea2', "Explain things simply, without jargon."),
	];
	const proposed = localize('picodeWhatsNew.instructions.demoProposed', "Keep answers short.");
	const lines: string[] = [];
	let card: 'none' | 'asking' | 'saved' | 'declined' = 'none';
	const drawStore = store.add(new DisposableStore());
	const row = (icon: ThemeIcon, label: string, detail = '', head = false) => {
		const line = append(list, $(head ? '.picode-whatsnew-row.head' : '.picode-whatsnew-row'));
		append(line, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(icon)}`));
		append(line, $('span.picode-whatsnew-row-label')).textContent = label;
		append(line, $('span.picode-whatsnew-row-detail')).textContent = detail;
	};
	const chip = (parentChips: HTMLElement, label: string, active: boolean, run: () => void) => {
		const button = append(parentChips, $(active ? 'button.picode-whatsnew-chip.active' : 'button.picode-whatsnew-chip', { type: 'button' }));
		button.textContent = label;
		drawStore.add(addDisposableListener(button, EventType.CLICK, () => { run(); draw(); }));
	};
	const draw = () => {
		drawStore.clear();
		clearNode(list);
		row(Codicon.note, localize('picodeWhatsNew.instructions.demoTitle', "Your instructions"), lines.length === 0
			? localize('picodeWhatsNew.instructions.demoNone', "None yet")
			: localize('picodeWhatsNew.instructions.demoCount', "Every chat"), true);
		for (const line of lines) {
			row(Codicon.check, line);
		}
		const ideaChips = append(list, $('.picode-whatsnew-chips'));
		for (const idea of ideas.filter(idea => !lines.includes(idea))) {
			chip(ideaChips, `+ ${idea}`, false, () => lines.push(idea));
		}
		row(Codicon.account, localize('picodeWhatsNew.instructions.demoSay', "From now on, keep your answers short."));
		if (card === 'none') {
			const ask = append(list, $('.picode-whatsnew-chips'));
			chip(ask, localize('picodeWhatsNew.instructions.demoSend', "Send"), true, () => { card = lines.includes(proposed) ? 'saved' : 'asking'; });
		} else if (card === 'asking') {
			row(Codicon.sparkle, localize('picodeWhatsNew.instructions.demoQuestion', "Save to your instructions? “{0}”", proposed));
			const answers = append(list, $('.picode-whatsnew-chips'));
			chip(answers, localize('picodeWhatsNew.instructions.demoSave', "Save"), true, () => { lines.push(proposed); card = 'saved'; });
			chip(answers, localize('picodeWhatsNew.instructions.demoNotNow', "Not now"), false, () => { card = 'declined'; });
		} else {
			row(card === 'saved' ? Codicon.check : Codicon.info, card === 'saved'
				? localize('picodeWhatsNew.instructions.demoSaved', "Saved to your instructions: {0}", proposed)
				: localize('picodeWhatsNew.instructions.demoDeclined', "Only for this chat. Your instructions are unchanged."));
			const again = append(list, $('.picode-whatsnew-chips'));
			chip(again, localize('picodeWhatsNew.instructions.demoAgain', "Start over"), false, () => { lines.length = 0; card = 'none'; });
		}
	};
	draw();
}

function enhancePreview(parent: HTMLElement, store: DisposableStore): void {
	// A quick draft, the ✨, and the clear request that comes back. Nothing is sent anywhere.
	demoBar(parent, localize('picodeWhatsNew.enhance.demo', "Tap ✨ to improve the draft."), store);
	const list = append(parent, $('.picode-whatsnew-list'));
	let improved = false;
	const drawStore = store.add(new DisposableStore());
	const row = (icon: ThemeIcon, label: string, detail = '', head = false) => {
		const line = append(list, $(head ? '.picode-whatsnew-row.head' : '.picode-whatsnew-row'));
		append(line, $(`span.picode-whatsnew-row-icon${ThemeIcon.asCSSSelector(icon)}`));
		append(line, $('span.picode-whatsnew-row-label')).textContent = label;
		append(line, $('span.picode-whatsnew-row-detail')).textContent = detail;
	};
	const draw = () => {
		drawStore.clear();
		clearNode(list);
		row(Codicon.commentDiscussion, localize('picodeWhatsNew.enhance.demoChat', "Chat: the login form"), '', true);
		row(Codicon.error, localize('picodeWhatsNew.enhance.demoEarlier', "Earlier: the tests failed with \"user is undefined\" in login.ts"));
		if (improved) {
			row(Codicon.sparkle, localize('picodeWhatsNew.enhance.demoImproved', "Fix the \"user is undefined\" error in src/login.ts when the form is sent empty, show a message under the field, and run the login tests until they pass."), localize('picodeWhatsNew.enhance.demoInBox', "In the box"));
		} else {
			row(Codicon.edit, localize('picodeWhatsNew.enhance.demoDraft', "fix the login thing"), localize('picodeWhatsNew.enhance.demoInBox', "In the box"));
		}
		const chips = append(list, $('.picode-whatsnew-chips'));
		const button = append(chips, $('button.picode-whatsnew-chip.active', { type: 'button' }));
		button.textContent = improved ? localize('picodeWhatsNew.enhance.demoUndo', "Undo (Ctrl+Z)") : localize('picodeWhatsNew.enhance.demoButton', "✨ Improve");
		drawStore.add(addDisposableListener(button, EventType.CLICK, () => { improved = !improved; draw(); }));
	};
	draw();
}

function imageGenPreview(parent: HTMLElement, store: DisposableStore): void {
	// Pick a request and see the picture pi would hand back. Nothing is sent anywhere.
	demoBar(parent, localize('picodeWhatsNew.imageGen.demo', "Pick a request to see what comes back."), store);
	const chips = append(parent, $('.picode-whatsnew-chips'));
	const list = append(parent, $('.picode-whatsnew-list'));
	const requests: readonly (readonly [string, string, string])[] = [
		[localize('picodeWhatsNew.imageGen.demoAsk1', "A logo for my bakery"), '\u{1F950}', 'logo.png'],
		[localize('picodeWhatsNew.imageGen.demoAsk2', "Make the sky orange"), '\u{1F305}', 'beach-sunset.png'],
		[localize('picodeWhatsNew.imageGen.demoAsk3', "An icon for the app"), '\u{1F680}', 'app-icon.png'],
	];
	let current = 0;
	const drawStore = store.add(new DisposableStore());
	const draw = () => {
		drawStore.clear();
		clearNode(chips);
		clearNode(list);
		requests.forEach(([label], index) => {
			const chip = append(chips, $('button.picode-whatsnew-chip', { type: 'button' }));
			chip.textContent = label;
			chip.classList.toggle('active', index === current);
			drawStore.add(addDisposableListener(chip, EventType.CLICK, () => { current = index; draw(); }));
		});
		const [, emoji, file] = requests[current];
		const row = append(list, $('.picode-whatsnew-row'));
		append(row, $('span.picode-whatsnew-row-icon')).textContent = emoji;
		append(row, $('span.picode-whatsnew-row-label')).textContent = file;
		append(row, $('span.picode-whatsnew-row-detail')).textContent = localize('picodeWhatsNew.imageGen.demoPlan', "With your ChatGPT plan");
	};
	draw();
}
