/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The "Pull Requests" view of the Changes page (Pro): the open pull requests of the folder's GitHub
 * repository, and each one's checks and comments with "Fix with PiCode". It only reads; fixing
 * writes a request in a new chat and leaves it unsent.
 */

import { $, addDisposableListener, append, clearNode, EventType } from '../../../../base/browser/dom.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { Disposable, DisposableStore } from '../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { URI } from '../../../../base/common/uri.js';
import { localize } from '../../../../nls.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IOpenerService } from '../../../../platform/opener/common/opener.js';
import { IViewsService } from '../../../services/views/common/viewsService.js';
import { IChatWidgetService } from '../../chat/browser/chat.js';
import { IPicodeConnectorService, PicodePullDetail, PicodePullList, PicodePullsState } from './account/issues/picodeConnectorService.js';
import { buildPullFixPrompt, IPicodeFixTarget } from './account/issues/picodeIssuePrompt.js';
import { IPicodePullComment } from './account/issues/picodePulls.js';
import { IPicodeProEntitlement } from './account/picodeProEntitlement.js';
import { openPicodeChatDraft } from './picodeChatDraft.js';
import { buildPicodeMascot } from './picodeMascot.js';

/** How long what was read counts as current: the page redraws often and each read is several calls. */
const FRESH_MS = 60_000;

export class PicodeReviewPulls extends Disposable {
	private repo: string | undefined;
	private list: PicodePullList | undefined;
	private listAt = 0;
	private readonly details = new Map<number, { readonly detail: PicodePullDetail; readonly at: number }>();
	private selected: number | undefined;
	private generation = 0;
	private readonly store = this._register(new DisposableStore());
	private readonly detailStore = this._register(new DisposableStore());

	constructor(
		/** Closes the page before the chat opens, so the chat is not left hidden behind it. */
		private readonly leave: () => Promise<void>,
		private readonly countChanged: () => void,
		@IPicodeConnectorService private readonly connectors: IPicodeConnectorService,
		@IPicodeProEntitlement private readonly entitlement: IPicodeProEntitlement,
		@ICommandService private readonly commandService: ICommandService,
		@IOpenerService private readonly openerService: IOpenerService,
		@IChatWidgetService private readonly chatWidgetService: IChatWidgetService,
		@IViewsService private readonly viewsService: IViewsService,
	) {
		super();
	}

	/** How many are open, once they have been read. */
	get count(): number | undefined {
		return this.list?.state === 'ok' ? this.list.pulls.length : undefined;
	}

	async render(content: HTMLElement, folder: URI): Promise<void> {
		const generation = ++this.generation;
		content.classList.add('pulls');
		this.store.clear();
		this.detailStore.clear();
		clearNode(content);
		if (!this.entitlement.isPro) {
			this.note(content, localize('picode.pulls.pro', "Pull requests come with the Pro plan."), localize('picode.pulls.seePro', "See Pro"), () => this.commandService.executeCommand('picode.account.open', 'overview'));
			return;
		}
		if (!this.connectors.isConnected('github')) {
			this.note(content, localize('picode.pulls.connect', "Connect GitHub to see the pull requests of this project."), localize('picode.pulls.connectButton', "Connect GitHub"), () => this.commandService.executeCommand('picode.account.open', 'connections'));
			return;
		}
		const repo = await this.connectors.githubRepoOf(folder);
		if (generation !== this.generation) {
			return;
		}
		if (repo !== this.repo) {
			this.repo = repo;
			this.list = undefined;
			this.details.clear();
			this.selected = undefined;
		}
		if (!repo) {
			this.note(content, localize('picode.pulls.notGithub', "This project is not on GitHub."));
			return;
		}
		if (!this.list || Date.now() - this.listAt > FRESH_MS) {
			if (!this.list) {
				this.note(content, localize('picode.pulls.loading', "Reading the pull requests…"));
			}
			const list = await this.connectors.listPulls(repo);
			if (generation !== this.generation) {
				return;
			}
			const before = this.count;
			this.list = list;
			this.listAt = Date.now();
			this.store.clear();
			clearNode(content);
			if (before !== this.count) {
				// The side list shows the number; it redraws the page, which comes back here with fresh data.
				this.countChanged();
				return;
			}
		}
		const list = this.list;
		if (list.state !== 'ok') {
			this.problem(content, list.state);
			return;
		}
		if (!list.pulls.length) {
			this.note(content, localize('picode.pulls.none', "No open pull requests."), localize('picode.pulls.refresh', "Refresh"), () => this.reload(content, folder));
			return;
		}
		if (!list.pulls.some(pull => pull.number === this.selected)) {
			this.selected = list.pulls[0].number;
		}
		const rows = append(content, $('.picode-pulls-list'));
		const detail = append(content, $('.picode-pulls-detail'));
		this.button(this.store, rows, 'picode-review-secondary picode-pulls-refresh', localize('picode.pulls.refresh', "Refresh"), () => this.reload(content, folder), Codicon.refresh);
		for (const pull of list.pulls) {
			const row = this.button(this.store, rows, 'picode-pulls-row', undefined, () => {
				this.selected = pull.number;
				// eslint-disable-next-line no-restricted-syntax
				rows.querySelectorAll('.picode-pulls-row').forEach(other => other.classList.toggle('selected', other === row));
				void this.drawDetail(detail);
			});
			row.classList.toggle('selected', pull.number === this.selected);
			const who = append(row, $('span.picode-pulls-who'));
			append(who, $('strong')).textContent = pull.title;
			append(who, $('small')).textContent = `#${pull.number} · ${pull.author} · ${pull.head}`;
			const { state, failed } = pull.checks;
			const status = append(row, $(`span.picode-pulls-status.${pull.draft ? 'none' : state}`));
			status.textContent = pull.draft ? localize('picode.pulls.draft', "Draft")
				: state === 'failed' ? localize('picode.pulls.failed', "{0} failing", failed)
					: state === 'running' ? localize('picode.pulls.running', "Running")
						: state === 'passed' ? localize('picode.pulls.passed', "Passed") : '';
		}
		void this.drawDetail(detail);
	}

