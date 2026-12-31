/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as DOM from '../../../../../base/browser/dom.js';
import { renderIcon } from '../../../../../base/browser/ui/iconLabel/iconLabels.js';
import { Codicon } from '../../../../../base/common/codicons.js';
import { isNative, isWindows, language } from '../../../../../base/common/platform.js';
import { ThemeIcon } from '../../../../../base/common/themables.js';
import { localize } from '../../../../../nls.js';
import { MenuRegistry } from '../../../../../platform/actions/common/actions.js';
import { ICommandService } from '../../../../../platform/commands/common/commands.js';
import { ConfigurationTarget, IConfigurationService } from '../../../../../platform/configuration/common/configuration.js';
import { INativeHostService } from '../../../../../platform/native/common/native.js';
import { IKeybindingService } from '../../../../../platform/keybinding/common/keybinding.js';
import { ColorScheme } from '../../../../../platform/theme/common/theme.js';
import { KEEP_RUNNING_SETTING, QUICK_ENTRY_DEFAULT_SHORTCUT, QUICK_ENTRY_SETTING, QUICK_ENTRY_SHORTCUT_SETTING, QuickEntryStatus, shortcutFromKeys, shortcutLabel, START_WITH_WINDOWS_SETTING } from '../../../../../platform/window/common/picodeQuickEntry.js';
import { AICustomizationManagementSection } from '../../../chat/common/aiCustomizationWorkspaceService.js';
import { PICODE_PLAYFUL_ANIMATIONS_SETTING } from '../picodePlayfulMotion.js';
import { QUICK_ENTRY_STATUS_COMMAND } from '../../common/picodeQuickEntryCommands.js';
import { registerPage } from './picodeSettingsPageSpec.js';
import { PicodeSettingsPage } from './picodeSettingsRows.js';

/** What the connector's status reading says about versions; the rest is unused here. */
interface IAgentStatus {
	readonly runtime?: string;
	readonly piVersion?: string;
	readonly updates?: {
		readonly checkedAt?: number;
		readonly targets?: readonly { readonly kind?: 'runtime' | 'package' | 'engine'; readonly name: string; readonly installed: string; readonly latest: string }[];
	};
}

const STATUS_DATA_COMMAND = 'picode.setup.status';

/** The name of a display language in that language: "Español", "Deutsch". */
function languageName(locale: string): string {
	try {
		const name = new Intl.DisplayNames([locale], { type: 'language' }).of(locale);
		return name ? name.charAt(0).toLocaleUpperCase(locale) + name.slice(1) : locale;
	} catch {
		return locale;
	}
}

/** The quick entry shortcut: press the button, then the keys. Says so when another program has them. */
function quickEntryShortcutRow(page: PicodeSettingsPage, configurationService: IConfigurationService, commandService: ICommandService): void {
	const control = page.row({ name: localize('picodeQuickEntryShortcut', "Quick entry shortcut"), description: ' ', keywords: 'keys hotkey global' });
	const description = control.parentElement!.querySelector<HTMLElement>('.picode-set-row-desc')!;
	description.setAttribute('role', 'status');
	let recording = false;
	const button = page.button(control, '', () => setRecording(!recording));
	const label = button.querySelector('span')!;
	let chosen: string | undefined;
	const shortcut = () => chosen ?? (configurationService.getValue<string>(QUICK_ENTRY_SHORTCUT_SETTING) || QUICK_ENTRY_DEFAULT_SHORTCUT);

	const say = (text: string, warn = false) => {
		description.textContent = text;
		description.classList.toggle('warn', warn);
	};
	const paint = () => {
		button.disabled = configurationService.getValue(QUICK_ENTRY_SETTING) !== true;
		label.textContent = recording ? localize('picodeQuickEntryPress', "Press the keys…") : shortcutLabel(shortcut());
	};
	let asked = 0;
	const check = async () => {
		const ask = ++asked;
		const status = await commandService.executeCommand<QuickEntryStatus>(QUICK_ENTRY_STATUS_COMMAND);
		if (ask === asked && !recording) {
			say(status === 'taken'
				? localize('picodeQuickEntryTaken', "Another program already uses these keys. Choose different ones.")
				: localize('picodeQuickEntryChange', "Click the keys to change them."), status === 'taken');
		}
	};
	const setRecording = (value: boolean) => {
		recording = value;
		paint();
		if (value) {
			say(localize('picodeQuickEntryRecord', "Use Ctrl, Alt or the Windows key with another key. Escape cancels."));
		} else {
			void check();
		}
	};
	page.register(DOM.addDisposableListener(button, DOM.EventType.BLUR, () => {
		if (recording) {
			setRecording(false);
		}
	}));
	page.register(DOM.addDisposableListener(button, DOM.EventType.KEY_DOWN, async e => {
		if (!recording) {
			return;
		}
		e.preventDefault();
		e.stopPropagation();
		if (e.key === 'Escape') {
			setRecording(false);
			return;
		}
		const keys = shortcutFromKeys(e);
		if (keys) {
			// The new keys show at once: saving can take a moment.
			chosen = keys;
			recording = false;
			paint();
			try {
				await configurationService.updateValue(QUICK_ENTRY_SHORTCUT_SETTING, keys, ConfigurationTarget.USER);
			} finally {
				chosen = undefined;
				paint();
				void check();
			}
		}
	}));
	page.onSettingChange(QUICK_ENTRY_SETTING, () => { paint(); void check(); });
	page.onSettingChange(QUICK_ENTRY_SHORTCUT_SETTING, paint);
	paint();
	void check();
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

		if (isNative && isWindows) {
			page.group(localize('picodeAtHand', "Always at hand"));
			page.switchRow({ key: KEEP_RUNNING_SETTING, name: localize('picodeKeepRunning', "Keep running in the background"), description: localize('picodeKeepRunningDesc', "When you close the window, PiCode stays next to the clock and your chats and scheduled messages carry on. Right-click its icon to quit."), keywords: 'tray close minimize clock' });
			page.switchRow({ key: START_WITH_WINDOWS_SETTING, name: localize('picodeStartWithWindows', "Start with Windows"), description: localize('picodeStartWithWindowsDesc', "Opens PiCode when you sign in. If it keeps running in the background, it waits next to the clock without opening a window."), keywords: 'startup login autostart' });
			page.switchRow({ key: QUICK_ENTRY_SETTING, name: localize('picodeQuickEntry', "Quick entry"), description: localize('picodeQuickEntryDesc', "A shortcut opens a small box over any program to write to PiCode. It works while PiCode is running."), keywords: 'shortcut hotkey global' });
			quickEntryShortcutRow(page, configurationService, commandService);
		}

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
