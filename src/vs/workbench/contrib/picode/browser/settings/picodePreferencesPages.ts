/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as DOM from '../../../../../base/browser/dom.js';
import { renderIcon } from '../../../../../base/browser/ui/iconLabel/iconLabels.js';
import { Codicon } from '../../../../../base/common/codicons.js';
import { IDisposable } from '../../../../../base/common/lifecycle.js';
import { isNative, isWindows, language } from '../../../../../base/common/platform.js';
import { ThemeIcon } from '../../../../../base/common/themables.js';
import { localize } from '../../../../../nls.js';
import { MenuRegistry } from '../../../../../platform/actions/common/actions.js';
import { ICommandService } from '../../../../../platform/commands/common/commands.js';
import { ConfigurationTarget, IConfigurationService } from '../../../../../platform/configuration/common/configuration.js';
import { IInstantiationService } from '../../../../../platform/instantiation/common/instantiation.js';
import { INativeHostService } from '../../../../../platform/native/common/native.js';
import { IKeybindingService } from '../../../../../platform/keybinding/common/keybinding.js';
import { IProductService } from '../../../../../platform/product/common/productService.js';
import { ColorScheme } from '../../../../../platform/theme/common/theme.js';
import { IThemeService } from '../../../../../platform/theme/common/themeService.js';
import { aiCustomizationManagementSectionRegistry } from '../../../chat/browser/aiCustomization/aiCustomizationManagementSectionRegistry.js';
import { AICustomizationManagementSection } from '../../../chat/common/aiCustomizationWorkspaceService.js';
import { ILanguageModelsService } from '../../../chat/common/languageModels.js';
import { IWorkbenchThemeService } from '../../../../services/themes/common/workbenchThemeService.js';
import { PICODE_PLAYFUL_ANIMATIONS_SETTING } from '../picodePlayfulMotion.js';
import { instructionCount, IPicodeInstructionsState } from '../picodeInstructionsData.js';
import { OPEN_INSTRUCTIONS_COMMAND } from './picodeInstructionsPage.js';
import { PicodeSettingsPage } from './picodeSettingsRows.js';

/** What the connector's status reading says about versions and dictation; the rest is unused here. */
interface IAgentStatus {
	readonly runtime?: string;
	readonly piVersion?: string;
	readonly updates?: {
		readonly checkedAt?: number;
		readonly targets?: readonly { readonly kind?: 'runtime' | 'package' | 'engine'; readonly name: string; readonly installed: string; readonly latest: string }[];
	};
	readonly voice?: { readonly state: 'unsupported' | 'not-installed' | 'downloading' | 'ready'; readonly sizeMb?: number; readonly percent?: number };
}

const STATUS_DATA_COMMAND = 'picode.setup.status';

interface IPageSpec {
	readonly id: AICustomizationManagementSection;
	readonly label: string;
	readonly icon: ThemeIcon;
	readonly description: string;
	/** The names of the page's rows, so the search box finds the page by them. */
	readonly keywords: readonly string[];
	build(page: PicodeSettingsPage, accessor: IPageServices): void;
}

interface IPageServices {
	readonly commandService: ICommandService;
	readonly configurationService: IConfigurationService;
	readonly themeService: IThemeService;
	readonly workbenchThemeService: IWorkbenchThemeService;
	readonly productService: IProductService;
	readonly instantiationService: IInstantiationService;
}

function registerPage(spec: IPageSpec): void {
	aiCustomizationManagementSectionRegistry.register({
		id: spec.id,
		label: spec.label,
		icon: spec.icon,
		description: spec.description,
		keywords: spec.keywords,
		supportsHarness: () => true,
		create: (instantiationService, container) => instantiationService.invokeFunction(accessor => {
			const services: IPageServices = {
				commandService: accessor.get(ICommandService),
				configurationService: accessor.get(IConfigurationService),
				themeService: accessor.get(IThemeService),
				workbenchThemeService: accessor.get(IWorkbenchThemeService),
				productService: accessor.get(IProductService),
				instantiationService,
			};
			const page = instantiationService.createInstance(PicodeSettingsPage, container, spec.label, spec.description);
			spec.build(page, services);
			return page satisfies IDisposable;
		}),
	});
}

/** The name of a display language in that language: "Español", "Deutsch". */
function languageName(locale: string): string {
	try {
		const name = new Intl.DisplayNames([locale], { type: 'language' }).of(locale);
		return name ? name.charAt(0).toLocaleUpperCase(locale) + name.slice(1) : locale;
	} catch {
		return locale;
	}
}

/** The memory check as the connector sums it up (`memory-client.ts`, `memoryDoctorSummary`). */
interface IMemoryCheckSummary {
	readonly healthy: boolean;
	readonly headline: string;
	readonly passed: number;
	readonly issues: readonly { readonly severity: string; readonly title: string; readonly detail: string }[];
}

function paintMemoryCheck(target: HTMLElement, summary: IMemoryCheckSummary | undefined): void {
	DOM.clearNode(target);
	if (!summary) {
		target.className = 'picode-set-memory-result warn';
		DOM.append(target, DOM.$('.picode-set-memory-head')).append(
			renderIcon(Codicon.warning),
			DOM.$('span', undefined, localize('picodeSetMemoryNoAnswer', "The memory isn't answering right now. Try again in a moment.")),
		);
		return;
	}
	target.className = `picode-set-memory-result ${summary.healthy ? 'ok' : 'warn'}`;
	const head = DOM.append(target, DOM.$('.picode-set-memory-head'));
	head.appendChild(renderIcon(summary.healthy ? Codicon.passFilled : Codicon.warning));
	const text = DOM.append(head, DOM.$('.picode-set-memory-text'));
	DOM.append(text, DOM.$('strong')).textContent = summary.headline;
	DOM.append(text, DOM.$('span')).textContent = summary.passed === 1
		? localize('picodeSetMemoryPassedOne', "1 check passed.")
		: localize('picodeSetMemoryPassed', "{0} checks passed.", summary.passed);
	for (const issue of summary.issues) {
		const item = DOM.append(target, DOM.$('.picode-set-memory-issue'));
		item.appendChild(renderIcon(issue.severity === 'error' ? Codicon.error : Codicon.warning));
		const body = DOM.append(item, DOM.$('.picode-set-memory-text'));
		DOM.append(body, DOM.$('strong')).textContent = issue.title;
		if (issue.detail) {
			DOM.append(body, DOM.$('span')).textContent = issue.detail;
		}
	}
}

// ---- General ----------------------------------------------------------------------------

