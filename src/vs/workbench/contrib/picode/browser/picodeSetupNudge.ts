/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * "Let's get the chat ready": a card over the chat when it has no provider or no model.
 *
 * Whoever skips the setup lands in an editor whose chat cannot answer yet. Instead of a stock
 * notification, the chat itself says so — that the setup was skipped, when it was — and walks
 * through the two things it needs: a provider and a model. Each step ticks itself the moment it is
 * done, wherever it was done from, and the card says it is ready and goes.
 */

import './media/picodeSetupNudge.css';
import { $, addDisposableListener, append, getWindow } from '../../../../base/browser/dom.js';
import { renderIcon } from '../../../../base/browser/ui/iconLabel/iconLabels.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { Disposable, DisposableMap, DisposableStore, toDisposable } from '../../../../base/common/lifecycle.js';
import { dirname, joinPath } from '../../../../base/common/resources.js';
import { localize } from '../../../../nls.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { IEnvironmentService } from '../../../../platform/environment/common/environment.js';
import { IFileService } from '../../../../platform/files/common/files.js';
import { IStorageService, StorageScope, StorageTarget } from '../../../../platform/storage/common/storage.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { IChatWidget, IChatWidgetService } from '../../chat/browser/chat.js';
import { ChatAgentLocation } from '../../chat/common/constants.js';
import { ILanguageModelsService } from '../../chat/common/languageModels.js';
import { nudgeState, NudgeState } from './picodeSetupNudgeData.js';

const DISMISSED_KEY = 'picode.setupNudge.dismissed';
const PROVIDERS_COMMAND = 'picode.providersModels.open';

class PicodeSetupNudgeContribution extends Disposable implements IWorkbenchContribution {

	static readonly ID = 'workbench.contrib.picodeSetupNudge';

	private readonly cards = this._register(new DisposableMap<IChatWidget, DisposableStore>());
	private state: NudgeState = 'ready';
	private skipped = false;
	/** Whether the card was ever shown in this window: only then does "ready" deserve a goodbye. */
	private shown = false;
	private celebrating = false;

	constructor(
		@IChatWidgetService private readonly chatWidgetService: IChatWidgetService,
		@ICommandService private readonly commandService: ICommandService,
		@IConfigurationService private readonly configurationService: IConfigurationService,
		@ILanguageModelsService private readonly languageModelsService: ILanguageModelsService,
		@IStorageService private readonly storageService: IStorageService,
		@IFileService private readonly fileService: IFileService,
		@IEnvironmentService private readonly environmentService: IEnvironmentService,
	) {
		super();
		this._register(this.chatWidgetService.onDidAddWidget(() => this.paintAll()));
		this._register(this.chatWidgetService.onDidRemoveWidget(widget => this.cards.deleteAndDispose(widget)));
		this._register(this.configurationService.onDidChangeConfiguration(event => {
			if (event.affectsConfiguration('chat.defaultModel')) {
				void this.refresh();
			}
		}));
		this._register(this.languageModelsService.onDidChangeLanguageModels(() => void this.refresh()));
		void this.readSkipped().then(skipped => {
			this.skipped = skipped;
			return this.refresh();
		});
	}

	/** Whether the setup was left with Skip: the flag the setup writes beside the user data. */
	private async readSkipped(): Promise<boolean> {
		const userData = dirname(this.environmentService.userRoamingDataHome);
		// Installed: next to the user data. Portable: in the data folder, one level up.
		for (const folder of [userData, dirname(userData)]) {
			try {
				const content = await this.fileService.readFile(joinPath(folder, 'onboarding.json'));
				const flag: unknown = JSON.parse(content.value.toString());
				return typeof flag === 'object' && flag !== null && (flag as { skipped?: unknown }).skipped === true;
			} catch {
				// Not here: try the next place.
			}
		}
		return false;
	}

	private async refresh(): Promise<void> {
		let providers = 0;
		try {
			const status = await this.commandService.executeCommand<{ providers?: readonly unknown[] }>('picode.setup.status');
			providers = Array.isArray(status?.providers) ? status.providers.length : 0;
		} catch {
			// pi is not answering yet: the models the chat already knows still tell.
		}
		const models = this.languageModelsService.getLanguageModelIds().length;
		const model = (this.configurationService.getValue<string>('chat.defaultModel') ?? '').length > 0;
		const next = nudgeState(providers, models, model);
		const wasWaiting = this.state !== 'ready';
		this.state = next;
		if (next === 'ready') {
			// Ready again: the card may come back one day if the chat is left without a provider.
			this.storageService.remove(DISMISSED_KEY, StorageScope.PROFILE);
			if (wasWaiting && this.shown) {
				this.celebrate();
				return;
			}
		}
		this.paintAll();
	}

	private celebrate(): void {
		this.celebrating = true;
		this.paintAll();
		const timer = setTimeout(() => {
			this.celebrating = false;
			this.paintAll();
		}, 2600);
		this._register(toDisposable(() => clearTimeout(timer)));
	}

