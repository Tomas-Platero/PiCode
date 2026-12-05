/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Settings › Agent › Instructions: the text the owner writes once and every chat keeps in mind
 * (pi's `APPEND_SYSTEM.md` in PiCode's profile; docs/INSTRUCCIONES.md). The connector reads and
 * saves it (`instructions-ui.ts`); a save restarts the chat's session, so the next message has it.
 */

import '../media/picodeInstructionsPage.css';
import * as DOM from '../../../../../base/browser/dom.js';
import { renderIcon } from '../../../../../base/browser/ui/iconLabel/iconLabels.js';
import { RunOnceScheduler } from '../../../../../base/common/async.js';
import { Codicon } from '../../../../../base/common/codicons.js';
import { localize, localize2 } from '../../../../../nls.js';
import { Action2, registerAction2 } from '../../../../../platform/actions/common/actions.js';
import { ICommandService } from '../../../../../platform/commands/common/commands.js';
import { ServicesAccessor } from '../../../../../platform/instantiation/common/instantiation.js';
import { aiCustomizationManagementSectionRegistry } from '../../../chat/browser/aiCustomization/aiCustomizationManagementSectionRegistry.js';
import { AICustomizationManagementSection } from '../../../chat/common/aiCustomizationWorkspaceService.js';
import { instructionTokens, IPicodeInstructionsState, withSuggestion } from '../picodeInstructionsData.js';
import { skeletonRow } from '../picodeSkeleton.js';
import { PicodeSettingsPage } from './picodeSettingsRows.js';

const $ = DOM.$;

const STATE_COMMAND = 'picode.instructions.state';
const SET_COMMAND = 'picode.instructions.set';
const OPEN_FILE_COMMAND = 'picode.instructions.openFile';
const EDIT_PROJECT_COMMAND = 'picode.instructions.editProject';

/** Opens Settings on this page: the chat's `/instructions`, the palette and the chat's empty-state chip. */
export const OPEN_INSTRUCTIONS_COMMAND = 'picode.instructions.open';

/** Past this many tokens the counter turns amber: every message carries the whole text. */
const LONG_TOKENS = 1500;

registerAction2(class PicodeOpenInstructionsAction extends Action2 {
	constructor() {
		super({
			id: OPEN_INSTRUCTIONS_COMMAND,
			title: localize2('picodeInstructionsOpenCommand', "Edit Your Instructions"),
			category: localize2('picode.category', "PiCode"),
			icon: Codicon.note,
			f1: true,
		});
	}

	run(accessor: ServicesAccessor): Promise<unknown> {
		return accessor.get(ICommandService).executeCommand('aiCustomization.openManagementEditor', AICustomizationManagementSection.PersonalInstructions);
	}
});