registerPage({
	id: AICustomizationManagementSection.General,
	label: localize('picodePrefGeneral', "General"),
	icon: Codicon.settings,
	description: localize('picodeSetGeneralDesc', "Appearance, language and startup."),
	keywords: ['theme', 'dark', 'light', 'layout', 'agent', 'editor', 'language', 'zoom', 'startup', 'windows'],
	build: (page, { configurationService, themeService, commandService, workbenchThemeService }) => {
		page.group(localize('picodePrefAppearance', "Appearance"));

		type ThemeMode = 'system' | 'light' | 'dark';
		const isLight = (type: ColorScheme) => type === ColorScheme.LIGHT || type === ColorScheme.HIGH_CONTRAST_LIGHT;
		// What is on screen, not what was asked for: the choice follows the theme in force.
		const themeMode = (): ThemeMode => {
			if (configurationService.getValue<boolean>('window.autoDetectColorScheme')) {
				return 'system';
			}
			return isLight(workbenchThemeService.getColorTheme().type) ? 'light' : 'dark';
		};
		const repaintThemeMode = page.customSegmentedRow<ThemeMode>(
			{ name: localize('picodePrefTheme', "Theme"), description: localize('picodeSetThemeDesc', "Match your system, or always use light or dark."), keywords: 'dark light system' },
			[
				{ value: 'system', label: localize('picodePrefThemeSystem', "System"), icon: Codicon.deviceDesktop },
				{ value: 'light', label: localize('picodePrefThemeLight', "Light"), icon: Codicon.lightbulb },
				{ value: 'dark', label: localize('picodePrefThemeDark', "Dark"), icon: Codicon.colorMode },
			],
			themeMode,
			async (mode, saved) => {
				if (mode === 'system') {
					await configurationService.updateValue('window.autoDetectColorScheme', true, ConfigurationTarget.USER);
				} else {
					await configurationService.updateValue('window.autoDetectColorScheme', false, ConfigurationTarget.USER);
					// The preferred light or dark theme when it is installed; otherwise the first one of
					// that kind, so the click always changes the look.
					const wantLight = mode === 'light';
					const preferred = configurationService.getValue<string>(wantLight ? 'workbench.preferredLightColorTheme' : 'workbench.preferredDarkColorTheme');
					const themes = await workbenchThemeService.getColorThemes();
					const target = themes.find(t => t.settingsId === preferred && isLight(t.type) === wantLight)
						?? themes.find(t => isLight(t.type) === wantLight && t.type !== ColorScheme.HIGH_CONTRAST_LIGHT && t.type !== ColorScheme.HIGH_CONTRAST_DARK);
					if (target && isLight(workbenchThemeService.getColorTheme().type) !== wantLight) {
						await workbenchThemeService.setColorTheme(target, ConfigurationTarget.USER);
					}
				}
				repaintThemeMode();
				page.markSaved(saved);
			},
			['window.autoDetectColorScheme', 'workbench.colorTheme'],
		);
		page.register(workbenchThemeService.onDidColorThemeChange(() => repaintThemeMode()));

		const themeName = () => themeService.getColorTheme().label;
		const themeRow = page.row({ name: localize('picodePrefColorTheme', "Color theme"), description: themeName(), keywords: 'colors' });
		page.button(themeRow, localize('picodePrefBrowseThemes', "Browse themes"), () => commandService.executeCommand('aiCustomization.openManagementEditor', AICustomizationManagementSection.Themes), { icon: Codicon.symbolColor });
		page.onSettingChange('workbench.colorTheme', () => {
			const desc = themeRow.parentElement?.querySelector('.picode-set-row-desc');
			if (desc) {
				desc.textContent = themeName();
			}
		});

		// Each window has its own layout: the row switches this one (as the title bar switch does).
		page.customSegmentedRow(
			{
				name: localize('picodePrefLayout', "Layout"),
				description: localize('picodePrefLayoutDesc', "Agent puts the chat in the middle. Editor is the classic layout."),
			},
			[
				{ value: 'agent', label: localize('picodePrefLayoutAgent', "Agent"), icon: Codicon.robot },
				{ value: 'editor', label: localize('picodePrefLayoutEditor', "Editor"), icon: Codicon.code },
			],
			() => configurationService.getValue<string>('picode.appearance.layout') === 'agent' ? 'agent' : 'editor',
			value => void commandService.executeCommand(value === 'agent' ? 'picode.appearance.useAgentLayout' : 'picode.appearance.useEditorLayout'),
			['picode.appearance.layout'],
		);
		page.selectRow<string>({ key: 'picode.appearance.agentStartView', name: localize('picodeAgentStartView', "Tab shown first in Agent"), description: localize('picodeAgentStartViewDesc', "What the right-hand side shows when PiCode opens in the Agent layout."), choices: [
			{ value: 'status', label: localize('picodeAgentStartStatus', "Status") },
			{ value: 'files', label: localize('picodeMoreFiles', "Files") },
			{ value: 'search', label: localize('picodeAgentStartSearch', "Search") },
			{ value: 'changes', label: localize('picodeAgentStartChanges', "Changes") },
			{ value: 'terminal', label: localize('picodePrefTerminal', "Terminal") },
		] });
		{
			const sidebar = page.segmentedRow({ key: 'workbench.sideBar.location', name: localize('picodeSidebarPosition', "Sidebar position"), description: localize('picodeSidebarEditorOnly', "Available in Editor layout."), choices: [
				{ value: 'left', label: localize('picodeSidebarLeft', "Left") },
				{ value: 'right', label: localize('picodeSidebarRight', "Right") },
			] });
			const updateSidebarAvailability = () => {
				const disabled = configurationService.getValue<string>('picode.appearance.layout') === 'agent';
				for (const button of sidebar.querySelectorAll<HTMLButtonElement>('button')) {
					button.disabled = disabled;
				}
			};
			updateSidebarAvailability();
			page.onSettingChange('picode.appearance.layout', updateSidebarAvailability);
		}

		page.buttonRow(
			{ name: localize('picodePrefLanguage', "Language"), description: languageName(language), keywords: 'idioma display locale' },
			localize('picodePrefChange', "Change"),
			() => commandService.executeCommand('workbench.action.configureLocale'),
			{ icon: Codicon.globe },
		);

		page.selectRow<number>({
			key: 'window.zoomLevel',
			name: localize('picodePrefZoom', "Zoom"),
			description: localize('picodeSetZoomDesc', "Size of text and controls."),
			choices: [-2, -1, 0, 1, 2, 3].map(level => ({ value: level, label: `${Math.round(Math.pow(1.2, level) * 100)}%` })),
		});

		page.group(localize('picodePrefStartup', "Startup"));
		page.switchRow({ key: 'window.restoreFullscreen', name: localize('picodeMoreRestoreFullscreen', "Restore full screen"), description: localize('picodeMoreRestoreFullscreenDesc', "Reopen in full screen if PiCode was closed that way.") });
		page.selectRow<string>({
			key: 'window.restoreWindows',
			name: localize('picodeSetRestore', "Restore windows"),
			description: localize('picodeSetRestoreDesc', "What reopens when PiCode starts."),
			choices: [
				{ value: 'all', label: localize('picodeSetRestoreAll', "All windows") },
				{ value: 'preserve', label: localize('picodeSetRestorePreserve', "All windows, even when opening a file") },
				{ value: 'folders', label: localize('picodeSetRestoreFolders', "Folders only") },
				{ value: 'one', label: localize('picodeSetRestoreOne', "Last window") },
				{ value: 'none', label: localize('picodeSetRestoreNone', "None") },
			],
		});
		page.selectRow<string>({
			key: 'workbench.startupEditor',
			name: localize('picodeSetStartupEditor', "Startup page"),
			description: localize('picodeSetStartupEditorDesc', "Shown when no file is open."),
			choices: [
				{ value: 'welcomePage', label: localize('picodePrefStartupWelcome', "Welcome page") },
				{ value: 'welcomePageInEmptyWorkbench', label: localize('picodeSetStartupWelcomeEmpty', "Welcome page (empty window only)") },
				{ value: 'newUntitledFile', label: localize('picodeSetStartupNewFile', "New file") },
				{ value: 'none', label: localize('picodeSetStartupNone', "None") },
			],
		});
	},
});

// ---- Editor -----------------------------------------------------------------------------