	private paintAll(): void {
		const dismissed = this.storageService.getBoolean(DISMISSED_KEY, StorageScope.PROFILE, false);
		const visible = this.celebrating || (this.state !== 'ready' && !dismissed);
		for (const widget of this.chatWidgetService.getWidgetsByLocations(ChatAgentLocation.Chat)) {
			if (!visible) {
				this.cards.deleteAndDispose(widget);
				continue;
			}
			this.paint(widget);
		}
	}

	private paint(widget: IChatWidget): void {
		this.cards.deleteAndDispose(widget);
		const store = new DisposableStore();
		this.cards.set(widget, store);
		this.shown = true;

		const host = widget.domNode;
		if (getWindow(host).getComputedStyle(host).position === 'static') {
			host.style.position = 'relative';
		}
		const card = append(host, $('.picode-setup-nudge'));
		card.setAttribute('role', 'region');
		card.setAttribute('aria-label', localize('picodeNudge.aria', "Get the chat ready"));
		store.add(toDisposable(() => card.remove()));

		// It floats just above the box you type in, and follows it as it grows.
		const place = () => { card.style.bottom = `${widget.inputPart.element.offsetHeight + 10}px`; };
		place();
		const observer = new ResizeObserver(place);
		observer.observe(widget.inputPart.element);
		store.add(toDisposable(() => observer.disconnect()));

		if (this.celebrating) {
			card.classList.add('ready');
			const head = append(card, $('.picode-setup-nudge-head'));
			append(head, $('.picode-setup-nudge-mark')).appendChild(renderIcon(Codicon.check));
			const text = append(head, $('.picode-setup-nudge-text'));
			append(text, $('h3')).textContent = localize('picodeNudge.readyTitle', "All set!");
			append(text, $('p')).textContent = localize('picodeNudge.readyLead', "PiCode is ready. Say hello whenever you like.");
			return;
		}

		const head = append(card, $('.picode-setup-nudge-head'));
		append(head, $('.picode-setup-nudge-mark')).appendChild(renderIcon(Codicon.sparkle));
		const text = append(head, $('.picode-setup-nudge-text'));
		append(text, $('h3')).textContent = this.skipped
			? localize('picodeNudge.skippedTitle', "You skipped this part of the setup")
			: localize('picodeNudge.title', "Let's get the chat ready");
		append(text, $('p')).textContent = localize('picodeNudge.lead', "To chat with PiCode you need two things: a provider, the service that runs the AI, and a model to talk to. It only takes a minute.");
		const close = append(head, $('button.picode-setup-nudge-close')) as HTMLButtonElement;
		close.type = 'button';
		close.title = localize('picodeNudge.notNow', "Not now");
		close.setAttribute('aria-label', close.title);
		close.appendChild(renderIcon(Codicon.close));
		store.add(addDisposableListener(close, 'click', () => {
			this.storageService.store(DISMISSED_KEY, true, StorageScope.PROFILE, StorageTarget.USER);
			this.paintAll();
		}));

		const steps = append(card, $('ol.picode-setup-nudge-steps'));
		const providerDone = this.state !== 'needs-provider';
		const step = (index: number, done: boolean, current: boolean, title: string, hint: string, action: string, run: () => void) => {
			const item = append(steps, $('li.picode-setup-nudge-step'));
			item.classList.toggle('done', done);
			item.classList.toggle('current', current);
			const badge = append(item, $('.picode-setup-nudge-badge'));
			if (done) {
				badge.appendChild(renderIcon(Codicon.check));
			} else {
				badge.textContent = String(index);
			}
			const words = append(item, $('.picode-setup-nudge-words'));
			append(words, $('strong')).textContent = title;
			append(words, $('span')).textContent = done ? localize('picodeNudge.done', "Done") : hint;
			if (!done) {
				const button = append(item, $('button.picode-setup-nudge-action')) as HTMLButtonElement;
				button.type = 'button';
				button.textContent = action;
				button.disabled = !current;
				store.add(addDisposableListener(button, 'click', run));
			}
		};
		step(1, providerDone, !providerDone,
			localize('picodeNudge.providerTitle', "Connect a provider"),
			localize('picodeNudge.providerHint', "Sign in with your ChatGPT or Claude plan, or add a key."),
			localize('picodeNudge.providerAction', "Connect"),
			() => void this.commandService.executeCommand(PROVIDERS_COMMAND, 'providers'));
		step(2, false, providerDone,
			localize('picodeNudge.modelTitle', "Choose a model"),
			localize('picodeNudge.modelHint', "Pick the one PiCode will talk with. You can change it any time."),
			localize('picodeNudge.modelAction', "Choose"),
			() => void this.commandService.executeCommand(PROVIDERS_COMMAND, 'models'));

		const foot = append(card, $('.picode-setup-nudge-foot'));
		const again = append(foot, $('button.picode-setup-nudge-link')) as HTMLButtonElement;
		again.type = 'button';
		again.textContent = localize('picodeNudge.setupAgain', "Or run the setup again");
		store.add(addDisposableListener(again, 'click', () => void this.commandService.executeCommand('picode.setup.reopen')));
	}
}

registerWorkbenchContribution2(PicodeSetupNudgeContribution.ID, PicodeSetupNudgeContribution, WorkbenchPhase.AfterRestored);