	private reload(content: HTMLElement, folder: URI): void {
		this.listAt = 0;
		this.details.clear();
		void this.render(content, folder);
	}

	private async drawDetail(into: HTMLElement): Promise<void> {
		const number = this.selected;
		const repo = this.repo;
		if (number === undefined || !repo) {
			return;
		}
		let known = this.details.get(number);
		if (!known || Date.now() - known.at > FRESH_MS) {
			if (!known) {
				clearNode(into);
				this.note(into, localize('picode.pulls.loading', "Reading the pull requests…"));
			}
			known = { detail: await this.connectors.pullDetail(repo, number), at: Date.now() };
			if (known.detail.state === 'ok') {
				this.details.set(number, known);
			}
		}
		if (!into.isConnected || number !== this.selected) {
			return;
		}
		this.detailStore.clear();
		clearNode(into);
		const detail = known.detail;
		if (detail.state !== 'ok') {
			this.problem(into, detail.state);
			return;
		}
		const { pull, checks, comments } = detail;
		const head = append(into, $('.picode-pulls-head'));
		append(head, $('h2')).textContent = pull.title;
		if (pull.url) {
			this.button(this.detailStore, head, 'picode-review-secondary', localize('picode.pulls.open', "Open in GitHub"), () => this.openerService.open(URI.parse(pull.url), { openExternal: true }), Codicon.linkExternal);
		}
		append(into, $('small')).textContent = `#${pull.number} · ${pull.head} → ${pull.base} · ${pull.author}`;
		if (pull.body.trim()) {
			append(into, $('pre.picode-pulls-body')).textContent = pull.body.trim();
		}
		const fixButton = (parent: HTMLElement, target: () => Promise<IPicodeFixTarget>) => {
			this.button(this.detailStore, parent, 'picode-review-primary picode-pulls-fix', localize('picode.pulls.fix', "Fix with PiCode"),
				async () => this.fix({ number: pull.number, branch: pull.head, url: pull.url }, await target()), Codicon.sparkle);
		};
		const checksCard = append(into, $('.picode-pulls-card'));
		append(checksCard, $('strong')).textContent = localize('picode.pulls.checks', "Checks");
		if (!checks.length) {
			append(checksCard, $('.picode-pulls-empty')).textContent = localize('picode.pulls.noChecks', "No checks to show.");
		}
		for (const check of checks) {
			const row = append(checksCard, $(`.picode-pulls-check.${check.state}`));
			append(row, $(`span${ThemeIcon.asCSSSelector(check.state === 'passed' ? Codicon.pass : check.state === 'failed' ? Codicon.error : Codicon.circleFilled)}`, { 'aria-hidden': 'true' }));
			append(row, $('span')).textContent = check.detail ? `${check.name} — ${check.detail}` : check.name;
			if (check.state === 'failed') {
				fixButton(row, async () => ({ kind: 'check', name: check.name, detail: check.detail, notes: check.id === undefined ? [] : await this.connectors.checkNotes(repo, check.id) }));
			}
		}
		if (!comments.length) {
			append(into, $('.picode-pulls-empty')).textContent = localize('picode.pulls.noComments', "No comments yet.");
		}
		for (const comment of comments) {
			this.drawComment(into, comment, fixButton);
		}
	}