registerPage({
	id: AICustomizationManagementSection.EditorPreferences,
	label: localize('picodePrefEditor', "Editor"),
	icon: Codicon.code,
	description: localize('picodeSetEditorDesc', "Text, formatting and saving."),
	keywords: ['font', 'size', 'tab', 'wrap', 'minimap', 'format', 'save', 'line numbers'],
	build: page => {
		page.group(localize('picodePrefText', "Text"));
		page.textRow({ key: 'editor.fontFamily', name: localize('picodeSetFont', "Font family"), description: localize('picodeSetFontDesc', "Comma-separated; the first installed font is used."), keywords: 'font family' });
		page.numberRow({ key: 'editor.fontSize', name: localize('picodePrefFontSize', "Font size"), min: 8, max: 40, keywords: 'font size' });
		page.numberRow({ key: 'editor.lineHeight', name: localize('picodeNewLineHeight', "Line height"), description: localize('picodeNewLineHeightDesc', "Space between lines in the editor. Set to 0 to use the automatic height."), min: 0, max: 150 });
		page.numberRow({ key: 'editor.tabSize', name: localize('picodeSetTabSize', "Tab size"), description: localize('picodeSetTabSizeDesc', "Number of spaces per tab."), min: 1, max: 16, keywords: 'indent' });
		page.switchRow({ key: 'editor.insertSpaces', name: localize('picodeNewInsertSpaces', "Indent with spaces"), description: localize('picodeNewInsertSpacesDesc', "Use spaces instead of tabs when indenting.") });
		page.switchRow({ key: 'editor.detectIndentation', name: localize('picodeNewDetectIndent', "Detect indentation"), description: localize('picodeNewDetectIndentDesc', "Follow each file's existing indentation when opening it.") });
		page.selectRow<string>({ key: 'editor.renderWhitespace', name: localize('picodeNewWhitespace', "Show whitespace"), description: localize('picodeNewWhitespaceDesc', "Dots for spaces and arrows for tabs, so you can tell them apart."), choices: [
			{ value: 'none', label: localize('picodePrefOff', "Off") },
			{ value: 'selection', label: localize('picodeNewSelection', "Selection") },
			{ value: 'boundary', label: localize('picodeNewBoundary', "Between and around text") },
			{ value: 'trailing', label: localize('picodeNewTrailing', "End of lines") },
			{ value: 'all', label: localize('picodeNewAll', "Always") },
		] });
		page.switchRow({ key: 'editor.stickyScroll.enabled', name: localize('picodeNewSticky', "Keep current section visible"), description: localize('picodeNewStickyDesc', "Keep the current function or class at the top as you scroll.") });
		page.switchRow({ key: 'editor.bracketPairColorization.enabled', name: localize('picodeNewBrackets', "Color matching brackets"), description: localize('picodeNewBracketsDesc', "Use colors to distinguish matching brackets.") });
		page.selectRow<string>({
			key: 'editor.wordWrap',
			name: localize('picodeSetWrap', "Word wrap"),
			description: localize('picodeSetWrapDesc', "Break long lines so they fit on screen."),
			choices: [
				{ value: 'off', label: localize('picodeSetWrapOff', "Off") },
				{ value: 'on', label: localize('picodeSetWrapOn', "On") },
				{ value: 'bounded', label: localize('picodeSetWrapBounded', "At column limit") },
			],
		});
		page.selectRow<string>({
			key: 'editor.lineNumbers',
			name: localize('picodePrefLineNumbers', "Line numbers"),
			choices: [
				{ value: 'on', label: localize('picodeSetLineNumbersOn', "On") },
				{ value: 'relative', label: localize('picodeSetLineNumbersRelative', "Relative") },
				{ value: 'off', label: localize('picodeSetLineNumbersOff', "Off") },
			],
		});
		page.switchRow({ key: 'editor.minimap.enabled', name: localize('picodePrefMinimap', "Minimap"), description: localize('picodeSetMinimapDesc', "Code overview along the right edge.") });
		page.switchRow({ key: 'workbench.editor.enablePreview', name: localize('picodeNewPreview', "Preview tabs"), description: localize('picodeNewPreviewDesc', "Reuse a preview tab when opening files. Double-click a file to keep its tab.") });

		page.group(localize('picodePrefSaving', "Saving"));
		page.selectRow<string>({
			key: 'files.autoSave',
			name: localize('picodeSetAutoSave', "Auto save"),
			choices: [
				{ value: 'off', label: localize('picodeSetAutoSaveOff', "Off") },
				{ value: 'afterDelay', label: localize('picodeSetAutoSaveDelay', "After delay") },
				{ value: 'onFocusChange', label: localize('picodeSetAutoSaveFocus', "On focus change") },
				{ value: 'onWindowChange', label: localize('picodeSetAutoSaveWindow', "On window change") },
			],
		});
		page.numberRow({ key: 'files.autoSaveDelay', name: localize('picodeNewSaveDelay', 'Auto save delay (ms)'), description: localize('picodeNewSaveDelayDesc', "How long PiCode waits before saving on its own, when Auto save is set to After delay."), min: 0, max: 600000, step: 100 });
		page.switchRow({ key: 'editor.formatOnSave', name: localize('picodePrefFormatOnSave', "Format on save"), description: localize('picodeSetFormatOnSaveDesc', "Format the file each time it's saved.") });
		page.switchRow({ key: 'editor.formatOnPaste', name: localize('picodeNewPasteFormat', "Format on paste"), description: localize('picodeNewPasteFormatDesc', "Format pasted code when a formatter is available.") });
		page.switchRow({ key: 'files.trimTrailingWhitespace', name: localize('picodeMoreTrim', "Remove trailing spaces on save"), description: localize('picodeMoreTrimDesc', "Remove spaces at the ends of lines when saving files.") });
		page.switchRow({ key: 'files.insertFinalNewline', name: localize('picodeMoreFinalNewline', "Add final newline on save"), description: localize('picodeMoreFinalNewlineDesc', "End saved files with a newline.") });
		page.group(localize('picodeMoreEditing', "Editing"));
		page.switchRow({ key: 'picode.editor.newTabButton', name: localize('picodeNewTabSetting', "New tab button"), description: localize('picodeNewTabSettingDesc', "A + next to the tabs opens a new file, a Markdown document, a browser tab or a chat.") });
		page.selectRow<string>({ key: 'editor.autoClosingBrackets', name: localize('picodeExtraBrackets', "Close brackets automatically"), choices: [
			{ value: 'always', label: localize('picodeNewAll', "Always") },
			{ value: 'languageDefined', label: localize('picodeExtraLanguage', "Follow language") },
			{ value: 'beforeWhitespace', label: localize('picodeExtraBeforeSpace', "Before whitespace") },
			{ value: 'never', label: localize('picodePrefOff', "Off") },
		] });
		page.selectRow<string>({ key: 'editor.autoClosingQuotes', name: localize('picodeExtraQuotes', "Close quotes automatically"), choices: [
			{ value: 'always', label: localize('picodeNewAll', "Always") },
			{ value: 'languageDefined', label: localize('picodeExtraLanguage', "Follow language") },
			{ value: 'beforeWhitespace', label: localize('picodeExtraBeforeSpace', "Before whitespace") },
			{ value: 'never', label: localize('picodePrefOff', "Off") },
		] });
		page.switchRow({ key: 'editor.hover.enabled', name: localize('picodeExtraHover', "Show code information on hover"), description: localize('picodeExtraHoverDesc', "Point at a name to see what it is and how to use it.") });
		page.switchRow({ key: 'editor.selectionHighlight', name: localize('picodeExtraSelection', "Highlight matching selections"), description: localize('picodeExtraSelectionDesc', "Mark the other places with the same text you selected.") });
		page.selectRow<string>({ key: 'editor.occurrencesHighlight', name: localize('picodeExtraOccurrences', "Highlight matching symbols"), description: localize('picodeExtraOccurrencesDesc', "Mark everywhere the name under the cursor is used."), choices: [
			{ value: 'off', label: localize('picodePrefOff', "Off") },
			{ value: 'singleFile', label: localize('picodeSetContextFile', "Current file") },
			{ value: 'multiFile', label: localize('picodeExtraOpenFiles', "Open files") },
		] });
		page.switchRow({ key: 'editor.linkedEditing', name: localize('picodeMoreLinked', "Edit matching tags together"), description: localize('picodeMoreLinkedDesc', "Rename an opening HTML tag and its closing tag changes with it.") });
		page.selectRow<string>({ key: 'editor.quickSuggestions', name: localize('picodeMoreSuggestions', "Suggestions while typing"), choices: [
			{ value: 'on', label: localize('picodePrefOn', "On") },
			{ value: 'off', label: localize('picodePrefOff', "Off") },
			{ value: 'inline', label: localize('picodeMoreInline', "Inline") },
			{ value: 'offWhenInlineCompletions', label: localize('picodeMoreSuggestionInline', "Off when inline suggestions appear") },
		], read: value => typeof value === 'string' ? value : value === true ? 'on' : value === false ? 'off' : 'custom' });
		page.numberRow({ key: 'editor.quickSuggestionsDelay', name: localize('picodeMoreSuggestDelay', 'Suggestion delay (ms)'), description: localize('picodeMoreSuggestDelayDesc', "How long to wait before suggestions show up."), min: 0, max: 10000, step: 50 });
		page.switchRow({ key: 'workbench.editor.restoreViewState', name: localize('picodeMoreRestorePosition', "Remember file position"), description: localize('picodeMoreRestorePositionDesc', "Restore the cursor and scroll position when reopening a file.") });
		page.group(localize('picodeMoreTabs', "Tabs"));
		page.selectRow<string>({ key: 'workbench.editor.tabSizing', name: localize('picodeMoreTabSize', "Tab width"), choices: [
			{ value: 'fit', label: localize('picodeMoreFit', "Fit name") },
			{ value: 'shrink', label: localize('picodeMoreShrink', "Shrink to fit") },
			{ value: 'fixed', label: localize('picodeMoreFixed', "Fixed") },
		] });
		page.switchRow({ key: 'workbench.editor.wrapTabs', name: localize('picodeMoreWrapTabs', "Wrap tabs onto multiple rows"), description: localize('picodeMoreWrapTabsDesc', "When there are many tabs, show them all instead of scrolling.") });
		page.switchRow({ key: 'workbench.editor.highlightModifiedTabs', name: localize('picodeMoreHighlightModified', "Highlight unsaved tabs"), description: localize('picodeMoreHighlightModifiedDesc', "A line on top of each tab with changes you haven't saved.") });
		page.selectRow<string>({ key: 'workbench.editor.preventPinnedEditorClose', name: localize('picodeMoreProtectPinned', "Protect pinned tabs"), description: localize('picodeMoreProtectPinnedDesc', "Keep pinned tabs from closing by accident."), choices: [
			{ value: 'keyboardAndMouse', label: localize('picodeMoreKeyboardMouse', "Keyboard and mouse") },
			{ value: 'keyboard', label: localize('picodeMorePinnedKeyboard', "Keyboard only") },
			{ value: 'mouse', label: localize('picodeMorePinnedMouse', "Mouse only") },
			{ value: 'never', label: localize('picodePrefOff', "Off") },
		] });
	},
});

// ---- Files ------------------------------------------------------------------------------

registerPage({
	id: AICustomizationManagementSection.Files,
	label: localize('picodeMoreFiles', "Files"),
	icon: Codicon.files,
	description: localize('picodeMoreFilesDesc', "How files and folders appear and behave."),
	keywords: ['files', 'folders', 'explorer', 'delete', 'move', 'trash', 'sort'],
	build: (page, { commandService }) => {
		page.buttonRow({ name: localize('picodeFilesExcluded', "Hidden files and folders"), description: localize('picodeFilesExcludedDesc', "Choose what stays out of the explorer and search.") }, localize('picodePrefManage', "Manage"), () => commandService.executeCommand('workbench.action.openSettings2', { query: '@id:files.exclude' }));
		page.switchRow({ key: 'explorer.confirmDelete', name: localize('picodeMoreConfirmDelete', "Confirm before deleting") });
		page.switchRow({ key: 'explorer.confirmDragAndDrop', name: localize('picodeMoreConfirmMove', "Confirm before moving by drag and drop") });
		page.switchRow({ key: 'files.enableTrash', name: localize('picodeMoreTrash', "Move deleted files to trash"), description: localize('picodeMoreTrashDesc', "Use the system trash when available.") });
		page.selectRow<string>({ key: 'explorer.autoReveal', name: localize('picodeMoreReveal', "Reveal open file in Explorer"), choices: [
			{ value: 'on', label: localize('picodePrefOn', "On") },
			{ value: 'off', label: localize('picodePrefOff', "Off") },
			{ value: 'focusNoScroll', label: localize('picodeMoreNoScroll', "Select without scrolling") },
		], read: value => value === true ? 'on' : value === false ? 'off' : String(value), write: value => value === 'on' ? true : value === 'off' ? false : value });
		page.switchRow({ key: 'explorer.compactFolders', name: localize('picodeMoreCompactFolders', "Compact single folders"), description: localize('picodeMoreCompactFoldersDesc', "Show folders with a single child together.") });
		page.switchRow({ key: 'explorer.fileNesting.enabled', name: localize('picodeExtraNest', "Group related files"), description: localize('picodeExtraNestDesc', "Tuck files like package-lock.json under the file they belong to.") });
		page.selectRow<string>({ key: 'explorer.sortOrder', name: localize('picodeMoreSort', "Sort files"), choices: [
			{ value: 'default', label: localize('picodeMoreFoldersFirst', "Name, folders first") },
			{ value: 'mixed', label: localize('picodeMoreMixed', "Name, mixed") },
			{ value: 'filesFirst', label: localize('picodeMoreFilesFirst', "Name, files first") },
			{ value: 'type', label: localize('picodeMoreType', "File type") },
			{ value: 'modified', label: localize('picodeMoreModified', "Last modified") },
			{ value: 'foldersNestsFiles', label: localize('picodeMoreNested', "Folders and nested files first") },
		] });
	},
});

// ---- Chat and agent ---------------------------------------------------------------------

