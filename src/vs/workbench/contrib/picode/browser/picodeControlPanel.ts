/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Control panel: one page with how PiCode is doing on this computer. What is running and what it
 * costs in processor and memory, the tokens and money the chat has used, and how much of the plan
 * is left. The robot on top moves to say it: resting, working or near a limit. It reads what the
 * connector already answers (status, plan meters) plus the list of programs PiCode started, and
 * refreshes while it is on screen. Like the Changes page it can float in a window of its own.
 */

import './media/picodeControlPanel.css';
import './media/picodePageHero.css';
import { $, addDisposableListener, append, clearNode, EventType, getWindow } from '../../../../base/browser/dom.js';
import { mainWindow } from '../../../../base/browser/window.js';
import { CancellationToken } from '../../../../base/common/cancellation.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { DisposableStore } from '../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { URI } from '../../../../base/common/uri.js';
import { localize, localize2 } from '../../../../nls.js';
import { Action2, MenuId, MenuRegistry, registerAction2 } from '../../../../platform/actions/common/actions.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { ContextKeyExpr, IContextKeyService } from '../../../../platform/contextkey/common/contextkey.js';
import { IContextMenuService } from '../../../../platform/contextview/browser/contextView.js';
import { IEditorOptions } from '../../../../platform/editor/common/editor.js';
import { IHoverService } from '../../../../platform/hover/browser/hover.js';
import { SyncDescriptor } from '../../../../platform/instantiation/common/descriptors.js';
import { IInstantiationService, ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { IKeybindingService } from '../../../../platform/keybinding/common/keybinding.js';
import { IOpenerService } from '../../../../platform/opener/common/opener.js';
import { Registry } from '../../../../platform/registry/common/platform.js';
import { IStorageService } from '../../../../platform/storage/common/storage.js';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry.js';
import { IThemeService } from '../../../../platform/theme/common/themeService.js';
import { EditorPaneDescriptor, IEditorPaneRegistry } from '../../../browser/editor.js';
import { EditorPane } from '../../../browser/parts/editor/editorPane.js';
import { ViewPaneContainer } from '../../../browser/parts/views/viewPaneContainer.js';
import { IViewPaneOptions, ViewPane } from '../../../browser/parts/views/viewPane.js';
import { picodeActivityPages } from '../../../common/picodeActivityPages.js';
import { Extensions as ViewExtensions, IViewContainersRegistry, IViewDescriptorService, IViewsRegistry, ViewContainerLocation } from '../../../common/views.js';
import { EditorExtensions, IEditorFactoryRegistry, IEditorOpenContext, IEditorSerializer, IUntypedEditorInput } from '../../../common/editor.js';
import { EditorInput } from '../../../common/editor/editorInput.js';
import { IEditorGroup } from '../../../services/editor/common/editorGroupsService.js';
import { IEditorService } from '../../../services/editor/common/editorService.js';
import { currentPicodeLayout, PICODE_LAYOUT_SETTING, picodeLayoutOf } from './picodeLayoutStyle.js';
import { buildPicodeMascot } from './picodeMascot.js';
import { openPicodePage } from './picodePageBesideChat.js';
import { skeletonBlock } from './picodeSkeleton.js';
import { PANEL_FILTERS, PLAN_WARN_PERCENT, filterRows, formatBytes, formatTokens, moodOf, planWindowOf, pushHistory, resetsIn, ringDash, shares, sortRows, sparklinePoints } from './picodeControlPanelData.js';
import type { IPanelParts, IPanelProcess, IPanelRow, IPanelStatus, PanelFilter, PanelMood, SortDirection, SortKey } from './picodeControlPanelData.js';
import { createServiceLogo, displayNameOf } from './picodeServiceLogo.js';

export const PICODE_SHOW_CONTROL_PANEL_COMMAND_ID = 'picode.controlPanel.show';
const EDITOR_ID = 'workbench.editor.picodeControlPanel';
export const PICODE_CONTROL_PANEL_INPUT_ID = 'workbench.input.picodeControlPanel';
const STATUS_COMMAND = 'picode.setup.status';
const PROCESSES_COMMAND = 'picode.controlPanel.processes';
const STOP_COMMAND = 'picode.controlPanel.stop';
const PARTS_COMMAND = 'picode.controlPanel.parts';
/** How often the page asks again while it is on screen. */
const REFRESH_MS = 5000;

type Section = 'overview' | 'processes' | 'tokens' | 'limits';

class PicodeControlPanelInput extends EditorInput {
	readonly resource = URI.from({ scheme: 'picode-control-panel', path: '/' });
	override get typeId(): string { return PICODE_CONTROL_PANEL_INPUT_ID; }
	override get editorId(): string { return EDITOR_ID; }
	override getName(): string { return localize('picode.controlPanel.title', "Control panel"); }
	override getIcon(): ThemeIcon { return Codicon.dashboard; }
	override matches(other: EditorInput | IUntypedEditorInput): boolean { return other instanceof PicodeControlPanelInput; }
	override async resolve(): Promise<null> { return null; }
}

const SECTIONS: readonly { readonly id: Section; readonly icon: ThemeIcon; label(): string }[] = [
	{ id: 'overview', icon: Codicon.home, label: () => localize('picode.controlPanel.overview', "Overview") },
	{ id: 'processes', icon: Codicon.server, label: () => localize('picode.controlPanel.processes', "Running now") },
	{ id: 'tokens', icon: Codicon.graph, label: () => localize('picode.controlPanel.tokens', "Tokens and cost") },
	{ id: 'limits', icon: Codicon.pieChart, label: () => localize('picode.controlPanel.limits', "Plan limits") },
];

class PicodeControlPanelEditor extends EditorPane {
	private root!: HTMLElement;
	private mascot!: HTMLElement;
	private headline!: HTMLElement;
	private subline!: HTMLElement;
	private nav!: HTMLElement;
	private content!: HTMLElement;
	private section: Section = 'overview';
	private parts: IPanelParts | undefined;
	private filter: PanelFilter = 'all';
	private query = '';
	private sortKey: SortKey = 'memory';
	private sortDirection: SortDirection = 'desc';
	private status: IPanelStatus | undefined;
	private processes: readonly IPanelProcess[] | undefined;
	private loaded = false;
	private readonly cpuHistory: number[] = [];
	private readonly memoryHistory: number[] = [];
	private lastDrawn = '';
	private readonly drawStore = this._register(new DisposableStore());
	private readonly visibleStore = this._register(new DisposableStore());

	constructor(
		group: IEditorGroup,
		@ITelemetryService telemetryService: ITelemetryService,
		@IThemeService themeService: IThemeService,
		@IStorageService storageService: IStorageService,
		@ICommandService private readonly commandService: ICommandService,
		@IEditorService private readonly editorService: IEditorService,
	) {
		super(EDITOR_ID, group, telemetryService, themeService, storageService);
	}

	protected createEditor(parent: HTMLElement): void {
		this.root = append(parent, $('.picode-cp', { tabindex: '-1' }));
		const page = append(this.root, $('.picode-cp-page.picode-page'));
		const header = append(page, $('.picode-cp-header.picode-page-hero'));
		this.mascot = append(header, buildPicodeMascot('panel'));
		this.mascot.classList.add('busy');
		const titles = append(header, $('.picode-cp-titles'));
		this.headline = append(titles, $('h1.picode-cp-title'));
		this.subline = append(titles, $('p.picode-cp-subtitle'));
		const tools = append(header, $('.picode-cp-tools'));
		this.tool(tools, localize('picode.controlPanel.refresh', "Refresh"), Codicon.refresh, () => { this.partsStale = true; void this.refresh(); });
		this.floatTool = this.tool(tools, localize('picode.controlPanel.newWindow', "New Window"), Codicon.multipleWindows, async () => {
			await this.editorService.openEditor(this.input!, { pinned: true }, this.group.id);
			await this.commandService.executeCommand('workbench.action.moveEditorToNewWindow');
		});
		this.nav = append(page, $('.picode-cp-nav', { role: 'tablist' }));
		this.content = append(page, $('.picode-cp-content'));
		this.drawShell();
		this._register(addDisposableListener(this.root, EventType.KEY_DOWN, e => {
			if (e.key === 'Escape') {
				e.preventDefault();
				void this.group.closeEditor(this.input ?? undefined);
			}
		}));
	}

	private floatTool: HTMLButtonElement | undefined;

	private tool(into: HTMLElement, label: string, icon: ThemeIcon, run: () => unknown): HTMLButtonElement {
		const button = append(into, $('button.picode-cp-tool', { type: 'button', title: label })) as HTMLButtonElement;
		append(button, $(`span${ThemeIcon.asCSSSelector(icon)}`, { 'aria-hidden': 'true' }));
		append(button, $('span')).textContent = label;
		this._register(addDisposableListener(button, EventType.CLICK, () => void run()));
		return button;
	}

	override async setInput(input: EditorInput, options: IEditorOptions | undefined, context: IEditorOpenContext, token: CancellationToken): Promise<void> {
		await super.setInput(input, options, context, token);
		await this.refresh();
	}

	protected override setEditorVisible(visible: boolean): void {
		super.setEditorVisible(visible);
		this.visibleStore.clear();
		if (visible) {
			// Not offered once the page already is a window of its own.
			if (this.floatTool) {
				this.floatTool.style.display = getWindow(this.root) === mainWindow ? '' : 'none';
			}
			const window = getWindow(this.root);
			const timer = window.setInterval(() => void this.refresh(), REFRESH_MS);
			this.visibleStore.add({ dispose: () => window.clearInterval(timer) });
			if (this.loaded) {
				void this.refresh();
			}
		}
	}

	override layout(): void { /* the page flows and scrolls on its own */ }

	override focus(): void {
		super.focus();
		this.root?.focus();
	}

	private refreshing = false;
	private partsStale = false;

	private async refresh(): Promise<void> {
		// A slow answer is waited for, not asked again on top of itself.
		if (this.refreshing) {
			return;
		}
		this.refreshing = true;
		// All are asked at once; any failing leaves the others on screen. What is installed changes rarely: it is read once and on Refresh.
		const wantParts = this.parts === undefined || this.partsStale;
		this.partsStale = false;
		const [status, processes, parts] = await Promise.all([
			this.commandService.executeCommand<IPanelStatus>(STATUS_COMMAND).catch(() => undefined),
			this.commandService.executeCommand<IPanelProcess[]>(PROCESSES_COMMAND).catch(() => undefined),
			wantParts ? this.commandService.executeCommand<IPanelParts>(PARTS_COMMAND).catch(() => undefined) : Promise.resolve(undefined),
		]);
		this.parts = parts ?? this.parts;
		this.refreshing = false;
		this.status = status ?? this.status;
		this.processes = processes ?? this.processes;
		if (processes) {
			const listed = processes.filter(p => p.kind !== 'editor');
			pushHistory(this.cpuHistory, listed.reduce((sum, p) => sum + p.cpu, 0));
			pushHistory(this.memoryHistory, listed.reduce((sum, p) => sum + p.memory, 0));
		}
		this.loaded = true;
		this.draw();
	}

	private drawShell(): void {
		clearNode(this.nav);
		for (const entry of SECTIONS) {
			const tab = append(this.nav, $('button.picode-cp-tab', { type: 'button', role: 'tab', 'aria-selected': String(entry.id === this.section) })) as HTMLButtonElement;
			append(tab, $(`span${ThemeIcon.asCSSSelector(entry.icon)}`, { 'aria-hidden': 'true' }));
			append(tab, $('span')).textContent = entry.label();
			tab.classList.toggle('on', entry.id === this.section);
			this._register(addDisposableListener(tab, EventType.CLICK, () => {
				this.section = entry.id;
				this.drawShell();
				this.lastDrawn = '';
				this.draw();
			}));
		}
		clearNode(this.content);
		skeletonBlock(this.content, '120px');
		skeletonBlock(this.content, '220px');
	}

	private draw(): void {
		if (!this.loaded) {
			return;
		}
		// An unchanged answer is not drawn again, so a row being read or a button being pressed stays put.
		// Someone typing in the filter is not interrupted by a refresh.
		if (this.content.ownerDocument.activeElement?.classList.contains('picode-cp-search')) {
			return;
		}
		const stamp = JSON.stringify([this.section, this.filter, this.query, this.sortKey, this.sortDirection, this.status, this.processes?.map(p => [p.pid, p.cpu, p.memory]), this.parts?.packages.length, this.parts?.extensions.length]);
		if (stamp === this.lastDrawn) {
			return;
		}
		this.lastDrawn = stamp;
		const mood = moodOf(this.status, this.processes);
		this.drawMood(mood);
		this.drawStore.clear();
		clearNode(this.content);
		if (!this.status && !this.processes) {
			append(this.content, $('p.picode-cp-empty')).textContent = localize('picode.controlPanel.unavailable', "PiCode couldn't read how it's doing right now. Try again in a moment.");
			return;
		}
		switch (this.section) {
			case 'overview': this.drawOverview(); break;
			case 'processes': this.drawProcesses(this.content, false); break;
			case 'tokens': this.drawTokens(); break;
			case 'limits': this.drawLimits(this.content); break;
		}
	}

	private drawMood(mood: PanelMood): void {
		this.mascot.classList.remove('resting', 'busy', 'alert');
		this.mascot.classList.add(mood.kind);
		this.headline.textContent = mood.kind === 'alert'
			? localize('picode.controlPanel.alert', "Your plan is almost full")
			: mood.kind === 'busy'
				? localize('picode.controlPanel.busy', "PiCode is working")
				: localize('picode.controlPanel.resting', "PiCode is resting");
		this.subline.textContent = mood.kind === 'alert'
			? localize('picode.controlPanel.alertDetail', "{0}% used. It resets in {1}.", Math.round(mood.percent ?? 0), mood.resets ?? '—')
			: mood.kind === 'busy'
				? localize('picode.controlPanel.busyDetail', "Running now: {0}. Nothing needs you.", mood.running)
				: localize('picode.controlPanel.restingDetail', "Nothing is running. Everything is ready when you are.");
	}

	private bar(into: HTMLElement, percent: number, warn = false, color?: string): void {
		const track = append(into, $('.picode-cp-bar', { role: 'progressbar', 'aria-valuenow': String(Math.round(percent)), 'aria-valuemin': '0', 'aria-valuemax': '100' }));
		const fill = append(track, $('span')) as HTMLElement;
		fill.style.width = `${Math.max(0, Math.min(100, percent))}%`;
		fill.classList.toggle('warn', warn);
		if (color) {
			fill.style.background = color;
		}
	}

	/** A ring gauge: the number in the middle, what it measures underneath. */
	private ring(into: HTMLElement, percent: number | undefined, label: string, detail?: string): void {
		const card = append(into, $('.picode-cp-card.ring'));
		const radius = 34;
		const svg = svgElement('svg', { viewBox: '0 0 84 84', class: 'picode-cp-ring', role: 'img', 'aria-label': label });
		svg.append(svgElement('circle', { cx: '42', cy: '42', r: String(radius), class: 'track' }));
		if (percent !== undefined) {
			const { dash, circumference } = ringDash(percent, radius);
			const arc = svgElement('circle', { cx: '42', cy: '42', r: String(radius), class: percent >= PLAN_WARN_PERCENT ? 'arc warn' : 'arc', 'stroke-dasharray': `${dash.toFixed(1)} ${circumference.toFixed(1)}`, transform: 'rotate(-90 42 42)' });
			svg.append(arc);
		}
		const text = svgElement('text', { x: '42', y: '47', class: 'value' });
		text.textContent = percent === undefined ? '—' : `${Math.round(percent)}%`;
		svg.append(text);
		card.append(svg);
		const words = append(card, $('.picode-cp-ring-words'));
		append(words, $('strong')).textContent = label;
		if (detail) {
			append(words, $('small')).textContent = detail;
		}
	}

	/** A number with a line chart of how it moved over the last few minutes. */
	private trend(into: HTMLElement, label: string, value: string, history: readonly number[], color: string): void {
		const card = append(into, $('.picode-cp-card.trend'));
		append(card, $('small')).textContent = label;
		append(card, $('strong')).textContent = value;
		const svg = svgElement('svg', { viewBox: '0 0 200 44', preserveAspectRatio: 'none', class: 'picode-cp-spark', 'aria-hidden': 'true' });
		const points = sparklinePoints(history, 200, 40);
		if (points) {
			svg.append(svgElement('polygon', { points: `0,44 ${points} 200,44`, fill: color, 'fill-opacity': '0.16' }));
			svg.append(svgElement('polyline', { points, fill: 'none', stroke: color, 'stroke-width': '2', 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' }));
		} else {
			svg.append(svgElement('line', { x1: '0', y1: '40', x2: '200', y2: '40', stroke: color, 'stroke-opacity': '0.35', 'stroke-width': '2', 'stroke-dasharray': '4 4', 'vector-effect': 'non-scaling-stroke' }));
		}
		card.append(svg);
	}

	private drawOverview(): void {
		const status = this.status;
		const plan = planWindowOf(status);
		const rings = append(this.content, $('.picode-cp-cards'));
		this.ring(rings, plan?.percent, plan ? plan.label : localize('picode.controlPanel.cardPlan', "Plan"), plan?.resetAt ? localize('picode.controlPanel.resets', "Resets in {0}", resetsIn(plan.resetAt)) : undefined);
		const context = status?.ctxWindow && status.ctxTokens !== undefined ? status.ctxTokens / status.ctxWindow * 100 : undefined;
		this.ring(rings, context, localize('picode.controlPanel.context', "Context in use"), context !== undefined && status?.ctxWindow ? localize('picode.controlPanel.contextOf', "{0} of {1}", formatTokens(status.ctxTokens ?? 0), formatTokens(status.ctxWindow)) : undefined);
		const numbers = append(rings, $('.picode-cp-card.numbers'));
		const line = (label: string, value: string) => {
			const row = append(numbers, $('.picode-cp-line'));
			append(row, $('span')).textContent = label;
			append(row, $('strong')).textContent = value;
		};
		line(localize('picode.controlPanel.cardRunning', "Running now"), String(moodOf(status, this.processes).running));
		line(localize('picode.controlPanel.cardTokens', "Tokens in this chat"), formatTokens((status?.inputTokens ?? 0) + (status?.outputTokens ?? 0)));
		line(localize('picode.controlPanel.cardCost', "Cost of this chat"), status?.cost !== undefined ? `${status.costEstimated ? '~' : ''}$${status.cost.toFixed(2)}` : '—');
		const trends = append(this.content, $('.picode-cp-cards.two'));
		const cpu = this.cpuHistory.at(-1) ?? 0;
		const memory = this.memoryHistory.at(-1) ?? 0;
		this.trend(trends, localize('picode.controlPanel.colCpu', "Processor"), `${cpu.toFixed(cpu < 10 ? 1 : 0)}%`, this.cpuHistory, '#3B9BFF');
		this.trend(trends, localize('picode.controlPanel.colMemory', "Memory"), formatBytes(memory), this.memoryHistory, '#7F77DD');
		this.drawProcesses(this.content, true);
	}

	/** Everything PiCode runs or has installed, as one list the person can filter and sort. */
	private buildRows(): IPanelRow[] {
		const rows: IPanelRow[] = [];
		const brandsRunning = new Set<string>();
		for (const process of this.processes ?? []) {
			const brand = process.brand;
			if (brand && process.kind === 'mcp') { brandsRunning.add(brand); }
			rows.push({
				key: `p${process.pid}`,
				kind: process.kind,
				name: brand && process.kind === 'mcp' ? displayNameOf(brand) : labelOf(process),
				type: typeOf(process.kind),
				brand,
				detail: [process.detail, localize('picode.controlPanel.pid', "PID {0}", process.pid)].filter(Boolean).join(' · '),
				pid: process.pid,
				stoppable: process.stoppable,
				cpu: process.cpu,
				memory: process.memory,
			});
		}
		for (const server of this.status?.mcpServers ?? []) {
			if (server.internal || brandsRunning.has(server.name.toLowerCase())) { continue; }
			rows.push({
				key: `m${server.origin === 'app' ? 'app:' : ''}${server.name}`,
				kind: 'mcp',
				name: displayNameOf(server.name),
				type: typeOf('mcp'),
				brand: server.name,
				detail: server.on && server.signIn === 'needed' ? localize('picode.controlPanel.stateSignIn', "Needs sign-in") : server.on && server.failing ? localize('picode.connectors.stateFailing', "Not working") : server.on ? localize('picode.controlPanel.stateConnected', "Connected") : localize('picode.controlPanel.stateOff', "Off"),
			});
		}
		for (const pack of this.parts?.packages ?? []) {
			rows.push({ key: `k${pack.name}`, kind: 'plugin', name: pack.name, type: localize('picode.controlPanel.typePlugin', "Plugin"), detail: pack.version, disk: pack.bytes, brand: pack.name });
		}
		for (const extension of this.parts?.extensions ?? []) {
			rows.push({
				key: `e${extension.id}`,
				kind: extension.builtin ? 'builtin' : 'extension',
				name: extension.name,
				type: extension.builtin ? localize('picode.controlPanel.typeBuiltin', "Built-in extension") : localize('picode.controlPanel.typeExtension', "Extension"),
				detail: [extension.version, extension.active ? localize('picode.controlPanel.stateActive', "Active") : localize('picode.controlPanel.stateIdle', "Idle")].filter(Boolean).join(' · '),
				disk: extension.bytes,
				brand: extension.id.split('.')[0],
			});
		}
		return rows;
	}

	private sortHeader(head: HTMLElement, label: string, key: SortKey, redraw: () => void): void {
		const th = append(head, $('th.picode-cp-sort', { 'aria-sort': this.sortKey === key ? (this.sortDirection === 'asc' ? 'ascending' : 'descending') : 'none' })) as HTMLElement;
		const button = append(th, $('button', { type: 'button' })) as HTMLButtonElement;
		append(button, $('span')).textContent = label;
		append(button, $(`span.picode-cp-arrow${ThemeIcon.asCSSSelector(this.sortKey === key ? (this.sortDirection === 'asc' ? Codicon.arrowUp : Codicon.arrowDown) : Codicon.arrowSwap)}`, { 'aria-hidden': 'true' }));
		th.classList.toggle('on', this.sortKey === key);
		this.drawStore.add(addDisposableListener(button, EventType.CLICK, () => {
			// A second click turns the same column around; a new column starts biggest first (names, A to Z).
			if (this.sortKey === key) {
				this.sortDirection = this.sortDirection === 'desc' ? 'asc' : 'desc';
			} else {
				this.sortKey = key;
				this.sortDirection = key === 'name' || key === 'type' ? 'asc' : 'desc';
			}
			redraw();
		}));
	}

	private drawProcesses(into: HTMLElement, preview: boolean): void {
		const box = append(into, $('.picode-cp-box'));
		append(box, $('h3')).textContent = localize('picode.controlPanel.runningTitle', "Running now");
		const all = this.buildRows();
		if (preview) {
			const top = sortRows(all.filter(row => row.pid !== undefined && row.kind !== 'editor'), 'cpu', 'desc').slice(0, 5);
			if (!top.length) {
				append(box, $('p.picode-cp-empty')).textContent = localize('picode.controlPanel.nothingRunning', "Nothing is running right now.");
				return;
			}
			this.drawTable(box, top, () => undefined);
			const more = append(box, $('button.picode-cp-link', { type: 'button' })) as HTMLButtonElement;
			more.textContent = localize('picode.controlPanel.showAll', "Show all {0}", all.length);
			this.drawStore.add(addDisposableListener(more, EventType.CLICK, () => {
				this.section = 'processes';
				this.drawShell();
				this.lastDrawn = '';
				this.draw();
			}));
			return;
		}
		const toolbar = append(box, $('.picode-cp-toolbar'));
		const chips = append(toolbar, $('.picode-cp-chips', { role: 'group' }));
		const search = append(toolbar, $('input.picode-cp-search', { type: 'search', placeholder: localize('picode.controlPanel.search', "Filter by name") })) as HTMLInputElement;
		search.value = this.query;
		const results = append(box, $('.picode-cp-results'));
		const redrawResults = () => {
			clearNode(results);
			for (const chip of Array.from(chips.children)) {
				chip.classList.toggle('on', (chip as HTMLElement).dataset['filter'] === this.filter);
			}
			const rows = sortRows(filterRows(all, this.filter, this.query), this.sortKey, this.sortDirection);
			if (!rows.length) {
				append(results, $('p.picode-cp-empty')).textContent = localize('picode.controlPanel.noMatch', "Nothing matches.");
				return;
			}
			this.drawTable(results, rows, redrawResults);
		};
		for (const filter of PANEL_FILTERS) {
			const chip = append(chips, $('button.picode-cp-chip', { type: 'button' })) as HTMLButtonElement;
			chip.dataset['filter'] = filter;
			append(chip, $('span')).textContent = filterLabel(filter);
			append(chip, $('small')).textContent = String(filterRows(all, filter, '').length);
			this.drawStore.add(addDisposableListener(chip, EventType.CLICK, () => { this.filter = filter; redrawResults(); }));
		}
		this.drawStore.add(addDisposableListener(search, EventType.INPUT, () => { this.query = search.value; redrawResults(); }));
		redrawResults();
	}

	private drawTable(into: HTMLElement, rows: readonly IPanelRow[], redraw: () => void): void {
		const table = append(into, $('table.picode-cp-table'));
		const head = append(append(table, $('thead')), $('tr'));
		this.sortHeader(head, localize('picode.controlPanel.colName', "Name"), 'name', redraw);
		this.sortHeader(head, localize('picode.controlPanel.colType', "Type"), 'type', redraw);
		this.sortHeader(head, localize('picode.controlPanel.colCpu', "Processor"), 'cpu', redraw);
		this.sortHeader(head, localize('picode.controlPanel.colMemory', "Memory"), 'memory', redraw);
		this.sortHeader(head, localize('picode.controlPanel.colDisk', "Size on disk"), 'disk', redraw);
		append(head, $('th'));
		const body = append(table, $('tbody'));
		const widestMemory = Math.max(1, ...rows.map(row => row.memory ?? 0));
		const widestDisk = Math.max(1, ...rows.map(row => row.disk ?? 0));
		for (const row of rows) {
			const line = append(body, $('tr'));
			const name = append(line, $('td.picode-cp-name'));
			name.append(rowMark(row));
			const words = append(name, $('span.picode-cp-name-words'));
			append(words, $('span')).textContent = row.name;
			if (row.detail) {
				append(words, $('small')).textContent = row.detail;
			}
			append(line, $('td.picode-cp-type')).textContent = row.type;
			const cpu = append(line, $('td'));
			const memory = append(line, $('td'));
			const disk = append(line, $('td'));
			if (row.cpu !== undefined) {
				append(cpu, $('span')).textContent = `${row.cpu.toFixed(row.cpu < 10 ? 1 : 0)}%`;
				this.bar(cpu, Math.min(100, row.cpu), row.cpu >= 60, '#3B9BFF');
			} else {
				this.dash(cpu, row);
			}
			if (row.memory !== undefined) {
				append(memory, $('span')).textContent = formatBytes(row.memory);
				this.bar(memory, row.memory / widestMemory * 100, false, '#7F77DD');
			} else {
				this.dash(memory, row);
			}
			if (row.disk !== undefined) {
				append(disk, $('span')).textContent = formatBytes(row.disk);
				this.bar(disk, row.disk / widestDisk * 100, false, '#1D9E75');
			} else {
				append(disk, $('span.picode-cp-none')).textContent = '—';
			}
			const act = append(line, $('td.picode-cp-act'));
			if (row.stoppable && row.pid !== undefined) {
				const pid = row.pid;
				const stop = append(act, $('button.picode-cp-stop', { type: 'button', 'aria-label': localize('picode.controlPanel.stop', "Stop") })) as HTMLButtonElement;
				append(stop, $(`span${ThemeIcon.asCSSSelector(Codicon.stopCircle)}`, { 'aria-hidden': 'true' }));
				append(stop, $('span')).textContent = localize('picode.controlPanel.stop', "Stop");
				this.drawStore.add(addDisposableListener(stop, EventType.CLICK, async () => {
					stop.disabled = true;
					await this.commandService.executeCommand(STOP_COMMAND, pid);
					await this.refresh();
				}));
			}
		}
	}

	/** Where a row has no processor or memory of its own, say whose it counts in. */
	private dash(cell: HTMLElement, row: IPanelRow): void {
		const note = append(cell, $('span.picode-cp-none'));
		note.textContent = '—';
		if (row.kind === 'plugin' || row.kind === 'mcp') {
			note.title = localize('picode.controlPanel.insideAgent', "Runs inside the agent");
		} else if (row.kind === 'extension' || row.kind === 'builtin') {
			note.title = localize('picode.controlPanel.insideEditor', "Runs inside the editor");
		}
	}

	private drawTokens(): void {
		const status = this.status;
		const box = append(this.content, $('.picode-cp-box'));
		append(box, $('h3')).textContent = localize('picode.controlPanel.thisChat', "This chat");
		if (!status || status.inputTokens === undefined) {
			append(box, $('p.picode-cp-empty')).textContent = localize('picode.controlPanel.noChat', "Start a chat to see its tokens and cost.");
			return;
		}
		const parts: readonly { readonly label: string; readonly value: number; readonly color: string }[] = [
			{ label: localize('picode.controlPanel.tokIn', "Sent"), value: status.inputTokens ?? 0, color: '#3B9BFF' },
			{ label: localize('picode.controlPanel.tokOut', "Written back"), value: status.outputTokens ?? 0, color: '#1D9E75' },
			{ label: localize('picode.controlPanel.tokCache', "Read from cache"), value: status.cacheRead ?? 0, color: '#7F77DD' },
			{ label: localize('picode.controlPanel.tokSaved', "Saved to cache"), value: status.cacheWrite ?? 0, color: '#BA7517' },
		];
		// One bar for the whole chat, cut in the four kinds of tokens.
		const stacked = append(box, $('.picode-cp-stack', { role: 'img' }));
		shares(parts.map(part => part.value)).forEach((share, index) => {
			const slice = append(stacked, $('span')) as HTMLElement;
			slice.style.width = `${share}%`;
			slice.style.background = parts[index].color;
		});
		const legend = append(box, $('.picode-cp-legend'));
		for (const part of parts) {
			const item = append(legend, $('.picode-cp-legend-item'));
			const dot = append(item, $('i')) as HTMLElement;
			dot.style.background = part.color;
			append(item, $('span')).textContent = part.label;
			append(item, $('strong')).textContent = formatTokens(part.value);
		}
		const rings = append(this.content, $('.picode-cp-cards.two'));
		const context = status.ctxWindow && status.ctxTokens !== undefined ? status.ctxTokens / status.ctxWindow * 100 : undefined;
		this.ring(rings, context, localize('picode.controlPanel.context', "Context in use"), status.ctxWindow && status.ctxTokens !== undefined ? localize('picode.controlPanel.contextOf', "{0} of {1}", formatTokens(status.ctxTokens), formatTokens(status.ctxWindow)) : undefined);
		const numbers = append(rings, $('.picode-cp-card.numbers'));
		if (status.cost !== undefined) {
			const row = append(numbers, $('.picode-cp-line'));
			append(row, $('span')).textContent = localize('picode.controlPanel.costLine', "Cost");
			append(row, $('strong')).textContent = `${status.costEstimated ? '~' : ''}$${status.cost.toFixed(2)}`;
		}
		if (status.model) {
			append(numbers, $('p.picode-cp-note')).textContent = localize('picode.controlPanel.model', "Model: {0}", status.model);
		}
	}

	private drawLimits(into: HTMLElement): void {
		const meters = this.status?.subscriptions ?? [];
		if (!meters.length) {
			const box = append(into, $('.picode-cp-box'));
			append(box, $('h3')).textContent = localize('picode.controlPanel.limitsTitle', "Plan limits");
			append(box, $('p.picode-cp-empty')).textContent = localize('picode.controlPanel.noLimits', "None of your plans reports a limit yet. Sign in to a provider to see it here.");
			return;
		}
		for (const meter of meters) {
			const group = append(into, $('.picode-cp-box'));
			append(group, $('h3')).textContent = meter.meter;
			const rings = append(group, $('.picode-cp-cards'));
			for (const window of meter.windows) {
				this.ring(rings, window.usedPercent, window.label, window.resetAt ? localize('picode.controlPanel.resets', "Resets in {0}", resetsIn(window.resetAt)) : undefined);
			}
		}
	}
}

function svgElement(tag: string, attributes: Record<string, string>): SVGElement {
	const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
	for (const [name, value] of Object.entries(attributes)) {
		element.setAttribute(name, value);
	}
	return element;
}

function typeOf(kind: IPanelRow['kind']): string {
	switch (kind) {
		case 'agent': return localize('picode.controlPanel.kindAgent', "Agent");
		case 'memory': return localize('picode.controlPanel.kindMemory', "Memory engine");
		case 'mcp': return localize('picode.controlPanel.kindMcp', "Connected tool");
		case 'job': return localize('picode.controlPanel.kindJob', "Background work");
		case 'terminal': return localize('picode.controlPanel.kindTerminal', "Terminal");
		case 'editor': return localize('picode.controlPanel.typeEditor', "Editor");
		default: return localize('picode.controlPanel.typeOther', "Program");
	}
}

function labelOf(process: IPanelProcess): string {
	switch (process.label) {
		case 'Window': return localize('picode.controlPanel.partWindow', "Window");
		case 'Graphics': return localize('picode.controlPanel.partGraphics', "Graphics");
		case 'Network': return localize('picode.controlPanel.partNetwork', "Network");
		case 'Storage': return localize('picode.controlPanel.partStorage', "Storage");
		case 'Terminals host': return localize('picode.controlPanel.partTerminals', "Terminals host");
		case 'File watcher': return localize('picode.controlPanel.partWatcher', "File watcher");
		case 'Extensions host': return localize('picode.controlPanel.partExtHost', "Extensions host");
		case 'Shared services': return localize('picode.controlPanel.partShared', "Shared services");
		case 'Agent host': return localize('picode.controlPanel.partAgentHost', "Agent host");
		case 'Helper': return localize('picode.controlPanel.partHelper', "Helper");
		case 'Language server': return localize('picode.controlPanel.partLangServer', "Language server");
		case 'Extension process': return localize('picode.controlPanel.partExtProcess', "Extension process");
		case 'PiCode': return localize('picode.controlPanel.partMain', "PiCode");
		default: break;
	}
	switch (process.kind) {
		case 'agent': return localize('picode.controlPanel.kindAgent', "Agent");
		case 'memory': return localize('picode.controlPanel.kindMemory', "Memory engine");
		case 'mcp': return localize('picode.controlPanel.kindMcp', "Connected tool");
		case 'job': return localize('picode.controlPanel.kindJob', "Background work");
		case 'terminal': return localize('picode.controlPanel.kindTerminal', "Terminal");
		default: return process.label;
	}
}

function filterLabel(filter: PanelFilter): string {
	switch (filter) {
		case 'running': return localize('picode.controlPanel.filterRunning', "Running");
		case 'tools': return localize('picode.controlPanel.filterTools', "Tools");
		case 'plugins': return localize('picode.controlPanel.filterPlugins', "Plugins");
		case 'extensions': return localize('picode.controlPanel.filterExtensions', "Extensions");
		case 'builtin': return localize('picode.controlPanel.filterBuiltin', "Built-in");
		default: return localize('picode.controlPanel.filterAll', "All");
	}
}

function iconOf(kind: IPanelRow['kind']): ThemeIcon {
	switch (kind) {
		case 'agent': return Codicon.sparkle;
		case 'memory': return Codicon.database;
		case 'mcp': return Codicon.plug;
		case 'job': return Codicon.run;
		case 'terminal': return Codicon.terminal;
		case 'editor': return Codicon.window;
		case 'plugin': return Codicon.package;
		case 'extension':
		case 'builtin': return Codicon.extensions;
		default: return Codicon.symbolMethod;
	}
}

/** The mark of a row: the service's own logo when it has one, else a tile with an icon in the colour of its kind. */
function rowMark(row: IPanelRow): HTMLElement {
	if (row.brand && (row.kind === 'mcp' || row.kind === 'memory' || row.kind === 'plugin' || row.kind === 'extension')) {
		return createServiceLogo(row.brand);
	}
	const tile = $(`span.picode-cp-kind.${row.kind}`);
	append(tile, $(`span${ThemeIcon.asCSSSelector(iconOf(row.kind))}`, { 'aria-hidden': 'true' }));
	return tile;
}

Registry.as<IEditorPaneRegistry>(EditorExtensions.EditorPane).registerEditorPane(
	EditorPaneDescriptor.create(PicodeControlPanelEditor, EDITOR_ID, localize('picode.controlPanel.title', "Control panel")),
	[new SyncDescriptor(PicodeControlPanelInput)]
);

class PicodeControlPanelInputSerializer implements IEditorSerializer {
	canSerialize(editorInput: EditorInput): boolean {
		// In the Agent layout a page takes the chat's place and is not a tab to bring back.
		return editorInput instanceof PicodeControlPanelInput && currentPicodeLayout() !== 'agent';
	}
	serialize(): string { return '{}'; }
	deserialize(): PicodeControlPanelInput { return new PicodeControlPanelInput(); }
}
Registry.as<IEditorFactoryRegistry>(EditorExtensions.EditorFactory).registerEditorSerializer(PICODE_CONTROL_PANEL_INPUT_ID, PicodeControlPanelInputSerializer);

registerAction2(class extends Action2 {
	constructor() {
		super({
			id: PICODE_SHOW_CONTROL_PANEL_COMMAND_ID,
			title: localize2('picode.controlPanel.command', "Show Control Panel"),
			category: localize2('picode.category', "PiCode"),
			icon: Codicon.dashboard,
			f1: true,
		});
	}
	run(accessor: ServicesAccessor): Promise<void> {
		return openPicodePage(accessor, PicodeControlPanelInput, () => new PicodeControlPanelInput());
	}
});

// Next to Help in the top menu bar, in both layouts.
MenuRegistry.appendMenuItem(MenuId.MenubarHelpMenu, {
	group: '1_welcome',
	command: { id: PICODE_SHOW_CONTROL_PANEL_COMMAND_ID, title: localize({ key: 'picodeMiControlPanel', comment: ['&& denotes a mnemonic'] }, "&&Control Panel") },
	order: 11,
});

// -- Editor layout: an icon in the activity bar ----------------------------------------------------

const CONTAINER_ID = 'workbench.view.picodeControlPanel';
const LAUNCHER_VIEW_ID = 'picode.controlPanel.launcher';

/** Behind the activity bar icon: one button to the page (the icon itself opens it too). */
class PicodeControlPanelLauncherView extends ViewPane {
	constructor(
		options: IViewPaneOptions,
		@IKeybindingService keybindingService: IKeybindingService,
		@IContextMenuService contextMenuService: IContextMenuService,
		@IConfigurationService configurationService: IConfigurationService,
		@IContextKeyService contextKeyService: IContextKeyService,
		@IViewDescriptorService viewDescriptorService: IViewDescriptorService,
		@IInstantiationService instantiationService: IInstantiationService,
		@IOpenerService openerService: IOpenerService,
		@IThemeService themeService: IThemeService,
		@IHoverService hoverService: IHoverService,
		@ICommandService private readonly commandService: ICommandService,
	) {
		super(options, keybindingService, contextMenuService, configurationService, contextKeyService, viewDescriptorService, instantiationService, openerService, themeService, hoverService);
	}

	protected override renderBody(parent: HTMLElement): void {
		super.renderBody(parent);
		const launcher = append(parent, $('.picode-cp-launcher'));
		append(launcher, $(`span.picode-cp-launcher-icon${ThemeIcon.asCSSSelector(Codicon.dashboard)}`));
		const button = append(launcher, $('button.picode-cp-launch', { type: 'button' }));
		button.textContent = localize2('picode.controlPanel.command', "Show Control Panel").value;
		this._register(addDisposableListener(button, EventType.CLICK, () => void this.commandService.executeCommand(PICODE_SHOW_CONTROL_PANEL_COMMAND_ID)));
	}
}

const controlPanelContainer = Registry.as<IViewContainersRegistry>(ViewExtensions.ViewContainersRegistry).registerViewContainer({
	id: CONTAINER_ID,
	title: localize2('picode.controlPanel.title', "Control panel"),
	icon: Codicon.dashboard,
	ctorDescriptor: new SyncDescriptor(ViewPaneContainer, [CONTAINER_ID, { mergeViewWithContainerWhenSingleView: true }]),
	storageId: CONTAINER_ID,
	hideIfEmpty: true,
	// After Memory.
	order: 7,
}, ViewContainerLocation.Sidebar, { doNotRegisterOpenCommand: true });

Registry.as<IViewsRegistry>(ViewExtensions.ViewsRegistry).registerViews([{
	id: LAUNCHER_VIEW_ID,
	name: localize2('picode.controlPanel.title', "Control panel"),
	containerIcon: Codicon.dashboard,
	ctorDescriptor: new SyncDescriptor(PicodeControlPanelLauncherView),
	canToggleVisibility: false,
	canMoveView: false,
	when: ContextKeyExpr.equals(`config.${PICODE_LAYOUT_SETTING}`, 'editor'),
}], controlPanelContainer);

picodeActivityPages.set(CONTAINER_ID, {
	commandId: PICODE_SHOW_CONTROL_PANEL_COMMAND_ID,
	applies: configurationService => picodeLayoutOf(configurationService) === 'editor',
	shows: editor => editor instanceof PicodeControlPanelInput,
});