	private drawComment(into: HTMLElement, comment: IPicodePullComment, fixButton: (parent: HTMLElement, target: () => Promise<IPicodeFixTarget>) => void): void {
		const card = append(into, $('.picode-pulls-card'));
		const top = append(card, $('.picode-pulls-head'));
		const who = append(top, $('span.picode-pulls-who'));
		append(who, $('strong')).textContent = comment.author;
		if (comment.path) {
			append(who, $('small')).textContent = comment.line === undefined ? comment.path : `${comment.path}:${comment.line}`;
		}
		fixButton(top, async () => ({ kind: 'comment', author: comment.author, path: comment.path, line: comment.line, text: comment.text }));
		append(card, $('pre')).textContent = comment.text;
	}

	/** Puts the request in a new chat, written but NOT sent: the person reads it and decides. */
	private async fix(pull: { number: number; branch: string; url: string }, target: IPicodeFixTarget): Promise<void> {
		await this.leave();
		await openPicodeChatDraft(this.commandService, this.chatWidgetService, this.viewsService, buildPullFixPrompt(pull, target));
	}

	private problem(into: HTMLElement, state: Exclude<PicodePullsState, 'ok'>): void {
		const open = (url: string) => () => this.openerService.open(URI.parse(url), { openExternal: true });
		const connections = () => this.commandService.executeCommand('picode.account.open', 'connections');
		switch (state) {
			case 'noPermission':
				this.note(into, localize('picode.pulls.permission', "PiCode’s GitHub app can’t read pull requests yet. Accept the new permission in GitHub."), localize('picode.pulls.permissionButton', "Review Permission"), open('https://github.com/settings/installations'));
				break;
			case 'notVisible':
			case 'notInstalled': {
				const install = this.connectors.githubInstallUrl();
				this.note(into, localize('picode.pulls.notVisible', "PiCode cannot see this repository yet."), install ? localize('picode.pulls.install', "Choose Repositories") : undefined, install ? open(install) : undefined);
				break;
			}
			case 'notPro':
				this.note(into, localize('picode.pulls.pro', "Pull requests come with the Pro plan."), localize('picode.pulls.seePro', "See Pro"), () => this.commandService.executeCommand('picode.account.open', 'overview'));
				break;
			case 'notConnected':
			case 'reconnect':
				this.note(into, localize('picode.pulls.connect', "Connect GitHub to see the pull requests of this project."), localize('picode.pulls.connectButton', "Connect GitHub"), connections);
				break;
			case 'rateLimited':
				this.note(into, localize('picode.pulls.rateLimited', "GitHub asked to wait a few minutes."));
				break;
			case 'offline':
				this.note(into, localize('picode.pulls.offline', "Could not reach GitHub."));
				break;
		}
	}

	private note(into: HTMLElement, message: string, action?: string, run?: () => unknown): void {
		const note = append(into, $('.picode-review-empty'));
		note.appendChild(buildPicodeMascot('repo'));
		append(note, $('p')).textContent = message;
		if (action && run) {
			this.button(this.store, note, 'picode-review-primary', action, run);
		}
	}

	private button(store: DisposableStore, parent: HTMLElement, classes: string, label: string | undefined, run: () => unknown, codicon?: ThemeIcon): HTMLButtonElement {
		const button = append(parent, $<HTMLButtonElement>('button', { type: 'button', class: classes }));
		if (codicon) {
			append(button, $(`span${ThemeIcon.asCSSSelector(codicon)}`, { 'aria-hidden': 'true' }));
		}
		if (label !== undefined) {
			append(button, $('span')).textContent = label;
		}
		store.add(addDisposableListener(button, EventType.CLICK, () => void run()));
		return button;
	}
}