registerPage({
	id: AICustomizationManagementSection.ChatAgent,
	label: localize('picodePrefChat', "Chat and agent"),
	icon: Codicon.robot,
	description: localize('picodeSetChatDesc', "How you talk with PiCode, and what it sees and tells you."),
	keywords: ['pi', 'thinking', 'reasoning', 'context', 'project', 'tools', 'voice', 'dictation', 'ai', 'instructions'],
	build: (page, { commandService, configurationService, instantiationService }) => {
		// The owner's instructions live on their own page; here, only where they stand and the way there.
		const instructions = page.row({
			name: localize('picodeChatInstructionsRow', "Your instructions"),
			description: localize('picodeChatInstructionsRowDesc', "What PiCode keeps in mind in every chat."),
			icon: Codicon.note,
		});
		const instructionsTag = DOM.append(instructions, DOM.$('span.picode-set-tag'));
		page.button(instructions, localize('picodeChatInstructionsEdit', "Edit"), () => commandService.executeCommand(OPEN_INSTRUCTIONS_COMMAND));
		void commandService.executeCommand<IPicodeInstructionsState>('picode.instructions.state').then(state => {
			const count = state === undefined ? 0 : instructionCount(state.text);
			instructionsTag.textContent = count === 0
				? localize('picodeChatInstructionsNone', "None yet")
				: count === 1
					? localize('picodeChatInstructionsOne', "1 instruction")
					: localize('picodeChatInstructionsMany', "{0} instructions", count);
		});
		page.switchRow({ key: 'picode.chat.enterToSend', name: localize('picodeChatEnterSetting', "Send with Enter"), description: localize('picodeChatEnterSettingDesc', "Turn off to use Ctrl+Enter or Cmd+Enter to send.") });
		page.switchRow({ key: 'picode.chat.confirmSend', name: localize('picodeChatConfirmSetting', "Confirm before sending"), description: localize('picodeChatConfirmSettingDesc', "Take one last look before your message goes to PiCode.") });
		page.switchRow({ key: 'picode.sessions.autoName', name: localize('picodeSessionAutoNameSetting', "Name sessions automatically"), description: localize('picodeSessionAutoNameDescription', "Name new sessions from their first message. Turn off to choose a name.") });
		page.switchRow({ key: 'picode.chat.suggestNewSessions', name: localize('picodeSuggestNewSessionsSetting', "Suggest new sessions for unrelated tasks"), description: localize('picodeSuggestNewSessionsDesc', "When you ask for something unrelated in the middle of a chat, PiCode offers to start it in a new session so this conversation stays focused.") });
		page.switchRow({ key: 'picode.chat.showChecks', name: localize('picodeShowChecksSetting', "Show what was checked"), description: localize('picodeShowChecksDesc', "When PiCode finishes a task, it lists what you asked for and how it checked each point.") });
		page.switchRow({ key: 'picode.cloud.safeCopies', name: localize('picodeSafeCopiesSetting', "Safe copies in the cloud (Pro)"), description: localize('picodeSafeCopiesDesc', "Keep a copy in the cloud of the files PiCode changes, so you can get them back on any computer. Files with keys or passwords stay on this one. Part of PiCode Pro.") });
		page.switchRow({ key: 'picode.cloud.memory', name: localize('picodeCloudMemorySetting', "Your memory on every computer (Pro)"), description: localize('picodeCloudMemoryDesc', "Everything in your memory travels to your other computers, including the messages you've written to PiCode and to other AI tools that share it. Part of PiCode Pro.") });
		page.switchRow({ key: 'picode.computer.enabled', name: localize('picodeComputerSetting', "Control of the computer"), description: localize('picodeComputerDesc', "Let PiCode look at other programs and click and type in them when a task needs it. It asks for each program first, shows a frame around the screen while it works, and Stop or Ctrl+Alt+Shift+X halts it. Windows only.") });
		page.switchRow({ key: 'picode.chat.enhanceButton', name: localize('picodeEnhanceButtonSetting', "Show the Enhance button"), description: localize('picodeEnhanceButtonDesc', "Show ✨ next to Send once you start typing. It rewrites your message into a clearer one using what PiCode knows about this chat and project, and leaves it for you to review. The keyboard shortcut works even when the button is hidden.") });
		page.switchRow({ key: 'picode.chat.confirmClose', name: localize('picodeChatConfirmCloseSetting', "Confirm before closing an active chat"), description: localize('picodeChatConfirmCloseDescription', "Ask before closing a window while a chat is responding.") });

		page.group(localize('picodeSetChatLook', "In the chat"));
		page.numberRow({ key: 'chat.fontSize', name: localize('picodeExtraChatFont', "Chat text size"), min: 8, max: 40 });
		page.switchRow({
			key: 'picode.pi.reasoning',
			name: localize('picodeSetReasoning', "Show thinking"),
			description: localize('picodeSetReasoningDesc', "Show the model's reasoning above its answer."),
			read: stored => stored !== 'hide',
			write: on => on ? 'show' : 'hide',
		});
		page.selectRow<string>({ key: 'chat.agent.thinking.collapsedTools', name: localize('picodeExtraToolsView', "Group agent actions"), description: localize('picodeExtraToolsViewDesc', "Fold the steps PiCode takes into one line you can open."), choices: [
			{ value: 'off', label: localize('picodePrefOff', "Off") },
			{ value: 'withThinking', label: localize('picodeExtraWithThinking', "With thinking") },
			{ value: 'always', label: localize('picodeNewAll', "Always") },
		] });
		page.selectRow<string>({ key: 'chat.notifyWindowOnResponseReceived', name: localize('picodeExtraNotify', "Notify when a response arrives"), description: localize('picodeExtraNotifyDesc', 'Do something else while PiCode answers, and get a notice when it\'s done.'), choices: [
			{ value: 'off', label: localize('picodePrefOff', "Off") },
			{ value: 'windowNotFocused', label: localize('picodeExtraUnfocused', "When the window is inactive") },
			{ value: 'always', label: localize('picodeNewAll', "Always") },
		] });

		page.group(localize('picodeSetWhileWorking', "While PiCode works"));
		page.switchRow({ key: 'picode.chat.tasksAboveChat', name: localize('picodeTasksAboveChatSetting', "Show tasks and agents above the chat"), description: localize('picodeTasksAboveChatDesc', "Show the plan, the agents and the commands a chat is running above the chat box. When off, they appear in Status, next to Context and Memory.") });
		page.selectRow<string>({ key: 'picode.chat.keepAwake', name: localize('picodeKeepAwakeSetting', "Keep the computer awake while PiCode works"), description: localize('picodeKeepAwakeSettingDesc', "Long tasks keep going when you step away. The screen can still turn off."), choices: [
			{ value: 'whenPluggedIn', label: localize('picodeKeepAwakePlugged', "When plugged in") },
			{ value: 'always', label: localize('picodeKeepAwakeAlways', "Always") },
			{ value: 'never', label: localize('picodeKeepAwakeNever', "Never") },
		] });
		page.switchRow({ key: 'picode.chat.askForPasswords', name: localize('picodeAskPasswords', "Ask for passwords in PiCode"), description: localize('picodeAskPasswordsDesc', "When something PiCode runs needs a password, like git or ssh, it asks you in a private box. Only that command sees it; it never reaches the chat. Takes effect after a reload.") });
		page.switchRow({ key: 'picode.agentBridge.enabled', name: localize('picodeAgentBridgeSetting', "Let other apps start chats"), description: localize('picodeAgentBridgeSettingDesc', "Apps you run on this computer can open a project and start a chat with PiCode. Only your Windows account on this computer can connect.") });

		page.group(localize('picodeSetModelGroup', "Model"));
		const runtime = page.segmentedRow({
			key: 'picode.pi.runtime',
			name: localize('picodeSetRuntime', "Which agent to use"),
			description: localize('picodeSetRuntimeDesc', "The one that comes with PiCode, or the one installed on your computer. Applies to new chats."),
			choices: [
				{ value: 'internal', label: localize('picodeSetRuntimeInternal', "Built in") },
				{ value: 'external', label: localize('picodeSetRuntimeExternal', "Your own") },
			],
		});
		// System only makes sense when this computer has its own pi: without one the option is locked.
		void commandService.executeCommand<{ readonly found: boolean }>('picode.setup.probeExternal').then(probe => {
			if (probe && !probe.found) {
				page.lockChoice(runtime, 'external', localize('picodeSetRuntimeNoSystem', "There's no agent installed on this computer yet."));
			}
		}, () => { /* the connector is not running (AI off): nothing to say */ });
		page.selectRow<string>({
			key: 'picode.pi.thinkingLevel',
			name: localize('picodeSetThinking', "Reasoning effort"),
			description: localize('picodeSetThinkingDesc', "How much the model thinks before answering."),
			keywords: 'reasoning effort',
			choices: [
				{ value: 'default', label: localize('picodeSetThinkingDefault', "Default") },
				{ value: 'off', label: localize('picodePrefThinkingOff', "Off") },
				{ value: 'minimal', label: localize('picodePrefThinkingMinimal', "Minimal") },
				{ value: 'low', label: localize('picodePrefThinkingLow', "Low") },
				{ value: 'medium', label: localize('picodePrefThinkingMedium', "Medium") },
				{ value: 'high', label: localize('picodePrefThinkingHigh', "High") },
				{ value: 'xhigh', label: localize('picodeSetThinkingXhigh', "Extra high") },
				{ value: 'max', label: localize('picodeSetThinkingMax', "Max") },
			],
		});
		const languageModels = instantiationService.invokeFunction(accessor => accessor.get(ILanguageModelsService));
		const backups = () => configurationService.getValue<string[]>('picode.chat.backupModels') ?? [];
		const backupChoices = (position: number) => {
			const taken = backups().filter((_, index) => index !== position);
			const models = languageModels.getLanguageModelIds()
				.flatMap(id => languageModels.lookupLanguageModel(id) ?? [])
				// Only the connector's own ids are `provider/model`, which is what it can switch to.
				.filter(model => model.vendor === 'picode' && model.id.includes('/') && !taken.includes(model.id))
				.map(model => ({ value: model.id, label: model.family ? `${model.name} · ${model.family}` : model.name }))
				.sort((left, right) => left.label.localeCompare(right.label));
			return [{ value: '', label: localize('picodeBackupModelNone', "None") }, ...models];
		};
		const setBackup = (position: number, value: string, saved: HTMLElement) => {
			const next = [backups()[0] ?? '', backups()[1] ?? ''];
			next[position] = value;
			void configurationService.updateValue('picode.chat.backupModels', next.filter(ref => ref.length > 0), ConfigurationTarget.USER).then(() => page.markSaved(saved));
		};
		const paintBackups = [
			{ name: localize('picodeBackupModelSetting', "Backup model"), description: localize('picodeBackupModelDesc', "If your model is down or runs out of usage, this one carries on with the answer. PiCode tells you in the chat, and goes back to yours after a few minutes.") },
			{ name: localize('picodeBackupModelSecondSetting', "Second backup model"), description: localize('picodeBackupModelSecondDesc', "Used if the first backup can't answer either.") },
		].map((row, position) => page.customSelectRow<string>(
			{ ...row, keywords: 'fallback backup model provider down quota limit' },
			() => backupChoices(position),
			() => backups()[position] ?? '',
			(value, saved) => setBackup(position, value, saved),
			['picode.chat.backupModels'],
		));
		page.register(languageModels.onDidChangeLanguageModels(() => paintBackups.forEach(paint => paint())));
		page.group(localize('picodePiNotices', "Notices in the chat"));
		page.switchRow({ key: 'picode.pi.notices.cacheMisses', name: localize('picodePiNoticeCacheMisses', "When a message costs more than usual"), description: localize('picodePiNoticeCacheMissesDesc', "Let you know when PiCode couldn't reuse what it had already sent, so the message cost more.") });
		page.switchRow({ key: 'picode.pi.notices.cacheWarming', name: localize('picodePiNoticeCacheWarming', "Keeping the conversation ready"), description: localize('picodePiNoticeCacheWarmingDesc', "Show what it costs when PiCode refreshes the conversation so your next message stays cheap.") });
		page.switchRow({ key: 'picode.pi.notices.compactionCosts', name: localize('picodePiNoticeCompactionCosts', 'Shortening long conversations'), description: localize('picodePiNoticeCompactionCostsDesc', "Show what it costs when PiCode shortens a long conversation to keep going.") });
		page.switchRow({ key: 'picode.pi.notices.reasoningDrops', name: localize('picodePiNoticeReasoningDrops', "Lost reasoning"), description: localize('picodePiNoticeReasoningDropsDesc', "Let you know when a provider drops PiCode's earlier reasoning.") });

		page.group(localize('picodeSetContext', "Context"));
		page.switchRow({
			key: 'picode.context.attach',
			name: localize('picodeSetAttach', "Include editor context"),
			description: localize('picodeSetAttachDesc', "Send the open folder, file and selection with each message."),
		});
		page.selectRow<string>({
			key: 'picode.context.mode',
			name: localize('picodeSetContextMode', "Context scope"),
			description: localize('picodeSetContextModeDesc', "How much of the editor goes with each message."),
			choices: [
				{ value: 'project', label: localize('picodeSetContextProject', "Workspace") },
				{ value: 'file', label: localize('picodeSetContextFile', "Current file") },
				{ value: 'selection', label: localize('picodeSetContextSelection', "Selection only") },
			],
		});
		page.selectRow<number>({
			key: 'picode.chat.summarizeAt',
			name: localize('picodeSummarizeAtSetting', "Summarize long chats"),
			description: localize('picodeSummarizeAtDesc', "Every message sends the whole chat again. Summarizing it sooner usually costs less, though PiCode may forget small details from the start."),
			keywords: 'compact compaction tokens cost context',
			choices: [
				{ value: 0, label: localize('picodeSummarizeAtFull', "When nearly full") },
				{ value: 300_000, label: localize('picodeSummarizeAt300', "At 300,000 tokens") },
				{ value: 200_000, label: localize('picodeSummarizeAt200', "At 200,000 tokens (recommended)") },
			],
		});
		page.selectRow<string>({
			key: 'picode.pi.projectMode',
			name: localize('picodeSetProjectMode', "Working folder"),
			description: localize('picodeSetProjectModeDesc', "Where PiCode works when several folders are open."),
			choices: [
				{ value: 'auto', label: localize('picodeSetProjectAuto', "Automatic") },
				{ value: 'workspace', label: localize('picodeSetProjectWorkspace', "All folders") },
				{ value: 'folder', label: localize('picodeSetProjectFolder', "First folder") },
			],
		});

		page.group(localize('picodePrefAgentGroup', "Agents"));
		page.buttonRow(
			{ name: localize('picodePrefProfiles', "Agent profiles"), description: localize('picodePrefProfilesDesc', "Which model each agent uses."), keywords: 'gentle profile models' },
			localize('picodePrefManage', "Manage"),
			() => commandService.executeCommand('aiCustomization.openManagementEditor', AICustomizationManagementSection.Agents),
		);
		page.buttonRow(
			{ name: localize('picodePrefTools', "Tools"), description: localize('picodeSetToolsDesc', "Choose which tools PiCode can use."), keywords: 'bash edit write' },
			localize('picodePrefManage', "Manage"),
			() => commandService.executeCommand('aiCustomization.openManagementEditor', AICustomizationManagementSection.Tools),
		);

		page.group(localize('picodePrefVoice', "Voice"));
		const voiceRow = page.row({ name: localize('picodePrefDictation', "Dictation"), description: localize('picodePrefDictationChecking', "Checking…"), keywords: 'microphone speech' });
		const desc = voiceRow.parentElement?.querySelector<HTMLElement>('.picode-set-row-desc');
		void commandService.executeCommand<IAgentStatus>(STATUS_DATA_COMMAND).then(status => {
			const voice = status?.voice;
			if (!desc) {
				return;
			}
			if (!voice || voice.state === 'unsupported') {
				desc.textContent = localize('picodePrefDictationUnsupported', "Not available on this computer.");
			} else if (voice.state === 'ready') {
				desc.textContent = localize('picodeSetDictationReady', "Ready. Use the microphone button in the chat.");
				page.button(voiceRow, localize('picodePrefRemove', "Remove"), () => commandService.executeCommand('picode.voice.remove'));
			} else if (voice.state === 'downloading') {
				desc.textContent = localize('picodePrefDictationDownloading', "Downloading, {0}%.", Math.round(voice.percent ?? 0));
				page.button(voiceRow, localize('picodePrefCancel', "Cancel"), () => commandService.executeCommand('picode.voice.cancel'));
			} else {
				desc.textContent = localize('picodeSetDictationMissing', "Speak instead of typing. Runs on this computer (about {0} MB).", voice.sizeMb ?? 700);
				page.button(voiceRow, localize('picodePrefDownload', "Download"), () => commandService.executeCommand('picode.voice.download'), { icon: Codicon.cloudDownload });
			}
		}, () => { /* the agent is not running yet: the line keeps saying it is checking */ });
		page.selectRow<string>({
			key: 'picode.voice.model',
			name: localize('picodePrefVoiceModel', "Dictation model"),
			description: localize('picodePrefVoiceModelDesc', "PiCode's own model, or a Whisper model you downloaded yourself."),
			keywords: 'whisper speech recognition microphone',
			choices: [
				{ value: 'default', label: localize('picodePrefVoiceModelDefault', "PiCode's own") },
				{ value: 'custom', label: localize('picodePrefVoiceModelCustom', "My own Whisper model") },
			],
		});
		page.textRow({ key: 'picode.voice.customModelFolder', name: localize('picodePrefVoiceFolder', "Model folder"), description: localize('picodePrefVoiceFolderDesc', "The folder with the model's encoder, decoder and tokens files."), keywords: 'whisper folder path' });
		page.textRow({ key: 'picode.voice.language', name: localize('picodePrefVoiceLanguage', "Language"), description: localize('picodePrefVoiceLanguageDesc', "For example en or es. Leave empty and Whisper works it out."), keywords: 'whisper language' });
		const talkKey = instantiationService.invokeFunction(accessor => accessor.get(IKeybindingService).lookupKeybinding('workbench.action.chat.holdToVoiceChatInChatView')?.getLabel());
		page.buttonRow(
			{ name: localize('picodePrefVoiceKey', "Dictation shortcut"), description: talkKey ? localize('picodePrefVoiceKeyDesc', "Hold {0} to talk to the chat.", talkKey) : localize('picodePrefVoiceKeyNone', "No shortcut yet. Pick the keys you like."), keywords: 'hotkey keybinding talk' },
			localize('picodePrefVoiceKeyChange', "Change"),
			() => commandService.executeCommand('workbench.action.openGlobalKeybindings', 'workbench.action.chat.holdToVoiceChatInChatView'),
		);

		page.group(localize('picodeSetAdvanced', "Advanced"));
		page.switchRow({
			key: 'chat.disableAIFeatures',
			name: localize('picodeSetAiOn', "AI features"),
			description: localize('picodeSetAiOnDesc', "Turn off to hide the chat and agent everywhere."),
			keywords: 'disable ai',
			danger: true,
			read: stored => stored !== true,
			write: on => !on,
		});
	},
});