aiCustomizationManagementSectionRegistry.register({
	id: AICustomizationManagementSection.PersonalInstructions,
	label: localize('picodeInstructionsLabel', "Instructions"),
	icon: Codicon.note,
	description: localize('picodeInstructionsDesc', "Tell PiCode how you like to work. It keeps this in mind in every chat."),
	keywords: ['instructions', 'custom instructions', 'your instructions', 'system prompt', 'rules', 'preferences', 'personalize', 'append_system', 'agents.md'],
	supportsHarness: () => true,
	create: (instantiationService, container) => instantiationService.invokeFunction(accessor => {
		const commandService = accessor.get(ICommandService);
		const page = instantiationService.createInstance(PicodeSettingsPage, container,
			localize('picodeInstructionsTitle', "Your instructions"),
			localize('picodeInstructionsLead', "Tell PiCode how you like to work. It keeps this in mind in every chat, from your next message on."));

		const editor = page.block('picode-instr-editor');
		const textarea = DOM.append(editor, $('textarea.picode-instr-text')) as HTMLTextAreaElement;
		textarea.rows = 8;
		textarea.spellcheck = true;
		textarea.setAttribute('aria-label', localize('picodeInstructionsTitle', "Your instructions"));
		textarea.placeholder = localize('picodeInstructionsPlaceholder', "For example:\nReply in Spanish.\nExplain things simply.\nAsk before deleting files.");

		const footer = DOM.append(editor, $('.picode-instr-footer'));
		const chips = DOM.append(footer, $('.picode-instr-chips'));
		const meta = DOM.append(footer, $('.picode-instr-meta'));
		const saved = DOM.append(meta, $('span.picode-set-saved'));
		saved.appendChild(renderIcon(Codicon.check));
		saved.setAttribute('aria-hidden', 'true');
		const counter = DOM.append(meta, $('span.picode-instr-count'));

		const readOnly = page.block('picode-instr-readonly');
		readOnly.appendChild(renderIcon(Codicon.info));
		DOM.append(readOnly, $('span')).textContent = localize('picodeInstructionsReadOnly', "The agent installed on your computer is answering, so its own instructions apply. Switch back to the built-in agent to edit yours here.");
		readOnly.hidden = true;

		const suggestions: readonly string[] = [
			localize('picodeInstructionsChipLanguage', "Reply in the language I write in."),
			localize('picodeInstructionsChipShort', "Keep answers short."),
			localize('picodeInstructionsChipSimple', "Explain things simply, without jargon."),
			localize('picodeInstructionsChipAsk', "Ask before deleting files."),
		];
		const chipLabels: readonly string[] = [
			localize('picodeInstructionsChipLanguageLabel', "Reply in my language"),
			localize('picodeInstructionsChipShortLabel', "Keep answers short"),
			localize('picodeInstructionsChipSimpleLabel', "Explain simply"),
			localize('picodeInstructionsChipAskLabel', "Ask before deleting"),
		];

		let lastSaved = '';
		const chipButtons: HTMLElement[] = [];
		const paintChips = () => suggestions.forEach((line, index) => {
			const chip = chipButtons[index];
			if (chip) {
				chip.hidden = withSuggestion(textarea.value, line) === textarea.value;
			}
		});
		const paintCounter = () => {
			paintChips();
			const tokens = instructionTokens(textarea.value);
			counter.classList.toggle('long', tokens > LONG_TOKENS);
			counter.textContent = tokens === 0
				? localize('picodeInstructionsEmpty', "Nothing yet")
				: tokens > LONG_TOKENS
					? localize('picodeInstructionsLong', "~{0} tokens · that's long, and every message carries it", tokens)
					: localize('picodeInstructionsTokens', "~{0} tokens · sent with every message", tokens);
		};
		const save = async () => {
			const text = textarea.value;
			if (text === lastSaved || textarea.disabled) {
				return;
			}
			lastSaved = text;
			await commandService.executeCommand(SET_COMMAND, text);
			page.markSaved(saved);
		};
		const saver = new RunOnceScheduler(() => void save(), 700);
		page.register(saver);
		page.register(DOM.addDisposableListener(textarea, DOM.EventType.INPUT, () => {
			paintCounter();
			saver.schedule();
		}));
		page.register(DOM.addDisposableListener(textarea, DOM.EventType.BLUR, () => {
			saver.cancel();
			void save();
		}));

		suggestions.forEach((line, index) => {
			const chip = DOM.append(chips, $('button.picode-instr-chip', { type: 'button' }));
			chipButtons.push(chip);
			chip.appendChild(renderIcon(Codicon.add));
			DOM.append(chip, $('span')).textContent = chipLabels[index];
			chip.title = line;
			page.register(DOM.addDisposableListener(chip, DOM.EventType.CLICK, () => {
				textarea.value = withSuggestion(textarea.value, line);
				paintCounter();
				saver.cancel();
				void save();
			}));
		});

		// This project: its own instructions live in AGENTS.md, which pi adds to the owner's.
		page.group(localize('picodeInstructionsProjectGroup', "This project"));
		const projectRow = page.block('picode-instr-project');
		// Its shape while the connector answers, never an empty box (DISENO.md, rule 8).
		skeletonRow(projectRow, 'two-lines');

		page.group(localize('picodeInstructionsMoreGroup', "More"));
		page.switchRow({
			key: 'picode.chat.suggestInstructions',
			name: localize('picodeSuggestInstructionsSetting', "Suggest saving preferences"),
			description: localize('picodeSuggestInstructionsDesc', "When you tell PiCode how you like things done from now on, it offers to save that to your instructions. Nothing is saved unless you say so."),
			icon: Codicon.lightbulb,
		});
		const openFile = page.buttonRow({
			name: localize('picodeInstructionsOpenFile', "Edit as a file"),
			description: localize('picodeInstructionsOpenFileDesc', "Open your instructions in the editor, if you prefer to write them there."),
			icon: Codicon.goToFile,
		}, localize('picodeInstructionsOpenFileButton', "Open as file"), () => commandService.executeCommand(OPEN_FILE_COMMAND));
		page.block('picode-instr-note').textContent = localize('picodeInstructionsMemoryNote', "Memory keeps facts PiCode looks up when it needs them. Instructions apply to every chat.");

		const paintProject = (project: IPicodeInstructionsState['project']) => {
			DOM.clearNode(projectRow);
			if (project === undefined) {
				DOM.append(projectRow, $('p.picode-instr-hint')).textContent = localize('picodeInstructionsNoFolder', "Open a folder to give it instructions of its own.");
				return;
			}
			const text = DOM.append(projectRow, $('.picode-instr-project-text'));
			DOM.append(text, $('.picode-instr-project-name')).textContent = project.hasAgentsMd
				? localize('picodeInstructionsProjectHas', "This folder has its own instructions")
				: localize('picodeInstructionsProjectNone', "Rules just for this folder");
			DOM.append(text, $('.picode-instr-project-desc')).textContent = project.hasAgentsMd || project.addsOwn
				? localize('picodeInstructionsProjectHasDesc', "PiCode adds them to yours in every chat here.")
				: localize('picodeInstructionsProjectNoneDesc', "Add rules that only apply here. PiCode adds them to yours.");
			page.button(projectRow, project.hasAgentsMd
				? localize('picodeInstructionsProjectEdit', "Edit project instructions")
				: localize('picodeInstructionsProjectAdd', "Add project instructions"), () => commandService.executeCommand(EDIT_PROJECT_COMMAND), { icon: Codicon.edit });
		};

		const load = async () => {
			const state = await commandService.executeCommand<IPicodeInstructionsState>(STATE_COMMAND);
			if (!state) {
				return;
			}
			// Never overwrite what the owner is typing right now.
			if (DOM.getActiveElement() !== textarea) {
				textarea.value = state.text;
				lastSaved = state.text;
			}
			textarea.disabled = !state.editable;
			chips.hidden = !state.editable;
			readOnly.hidden = state.editable;
			openFile.disabled = !state.editable;
			paintCounter();
			paintProject(state.project);
		};
		paintCounter();
		void load();
		// Edited as a file meanwhile: read again when the window comes back.
		page.register(DOM.addDisposableListener(DOM.getWindow(page.element), DOM.EventType.FOCUS, () => void load()));
		return page;
	}),
});