// ---- Terminal ---------------------------------------------------------------------------

registerPage({
	id: AICustomizationManagementSection.Terminal,
	label: localize('picodePrefTerminal', "Terminal"),
	icon: Codicon.terminal,
	description: localize('picodeSetTerminalDesc', "Shell, font and cursor."),
	keywords: ['shell', 'powershell', 'bash', 'cursor', 'font'],
	build: (page, { commandService }) => {
		page.buttonRow(
			{ name: localize('picodeSetShell', "Default profile"), description: localize('picodeSetShellDesc', "Shell used for new terminals."), keywords: 'shell profile' },
			localize('picodePrefChoose', "Choose"),
			() => commandService.executeCommand('workbench.action.terminal.selectDefaultShell'),
		);
		page.numberRow({ key: 'terminal.integrated.fontSize', name: localize('picodePrefTerminalFont', "Font size"), min: 6, max: 40 });
		page.switchRow({ key: 'terminal.integrated.enablePersistentSessions', name: localize('picodeExtraTerminalRestore', "Restore terminals after restarting"), description: localize('picodeExtraTerminalRestoreDesc', "Your terminals come back the way you left them.") });
		page.selectRow<string>({ key: 'terminal.integrated.confirmOnKill', name: localize('picodeExtraTerminalConfirm', "Confirm before closing running terminals"), description: localize('picodeExtraTerminalConfirmDesc', "Ask before closing a terminal that's still busy."), choices: [
			{ value: 'never', label: localize('picodePrefOff', "Off") },
			{ value: 'editor', label: localize('picodeExtraTerminalInEditor', "Terminals in the editor") },
			{ value: 'panel', label: localize('picodeExtraTerminalInPanel', "Terminals in the panel") },
			{ value: 'always', label: localize('picodeNewAll', "Always") },
		] });
		page.textRow({ key: 'terminal.integrated.fontFamily', name: localize('picodeSetFont', "Font family"), description: localize('picodeNewTerminalFontDesc', "Leave empty to use the editor font.") });
		page.numberRow({ key: 'terminal.integrated.scrollback', name: localize('picodeNewScrollback', "Terminal history lines"), description: localize('picodeNewScrollbackDesc', "How many lines of output to keep for scrolling back."), min: 0, max: 1000000, step: 100 });
		page.switchRow({ key: 'terminal.integrated.copyOnSelection', name: localize('picodeNewCopySelection', "Copy on selection"), description: localize('picodeNewCopySelectionDesc', "Copy terminal text as soon as you select it.") });
		page.selectRow<string>({ key: 'terminal.integrated.rightClickBehavior', name: localize('picodeNewRightClick', "Right-click action"), choices: [
			{ value: 'default', label: localize('picodeNewContextMenu', "Show menu") },
			{ value: 'copyPaste', label: localize('picodeNewCopyPaste', "Copy selection or paste") },
			{ value: 'paste', label: localize('picodeNewPaste', "Paste") },
			{ value: 'selectWord', label: localize('picodeNewSelectWord', "Select word and show menu") },
			{ value: 'nothing', label: localize('picodeNewNothing', "Nothing") },
		] });
		page.segmentedRow({
			key: 'terminal.integrated.cursorStyle',
			name: localize('picodeSetCursor', "Cursor style"),
			choices: [
				{ value: 'block', label: localize('picodePrefCursorBlock', "Block") },
				{ value: 'line', label: localize('picodePrefCursorLine', "Line") },
				{ value: 'underline', label: localize('picodePrefCursorUnderline', "Underline") },
			],
		});
		page.switchRow({ key: 'terminal.integrated.cursorBlinking', name: localize('picodeSetCursorBlink', "Cursor blinking") });
	},
});

// ---- Memory -----------------------------------------------------------------------------

registerPage({
	id: AICustomizationManagementSection.Memory,
	label: localize('picodePrefMemory', "Memory"),
	icon: Codicon.database,
	description: localize('picodeSetMemoryDesc', "What PiCode remembers across chats."),
	keywords: ['engram', 'remember'],
	build: (page, { commandService }) => {
		page.switchRow({
			key: 'picode.memory.enabled',
			name: localize('picodeSetMemoryOn', "Enable memory"),
			description: localize('picodeSetMemoryOnDesc', "Let PiCode save decisions and learnings and recall them in later chats."),
		});
		page.switchRow({ key: 'picode.memory.confirmSave', name: localize('picodeMemoryConfirmSetting', "Confirm before saving memories"), description: localize('picodeMemoryConfirmSettingDesc', "PiCode asks you first, right in the chat, before it saves or changes a memory.") });
		// The check runs here and its answer appears right below, instead of in a document of its own.
		let result: HTMLElement | undefined;
		const checkButton = page.buttonRow(
			{ name: localize('picodePrefMemoryCheck', "Check memory"), description: localize('picodeSetMemoryCheckDesc', "Make sure PiCode's memory is working well.") },
			localize('picodePrefCheck', "Check"),
			async () => {
				const row = checkButton.closest('.picode-set-row');
				if (!row) {
					return;
				}
				result ??= DOM.$('.picode-set-memory-result');
				row.insertAdjacentElement('afterend', result);
				DOM.clearNode(result);
				result.className = 'picode-set-memory-result checking';
				DOM.append(result, DOM.$('span')).appendChild(renderIcon(ThemeIcon.modify(Codicon.loading, 'spin')));
				DOM.append(result, DOM.$('span')).textContent = localize('picodeSetMemoryChecking', 'Checking your memory…');
				checkButton.disabled = true;
				let summary: IMemoryCheckSummary | undefined;
				try {
					summary = await commandService.executeCommand<IMemoryCheckSummary>('picode.memory.checkSummary');
				} catch {
					summary = undefined;
				}
				checkButton.disabled = false;
				paintMemoryCheck(result, summary);
			},
			{ icon: Codicon.pulse },
		);
	},
});

// ---- Updates ----------------------------------------------------------------------------

registerPage({
	id: AICustomizationManagementSection.Updates,
	label: localize('picodePrefUpdates', "Updates"),
	icon: Codicon.cloudDownload,
	description: localize('picodeSetUpdatesDesc', "Versions of PiCode and the agent."),
	keywords: ['version', 'update', 'pi', 'packages', 'gentle', 'engram', 'extensions', "what's new"],
	build: (page, { commandService, productService, configurationService }) => {
		page.buttonRow(
			{ name: `PiCode ${productService.picodeVersion ?? productService.version}`, description: localize('picodeSetUpdatesChannel', "Check for a newer version of PiCode."), icon: Codicon.versions },
			localize('picodePrefCheckNow', "Check now"),
			() => commandService.executeCommand('update.checkForUpdate'),
		);

		const agentRow = page.row({ name: localize('picodeSetAgentParts', "Agent components"), description: localize('picodePrefDictationChecking', "Checking…"), keywords: 'pi packages gentle engram memory engine', icon: Codicon.package });
		const agentDesc = agentRow.parentElement?.querySelector<HTMLElement>('.picode-set-row-desc');
		// `checked` says how the last Check now went, so a click always ends in a visible answer.
		const paintAgent = (status: IAgentStatus | undefined, checked?: 'done' | 'failed') => {
			DOM.clearNode(agentRow);
			const targets = status?.updates?.targets ?? [];
			if (agentDesc) {
				agentDesc.textContent = checked === 'failed'
					? localize('picodeSetAgentCheckFailed', "Couldn't check for updates. Check your connection and try again.")
					: !status?.updates
					? localize('picodeMcpSectionUnknown', "Unknown")
					: targets.length === 0
					? (checked === 'done'
						? localize('picodeSetAgentCurrentNow', "Agent {0}, packages and memory are up to date. Checked just now.", status.piVersion ?? '')
						: localize('picodeSetAgentCurrent', "Agent {0}, packages and memory are up to date.", status.piVersion ?? ''))
					: targets.map(t => `${t.name} ${t.installed} → ${t.latest}`).join(' · ');
			}
			if (targets.length > 0) {
				page.button(agentRow, localize('picodePrefUpdateAll', "Update all ({0})", targets.length), () => commandService.executeCommand('picode.updates.apply'), { primary: true });
			}
			const check = page.button(agentRow, localize('picodePrefCheckNow', "Check now"), async () => {
				check.disabled = true;
				check.replaceChildren(renderIcon(ThemeIcon.modify(Codicon.loading, 'spin')), DOM.$('span', undefined, localize('picodeSetAgentChecking', "Checking…")));
				let result: 'done' | 'failed';
				try {
					result = await commandService.executeCommand<string>('picode.updates.check') === 'failed' ? 'failed' : 'done';
				} catch {
					result = 'failed';
				}
				let fresh: IAgentStatus | undefined;
				try {
					fresh = await commandService.executeCommand<IAgentStatus>(STATUS_DATA_COMMAND);
				} catch {
					fresh = status;
				}
				paintAgent(fresh, result);
			});
		};
		void commandService.executeCommand<IAgentStatus>(STATUS_DATA_COMMAND).then(paintAgent, () => paintAgent(undefined));

		page.group(localize('picodeSetUpdatesWhen', "Automatic updates"));
		page.segmentedRow({
			key: 'update.mode',
			name: localize('picodeSetUpdateMode', "Update mode"),
			description: localize('picodeSetUpdateModeDesc', "Automatic keeps everything up to date for you: PiCode, its agent, packages and your extensions."),
			choices: [
				{ value: 'default', label: localize('picodePrefUpdateAuto', "Automatic") },
				{ value: 'start', label: localize('picodeSetUpdateStart', "On startup") },
				{ value: 'manual', label: localize('picodeSetUpdateManual', "Manual") },
				{ value: 'none', label: localize('picodePrefUpdateNone', "Off") },
			],
		});
		page.switchRow({ key: 'picode.updates.check', name: localize('picodeSetAgentUpdates', "Check for agent updates"), description: localize('picodeSetAgentUpdatesDesc', "The agent, its packages and memory, in the background.") });
		page.switchRow({
			key: 'extensions.autoUpdate',
			name: localize('picodeSetExtensionAutoUpdate', "Update extensions automatically"),
			description: localize('picodeSetExtensionAutoUpdateDesc', "New versions install in the background."),
			read: stored => stored !== false,
			write: on => on,
		});
		// Automatic means everything: choosing it turns extension updates on too, and the other modes off.
		page.onSettingChange('update.mode', () => {
			const automatic = configurationService.getValue<string>('update.mode') === 'default';
			if ((configurationService.getValue('extensions.autoUpdate') !== false) !== automatic) {
				void configurationService.updateValue('extensions.autoUpdate', automatic, ConfigurationTarget.USER);
			}
		});
		page.buttonRow(
			{ name: localize('picodePrefWhatsNew', "What's new"), description: localize('picodeSetWhatsNewDesc', "See what's new in this version.") },
			localize('picodePrefOpen', "Open"),
			() => commandService.executeCommand('picode.showWhatsNew'),
		);
	},
});

// ---- Accessibility ----------------------------------------------------------------------

registerPage({
	id: AICustomizationManagementSection.Accessibility,
	label: localize('picodePrefAccessibility', "Accessibility"),
	icon: Codicon.eye,
	description: localize('picodePrefAccessibilityDesc', "Motion, contrast and screen readers."),
	keywords: ['motion', 'animation', 'contrast', 'screen reader'],
	build: (page, { instantiationService }) => {
		page.segmentedRow({
			key: 'workbench.reduceMotion',
			name: localize('picodeSetMotion', "Reduce motion"),
			description: localize('picodeSetMotionDesc', "Turn off animations, or follow your system."),
			keywords: 'animation',
			choices: [
				{ value: 'auto', label: localize('picodePrefSystem', "System") },
				{ value: 'off', label: localize('picodeSetMotionOff', "Off") },
				{ value: 'on', label: localize('picodeSetMotionOn', "On") },
			],
		});
		page.switchRow({
			key: PICODE_PLAYFUL_ANIMATIONS_SETTING,
			name: localize('picodeSetPlayful', "Playful animations"),
			description: localize('picodeSetPlayfulDesc', 'The chat\'s robot waves and icons move when you point at them. Turn this off to keep things still and use a little less power.'),
			keywords: 'animation motion icons robot wave battery',
		});
		page.switchRow({ key: 'window.autoDetectHighContrast', name: localize('picodeSetContrast', "Auto-detect high contrast"), description: localize('picodeSetContrastDesc', "Use a high-contrast theme when your system does.") });
		page.segmentedRow({
			key: 'editor.accessibilitySupport',
			name: localize('picodePrefScreenReader', "Screen reader support"),
			description: localize('picodePrefScreenReaderDesc', "Adapts PiCode so your screen reader can follow along."),
			choices: [
				{ value: 'auto', label: localize('picodePrefSystem', "System") },
				{ value: 'on', label: localize('picodePrefOn', "On") },
				{ value: 'off', label: localize('picodePrefOff', "Off") },
			],
		});

		page.group(localize('picodeSetA11yReading', "Reading"));
		page.selectRow<string>({ key: 'editor.cursorStyle', name: localize('picodeNewTextCursorStyle', "Text cursor style"), choices: [
			{ value: 'line', label: localize('picodePrefCursorLine', "Line") },
			{ value: 'block', label: localize('picodePrefCursorBlock', "Block") },
			{ value: 'underline', label: localize('picodePrefCursorUnderline', "Underline") },
			{ value: 'line-thin', label: localize('picodeNewLineThin', "Thin line") },
			{ value: 'block-outline', label: localize('picodeNewBlockOutline', "Block outline") },
			{ value: 'underline-thin', label: localize('picodeNewUnderlineThin', "Thin underline") },
		] });
		page.selectRow<string>({ key: 'editor.cursorBlinking', name: localize('picodeNewTextCursorBlink', "Text cursor animation"), choices: [
			{ value: 'blink', label: localize('picodeNewBlink', "Blink") },
			{ value: 'smooth', label: localize('picodeNewSmooth', "Smooth") },
			{ value: 'phase', label: localize('picodeNewPhase', "Fade") },
			{ value: 'expand', label: localize('picodeNewExpand', "Expand") },
			{ value: 'solid', label: localize('picodeNewSolid', "Steady") },
		] });
		page.switchRow({ key: 'accessibility.underlineLinks', name: localize('picodeSetUnderlineLinks', "Underline links"), description: localize('picodeSetUnderlineLinksDesc', 'Makes links easy to spot without relying on color.') });
		page.switchRow({
			key: 'editor.renderLineHighlight',
			name: localize('picodeSetLineHighlight', "Highlight the current line"),
			description: localize('picodeSetLineHighlightDesc', "Helps you keep track of where you are in the file."),
			read: stored => stored !== 'none',
			write: on => on ? 'all' : 'none',
		});
		// 0 is the editor's own width (2 px): show it as Normal rather than as a bare zero.
		page.selectRow<number>({
			key: 'editor.cursorWidth',
			name: localize('picodeSetCursorWidth', "Text cursor width"),
			description: localize('picodeSetCursorWidthDesc', "Changes the width of the line showing where you type in the editor. Applies to the line cursor style."),
			choices: [
				{ value: 0, label: localize('picodeSetCursorNormal', "Normal") },
				{ value: 3, label: localize('picodeSetCursorThick', "Thick") },
				{ value: 5, label: localize('picodeSetCursorThickest', "Extra thick") },
			],
		});
		page.switchRow({ key: 'accessibility.dimUnfocused.enabled', name: localize('picodeSetDimUnfocused', "Dim the panels you're not using"), description: localize('picodeSetDimUnfocusedDesc', "Keeps your attention on the one you're working in.") });

		page.group(localize('picodeSetA11yPointer', "Mouse and movement"));
		if (isNative && isWindows) {
			page.buttonRow({ name: localize('picodeNewPointer', "Mouse pointer size and color"), description: localize('picodeNewPointerDesc', "Change the pointer in Windows settings.") }, localize('picodePrefOpen', "Open"), () => instantiationService.invokeFunction(accessor => accessor.get(INativeHostService).openExternal('ms-settings:easeofaccess-mousepointer')));
		}
		page.switchRow({ key: 'editor.mouseWheelZoom', name: localize('picodeSetWheelZoom', "Zoom with Ctrl and the mouse wheel"), description: localize('picodeSetWheelZoomDesc', "Make the text bigger or smaller as you scroll.") });
		page.switchRow({ key: 'editor.smoothScrolling', name: localize('picodeSetSmoothScroll', "Smooth scrolling"), description: localize('picodeSetSmoothScrollDesc', "Glide instead of jumping when you scroll the editor.") });
		page.selectRow<number>({
			key: 'workbench.hover.delay',
			name: localize('picodeSetHoverDelay', "Show tips after"),
			description: localize('picodeSetHoverDelayDesc', "How long to wait before a tip appears under the pointer."),
			choices: [300, 500, 1000, 1500, 2000].map(ms => ({ value: ms, label: localize('picodeSetMilliseconds', "{0} s", (ms / 1000).toLocaleString()) })),
		});
		page.numberRow({ key: 'workbench.tree.indent', name: localize('picodeSetTreeIndent', "List indentation"), description: localize('picodeSetTreeIndentDesc', "More space makes nested files easier to follow."), min: 4, max: 40 });
	},
});

/** Arrow keys read better as arrows. */
const KEY_SYMBOLS: Record<string, string> = { UpArrow: '↑', DownArrow: '↓', LeftArrow: '←', RightArrow: '→' };

interface IShortcut {
	readonly title: string;
	readonly category: string | undefined;
	readonly keys: string;
}

/** Every command with a name and a shortcut, once each, sorted by name. Internal commands have no name and stay out. */
function listShortcuts(keybindingService: IKeybindingService): IShortcut[] {
	const seen = new Set<string>();
	const result: IShortcut[] = [];
	for (const item of keybindingService.getKeybindings()) {
		const command = item.command;
		const keys = item.resolvedKeybinding?.getLabel();
		if (!command || command.startsWith('-') || !keys || seen.has(command)) {
			continue;
		}
		const action = MenuRegistry.getCommand(command);
		const title = action ? (typeof action.title === 'string' ? action.title : action.title.value) : undefined;
		if (!title) {
			continue;
		}
		seen.add(command);
		const category = action?.category ? (typeof action.category === 'string' ? action.category : action.category.value) : undefined;
		result.push({ title, category, keys });
	}
	// Sorted by what the row shows first: the category, then the name.
	return result.sort((a, b) => `${a.category ?? ''} ${a.title}`.localeCompare(`${b.category ?? ''} ${b.title}`));
}

// ---- Gentle AI --------------------------------------------------------------------------

/** Gentle's own preferences as the connector reads them from the profile (`gentle-settings.ts`). */
interface IGentleSettings {
	readonly persona: 'gentleman' | 'neutral';
	readonly permissions: 'normal' | 'auto' | 'yolo' | 'super-yolo';
	readonly permissionsBroken: boolean;
	readonly background: boolean;
}

/** What the connector answers about the review switch (`review-mode.ts`). */
interface IReviewModeState {
	readonly available: boolean;
	readonly everywhere: boolean;
	readonly project?: { readonly name: string; readonly on: boolean };
}

/** The agent profile the chat uses, as far as this card needs it: the reviewers' models. */
interface IReviewProfiles {
	readonly profiles: readonly { readonly name: string; readonly routes: Readonly<Record<string, { readonly model?: string }>> }[];
	readonly resolved?: { readonly name?: string };
}

/** The four reviewers, in the order Gentle runs them, with the words and icons people read. */
const REVIEWERS: readonly { readonly agent: string; readonly icon: ThemeIcon; readonly tone: string; readonly label: () => string }[] = [
	{ agent: 'review-risk', icon: Codicon.lock, tone: 'risk', label: () => localize('picodeReviewRisk', "Security") },
	{ agent: 'review-resilience', icon: Codicon.zap, tone: 'resilience', label: () => localize('picodeReviewResilience', "When things fail") },
	{ agent: 'review-reliability', icon: Codicon.beaker, tone: 'reliability', label: () => localize('picodeReviewReliability', "Tests") },
	{ agent: 'review-readability', icon: Codicon.book, tone: 'readability', label: () => localize('picodeReviewReadability', "Readability") },
];

/**
 * Settings › Gentle AI › Code review: one switch for every project, the open project as an
 * exception (Gentle lets a project turn reviews off, never force them on), and the four reviewers
 * with their models, since a reviewer without one stops the review from starting.
 */
function buildReviewCard(page: PicodeSettingsPage, commandService: ICommandService): void {
	const card = page.block('picode-review-card');
	card.dataset.picodeSettingRow = 'review code rdd project reviewers models';
	const head = DOM.append(card, DOM.$('.picode-review-head'));
	DOM.append(head, DOM.$('.picode-review-mark')).appendChild(renderIcon(Codicon.shield));
	const text = DOM.append(head, DOM.$('.picode-review-text'));
	DOM.append(text, DOM.$('.picode-set-row-name')).textContent = localize('picodeGentleCodeReview', "Code review");
	DOM.append(text, DOM.$('.picode-set-row-desc')).textContent = localize('picodeReviewDesc', "Before PiCode calls an important change done, a second agent checks it and shows you what it finds.");
	const main = DOM.append(head, DOM.$('input.picode-set-switch')) as HTMLInputElement;
	main.type = 'checkbox';
	main.setAttribute('role', 'switch');
	main.setAttribute('aria-label', localize('picodeGentleCodeReview', "Code review"));

	const body = DOM.append(card, DOM.$('.picode-review-body'));
	const project = DOM.append(body, DOM.$('.picode-review-line'));
	project.appendChild(renderIcon(Codicon.folder));
	const projectText = DOM.append(project, DOM.$('.picode-review-line-text'));
	const projectName = DOM.append(projectText, DOM.$('.picode-review-line-name'));
	const projectNote = DOM.append(projectText, DOM.$('.picode-set-row-desc'));
	const here = DOM.append(project, DOM.$('input.picode-set-switch')) as HTMLInputElement;
	here.type = 'checkbox';
	here.setAttribute('role', 'switch');
	here.setAttribute('aria-label', localize('picodeReviewHereLabel', "Code review in this project"));

	const reviewers = DOM.append(body, DOM.$('.picode-review-reviewers'));
	const reviewersHead = DOM.append(reviewers, DOM.$('.picode-review-reviewers-head'));
	DOM.append(reviewersHead, DOM.$('span')).textContent = localize('picodeReviewReviewers', "Reviewers");
	page.button(reviewersHead, localize('picodeReviewChooseModels', "Choose models"), async () => {
		await commandService.executeCommand('picode.providersModels.open', 'agents');
	}, { icon: Codicon.settingsGear });
	const grid = DOM.append(reviewers, DOM.$('.picode-review-grid'));
	const lens = REVIEWERS.map(reviewer => {
		const item = DOM.append(grid, DOM.$(`.picode-review-lens.${reviewer.tone}`));
		DOM.append(item, DOM.$('.picode-review-lens-icon')).appendChild(renderIcon(reviewer.icon));
		const words = DOM.append(item, DOM.$('.picode-review-lens-text'));
		DOM.append(words, DOM.$('.picode-review-lens-name')).textContent = reviewer.label();
		return { item, model: DOM.append(words, DOM.$('.picode-review-lens-model')) };
	});

	let state: IReviewModeState = { available: true, everywhere: false };
	const paint = () => {
		card.classList.toggle('unavailable', !state.available);
		main.checked = state.everywhere;
		main.disabled = !state.available;
		body.classList.toggle('off', !state.everywhere);
		project.style.display = state.project ? '' : 'none';
		if (state.project) {
			projectName.textContent = localize('picodeReviewHere', "In this project · {0}", state.project.name);
			here.checked = state.everywhere && state.project.on;
			here.disabled = !state.everywhere;
			projectNote.textContent = !state.everywhere
				? localize('picodeReviewHereOff', "Turn on code review to choose here")
				: state.project.on
					? localize('picodeReviewHereFollows', "Follows your choice for all projects")
					: localize('picodeReviewHereException', "Off here, on in your other projects");
		}
	};
	const apply = async (change: { scope: 'everywhere' | 'project'; on: boolean }) => {
		try {
			state = await commandService.executeCommand<IReviewModeState>('picode.review.setMode', change) ?? state;
		} catch {
			// Not changed: the switches go back to what is really stored.
		}
		paint();
	};
	page.register(DOM.addDisposableListener(main, DOM.EventType.CHANGE, () => void apply({ scope: 'everywhere', on: main.checked })));
	page.register(DOM.addDisposableListener(here, DOM.EventType.CHANGE, () => void apply({ scope: 'project', on: here.checked })));
	paint();
	void commandService.executeCommand<IReviewModeState>('picode.review.mode').then(read => {
		if (read) {
			state = read;
			paint();
		}
	}, () => { /* the connector is not running (AI off) */ });
	void commandService.executeCommand<IReviewProfiles>('picode.agentProfiles.state').then(view => {
		const profile = view?.profiles.find(candidate => candidate.name === view.resolved?.name) ?? view?.profiles[0];
		REVIEWERS.forEach((reviewer, index) => {
			const model = profile?.routes[reviewer.agent]?.model;
			lens[index].item.classList.toggle('unset', !model);
			lens[index].model.textContent = model ? model.slice(model.lastIndexOf('/') + 1) : localize('picodeReviewNoModel', "No model yet");
		});
	}, () => { /* no profiles to read: the names stay without models */ });
}

registerPage({
	id: AICustomizationManagementSection.Gentle,
	label: localize('picodeGentlePage', "Gentle AI"),
	icon: Codicon.sparkle,
	description: localize('picodeGentlePageDesc', "How your agents talk to you, what they may do on their own, and the work they can leave running."),
	keywords: ['gentle', 'persona', 'gentleman', 'neutral', 'permissions', 'yolo', 'background', 'jobs', 'subagents', 'review'],
	build: (page, { commandService, configurationService }) => {
		let state: IGentleSettings = { persona: 'gentleman', permissions: 'normal', permissionsBroken: false, background: true };
		const repaint: Array<() => void> = [];
		// Each change is written by the connector into PiCode's own profile, where Gentle reads it.
		const save = async (key: 'persona' | 'permissions' | 'background', value: string, saved: HTMLElement) => {
			try {
				state = await commandService.executeCommand<IGentleSettings>('picode.gentle.setSetting', { key, value }) ?? state;
				page.markSaved(saved);
			} catch {
				// Not saved: the control goes back to what is really stored.
			}
			repaint.forEach(paint => paint());
		};
		repaint.push(page.customSegmentedRow<IGentleSettings['persona']>(
			{ name: localize('picodeGentlePersona', "How it talks"), description: localize('picodeGentlePersonaDesc', "Gentleman is direct and explains the why behind each step. Neutral keeps it plain and professional."), keywords: 'persona gentleman neutral voice tone' },
			[
				{ value: 'gentleman', label: localize('picodeGentlePersonaGentleman', "Gentleman") },
				{ value: 'neutral', label: localize('picodeGentlePersonaNeutral', "Neutral") },
			],
			() => state.persona,
			(value, saved) => void save('persona', value, saved),
			[],
		));
		repaint.push(page.customSegmentedRow<IGentleSettings['permissions']>(
			{ name: localize('picodeGentlePermissions', "Permissions for new chats"), description: localize('picodeGentlePermissionsDesc', "Normal works in your project without asking at every step, and asks before writing outside it or taking delicate steps, like uploading your code or losing data. Auto has a second AI check each step, which costs a little more. YOLO does the everyday work, uploading included, and only asks before something destructive. Super YOLO never asks, not even before deleting; only your private files, like keys and passwords, stay closed to it."), keywords: 'permissions mode normal auto yolo super ask' },
			[
				{ value: 'normal', label: localize('picodeGentlePermNormal', "Normal") },
				{ value: 'auto', label: localize('picodeGentlePermAuto', "Auto") },
				{ value: 'yolo', label: localize('picodeGentlePermYolo', "YOLO") },
				{ value: 'super-yolo', label: localize('picodeGentlePermSuperYolo', "Super YOLO") },
			],
			() => state.permissions,
			(value, saved) => void save('permissions', value, saved),
			[],
		));
		// The control just built, so a broken permissions file can lock its options.
		const permissionsRow = [...page.element.querySelectorAll<HTMLElement>('.picode-set-segmented')].pop() ?? page.element;
		repaint.push(page.customSwitchRow(
			{ name: localize('picodeGentleBackground', "Background work"), description: localize('picodeGentleBackgroundDesc', "Let your agents keep long jobs running while you keep chatting. You'll find them in Tasks."), keywords: 'background jobs subagents tasks' },
			() => state.background,
			(on, saved) => void save('background', on ? 'on' : 'off', saved),
			[],
		));
		buildReviewCard(page, commandService);
		void commandService.executeCommand<IGentleSettings>('picode.gentle.settings').then(read => {
			if (read) {
				state = read;
				repaint.forEach(paint => paint());
				if (read.permissionsBroken) {
					// The saved permissions could not be read: replacing them is a person's call, not ours.
					for (const value of ['normal', 'auto', 'yolo', 'super-yolo']) {
						page.lockChoice(permissionsRow, value, localize('picodeGentlePermissionsBroken', "Your saved permissions couldn't be read. Delete the file and try again."));
					}
				}
			}
		}, () => { /* the connector is not running (AI off): the defaults stay on show */ });
	},
});

// ---- Keyboard ---------------------------------------------------------------------------

registerPage({
	id: AICustomizationManagementSection.Keyboard,
	label: localize('picodePrefKeyboard', "Keyboard"),
	icon: Codicon.keyboard,
	description: localize('picodePrefKeyboardDesc', "Shortcuts for every command."),
	keywords: ['shortcut', 'keybinding', 'keys'],
	build: (page, { commandService, instantiationService }) => {
		page.buttonRow(
			{ name: localize('picodeSetShortcutsChange', "Change a shortcut"), description: localize('picodeSetShortcutsChangeDesc', "Pick any command and give it the keys you like.") },
			localize('picodeSetShortcutsEdit', "Edit shortcuts"),
			() => commandService.executeCommand('workbench.action.openGlobalKeybindings'),
		);

		page.group(localize('picodeSetShortcutsList', "Your shortcuts"));
		const shortcuts = instantiationService.invokeFunction(accessor => listShortcuts(accessor.get(IKeybindingService)));
		const box = page.block('picode-set-keys');
		const search = DOM.append(box, DOM.$<HTMLInputElement>('input.picode-set-input.picode-set-keys-search'));
		search.type = 'search';
		search.placeholder = localize('picodeSetShortcutsSearch', "Search by command or keys");
		search.setAttribute('aria-label', search.placeholder);
		const list = DOM.append(box, DOM.$('.picode-set-keys-list'));
		const paint = () => {
			DOM.clearNode(list);
			const query = search.value.trim().toLowerCase();
			const shown = query ? shortcuts.filter(s => s.title.toLowerCase().includes(query) || s.keys.toLowerCase().includes(query)) : shortcuts;
			if (!shown.length) {
				DOM.append(list, DOM.$('.picode-set-keys-empty')).textContent = localize('picodeSetShortcutsNone', "No shortcut matches that. Try another word.");
				return;
			}
			for (const shortcut of shown) {
				const item = DOM.append(list, DOM.$('.picode-set-keys-item'));
				const name = DOM.append(item, DOM.$('.picode-set-keys-name'));
				if (shortcut.category) {
					DOM.append(name, DOM.$('span.picode-set-keys-category')).textContent = shortcut.category;
				}
				DOM.append(name, DOM.$('span')).textContent = shortcut.title;
				const keys = DOM.append(item, DOM.$('.picode-set-keys-chord'));
				shortcut.keys.split(' ').forEach((chord, i) => {
					if (i > 0) {
						DOM.append(keys, DOM.$('span.picode-set-keys-then')).textContent = localize('picodeSetShortcutsThen', "then");
					}
					for (const key of chord.split('+').filter(Boolean)) {
						DOM.append(keys, DOM.$('kbd')).textContent = KEY_SYMBOLS[key] ?? key;
					}
				});
			}
		};
		search.addEventListener('input', paint);
		paint();
	},
});
